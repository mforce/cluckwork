using Cluckwork.Application.Modules.EggOperations.Contracts;
using Cluckwork.Application.Modules.EggOperations.EggGrades.CreateEggGrade;
using Cluckwork.Application.Modules.EggOperations.EggGrades.SetEggGradeActive;
using Cluckwork.Application.Modules.EggOperations.EggGrades.UpdateEggGrade;

namespace Cluckwork.Application.Modules.EggOperations.EggGrades;

public sealed class EggGradesContract(
    IEggGradeRepository grades,
    CreateEggGradeHandler createGrade,
    UpdateEggGradeHandler updateGrade,
    SetEggGradeActiveHandler setGradeActive) : IEggGradesContract
{
    public async Task<IReadOnlyList<EggGradeDetails>> ListActiveGradesAsync(Guid? farmId, CancellationToken ct) =>
        (await grades.ListActiveAsync(farmId, ct)).Select(EggGradeLookup.ToDetails).ToList();

    public async Task<IReadOnlyList<EggGradeDetails>> ListAllGradesAsync(CancellationToken ct) =>
        (await grades.ListAllAsync(ct)).Select(EggGradeLookup.ToDetails).ToList();

    public async Task<EggGradeDetails?> GetGradeAsync(Guid id, CancellationToken ct) =>
        await grades.GetByIdAsync(id, ct) is { } grade ? EggGradeLookup.ToDetails(grade) : null;

    public Task<Result<Guid>> CreateGradeAsync(CreateEggGradeCommand command, Guid accountId, CancellationToken ct) =>
        createGrade.HandleAsync(command, accountId, ct);

    public Task<Result> UpdateGradeAsync(UpdateEggGradeCommand command, CancellationToken ct) =>
        updateGrade.HandleAsync(command, ct);

    public Task<Result> SetGradeActiveAsync(Guid id, bool active, CancellationToken ct) =>
        setGradeActive.HandleAsync(id, active, ct);
}
