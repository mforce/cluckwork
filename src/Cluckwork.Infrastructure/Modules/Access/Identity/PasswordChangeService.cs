using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;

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

        var user = await userManager.FindByIdAsync(userId.ToString());
        if (user is null || user.AccountId != accountId)
            return Result.Failure<TokenPair>(CurrentPasswordCheck.Incorrect);
        if (passkey is not null || TwoFactorCredentials.SecondFactorsOf(user).Count > 0)
            return await ChangeEnrolledPasswordAsync(accountId, userId, currentPassword, newPassword, code, passkey, ct);

        // One transaction around change + revoke + re-issue: the bulk revoke is
        // immediate SQL, so a failure before the fresh token is saved would sign
        // the caller out of everything while reporting an error (#165 review).
        // #307 — joins IdempotencyMiddleware's ambient request transaction
        // when one is open, instead of nesting a second one.
        //
        // #269 — this endpoint is EXEMPT from idempotency wrapping
        // (IdempotencyMiddleware.ResponseNotCacheable — a password change is
        // self-invalidating, so replay was never useful here), so every real
        // call takes AmbientTransaction's "owned" path. That path runs this
        // exactly once; the delegate shape is EnableRetryOnFailure's
        // requirement, not a retry. A replay here would both re-add the
        // refresh token the failed attempt already tracked as Added and
        // re-verify `currentPassword` against a hash a prior attempt may
        // already have changed (see SingleAttemptExecution).
        return await AmbientTransaction.RunAsync(db.Database, async (transaction, token) =>
        {
            // ChangePasswordAsync verifies the current password AND applies the policy.
            var changed = await userManager.ChangePasswordAsync(user, currentPassword, newPassword);
            if (!changed.Succeeded)
                return Result.Failure<TokenPair>(PasswordChangeRefused(changed));
            var pair = await CompletePasswordChangeAsync(user, accepted: null, token);
            await transaction.CommitAsync(token);
            return Result.Success(pair);
        }, ct);
    }

    // #1274 decision 11, #1443 (record 1282 decision 9): a user with the app
    // or a passkey proves the current password and a code or passkey, in that
    // order, and only an accepted proof writes the hash. The password step
    // charges the lockout and fires LoginFailed, as at step-up.
    private async Task<Result<TokenPair>> ChangeEnrolledPasswordAsync(
        Guid accountId, Guid userId, string currentPassword, string newPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct)
    {
        if (await CurrentPasswordCheck.CheckCurrentPasswordAsync(
                userManager, db, securityEvents, accountId, userId, currentPassword) is not { } user)
            return Result.Failure<TokenPair>(CurrentPasswordCheck.Incorrect);

        // Before the second factor, so a weak password spends no code or ceremony.
        var weak = new List<IdentityError>();
        foreach (var validator in userManager.PasswordValidators)
            weak.AddRange((await validator.ValidateAsync(userManager, user, newPassword)).Errors);
        if (weak.Count > 0)
            return Result.Failure<TokenPair>(Error.Validation("Users.PasswordRejected", IdentityProvider.Describe(IdentityResult.Failed([.. weak]))));

        // Outside IdempotentUnit, so a refused outcome's charge or consumed
        // ceremony stands. A fault of the commit itself is not caught: the
        // exception handler answers it by type, with no pair, as it does for an
        // unenrolled user (decided by the maintainer on 2026-10-21, "Keep today's 500").
        SecondFactorInput input = passkey is not null ? passkey : new SecondFactorInput.Code(code);
        return await secondFactorProof.ProveAsync(accountId, user, input,
            async (accepted, token) =>
            {
                // ChangePasswordAsync verifies the current password again. Keep
                // it: this second check runs under the user-row lock, against
                // the row the proof was checked on, so the hash write cannot
                // lose its concurrency check.
                var changed = await userManager.ChangePasswordAsync(user, currentPassword, newPassword);
                if (!changed.Succeeded)
                    return Result.Failure<TokenPair>(PasswordChangeRefused(changed));
                return Result.Success(await CompletePasswordChangeAsync(user, accepted, token));
            },
            commitFailed: null, ct);
    }

    private static Error PasswordChangeRefused(IdentityResult changed)
    {
        // Distinguish "your current password is wrong" from "the new one is
        // too weak" — the user needs to know which to fix. Neither leaks
        // anything: the caller is already authenticated as this user.
        if (changed.Errors.Any(e => e.Code == "PasswordMismatch"))
            return CurrentPasswordCheck.Incorrect;
        // A lost CAS here is a benign concurrent-writer race, not a bad
        // password: since #338 a logout rotates this row's ConcurrencyStamp
        // (and an admin reset/disable can too), so a change that read the
        // user before that commit loses its optimistic-concurrency check
        // and UserManager returns ConcurrencyFailure. Map it to the same
        // Users.Conflict every sibling write path uses, rather than telling
        // the user their new password was rejected.
        if (IdentityProvider.IsConcurrencyFailure(changed))
            return IdentityProvider.ResetConcurrencyConflict();
        return Error.Validation("Users.PasswordRejected", IdentityProvider.Describe(changed));
    }

    // The writes every accepted change shares, and the fresh pair; the caller
    // commits. accepted is the code or passkey an enrolled user proved, null otherwise.
    private async Task<TokenPair> CompletePasswordChangeAsync(
        ApplicationUser user, FactorOutcome.Accepted? accepted, CancellationToken token)
    {
        // #283 — this is the SPA's first-login "set your password" screen's
        // actual mechanism (it reuses this endpoint: the operator already
        // knows the generated first-run password as their "current" one).
        // Clearing the flag here is what lets the fresh token pair below omit
        // the must_change_password claim, un-gating the rest of the app.
        if (user.MustChangePassword)
            user.MustChangePassword = false;
        user.CredentialEpoch++;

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
