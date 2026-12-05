using Cluckwork.Domain.Modules.EggOperations.Contracts;
using Cluckwork.Domain.Modules.EggOperations.Eggs;

namespace Cluckwork.Application.Modules.EggOperations.Contracts;

public interface IEggGradesContract
{
    const string EggGradeAuditEntityType = nameof(EggGrade);

    Task<IReadOnlyList<EggGradeDetails>> ListActiveGradesAsync(Guid? farmId, CancellationToken ct);

    Task<IReadOnlyList<EggGradeDetails>> ListAllGradesAsync(CancellationToken ct);

    Task<EggGradeDetails?> GetGradeAsync(Guid id, CancellationToken ct);

    Task<Result<Guid>> CreateGradeAsync(CreateEggGradeCommand command, Guid accountId, CancellationToken ct);

    Task<Result> UpdateGradeAsync(UpdateEggGradeCommand command, CancellationToken ct);

    Task<Result> SetGradeActiveAsync(Guid id, bool active, CancellationToken ct);
}

public sealed record EggGradeDetails(
    Guid Id, Guid FarmId, string Name, EggGradeType GradeType, int SortOrder, bool IsSaleable,
    DailyEntryKind DailyEntryKind, bool Active, int? LowStockFloor);
