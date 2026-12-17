using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Domain.Common;
using Cluckwork.Domain.Modules.Commerce.Contracts;

namespace Cluckwork.Api.Modules.Commerce.Catalog;

internal static class StepperUnitCatalog
{
    public static bool IsDefined(string? value) => ParseName(value) is not null;

    public static async Task<Result<string>> ResolveActiveAsync(
        IEggUnitConversionLookup conversions,
        string? value,
        Error invalidUnit,
        Func<string, Error> noUnitConversion,
        CancellationToken ct)
    {
        if (ParseName(value) is not { } unit)
            return Result.Failure<string>(invalidUnit);

        var canonical = unit.ToString();
        var conversion = await conversions.GetByUnitAsync(unit, ct);
        if (conversion is null || !conversion.Active)
            return Result.Failure<string>(noUnitConversion(canonical));

        return canonical;
    }

    // Round-trip the name because TryParse also accepts numbers and comma-separated lists.
    private static EggUnit? ParseName(string? value) =>
        value is { Length: > 0 }
        && Enum.TryParse<EggUnit>(value, ignoreCase: true, out var unit)
        && Enum.IsDefined(unit)
        && string.Equals(unit.ToString(), value.Trim(), StringComparison.OrdinalIgnoreCase)
            ? unit
            : null;
}
