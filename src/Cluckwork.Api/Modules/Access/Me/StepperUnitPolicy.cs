using Cluckwork.Api.Modules.Commerce.Catalog;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Domain.Common;

namespace Cluckwork.Api.Modules.Access.Me;

public sealed class StepperUnitPolicy(IEggUnitConversionLookup conversions) : IStepperUnitPolicy
{
    public bool IsDefined(string value) => StepperUnitCatalog.IsDefined(value);

    public Task<Result<string>> ResolveActiveAsync(string value, CancellationToken ct) =>
        StepperUnitCatalog.ResolveActiveAsync(
            conversions,
            value,
            SetStepperUnitCommand.InvalidUnit,
            SetStepperUnitCommand.NoUnitConversion,
            ct);
}
