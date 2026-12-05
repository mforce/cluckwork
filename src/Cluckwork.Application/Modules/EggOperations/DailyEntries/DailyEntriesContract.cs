using Cluckwork.Application.Modules.EggOperations.Contracts;
using Cluckwork.Application.Modules.EggOperations.DailyEntries.AdjustDailyEntry;
using Cluckwork.Application.Modules.EggOperations.DailyEntries.LockDueDailyEntries;
using Cluckwork.Application.Modules.EggOperations.DailyEntries.RecordDailyEntry;
using Cluckwork.Application.Modules.EggOperations.DailyEntries.SubmitDailyEntry;
using Cluckwork.Application.Modules.EggOperations.DailyEntries.VoidDailyEntry;
using Cluckwork.Domain.Modules.EggOperations.Eggs;

namespace Cluckwork.Application.Modules.EggOperations.DailyEntries;

public sealed class DailyEntriesContract(
    IDailyEntryRepository entries,
    RecordDailyEntryHandler recordEntry,
    SubmitDailyEntryHandler submitEntry,
    AdjustDailyEntryHandler adjustEntry,
    VoidDailyEntryHandler voidEntry,
    LockDueDailyEntriesHandler lockDueEntries) : IDailyEntriesContract
{
    public Task<Result<Guid>> RecordDailyEntryAsync(RecordDailyEntryCommand command, Guid accountId, CancellationToken ct) =>
        recordEntry.HandleAsync(command, accountId, ct);

    public Task<Result<SubmitDailyEntryResponse>> SubmitDailyEntryAsync(Guid id, Guid accountId, CancellationToken ct) =>
        submitEntry.HandleAsync(id, accountId, ct);

    public Task<Result<AdjustDailyEntryResponse>> AdjustDailyEntryAsync(
        AdjustDailyEntryCommand command, Guid accountId, CancellationToken ct) =>
        adjustEntry.HandleAsync(command, accountId, ct);

    public Task<Result<VoidDailyEntryResponse>> VoidDailyEntryAsync(
        VoidDailyEntryCommand command, Guid accountId, CancellationToken ct) =>
        voidEntry.HandleAsync(command, accountId, ct);

    public async Task<DailyEntryDetails?> GetDailyEntryAsync(Guid id, CancellationToken ct) =>
        await entries.GetReadOnlyAsync(id, ct) is { } entry ? ToDetails(entry) : null;

    public async Task<IReadOnlyList<DailyEntryDetails>> ListDailyEntriesAsync(
        Guid? flockId, DateOnly? from, DateOnly? to, int limit, int offset, CancellationToken ct) =>
        (await entries.ListAsync(flockId, from, to, limit, offset, ct)).Select(ToDetails).ToList();

    public Task<DailyEntryLockPass> LockSubmittedEntriesAsync(DateOnly before, int batchSize, CancellationToken ct) =>
        lockDueEntries.HandleAsync(before, batchSize, ct);

    private static DailyEntryDetails ToDetails(DailyEntry e) =>
        new(e.Id, e.FarmId, e.HouseId, e.FlockId, e.Date, e.Status,
            e.TotalEggs, e.CrackedEggs, e.DirtyEggs, e.DiscardedEggs, e.MortalityCount,
            e.CrackedGradeId, e.DirtyGradeId,
            e.Grades.Select(g => new GradeQuantityDto(g.EggGradeId, g.Quantity)).ToList(),
            e.Version, e.AdjustReason, e.VoidReason, e.LockedAtUtc, e.AdjustedFromJson);
}
