using Cluckwork.Application.Modules.EggOperations.Contracts;
using Cluckwork.Domain.Modules.Farm.Contracts;
using static Cluckwork.Infrastructure.Persistence.DemoDataSeeder;

namespace Cluckwork.Infrastructure.Persistence;

public sealed class DemoEggHistorySeed(IEggGradesContract eggGrades, IDailyEntriesContract entries, AppDbContext db)
{
    internal async Task<Dictionary<string, Guid>> LoadSaleableGradesAsync(CancellationToken ct) =>
        (await eggGrades.ListActiveGradesAsync(SeedDefaults.FarmId, ct))
            .Where(g => g.IsSaleable)
            .ToDictionary(g => g.Name, g => g.Id);

    // #943 — birds at the start of the day `d` days before today: the
    // placement less the one mortality the loop below submits on every past
    // day whose offset is a multiple of three. House 1 recorded 430–452 eggs
    // a day from the 420 birds left after eight months, which rated the
    // README farm's Reports page over 100%.
    private static int LiveBirdsOnDay(int initialCount, int d, int days)
    {
        var removed = 0;
        for (var earlier = d + 1; earlier <= days; earlier++)
            if (earlier % 3 == 0) removed++;
        return initialCount - removed;
    }

    // Live birds at an 86–94% hen-day rate that varies day to day — a hen lays
    // at most one egg a day. Deterministic: no Random, reproducible demos.
    private static int EggsOnDay(int liveBirds, int d) => liveBirds * (86 + (d * 7) % 9) / 100;

    internal async Task SeedAsync(Guid accountId, DateOnly today, Guid house1, Guid house2,
        IReadOnlyDictionary<string, Guid> grades, CancellationToken ct)
    {
        // --- Submitted entries per active flock, deterministic variation (no
        // Random: reproducible demos). Both active houses carry ~8 months of history so
        // every per-grade lot list OUT-PAGES the stock drill-down's 50-lot
        // page (#465 — the load-more pager and date filter are exercisable
        // straight from a demo farm). Today stays unrecorded for House 2 so the
        // dashboard shows the "no entry" flag.
        foreach (var (flockId, initialCount, days) in new[] { (house1, House1Birds, 240), (house2, House2Birds, 240) })
        {
            for (var d = days; d >= 0; d--)
            {
                if (d == 0 && flockId == house2) continue;
                var date = today.AddDays(-d);
                var total = EggsOnDay(LiveBirdsOnDay(initialCount, d, days), d);
                var cracked = 4 + d % 3;
                var dirty = 2 + d % 2;
                var mortality = d % 3 == 0 ? 1 : 0;
                var sellable = total - cracked - dirty - 1;
                var large = sellable * 55 / 100;
                var medium = sellable * 30 / 100;
                var small = sellable - large - medium;

                var entry = Require(await entries.RecordDailyEntryAsync(new RecordDailyEntryCommand(
                    SeedDefaults.FarmId, SeedDefaults.HouseId, flockId, date,
                    total, cracked, dirty, DiscardedEggs: 1, mortality,
                    [
                        new GradeQuantityDto(grades["Large"], large),
                        new GradeQuantityDto(grades["Medium"], medium),
                        new GradeQuantityDto(grades["Small"], small),
                    ]), accountId, ct));

                // Leave today's House 1 entry as a Draft so both entry states
                // are visible; everything older is submitted (lots + movements).
                if (d > 0)
                    Check(await entries.SubmitDailyEntryAsync(entry, accountId, ct));

                // Every handler has saved by here and the next day re-loads by
                // id, so release the day's entities: SaveChanges and the tenant
                // interceptor each rescan the whole tracker, which otherwise
                // grows to ~8k entities and dominates the seed (#1007).
                db.ChangeTracker.Clear();
            }
        }
    }
}
