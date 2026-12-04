using Cluckwork.Domain.Modules.EggOperations.Contracts;

namespace Cluckwork.Application.Modules.EggOperations.Contracts;

public interface IEggStockContract
{
    Task<IReadOnlyList<StockByGrade>> GetStockByGradeAsync(DateOnly asOfDate, CancellationToken ct);

    Task<IReadOnlyList<EggLotDetails>> ListLotsAsync(
        Guid? eggGradeId, DateOnly? from, DateOnly? to, int limit, int offset, CancellationToken ct);

    // Null when the lot does not exist or belongs to another farm.
    Task<IReadOnlyList<EggLotMovementDetails>?> ListLotMovementsAsync(Guid lotId, CancellationToken ct);

    // One page of the same ledger, paged in the query (#807).
    Task<IReadOnlyList<EggLotMovementDetails>?> ListLotMovementsAsync(
        Guid lotId, int limit, int offset, CancellationToken ct);

    Task<Result<RecordEggLotMovementResult>> RecordLotMovementAsync(
        RecordEggLotMovementCommand command, Guid accountId, CancellationToken ct);
}

public sealed record EggLotDetails(
    Guid Id, Guid EggGradeId, DateOnly ProductionDate, int QuantityProduced, int QuantityAvailable,
    DateOnly? RestrictedUntil, Guid? DailyEntryId);

public sealed record EggLotMovementDetails(
    Guid Id, EggMovementType MovementType, int QuantityDelta, string ReferenceType, Guid ReferenceId,
    string? Reason, DateTimeOffset CreatedAtUtc);
