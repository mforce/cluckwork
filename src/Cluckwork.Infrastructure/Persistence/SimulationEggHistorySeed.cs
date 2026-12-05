using Cluckwork.Application.Modules.EggOperations.Contracts;
using Cluckwork.Domain.Modules.Farm.Contracts;
using static Cluckwork.Infrastructure.Persistence.SimulationDataSeeder;

namespace Cluckwork.Infrastructure.Persistence;

public sealed class SimulationEggHistorySeed(
    IEggGradesContract eggGrades,
    IDailyEntriesContract entries,
    IEggOperationsFixture eggsFixture,
    AppDbContext db)
{
    // #500 — how often a MANAGER, rather than the worker who recorded the day,
    // submits the entry. Real farms have both shapes and #494's History line
    // renders them differently ("created and last changed by X" against
    // "created by X, last changed by Y"), so a fixture producing only one of
    // them leaves the other unexercised by every screen and every E2E spec.
    //
    // The ratio is a guess at a farm's approval rate, not a contract: no test
    // asserts 1-in-3 specifically, only that BOTH shapes occur.
    private const int SubmittedByManagerEvery = 3;

    // One entry per flock per day across Simulation:HistoryDays (or
    // MinSentinelAgeDays, whichever is longer — the lock-sweep proof needs
    // the sentinel regardless of how short HistoryDays is configured for a
    // test). Every date is at least 1 day older than the "today" anchor:
    // RecordDailyEntry/CreateFlock validate against the farm's OWN today
    // (IFarmClock, #35), which can already read one calendar day behind this
    // UTC anchor for a timezone west of UTC depending on time-of-day skew —
    // an entry dated exactly "today" could spuriously fail the future-date
    // rule. Starting at day 1 keeps every seeded date safely <= the farm's
    // today no matter when seeding happens to run.
    internal async Task SeedAsync(
        Guid accountId, DateOnly today, IReadOnlyList<Guid> flockIds, IReadOnlyList<int> initialCounts,
        int historyDays, Action<Guid, int> actAsWorker, Action<int> actAsManager,
        CancellationToken ct)
    {
        // No ActAs here: SeedFlockHistoryAsync picks a worker per (flock, day)
        // via WorkerFor. LoadSaleableGradesAsync below is a read and audits
        // nothing.
        var grades = await LoadSaleableGradesAsync(ct);

        for (var i = 0; i < flockIds.Count; i++)
            await SeedFlockHistoryAsync(
                accountId, flockIds[i], initialCounts[i], carriesExplicitAdjustments: i == 0,
                today, historyDays, grades, actAsWorker, actAsManager, ct);
    }

    // #943 — the birds a flock holds at the START of the day `d` days before
    // today, mirroring the two removal schedules this seeder writes: one
    // automatic mortality on every submitted day whose offset is a multiple
    // of five (`SeedFlockHistoryAsync`), and, on the first house only, the
    // 51 explicit +1 adjustments of `SeedExplicitBirdMovementsAsync` on the
    // offsets 1..63 not divisible by five. Same start-of-day convention as
    // the production report: only movements dated strictly before the day
    // count. Computed rather than read back because the history loop walks
    // newest-first, so the older days' mortality rows do not exist yet when
    // a newer day's eggs are decided.
    private static int LiveBirdsOnDay(int initialCount, int d, int historyDays, bool carriesExplicitAdjustments)
    {
        var removed = 0;
        for (var earlier = d + 1; earlier <= historyDays; earlier++)
            if (earlier > DraftWindowDays && earlier % 5 == 0) removed++;
        if (carriesExplicitAdjustments)
            for (var earlier = d + 1; earlier <= ExplicitBirdMovementLastOffset; earlier++)
                if (earlier % 5 != 0) removed++;
        return initialCount - removed;
    }

    // Live birds at an 86–94% hen-day rate that varies day to day. A hen lays
    // at most one egg a day; the former constant baseline (380 eggs from 350
    // birds) rated every day of the Dashboard and Reports over 100% (#943).
    // Deterministic variation — no Random, reproducible seeds.
    private static int EggsOnDay(int liveBirds, int d) => liveBirds * (86 + (d * 7) % 9) / 100;

    // Shared by production history (above) and the sales catalog (#243 Task
    // 3b) — both need the same saleable-grade lookup, keyed by name.
    internal async Task<IReadOnlyDictionary<string, Guid>> LoadSaleableGradesAsync(CancellationToken ct)
    {
        var grades = (await eggGrades.ListActiveGradesAsync(SeedDefaults.FarmId, ct))
            .Where(g => g.IsSaleable)
            .ToDictionary(g => g.Name, g => g.Id);
        if (grades.Count == 0)
            throw new InvalidOperationException("Simulation seed needs the default egg grades.");
        return grades;
    }

    private async Task SeedFlockHistoryAsync(
        Guid accountId, Guid flockId, int initialCount, bool carriesExplicitAdjustments,
        DateOnly today, int historyDays, IReadOnlyDictionary<string, Guid> grades,
        Action<Guid, int> actAsWorker, Action<int> actAsManager, CancellationToken ct)
    {
        for (var d = 1; d <= historyDays; d++)
        {
            var date = today.AddDays(-d);

            // Idempotent re-run: RecordDailyEntryHandler itself only accepts
            // edits to Draft entries, so a plain re-call would throw once the
            // sentinel is Submitted/Locked — skip on existence instead
            // (mirrors EnsureUserAsync/EnsureFlockAsync in the Cast and Flocks partials).
            if (await eggsFixture.DefaultHouseEntryExistsAsync(accountId, flockId, date, ct))
                continue;

            var total = EggsOnDay(LiveBirdsOnDay(initialCount, d, historyDays, carriesExplicitAdjustments), d);
            var cracked = 4 + d % 3;
            var dirty = 2 + d % 2;
            const int discarded = 1;
            var mortality = d % 5 == 0 ? 1 : 0;
            var sellable = total - cracked - dirty - discarded;
            var large = sellable * 55 / 100;
            var medium = sellable * 30 / 100;
            var small = sellable - large - medium;

            // #500 — a worker records the day's eggs. Placed AFTER the
            // natural-key skip above so a converged re-run neither picks nor
            // resolves anyone.
            actAsWorker(flockId, d);

            var recorded = await entries.RecordDailyEntryAsync(new RecordDailyEntryCommand(
                SeedDefaults.FarmId, SeedDefaults.HouseId, flockId, date,
                total, cracked, dirty, discarded, mortality,
                [
                    new GradeQuantityDto(grades["Large"], large),
                    new GradeQuantityDto(grades["Medium"], medium),
                    new GradeQuantityDto(grades["Small"], small),
                ]), accountId, ct);
            Require(recorded, $"record daily entry for flock {flockId} on {date:yyyy-MM-dd}");
            var entryId = recorded.Value;

            // The most recent DraftWindowDays days stay Draft; everything
            // older (including the day-9 sentinel) is submitted.
            if (d > DraftWindowDays)
            {
                // #500 — both provenance shapes. Every SubmittedByManagerEvery-th
                // day a manager signs the entry off, so its History line reads
                // "created by X, last changed by Y"; otherwise the recording
                // worker stays resolved and submits their own, which reads
                // "created and last changed by the same person".
                if (d % SubmittedByManagerEvery == 0)
                    actAsManager(d);

                var submitted = await entries.SubmitDailyEntryAsync(entryId, accountId, ct);
                Require(submitted, $"submit daily entry {entryId} for flock {flockId} on {date:yyyy-MM-dd}");
            }

            // Every handler has saved; later days reload by id, so release the
            // day's entities instead of rescanning the whole history (#1045).
            db.ChangeTracker.Clear();
        }
    }
}
