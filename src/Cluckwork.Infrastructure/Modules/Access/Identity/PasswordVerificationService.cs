using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #1274 decision 11, #1625, #1626: serialized password verification shared by
// login, step-up, and change-password.
//
// Serializes per (accountId, normalizedEmail) via PasswordVerificationGate.
// On the owned HTTP path, the untracked snapshot read, current-password PBKDF2
// verification, and weak-hash upgrade calculation run outside any DB
// transaction so no pooled connection is held across them; only the binding
// re-check and durable write open a short UserRowLock (FOR NO KEY UPDATE)
// transaction. Two supported exceptions remain: PasswordChangeService hashes
// an accepted new password inside that row lock (ApplyPasswordChangeAsync),
// and a direct in-process unenrolled caller with joinAmbientTransaction: true
// joins its existing AmbientTransaction
// (SecondFactorProofTests.AnUnenrolledChangePassword_JoinsACallersTransaction_AndRollsBackWithIt).
// Wrong-password charges emit LoginFailed before persistence (#349) and commit
// with CancellationToken.None so a client disconnect cannot drop a charge.
internal sealed class PasswordVerificationService(
    PasswordVerificationGate gate,
    ILookupNormalizer normalizer,
    UserManager<ApplicationUser> userManager,
    AppDbContext db,
    AuthSecurityEventLogger securityEvents)
{
    internal static readonly Error Incorrect =
        Error.Validation("Users.CurrentPasswordIncorrect", "Current password is incorrect.");

    internal readonly struct LockedVerificationResult<T>
    {
        internal LockedVerificationResult(T value, bool commit)
        {
            Value = value;
            Commit = commit;
        }

        internal T Value { get; }
        internal bool Commit { get; }
    }

    internal Task<T> VerifyByEmailAsync<T>(
        Guid accountId,
        string email,
        string password,
        Func<LockedVerificationContext, CancellationToken, Task<LockedVerificationResult<T>>> onVerified,
        Func<T> onRefused,
        CancellationToken ct)
    {
        var normalizedEmail = normalizer.NormalizeEmail(email) ?? string.Empty;
        return gate.RunForEmailAsync(
            accountId,
            normalizedEmail,
            token => VerifyInsideGateAsync(
                accountId,
                c => FindSnapshotByAccountEmailAsync(accountId, normalizedEmail, c),
                password,
                joinAmbientTransaction: false,
                onVerified,
                onRefused,
                token),
            ct);
    }

    internal async Task<T> VerifyByUserIdAsync<T>(
        Guid accountId,
        Guid userId,
        string password,
        bool joinAmbientTransaction,
        Func<LockedVerificationContext, CancellationToken, Task<LockedVerificationResult<T>>> onVerified,
        Func<T> onRefused,
        CancellationToken ct)
    {
        var preGate = await FindPreGateBindingAsync(accountId, userId, ct);
        Task<T> Work(CancellationToken token) => VerifyInsideGateAsync(
            accountId,
            async c =>
            {
                if (preGate is not { } expected)
                    return null;
                var snapshot = await FindSnapshotByIdAsync(accountId, userId, c);
                // Re-check only (NormalizedEmail, CredentialEpoch), never SecurityStamp:
                // an earlier queued request's weak-hash rehash rotates SecurityStamp
                // without bumping CredentialEpoch and must not refuse a queued step-up.
                if (snapshot is null
                    || !string.Equals(snapshot.NormalizedEmail, expected.NormalizedEmail, StringComparison.Ordinal)
                    || snapshot.CredentialEpoch != expected.CredentialEpoch)
                    return null;
                return snapshot;
            },
            password,
            joinAmbientTransaction,
            onVerified,
            onRefused,
            token);

        return preGate?.NormalizedEmail is { } normalizedEmail
            ? await gate.RunForEmailAsync(accountId, normalizedEmail, Work, ct)
            : await gate.RunForUserIdAsync(accountId, userId, Work, ct);
    }

    private async Task<T> VerifyInsideGateAsync<T>(
        Guid accountId,
        Func<CancellationToken, Task<ApplicationUser?>> loadSnapshot,
        string password,
        bool joinAmbientTransaction,
        Func<LockedVerificationContext, CancellationToken, Task<LockedVerificationResult<T>>> onVerified,
        Func<T> onRefused,
        CancellationToken ct)
    {
        var snapshot = await loadSnapshot(ct);
        if (snapshot is null
            || snapshot.DisabledAt is not null
            || snapshot.CredentialEpoch < 1
            || await userManager.IsLockedOutAsync(snapshot))
        {
            // Pay PBKDF2 outside any DB transaction so missing, superseded,
            // disabled, epoch < 1, and already-locked accounts equalize timing
            // without holding a pooled connection.
            userManager.PasswordHasher.VerifyHashedPassword(
                snapshot ?? new ApplicationUser(),
                snapshot?.PasswordHash ?? TimingEqualization.DummyHash,
                password);
            securityEvents.LoginFailed();
            return onRefused();
        }

        // Run PBKDF2 (and weak-hash upgrade hashing) outside any DB transaction.
        var verifyResult = userManager.PasswordHasher.VerifyHashedPassword(
            snapshot, snapshot.PasswordHash ?? TimingEqualization.DummyHash, password);
        if (snapshot.PasswordHash is null)
            verifyResult = PasswordVerificationResult.Failed;

        if (verifyResult == PasswordVerificationResult.Failed)
        {
            // #349: emit LoginFailed BEFORE persistence so a durable-write fault
            // never drops the wrong-password signal from telemetry.
            securityEvents.LoginFailed();
            var justLockedOut = await RunTransactionAsync(joinAmbientTransaction, async (transaction, _) =>
            {
                var held = await LoadBoundLockedUserAsync(accountId, snapshot, CancellationToken.None);
                if (held is null)
                    return false;
                var transitioned = await AccountLockout.RecordFailedAccessAsync(userManager, db, held);
                await transaction.CommitAsync(CancellationToken.None);
                return transitioned;
            }, CancellationToken.None);

            if (justLockedOut)
                securityEvents.AccountLockedOut(snapshot.Id);
            return onRefused();
        }

        string? upgradedHash = verifyResult == PasswordVerificationResult.SuccessRehashNeeded
            ? userManager.PasswordHasher.HashPassword(snapshot, password)
            : null;

        return await RunTransactionAsync(joinAmbientTransaction, async (transaction, token) =>
        {
            var held = await LoadBoundLockedUserAsync(accountId, snapshot, token);
            if (held is null)
                return onRefused();

            var context = new LockedVerificationContext(held.HeldUser(db), upgradedHash, userManager);
            var outcome = await onVerified(context, token);
            if (outcome.Commit)
                await transaction.CommitAsync(token);
            return outcome.Value;
        }, ct);
    }

    private async Task<(string? NormalizedEmail, int CredentialEpoch)?> FindPreGateBindingAsync(
        Guid accountId, Guid userId, CancellationToken ct)
    {
        var row = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId && u.AccountId == accountId)
            .Select(u => new { u.NormalizedEmail, u.CredentialEpoch })
            .SingleOrDefaultAsync(ct);
        return row is null ? null : (row.NormalizedEmail, row.CredentialEpoch);
    }

    private Task<ApplicationUser?> FindSnapshotByAccountEmailAsync(
        Guid accountId, string normalizedEmail, CancellationToken ct) =>
        db.Users.AsNoTracking()
            .Where(u => u.AccountId == accountId && u.NormalizedEmail == normalizedEmail)
            .SingleOrDefaultAsync(ct);

    private Task<ApplicationUser?> FindSnapshotByIdAsync(
        Guid accountId, Guid userId, CancellationToken ct) =>
        db.Users.AsNoTracking()
            .Where(u => u.Id == userId && u.AccountId == accountId)
            .SingleOrDefaultAsync(ct);

    private async Task<UserRowLock?> LoadBoundLockedUserAsync(
        Guid accountId, ApplicationUser snapshot, CancellationToken ct)
    {
        var held = await UserRowLock.LoadLockedAsync(db, accountId, snapshot.Id, ct);
        if (held is null)
            return null;
        return await IsBindingIntactAsync(held.HeldUser(db), snapshot) ? held : null;
    }

    private Task<T> RunTransactionAsync<T>(
        bool joinAmbientTransaction,
        Func<IAmbientTransactionScope, CancellationToken, Task<T>> work,
        CancellationToken ct) =>
        joinAmbientTransaction
            ? AmbientTransaction.RunAsync(db.Database, work, ct)
            : AmbientTransaction.RunOwnedAsync(db.Database, work, ct);

    private async Task<bool> IsBindingIntactAsync(ApplicationUser locked, ApplicationUser snapshot) =>
        locked.DisabledAt is null
        && locked.CredentialEpoch == snapshot.CredentialEpoch
        && string.Equals(locked.SecurityStamp, snapshot.SecurityStamp, StringComparison.Ordinal)
        && TwoFactorCredentials.SecondFactorsOf(locked).SequenceEqual(TwoFactorCredentials.SecondFactorsOf(snapshot))
        && !await userManager.IsLockedOutAsync(locked);

    internal sealed class LockedVerificationContext(
        ApplicationUser user,
        string? upgradedHash,
        UserManager<ApplicationUser> userManager)
    {
        private bool _contextWrote;

        internal ApplicationUser User { get; } = user;

        internal LockedVerificationResult<T> ReadOnly<T>(T value) => new(value, _contextWrote);

        internal LockedVerificationResult<T> Written<T>(T value) => new(value, commit: true);

        // Identity's CheckPasswordAsync rotates SecurityStamp on SuccessRehashNeeded
        // (UpdatePasswordHash -> UpdateSecurityStampInternal); UpdateSecurityStampAsync
        // persists PasswordHash + rotated SecurityStamp + ConcurrencyStamp in one
        // UPDATE without re-hashing.
        internal async Task PersistRehashIfNeededAsync()
        {
            if (upgradedHash is null)
                return;

            User.PasswordHash = upgradedHash;
            var updated = await userManager.UpdateSecurityStampAsync(User);
            if (!updated.Succeeded)
                throw new InvalidOperationException(IdentityErrors.Describe(updated));
            _contextWrote = true;
        }

        internal async Task PersistRehashOrResetFailedCountAsync()
        {
            if (upgradedHash is not null)
            {
                User.AccessFailedCount = 0;
                await PersistRehashIfNeededAsync();
                return;
            }

            if (User.AccessFailedCount > 0)
            {
                var reset = await userManager.ResetAccessFailedCountAsync(User);
                if (!reset.Succeeded)
                    throw new InvalidOperationException(IdentityErrors.Describe(reset));
                _contextWrote = true;
            }
        }
    }
}
