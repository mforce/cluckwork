using Cluckwork.Application.Modules.EggOperations.Contracts;
using Cluckwork.Application.Modules.EggOperations.Eggs;
using Cluckwork.Application.Modules.EggOperations.EggLots.RecordEggLotMovement;
using Cluckwork.Domain.Modules.EggOperations.Eggs;

namespace Cluckwork.Application.Modules.EggOperations.EggLots;

public sealed class EggStockContract(
    IEggLotRepository lots,
    IEggInventoryMovementRepository movements,
    RecordEggLotMovementHandler recordLotMovement) : IEggStockContract
{
    public Task<IReadOnlyList<StockByGrade>> GetStockByGradeAsync(DateOnly asOfDate, CancellationToken ct) =>
        lots.GetStockByGradeAsync(asOfDate, ct);

    public async Task<IReadOnlyList<EggLotDetails>> ListLotsAsync(
        Guid? eggGradeId, DateOnly? from, DateOnly? to, int limit, int offset, CancellationToken ct) =>
        (await lots.ListAsync(eggGradeId, from, to, limit, offset, ct)).Select(l => new EggLotDetails(
            l.Id, l.EggGradeId, l.ProductionDate, l.QuantityProduced,
            l.QuantityAvailable, l.RestrictedUntil, l.DailyEntryId)).ToList();

    public async Task<IReadOnlyList<EggLotMovementDetails>?> ListLotMovementsAsync(Guid lotId, CancellationToken ct) =>
        await lots.GetByIdAsync(lotId, ct) is null ? null : ToDetails(await movements.ListByLotAsync(lotId, ct));

    public async Task<IReadOnlyList<EggLotMovementDetails>?> ListLotMovementsAsync(
        Guid lotId, int limit, int offset, CancellationToken ct) =>
        await lots.GetByIdAsync(lotId, ct) is null ? null : ToDetails(await movements.ListByLotAsync(lotId, limit, offset, ct));

    private static List<EggLotMovementDetails> ToDetails(IReadOnlyList<EggInventoryMovement> ledger) =>
        [.. ledger.Select(m => new EggLotMovementDetails(
            m.Id, m.MovementType, m.QuantityDelta, m.ReferenceType, m.ReferenceId, m.Reason, m.CreatedAtUtc))];

    public Task<Result<RecordEggLotMovementResult>> RecordLotMovementAsync(
        RecordEggLotMovementCommand command, Guid accountId, CancellationToken ct) =>
        recordLotMovement.HandleAsync(command, accountId, ct);
}
