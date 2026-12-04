using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

internal sealed class OwnerGraceStart(AppDbContext db) : IOwnerGraceStart
{
    // #1281 (#1274 decision 18) — an Owner's grace start, set once. One guarded
    // statement, as SetLanguageAsync writes the row, so it takes only its row
    // lock and never joins a transaction. Rotating ConcurrencyStamp makes a
    // stale full-entity save fail its concurrency check instead of clearing the
    // value (G3.19).
    public async Task StartAsync(Guid accountId, Guid userId, DateTimeOffset now, CancellationToken ct) =>
        await db.Users
            .Where(u => u.Id == userId && u.AccountId == accountId && u.SecondFactorRequiredSince == null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(u => u.SecondFactorRequiredSince, now)
                .SetProperty(u => u.ConcurrencyStamp, Guid.NewGuid().ToString()), ct);
}
