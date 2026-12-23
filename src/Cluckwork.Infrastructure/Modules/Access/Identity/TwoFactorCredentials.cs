using System.Diagnostics;
using System.Security.Cryptography;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Farm.Accounts;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// The two protected rows, a closed set. The row name is stored with every
// value: renaming one orphans every stored key.
internal sealed class ProtectedTwoFactorValue
{
    internal static readonly ProtectedTwoFactorValue AuthenticatorKey = new("AuthenticatorKey");
    internal static readonly ProtectedTwoFactorValue PendingAuthenticator = new("PendingAuthenticator");

    private ProtectedTwoFactorValue(string rowName) => RowName = rowName;

    internal string RowName { get; }
}

// #1274 "The state it owns": the one owner of two-factor state, and the only
// code that checks an authenticator or recovery code. Every row is
// LoginProvider "Cluckwork", so Identity's own "[AspNetUserStore]" rows are
// never written. AspNetUsers is written only through the reloaded, locked user
// and a UserManager save, which checks and rotates ConcurrencyStamp, so a stale
// full-entity write cannot lower a watermark or a sign-in count (G3.19).
internal sealed partial class TwoFactorCredentials(
    AppDbContext db,
    IDataProtectionProvider dataProtection,
    TenantContext tenant,
    UserManager<ApplicationUser> userManager,
    TimeProvider timeProvider,
    AuthSecurityEventLogger securityEvents,
    IAccountRepository accounts) : ITwoFactorCredentials
{
    // Stored with every row or value: changing one makes every stored key
    // unreadable or orphaned.
    private const string LoginProvider = "Cluckwork";
    private const string ProtectorPurpose = "Cluckwork.TwoFactorCredentials";
    private const string RecoveryCodePrefix = "RecoveryCode:";

    private const string AccountIdProperty = nameof(ApplicationUser.AccountId);

    // Decision 6: a constant, not configuration.
    private const int DailyBudget = 20;
    private static readonly TimeSpan DailyWindow = TimeSpan.FromHours(24);

    private const int RecoveryCodeCount = 10;
    private const int MaxWrongConfirms = 5;
    private static readonly TimeSpan PendingLifetime = TimeSpan.FromMinutes(10);

    // The one read: untracked and unlocked, so the status route never waits
    // on a sign-in. Never a code, only the number left.
    public async Task<TwoFactorStatus> GetStatusAsync(Guid accountId, Guid userId, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId && u.AccountId == accountId)
            .Select(u => new { u.TwoFactorEnabled, u.SecondFactorRequiredSince, u.PasskeyCount })
            .SingleOrDefaultAsync(ct);
        var enabled = user?.TwoFactorEnabled == true;
        return new TwoFactorStatus(
            enabled, enabled ? await RecoveryCodesLeftAsync(accountId, userId, ct) : 0,
            user?.SecondFactorRequiredSince, user?.PasskeyCount ?? 0);
    }

    public Task<FactorOutcome> VerifyCodeAsync(UserRowLock held, SecondFactorCode code, ProofBinding binding, CancellationToken ct) =>
        code switch
        {
            SecondFactorCode.Totp totp => VerifyTotpAsync(held, totp, binding, ct),
            SecondFactorCode.Recovery recovery => VerifyRecoveryAsync(held, recovery, binding, ct),
            _ => throw new UnreachableException(),
        };

    // Steps 3 to 6 for an authenticator code.
    private async Task<FactorOutcome> VerifyTotpAsync(
        UserRowLock held, SecondFactorCode.Totp totp, ProofBinding binding, CancellationToken ct)
    {
        var user = held.HeldUser(db);
        var now = timeProvider.GetUtcNow();
        if (user.SecondFactorFailuresSince is { } since && now - since > DailyWindow)
        {
            user.SecondFactorFailures = 0;
            user.SecondFactorFailuresSince = null;
        }
        if (user.SecondFactorFailures >= DailyBudget)
        {
            // A spent budget with no window start is not a state the writes
            // leave; it starts now, so it ends a day later.
            user.SecondFactorFailuresSince ??= now;
            await SaveIfChangedAsync(user);
            return new FactorOutcome.Throttled(user.SecondFactorFailuresSince.Value + DailyWindow - now);
        }

        // Only an authenticator code reads the key, so recovery codes keep
        // working when it cannot be read. A missing, undecryptable, short or
        // non-base32 key is unreadable: never a 500, and never a weak key.
        string? key;
        try
        {
            key = await ReadProtectedAsync(user.AccountId, user.Id, ProtectedTwoFactorValue.AuthenticatorKey, ct);
        }
        catch (CryptographicException)
        {
            key = null;
        }
        if (!TotpMatcher.IsKey(key))
        {
            securityEvents.SecondFactorKeyUnreadable();
            await SaveIfChangedAsync(user);
            return new FactorOutcome.Unavailable();
        }

        var match = TotpMatcher.MatchStep(key, totp.Value, user.SecondFactorWatermark, now);
        if (match.Reused)
        {
            await SaveIfChangedAsync(user);
            return new FactorOutcome.Rejected(Charged: false);
        }
        if (match.Step is not { } step)
        {
            var outcome = await ChargeAsync(held);
            // After the lockout charge, as the record orders it. A UserManager
            // save, so it takes no request token and throws if it is lost.
            user.SecondFactorFailuresSince ??= now;
            user.SecondFactorFailures++;
            await SaveAsync(user);
            if (user.SecondFactorFailures == DailyBudget)
                securityEvents.SecondFactorBudgetSpent(user.Id);
            return outcome;
        }

        user.SecondFactorWatermark = step;
        await RecordAcceptanceAsync(held, binding);
        return new FactorOutcome.Accepted(null);
    }

    // Steps 4 to 6 for a recovery code, which never reads the key or the budget.
    private async Task<FactorOutcome> VerifyRecoveryAsync(
        UserRowLock held, SecondFactorCode.Recovery recovery, ProofBinding binding, CancellationToken ct)
    {
        // One DELETE that removes one row, so one code cannot be spent twice.
        var user = held.HeldUser(db);
        var name = RecoveryCodeName(user.Id, recovery.Normalized);
        if (await Rows(user.AccountId, user.Id).Where(t => t.Name == name).ExecuteDeleteAsync(ct) != 1)
            return await ChargeAsync(held);

        user.SecondFactorFailures = 0;
        user.SecondFactorFailuresSince = null;
        var remaining = await RecoveryCodesLeftAsync(user.AccountId, user.Id, ct);
        await RecordAcceptanceAsync(held, binding);
        return new FactorOutcome.Accepted(remaining);
    }

    // Step 5's lockout charge, shared by both factors. AccessFailedAsync is a
    // UserManager save, which takes no request token.
    private async Task<FactorOutcome> ChargeAsync(UserRowLock held)
    {
        var user = held.HeldUser(db);
        securityEvents.SecondFactorFailed();
        if (await AccountLockout.RecordFailedAccessAsync(userManager, db, held))
            securityEvents.AccountLockedOut(user.Id);
        return new FactorOutcome.Rejected(Charged: true);
    }

    // Step 6.
    public async Task RecordAcceptanceAsync(UserRowLock held, ProofBinding binding)
    {
        var user = held.HeldUser(db);
        user.AccessFailedCount = 0;
        // Decision 2: every accepted login, by either factor, ends the challenge it used.
        if (binding.SignIns is not null)
            user.SecondFactorSignIns++;
        await SaveAsync(user);
    }
}
