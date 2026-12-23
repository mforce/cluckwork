using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #1274 decision 11, #1625, #1626: serialized password verification shared by
// login, step-up, and change-password.
//
// Serializes per (accountId, normalizedEmail) via PasswordVerificationGate,
// runs the untracked snapshot read and PBKDF2 (including weak-hash rehash)
// outside any DB transaction so no pooled connection is held across hashing,
// and opens a short UserRowLock (FOR NO KEY UPDATE) transaction only for the
// binding re-check and durable write. Wrong-password charges emit LoginFailed
// before persistence (#349) and commit with CancellationToken.None so a client
// disconnect cannot drop a charge.
internal sealed class PasswordVerificationService(
    PasswordVerificationGate gate,
    IAccountUserDirectory directory,
    ILookupNormalizer normalizer,
    UserManager<ApplicationUser> userManager,
    AppDbContext db,
    AuthSecurityEventLogger securityEvents)
{
    internal static readonly Error Incorrect =
        Error.Validation("Users.CurrentPasswordIncorrect", "Current password is incorrect.");

    internal Task<T> VerifyByEmailAsync<T>(
        Guid accountId,
        string email,
        string password,
        Func<LockedVerificationContext, CancellationToken, Task<T>> onVerified,
        Func<T> onRefused,
        CancellationToken ct)
    {
        var normalizedEmail = normalizer.NormalizeEmail(email) ?? string.Empty;
        return gate.RunForEmailAsync(
            accountId,
            normalizedEmail,
            token => VerifyInsideStripeAsync(
                accountId,
                c => directory.FindSnapshotByAccountEmailAsync(accountId, normalizedEmail, c),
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
        Func<LockedVerificationContext, CancellationToken, Task<T>> onVerified,
        Func<T> onRefused,
        CancellationToken ct)
    {
        var normalizedEmail = await directory.FindNormalizedEmailByIdAsync(accountId, userId, ct);
        Task<T> Work(CancellationToken token) => VerifyInsideStripeAsync(
            accountId,
            c => directory.FindSnapshotByIdAsync(accountId, userId, c),
            password,
            joinAmbientTransaction,
            onVerified,
            onRefused,
            token);

        return normalizedEmail is not null
            ? await gate.RunForEmailAsync(accountId, normalizedEmail, Work, ct)
            : await gate.RunForUserIdAsync(accountId, userId, Work, ct);
    }

    private async Task<T> VerifyInsideStripeAsync<T>(
        Guid accountId,
        Func<CancellationToken, Task<ApplicationUser?>> loadSnapshot,
        string password,
        bool joinAmbientTransaction,
        Func<LockedVerificationContext, CancellationToken, Task<T>> onVerified,
        Func<T> onRefused,
        CancellationToken ct)
    {
        var snapshot = await loadSnapshot(ct);
        if (snapshot is null
            || snapshot.DisabledAt is not null
            || snapshot.CredentialEpoch < 1
            || await userManager.IsLockedOutAsync(snapshot))
        {
            // Pay PBKDF2 outside any DB transaction so missing, disabled,
            // epoch < 1, and already-locked accounts are indistinguishable by
            // timing without holding a pooled connection.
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
                var held = await UserRowLock.LoadLockedAsync(db, accountId, snapshot.Id, CancellationToken.None);
                if (held is null)
                    return false;
                var locked = held.HeldUser(db);
                if (!await IsBindingIntactAsync(locked, snapshot))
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
            var held = await UserRowLock.LoadLockedAsync(db, accountId, snapshot.Id, token);
            if (held is null)
                return onRefused();
            var locked = held.HeldUser(db);
            if (!await IsBindingIntactAsync(locked, snapshot))
                return onRefused();

            var context = new LockedVerificationContext(locked, upgradedHash, userManager);
            var result = await onVerified(context, token);
            if (context.Dirty)
                await transaction.CommitAsync(token);
            return result;
        }, ct);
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
        && locked.CredentialEpoch >= 1
        && locked.CredentialEpoch == snapshot.CredentialEpoch
        && string.Equals(locked.SecurityStamp, snapshot.SecurityStamp, StringComparison.Ordinal)
        && TwoFactorCredentials.SecondFactorsOf(locked).SequenceEqual(TwoFactorCredentials.SecondFactorsOf(snapshot))
        && !await userManager.IsLockedOutAsync(locked);

    internal sealed class LockedVerificationContext(
        ApplicationUser user,
        string? upgradedHash,
        UserManager<ApplicationUser> userManager)
    {
        internal ApplicationUser User { get; } = user;
        internal bool Dirty { get; private set; }

        internal void MarkDirty() => Dirty = true;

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
            Dirty = true;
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
                Dirty = true;
            }
        }
    }
}
