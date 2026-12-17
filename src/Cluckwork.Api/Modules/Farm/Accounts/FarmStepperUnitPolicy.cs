using Cluckwork.Api.Modules.Commerce.Catalog;
using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Application.Modules.Farm.Contracts;
using Cluckwork.Domain.Common;

namespace Cluckwork.Api.Modules.Farm.Accounts;

public sealed class FarmStepperUnitPolicy(IEggUnitConversionLookup conversions) : IFarmStepperUnitPolicy
{
    public bool IsDefined(string? value) => StepperUnitCatalog.IsDefined(value);

    public Task<Result<string>> ResolveActiveAsync(string? value, CancellationToken ct) =>
        StepperUnitCatalog.ResolveActiveAsync(
            conversions,
            value,
            UpdateFarmSettingsCommand.InvalidStepperUnit,
            UpdateFarmSettingsCommand.NoUnitConversion,
            ct);
}
