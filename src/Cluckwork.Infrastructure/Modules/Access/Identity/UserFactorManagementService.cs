using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed class UserFactorManagementService(
    AppDbContext db,
    ITwoFactorCredentials twoFactor,
    UserSessionControl sessions,
    IAuditWriter audit,
    AuthSecurityEventLogger securityEvents,
    IPasskeyService passkeyService) : IUserFactorManagementService
{
    private static readonly Error EnrolmentExpired =
        new(EnrolmentErrorCodes.Expired, "This setup has expired. Start again.");

    private static readonly Error TwoFactorNotEnabled =
        new(EnrolmentErrorCodes.NotEnabled, "Two-factor authentication is not on for this account.");

    public Task<TwoFactorStatus> GetTwoFactorStatusAsync(Guid accountId, Guid userId, CancellationToken ct = default) =>
        twoFactor.GetStatusAsync(accountId, userId, ct);

    public Task<Result<EnrolmentStart>> StartTwoFactorEnrolmentAsync(
        Guid accountId, Guid userId, int credentialEpoch, CancellationToken ct = default) =>
        AmbientTransaction.RunAsync(db.Database, async (transaction, token) =>
        {
            if (await UserRowLock.LoadLockedAsync(db, accountId, userId, token, credentialEpoch) is not { } held)
                return Result.Failure<EnrolmentStart>(UserSessionControl.CredentialsSuperseded);

            var start = await twoFactor.StartEnrolmentAsync(accountId, userId, token, held);
            await transaction.CommitAsync(token);
            securityEvents.TwoFactorEnrolmentStarted(userId);
            return Result.Success(start);
        }, ct);

    public Task<Result<EnrolmentConfirmation>> ConfirmTwoFactorEnrolmentAsync(
        Guid accountId, Guid userId, string? code, CancellationToken ct = default)
    {
        // A malformed code cannot be a guess, so it counts nothing (decision 5).
        if (!SecondFactorCode.TryParse(code, out var parsed) || parsed is not SecondFactorCode.Totp totp)
            return Task.FromResult(Result.Failure<EnrolmentConfirmation>(new EnrolmentCodeIncorrectError(AttemptsLeft: null)));

        // A code check, so it owns its transaction: a joined caller could roll
        // the wrong-confirm count back.
        return AmbientTransaction.RunOwnedAsync(db.Database, async (transaction, token) =>
        {
            if (await UserRowLock.LoadLockedAsync(db, accountId, userId, token) is not { } held)
                return Result.Failure<EnrolmentConfirmation>(EnrolmentExpired);
            var outcome = await twoFactor.ConfirmEnrolmentAsync(accountId, userId, totp, token, held);
            if (outcome is ConfirmOutcome.Rejected or ConfirmOutcome.Superseded)
            {
                // The wrong-confirm count, or the deletion of an unreadable
                // payload, stands, so a client that hangs up cannot undo it.
                await transaction.CommitAsync(CancellationToken.None);
                return Result.Failure<EnrolmentConfirmation>(outcome is ConfirmOutcome.Rejected rejected
                    ? new EnrolmentCodeIncorrectError(rejected.AttemptsLeft)
                    : EnrolmentExpired);
            }

            // Decision 8: every other session and connected app ends, and this
            // one gets a fresh pair from the new epoch. The new key's code was
            // the second factor, so the lineage starts now (G3.31).
            var recoveryCodes = (outcome as ConfirmOutcome.Enrolled)?.RecoveryCodes;
            var pair = await sessions.ReissueActingSessionAsync(held.HeldUser(db), markSignedIn: true, token);
            await audit.WriteAsync(AuditActions.UserTwoFactorEnabled, "User", userId,
                reason: null, details: new { replaced = recoveryCodes is null }, ct: token);
            await db.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
            securityEvents.TwoFactorEnrolled(userId);
            return Result.Success(new EnrolmentConfirmation(pair, recoveryCodes));
        }, ct);
    }

    public Task<Result<IReadOnlyList<string>>> RegenerateRecoveryCodesAsync(
        Guid accountId, Guid userId, int credentialEpoch, CancellationToken ct = default) =>
        AmbientTransaction.RunAsync(db.Database, async (transaction, token) =>
        {
            if (await UserRowLock.LoadLockedAsync(db, accountId, userId, token, credentialEpoch) is not { } held)
                return Result.Failure<IReadOnlyList<string>>(UserSessionControl.CredentialsSuperseded);
            if (await twoFactor.RegenerateRecoveryCodesAsync(accountId, userId, token, held) is not { } codes)
                return Result.Failure<IReadOnlyList<string>>(TwoFactorNotEnabled);

            await audit.WriteAsync(AuditActions.UserRecoveryCodesRegenerated, "User", userId,
                reason: null, details: null, ct: token);
            await db.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
            return Result.Success(codes);
        }, ct);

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

    public Task<PasskeyCeremonyStart> StartPasskeyRegistrationAsync(
        Guid accountId, Guid userId, string requestHost, CancellationToken ct = default) =>
        passkeyService.StartPasskeyRegistrationAsync(accountId, userId, requestHost, ct);

    public Task<Result<PasskeyRegistration>> RegisterPasskeyAsync(
        Guid accountId, Guid userId, int credentialEpoch, Guid ceremony, string credentialJson, string name,
        string requestHost, CancellationToken ct = default) =>
        passkeyService.RegisterPasskeyAsync(accountId, userId, credentialEpoch, ceremony, credentialJson, name, requestHost, ct);

    public Task<IReadOnlyList<PasskeySummary>> ListPasskeysAsync(Guid accountId, Guid userId, CancellationToken ct = default) =>
        passkeyService.ListPasskeysAsync(accountId, userId, ct);

    public Task<Result> RenamePasskeyAsync(
        Guid accountId, Guid userId, byte[] credentialId, string name, CancellationToken ct = default) =>
        passkeyService.RenamePasskeyAsync(accountId, userId, credentialId, name, ct);

    public Task<Result<TokenPair>> RemovePasskeyAsync(
        Guid accountId, Guid userId, int credentialEpoch, byte[] credentialId, bool keepLastFactor, CancellationToken ct = default) =>
        passkeyService.RemovePasskeyAsync(accountId, userId, credentialEpoch, credentialId, keepLastFactor, ct);
}
