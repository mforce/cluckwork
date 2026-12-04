using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #1274 decisions 8 and 17: the user turns their own two-factor off, or an
// Owner resets another user's. Both clear through ClearAsync; only a Cleared
// outcome is a factor change that ends sessions and connected apps.
public sealed partial class IdentityProvider
{
    public Task<Result<TokenPair?>> TurnOffTwoFactorAsync(
        Guid accountId, Guid userId, int credentialEpoch, bool keepLastFactor, CancellationToken ct = default) =>
        AmbientTransaction.RunAsync(db.Database, async (transaction, token) =>
        {
            // LoadLockedAsync takes the user-row lock and compares
            // credentialEpoch first, so the token's role claim behind
            // keepLastFactor is current here: ChangeUserRoleAsync bumps
            // CredentialEpoch on every real role change
            // (ChangeUserRoleTests.RealChange_BumpsCredentialEpochByExactlyOne_AndTheOldAccessTokenStopsWorking).
            if (await UserRowLock.LoadLockedAsync(db, accountId, userId, token, credentialEpoch) is not { } held)
                return Result.Failure<TokenPair?>(UserSessionControl.CredentialsSuperseded);
            var user = held.HeldUser(db);
            if (keepLastFactor && TwoFactorCredentials.TurnOffLeavesNoFactor(
                hasPasskey: TwoFactorCredentials.SecondFactorsOf(user).Contains(SecondFactorKinds.Passkey)))
                return Result.Failure<TokenPair?>(SecondFactorErrors.OwnerCannotTurnOff);

            var outcome = await twoFactor.ClearAsync(accountId, userId, token, held);
            if (outcome == ClearOutcome.NotFound)
                return Result.Failure<TokenPair?>(UserSessionControl.CredentialsSuperseded);
            if (outcome != ClearOutcome.Cleared)
            {
                await transaction.CommitAsync(token);
                return Result.Success<TokenPair?>(null);
            }

            // Every other session and connected app ends; this one gets a fresh
            // pair from the new epoch, as a password change does. Step-up proved
            // both factors, so the lineage starts now (decision 8).
            var pair = await sessions.ReissueActingSessionAsync(user, markSignedIn: true, token);
            await audit.WriteAsync(AuditActions.UserTwoFactorDisabled, "User", userId,
                reason: null, details: null, ct: token);
            await db.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
            return Result.Success<TokenPair?>(pair);
        }, ct);

    // The role, email and disable pattern: the account lock, then the actor
    // re-check inside it, before ClearAsync writes anything.
    public Task<Result> ResetUserTwoFactorAsync(
        Guid accountId, Guid userId, Guid actingUserId, CancellationToken ct = default) =>
        AmbientTransaction.RunAsync(db.Database, async (transaction, token) =>
        {
            var actor = await sessions.LockAccountAsActiveOwnerAsync(accountId, actingUserId, token);
            if (actor.IsFailure)
                return actor;

            switch (await twoFactor.ClearAsync(accountId, userId, token))
            {
                case ClearOutcome.NotFound:
                    return Result.Failure(Error.NotFound("Users", userId));
                case ClearOutcome.NotEnrolled:
                    break;
                case ClearOutcome.PendingDeleted:
                    // An ended enrolment can be a takeover in progress, so it is audited.
                    await audit.WriteAsync(AuditActions.UserTwoFactorReset, "User", userId,
                        reason: null, details: new { pending = true }, ct: token);
                    break;
                case ClearOutcome.Cleared:
                    await sessions.RevokeAllActiveForUserAsync(userId, timeProvider.GetUtcNow(), token);
                    await audit.WriteAsync(AuditActions.UserTwoFactorReset, "User", userId,
                        reason: null, details: null, ct: token);
                    break;
            }
            await db.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
            return Result.Success();
        }, ct);
}
