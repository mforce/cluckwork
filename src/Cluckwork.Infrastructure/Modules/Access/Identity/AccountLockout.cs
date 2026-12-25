using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #128, #1626: per-account lockout, shared by every password and second-factor
// verification oracle. Every caller holds UserRowLock (FOR NO KEY UPDATE) inside
// an AmbientTransaction, so the failed-access increment commits in a single save
// without optimistic-concurrency retries.
internal static class AccountLockout
{
    // #273 — returns whether THIS call crossed the lockout threshold (unlocked
    // immediately before the save, locked immediately after) so callers emit
    // Auth.AccountLockedOut exactly once per lockout episode.
    public static async Task<bool> RecordFailedAccessAsync(
        UserManager<ApplicationUser> userManager, AppDbContext db, UserRowLock held)
    {
        var user = held.HeldUser(db);
        if (user.DisabledAt is not null || await userManager.IsLockedOutAsync(user))
            return false;

        var result = await userManager.AccessFailedAsync(user);
        if (!result.Succeeded)
            throw new InvalidOperationException(IdentityErrors.Describe(result));

        return await userManager.IsLockedOutAsync(user);
    }
}
