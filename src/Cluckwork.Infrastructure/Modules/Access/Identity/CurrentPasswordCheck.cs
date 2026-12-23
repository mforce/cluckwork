using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #1274 decision 11, #1625: step-up's password step, shared with
// change-password for both enrolled and unenrolled users. It writes nothing
// but the lockout charge, and it never resets the counter: callers reset only
// after the full proof succeeds (for an enrolled user, an accepted second
// factor; for an unenrolled user, step-up or an accepted password change).
internal static class CurrentPasswordCheck
{
    internal static readonly Error Incorrect =
        Error.Validation("Users.CurrentPasswordIncorrect", "Current password is incorrect.");

    // The user, tracked, when the password is right; null when refused.
    internal static async Task<ApplicationUser?> CheckCurrentPasswordAsync(
        UserManager<ApplicationUser> userManager, AppDbContext db, AuthSecurityEventLogger securityEvents,
        Guid accountId, Guid userId, string currentPassword)
    {
        var user = await userManager.FindByIdAsync(userId.ToString());
        if (user is null || user.AccountId != accountId)
        {
            // Always pay the PBKDF2 cost, exactly like LoginAsync, so a
            // missing/foreign user isn't measurably faster than a real check.
            userManager.PasswordHasher.VerifyHashedPassword(
                new ApplicationUser(), TimingEqualization.DummyHash, currentPassword);
            // #273 codex review (P1b), #1625 — SecurityEvents.LoginFailed fires
            // on /auth/login, /auth/step-up, and /auth/change-password on all
            // unsuccessful branches with the identical field set.
            securityEvents.LoginFailed();
            return null;
        }

        // #1031 — a stored epoch below 1 is refused like a disabled account,
        // matching PasswordSignIn: pay one real hash cost, log LoginFailed,
        // never mutate durable lockout state, and never mint or bump to 1.
        if (user.DisabledAt is not null || user.CredentialEpoch < 1)
        {
            userManager.PasswordHasher.VerifyHashedPassword(
                user, user.PasswordHash ?? TimingEqualization.DummyHash, currentPassword);
            securityEvents.LoginFailed();
            return null;
        }

        // #128 per-account lockout, same as LoginAsync. Step-up is a SECOND
        // password oracle — and the one guarding Owner takeover — so leaving it
        // out would have left only the per-IP limiter here, which a distributed
        // attacker rotating source IPs walks straight around. A locked account is
        // refused with the same error and still pays PBKDF2, so the reply never
        // reveals that the account is locked rather than the password wrong.
        if (await userManager.IsLockedOutAsync(user))
        {
            userManager.PasswordHasher.VerifyHashedPassword(
                user, user.PasswordHash ?? TimingEqualization.DummyHash, currentPassword);
            // #273 codex review (P1b) — same as LoginAsync's already-locked
            // branch: re-fires LoginFailed, never AccountLockedOut again (that
            // fired once, at the transition).
            securityEvents.LoginFailed();
            return null;
        }

        if (!await userManager.CheckPasswordAsync(user, currentPassword))
        {
            // #273 codex review (P1b) — the bool this returns was once
            // discarded, so a failed check never fired LoginFailed and a
            // threshold-crossing one never fired AccountLockedOut: a privileged
            // password oracle was invisible to security telemetry. Same shape
            // as LoginAsync's wrong-password branch.
            //
            // Emitted BEFORE persisting lockout state (codex review round 2):
            // RecordFailedAccessAsync is a durable write that can throw, and a
            // throw there must not silently drop LoginFailed — the password was
            // already confirmed wrong.
            securityEvents.LoginFailed();
            if (await AccountLockout.RecordFailedAccessAsync(userManager, db, user))
                securityEvents.AccountLockedOut(user.Id);
            return null;
        }

        return user;
    }
}
