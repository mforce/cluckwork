namespace Cluckwork.Application.Modules.Access.Contracts;

public interface IStepperUnitPolicy
{
    bool IsDefined(string value);

    // Returns the canonical name only if the current farm has an active conversion.
    Task<Result<string>> ResolveActiveAsync(string value, CancellationToken ct);
}
