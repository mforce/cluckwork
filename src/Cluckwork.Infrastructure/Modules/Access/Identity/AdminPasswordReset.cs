using Cluckwork.Application.Common;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

internal sealed class AdminPasswordReset(
    UserManager<ApplicationUser> userManager,
    AppDbContext db,
    TimeProvider timeProvider,
    IAuditWriter audit,
    UserSessionControl sessions,
    ITwoFactorCredentials twoFactor)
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
    // in AccountUserActivation.cs ("your
    // password confirmation has already been used") is true for interactive
    // resets but would still instruct the offline flow to redo something it
    // never did, so the copy hedges. Same Users.Conflict code — only the
    // human-facing sentence differs.
    internal static Error ResetConcurrencyConflict() => Error.Conflict(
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
                return Result.Failure(IdentityErrors.IsConcurrencyFailure(reset)
                    ? ResetConcurrencyConflict()
                    : Error.Validation("Users.PasswordRejected", IdentityErrors.Describe(reset)));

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

    // Recheck the actor under the account lock before ClearAsync writes anything.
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
