using Cluckwork.Application.Modules.Access.Contracts;

namespace Cluckwork.Application.Modules.Access.Users.SetStepperUnit;

public sealed class SetStepperUnitHandler(IUserProfileService identity, IStepperUnitPolicy policy)
{
    public async Task<Result> HandleAsync(
        SetStepperUnitCommand command, Guid accountId, Guid userId, CancellationToken ct = default)
    {
        if (command.Unit is null)
            return await identity.SetStepperUnitAsync(accountId, userId, null, ct);

        var unit = await policy.ResolveActiveAsync(command.Unit, ct);
        if (unit.IsFailure) return Result.Failure(unit.Error);

        return await identity.SetStepperUnitAsync(accountId, userId, unit.Value, ct);
    }
}
