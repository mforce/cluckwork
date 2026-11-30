using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Common;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed partial class IdentityProvider
{
    public async Task<Result> SetUserPasswordAsync(
        Guid accountId, Guid userId, string newPassword, CancellationToken ct = default)
    {
        // Account-scoped, exactly like UpdateUserAsync: a foreign user id doesn't
        // match and falls through to NotFound rather than resetting someone else's
        // tenant's credentials.
        var user = await db.Users.FirstOrDefaultAsync(
            u => u.Id == userId && u.AccountId == accountId, ct);
        if (user is null)
            return Result.Failure(Error.NotFound("Users", userId));

        return await ResetPasswordAndRevokeAsync(
            user, newPassword, AuditActions.UserPasswordSet, reason: null, details: null, mustChangePassword: false, ct);
    }

    // #356 (codex review of #492 round 2) — the reset paths need their own
    // copy: #360 made EVERY interactive SetUserPassword spend a single-use
    // step-up grant BEFORE the account lock is taken, so a losing interactive
    // reset is back to needing a fresh confirmation; offline `recover-admin`
    // has no password-confirmation grant at all. ConcurrencyConflict's wording
    // in IdentityProvider.DisableEnable.cs ("your
    // password confirmation has already been used") is true for interactive
    // resets but would still instruct the offline flow to redo something it
    // never did, so the copy hedges. Same Users.Conflict code — only the
    // human-facing sentence differs.
    private static Error ResetConcurrencyConflict() => Error.Conflict(
        "Users.Conflict",
        "The user was modified by another request. Reload and retry; "
        + "you may be asked to confirm your password again.");

    public async Task<Result> BreakGlassResetAsync(
        Guid accountId, Guid userId, string newPassword, string? reason,
        bool twoFactorCleared, int passkeysRemoved, bool mustChangePassword, CancellationToken ct = default)
    {
        // Same account-scoped lookup as SetUserPasswordAsync — a foreign id
        // resolves to NotFound, never a cross-tenant reset.
        var user = await db.Users.FirstOrDefaultAsync(
            u => u.Id == userId && u.AccountId == accountId, ct);
        if (user is null)
            return Result.Failure(Error.NotFound("Users", userId));

        // Record WHERE the offline command ran (#265 review): the CLI has no
        // authenticated human, so host + OS user is what gives the break-glass
        // row real accountability beyond the free-text reason.
        //
        // #500 corrected the second half of this comment. The row is no longer
        // attributed to "(unresolved)" — AdminRecoveryService declares
        // SystemActors.BreakGlass before calling in, and IAuditWriter now
        // refuses an event with no actor at all. These details still matter for
        // exactly the reason above: the actor names the COMMAND, not a person.
        var details = new { host = Environment.MachineName, osUser = Environment.UserName, twoFactorCleared, passkeysRemoved };

        // A DISTINCT audit action + the operator's reason so a break-glass reset
        // stands out from an ordinary Owner-initiated one (#265).
        return await ResetPasswordAndRevokeAsync(
            user, newPassword, AuditActions.UserBreakGlassReset, reason, details, mustChangePassword, ct);
    }

    // Shared core (#165 SetUserPassword + #265 break-glass): reset the password
    // without the current one — which applies the full policy and rotates the
    // SecurityStamp — clear any lockout, evict every live session, and append one
    // audit row, all in a single transaction so the password change and the
    // session revocation land together or not at all (#165 review). Since #364
    // it also bumps CredentialEpoch in that same transaction (below), so an
    // already-issued access token is rejected by CredentialEpochMiddleware on
    // its very next request — no longer merely bounded by the ~15-min
    // access-token lifetime.
    private Task<Result> ResetPasswordAndRevokeAsync(
        ApplicationUser user, string newPassword, string auditAction, string? reason,
        object? details, bool mustChangePassword, CancellationToken ct)
    {
        // #307 — joins IdempotencyMiddleware's ambient request transaction
        // when one is open, instead of nesting a second one.
        //
        // #269 — the delegate shape is EnableRetryOnFailure's requirement (a
        // user-initiated transaction must be opened inside an execution
        // strategy), not a retry: AmbientTransaction's owned path — the one
        // `recover-admin` takes, having no ambient transaction — runs this
        // exactly once. Replaying it would flush the failed attempt's still-
        // Added audit row and refresh token a second time (EF does not detach
        // them), leaving a duplicate audit entry and an active token that was
        // never issued to anyone (#269 review).
        return AmbientTransaction.RunAsync(db.Database, async (transaction, token) =>
        {
            // Reset via a generated token — Identity's supported way to set a password
            // without the current one.
            var resetToken = await userManager.GeneratePasswordResetTokenAsync(user);
            var reset = await userManager.ResetPasswordAsync(user, resetToken, newPassword);
            if (!reset.Succeeded)
                // #356 — a lost CAS is separated from a rejected password. This
                // became reachable when EnableUserAsync started rotating the
                // stamp: that rotation is what makes a concurrent reset lose,
                // and Identity reports the loss as a FAILED IdentityResult, not
                // a throw. Without this split the loser is told "the new
                // password was rejected" — a 422 whose only actionable reading
                // is "choose a stronger password", for a password that was
                // never the problem. Reset-flavoured copy: #360 makes every
                // interactive reset spend a single-use step-up grant before the
                // lock, so an interactive loser is back to needing a fresh
                // confirmation; the offline recover-admin verb never had one.
                // The hedged sentence covers both.
                return Result.Failure(IsConcurrencyFailure(reset)
                    ? ResetConcurrencyConflict()
                    : Error.Validation("Users.PasswordRejected", Describe(reset)));

            // #283 — an Owner's reset clears a pending first-run gate: the user
            // already has a working password, so there is nothing left to force.
            // #1274 decision 16: recover-admin sets it instead, so the printed
            // temporary password is used once. `user` is the same tracked
            // instance db.SaveChangesAsync persists below.
            user.MustChangePassword = mustChangePassword;
            user.CredentialEpoch++;

            // Clear any active lockout / failed-attempt count (#265 review). Without
            // this, the exact case break-glass exists for — a user locked out by
            // repeated failed logins — would get a fresh password that LoginAsync
            // still refuses until the lockout window expires (it checks
            // IsLockedOutAsync before the password), defeating the recovery.
            await userManager.ResetAccessFailedCountAsync(user);
            await userManager.SetLockoutEndDateAsync(user, null);

            await sessions.RevokeAllActiveForUserAsync(user.Id, timeProvider.GetUtcNow(), token);
            await audit.WriteAsync(auditAction, "User", user.Id,
                reason: reason, details: details, ct: token);
            await db.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
            return Result.Success();
        }, ct);
    }

    public async Task<Result<TokenPair>> ChangeOwnPasswordAsync(
        Guid accountId, Guid userId, string currentPassword, string newPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct = default)
    {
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
            return Result.Failure<TokenPair>(Error.Validation("Users.PasswordRejected", Describe(IdentityResult.Failed([.. weak]))));

        // Outside IdempotentUnit, so a refused outcome's charge or consumed
        // ceremony stands. A fault of the commit itself is not caught: the
        // exception handler answers it by type, with no pair, as it does for an
        // unenrolled user (decided by the maintainer on 2026-10-21, "Keep today's 500").
        SecondFactorInput input = passkey is not null ? passkey : new SecondFactorInput.Code(code);
        return await SecondFactorProof.ProveAsync(db, twoFactor, passkeys, securityEvents, accountId, user, input,
            async (accepted, token) =>
            {
                // ChangePasswordAsync verifies the current password again. Keep
                // it: this second check runs under the user-row lock, against
                // the row the code was checked on, so the hash write cannot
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
        if (IsConcurrencyFailure(changed))
            return ResetConcurrencyConflict();
        return Error.Validation("Users.PasswordRejected", Describe(changed));
    }

    // The writes every accepted change shares, and the fresh pair; the caller
    // commits. accepted is the code an enrolled user proved, null otherwise.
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
        var now = timeProvider.GetUtcNow();
        await sessions.RevokeAllActiveForUserAsync(user.Id, now, token);

        // Decision 8: an enrolled user's pair proves both factors, so its
        // lineage starts now.
        var (rawToken, tokenHash) = UserSessionControl.GenerateRefreshToken();
        db.RefreshTokens.Add(sessions.NewToken(user, tokenHash, signedInAt: accepted is null ? null : now));
        await audit.WriteAsync(AuditActions.UserPasswordChanged, "User", user.Id,
            reason: null, details: null, ct: token);
        if (accepted is not null)
            await SecondFactorProof.WriteRecoveryCodeUsedAsync(audit, user.Id, accepted, token);
        await db.SaveChangesAsync(token);

        var roles = await userManager.GetRolesAsync(user);
        return jwtTokenService.CreateTokenPair(user, [.. roles], rawToken);
    }
}
