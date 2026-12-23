using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

internal sealed class PasswordChangeService(
    UserManager<ApplicationUser> userManager,
    AppDbContext db,
    AuthSecurityEventLogger securityEvents,
    SecondFactorProof secondFactorProof,
    UserSessionControl sessions,
    IAuditWriter audit) : IPasswordChangeService
{
    public async Task<Result<TokenPair>> ChangeOwnPasswordAsync(
        Guid accountId, Guid userId, string currentPassword, string newPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct = default)
    {
        if (passkey is not null && !string.IsNullOrWhiteSpace(code))
            throw new ArgumentException("Send either a code or a passkey, not both.", nameof(passkey));

        if (await CurrentPasswordCheck.CheckCurrentPasswordAsync(
                userManager, db, securityEvents, accountId, userId, currentPassword) is not { } user)
            return Result.Failure<TokenPair>(CurrentPasswordCheck.Incorrect);

        var weak = await ValidateNewPasswordAsync(user, newPassword);
        if (weak is not null)
            return Result.Failure<TokenPair>(weak);

        if (passkey is not null || TwoFactorCredentials.SecondFactorsOf(user).Count > 0)
            return await ChangeEnrolledPasswordAsync(accountId, user, newPassword, code, passkey, ct);

        return await ChangeUnenrolledPasswordAsync(user, newPassword, ct);
    }

    private async Task<Error?> ValidateNewPasswordAsync(ApplicationUser user, string newPassword)
    {
        var weak = new List<IdentityError>();
        foreach (var validator in userManager.PasswordValidators)
            weak.AddRange((await validator.ValidateAsync(userManager, user, newPassword)).Errors);
        return weak.Count > 0
            ? Error.Validation("Users.PasswordRejected", IdentityErrors.Describe(IdentityResult.Failed([.. weak])))
            : null;
    }

    // One transaction around change + revoke + re-issue (#165 review).
    // Joins IdempotencyMiddleware's ambient transaction when open (#307);
    // the HTTP route is ResponseNotCacheable, so real calls take the owned
    // single-attempt path (#269).
    private Task<Result<TokenPair>> ChangeUnenrolledPasswordAsync(
        ApplicationUser user, string newPassword, CancellationToken ct) =>
        AmbientTransaction.RunAsync(db.Database, async (transaction, token) =>
        {
            var entry = db.Entry(user);
            // A failed rehash save during CheckPasswordAsync leaves user Modified
            // (matching SecondFactorProof.BindAsync); reload so the write does not
            // fail on a stale ConcurrencyStamp unless a disqualifying write moved the row.
            if (entry.State == EntityState.Modified)
            {
                var verifiedEpoch = entry.Property(u => u.CredentialEpoch).OriginalValue;
                var verifiedStamp = entry.Property(u => u.SecurityStamp).OriginalValue;
                await entry.ReloadAsync(token);
                if (user.DisabledAt is not null
                    || user.CredentialEpoch != verifiedEpoch
                    || !string.Equals(user.SecurityStamp, verifiedStamp, StringComparison.Ordinal)
                    || TwoFactorCredentials.SecondFactorsOf(user).Count > 0
                    || await userManager.IsLockedOutAsync(user))
                    return Result.Failure<TokenPair>(CurrentPasswordCheck.Incorrect);
            }

            var result = await ApplyPasswordChangeAsync(user, newPassword, accepted: null, token);
            if (result.IsFailure)
                return result;
            await transaction.CommitAsync(token);
            return result;
        }, ct);

    // #1274 decision 11, #1443 (record 1282 decision 9): a user with the app
    // or a passkey proves the current password and a code or passkey, in that
    // order, and only an accepted proof writes the hash. Outside IdempotentUnit,
    // so a refused outcome's charge or consumed ceremony stands; a commit fault
    // propagates as 500 with no pair (maintainer, 2026-10-21).
    private Task<Result<TokenPair>> ChangeEnrolledPasswordAsync(
        Guid accountId, ApplicationUser user, string newPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct)
    {
        SecondFactorInput input = passkey is not null ? passkey : new SecondFactorInput.Code(code);
        return secondFactorProof.ProveAsync(accountId, user, input,
            (accepted, token) => ApplyPasswordChangeAsync(user, newPassword, accepted, token),
            commitFailed: null, ct);
    }

    private async Task<Result<TokenPair>> ApplyPasswordChangeAsync(
        ApplicationUser user, string newPassword, FactorOutcome.Accepted? accepted, CancellationToken token)
    {
        user.PasswordHash = userManager.PasswordHasher.HashPassword(user, newPassword);
        user.AccessFailedCount = 0;
        MarkPasswordChanged(user);
        var changed = await userManager.UpdateSecurityStampAsync(user);
        if (!changed.Succeeded)
            return Result.Failure<TokenPair>(PasswordChangeRefused(changed));
        return Result.Success(await CompletePasswordChangeAsync(user, accepted, token));
    }

    private static Error PasswordChangeRefused(IdentityResult changed) =>
        IdentityErrors.IsConcurrencyFailure(changed)
            ? AdminPasswordReset.ResetConcurrencyConflict()
            : Error.Validation("Users.PasswordRejected", IdentityErrors.Describe(changed));

    private static void MarkPasswordChanged(ApplicationUser user)
    {
        user.MustChangePassword = false;
        user.CredentialEpoch++;
    }

    // The writes every accepted change shares, and the fresh pair; the caller
    // commits. accepted is the code or passkey an enrolled user proved, null otherwise.
    private async Task<TokenPair> CompletePasswordChangeAsync(
        ApplicationUser user, FactorOutcome.Accepted? accepted, CancellationToken token)
    {
        // Every session dies (other devices are signed out), then this caller gets
        // a fresh pair so the device that made the change stays signed in.
        // Decision 8: an enrolled user's pair proves both factors, so its
        // lineage starts now.
        var pair = await sessions.ReissueActingSessionAsync(user, markSignedIn: accepted is not null, token);
        await audit.WriteAsync(AuditActions.UserPasswordChanged, "User", user.Id,
            reason: null, details: null, ct: token);
        if (accepted is not null)
            await SecondFactorProof.WriteRecoveryCodeUsedAsync(audit, user.Id, accepted, token);
        await db.SaveChangesAsync(token);
        return pair;
    }
}
