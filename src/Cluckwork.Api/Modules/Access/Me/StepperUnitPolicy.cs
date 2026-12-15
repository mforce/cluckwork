using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Domain.Common;
using Cluckwork.Domain.Modules.Commerce.Contracts;

namespace Cluckwork.Api.Modules.Access.Me;

public sealed class StepperUnitPolicy(IEggUnitConversionLookup conversions) : IStepperUnitPolicy
{
    public bool IsDefined(string value) => ParseName(value) is not null;

    public async Task<Result<string>> ResolveActiveAsync(string value, CancellationToken ct)
    {
        if (ParseName(value) is not { } unit)
            return Result.Failure<string>(SetStepperUnitCommand.InvalidUnit);

        var conversion = await conversions.GetByUnitAsync(unit, ct);
        if (conversion is null || !conversion.Active)
            return Result.Failure<string>(Error.Validation(
                "Me.StepperUnit.NoUnitConversion",
                $"No active eggs-per-unit definition for '{unit}' — set one on the Products screen."));

        return unit.ToString();
    }

    // Round-trip the name because TryParse also accepts numbers and comma-separated lists.
    private static EggUnit? ParseName(string value) =>
        Enum.TryParse<EggUnit>(value, ignoreCase: true, out var unit)
        && Enum.IsDefined(unit)
        && string.Equals(unit.ToString(), value.Trim(), StringComparison.OrdinalIgnoreCase)
            ? unit
            : null;
}
