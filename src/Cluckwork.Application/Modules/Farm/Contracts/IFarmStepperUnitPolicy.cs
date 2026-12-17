namespace Cluckwork.Application.Modules.Farm.Contracts;

public interface IFarmStepperUnitPolicy
{
    bool IsDefined(string? value);

    // Returns the canonical name only if the current farm has an active conversion.
    Task<Result<string>> ResolveActiveAsync(string? value, CancellationToken ct);
}
