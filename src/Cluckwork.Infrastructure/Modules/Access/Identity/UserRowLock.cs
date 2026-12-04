using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #1274 "Locks": the user-row lock every two-factor and passkey write takes
// first. It loads no entity, and AccountId is in the predicate, so it can lock
// only that farm's row. It holds until the caller's transaction ends.
public sealed class UserRowLock
{
    private readonly Guid transactionId;
    internal ApplicationUser User { get; }

    private UserRowLock(ApplicationUser user, Guid transactionId) => (User, this.transactionId) = (user, transactionId);

    internal ApplicationUser HeldUser(AppDbContext db, Guid accountId, Guid userId) =>
        db.Database.CurrentTransaction?.TransactionId == transactionId && User.Id == userId && User.AccountId == accountId
            ? User
            : throw new InvalidOperationException("The user lock belongs to a different transaction or user.");

    private static Task TakeAsync(AppDbContext db, Guid accountId, Guid userId, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync(
            $"""SELECT 1 FROM "AspNetUsers" WHERE "Id" = {userId} AND "AccountId" = {accountId} FOR NO KEY UPDATE""", ct);

    // The lock, then the user as it stands under it, so every check and update
    // is exact under concurrency. A tracked query returns the identity-map
    // instance with the values it read before the lock, hence the reload; the
    // reload would discard a caller's unsaved change, hence the throw.
    internal static async Task<ApplicationUser?> LoadLockedAsync(
        AppDbContext db, Guid accountId, Guid userId, CancellationToken ct) =>
        (await AcquireAsync(db, accountId, userId, ct))?.User;

    internal static async Task<UserRowLock?> AcquireAsync(
        AppDbContext db, Guid accountId, Guid userId, CancellationToken ct, int? expectedEpoch = null)
    {
        var tracked = db.ChangeTracker.Entries<ApplicationUser>().SingleOrDefault(e => e.Entity.Id == userId);
        if (tracked is not null && tracked.State != EntityState.Unchanged)
            throw new InvalidOperationException("Save the user's tracked changes before a credential write; the lock reloads the row.");
        var transaction = db.Database.CurrentTransaction
            ?? throw new InvalidOperationException("Credential writes run inside the caller's transaction, which holds the lock.");

        await TakeAsync(db, accountId, userId, ct);
        var user = await db.Users.SingleOrDefaultAsync(u => u.Id == userId && u.AccountId == accountId, ct);
        if (user is null) return null;
        if (tracked is not null)
            await tracked.ReloadAsync(ct);
        return expectedEpoch is null || user.CredentialEpoch == expectedEpoch
            ? new UserRowLock(user, transaction.TransactionId)
            : null;
    }
}
