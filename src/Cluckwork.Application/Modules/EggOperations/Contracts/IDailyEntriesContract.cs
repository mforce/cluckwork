using Cluckwork.Domain.Modules.EggOperations.Contracts;
using Cluckwork.Domain.Modules.EggOperations.Eggs;

namespace Cluckwork.Application.Modules.EggOperations.Contracts;

public interface IDailyEntriesContract
{
    const string DailyEntryAuditEntityType = nameof(DailyEntry);

    Task<Result<Guid>> RecordDailyEntryAsync(RecordDailyEntryCommand command, Guid accountId, CancellationToken ct);

    Task<Result<SubmitDailyEntryResponse>> SubmitDailyEntryAsync(Guid id, Guid accountId, CancellationToken ct);

    Task<Result<AdjustDailyEntryResponse>> AdjustDailyEntryAsync(
        AdjustDailyEntryCommand command, Guid accountId, CancellationToken ct);

    Task<Result<VoidDailyEntryResponse>> VoidDailyEntryAsync(
        VoidDailyEntryCommand command, Guid accountId, CancellationToken ct);

    Task<DailyEntryDetails?> GetDailyEntryAsync(Guid id, CancellationToken ct);

    Task<IReadOnlyList<DailyEntryDetails>> ListDailyEntriesAsync(
        Guid? flockId, DateOnly? from, DateOnly? to, int limit, int offset, CancellationToken ct);

    // Locks up to batchSize Submitted entries dated before the cutoff, then saves.
    // For the leader-gated DailyEntryLockSweep only: it runs no flock-scope
    // guard, needs no actor and writes no audit row.
    Task<DailyEntryLockPass> LockSubmittedEntriesAsync(DateOnly before, int batchSize, CancellationToken ct);
}

public sealed record DailyEntryDetails(
    Guid Id, Guid FarmId, Guid HouseId, Guid FlockId, DateOnly Date, DailyEntryStatus Status,
    int TotalEggs, int CrackedEggs, int DirtyEggs, int DiscardedEggs, int MortalityCount,
    Guid? CrackedGradeId, Guid? DirtyGradeId, IReadOnlyList<GradeQuantityDto> Grades,
    int Version, string? AdjustReason, string? VoidReason, DateTimeOffset? LockedAtUtc,
    string? AdjustedFromJson);
