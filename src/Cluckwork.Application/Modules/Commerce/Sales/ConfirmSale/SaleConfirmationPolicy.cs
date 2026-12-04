using System.Globalization;
using Cluckwork.Domain.Modules.Commerce.Contracts;
using Cluckwork.Domain.Modules.Commerce.Sales;
using Cluckwork.Domain.Modules.Farm.Contracts;

namespace Cluckwork.Application.Modules.Commerce.Sales.ConfirmSale;

public static class SaleConfirmationPolicy
{
    public static Result<DiscountReasonCode?> ParseDiscountReason(string? raw) =>
        DiscountReason.TryParseCode(raw, out var code)
            ? Result.Success(code)
            : Result.Failure<DiscountReasonCode?>(Error.Validation(
                "SalesOrder.DiscountReasonUnknown", $"'{raw}' is not a known discount reason."));

    public static bool AllowedToConfirm(EffectiveAccountRole role) =>
        role is EffectiveAccountRole.Owner or EffectiveAccountRole.Manager
            or EffectiveAccountRole.Sales or EffectiveAccountRole.Worker;

    // The seller may confirm sales (403 would deny that role), but this discount requires approval (422).
    public static Error CeilingRefusal(CeilingBreach breach, DiscountCeiling ceiling, string gradeName) =>
        breach.Status == LineCeilingStatus.Unmeasurable
            ? Error.Domain(
                "SalesOrder.DiscountNotMeasurable",
                $"The '{gradeName}' line has a discount that cannot be measured against this "
                    + "farm's maximum. An owner or manager must confirm this order.")
            : Error.Domain(
                "SalesOrder.DiscountCeilingExceeded",
                $"The '{gradeName}' line is "
                    + $"{breach.DiscountPercent!.Value.ToString("0.0", CultureInfo.InvariantCulture)}% "
                    + "below its list price, above this farm's maximum of "
                    + $"{ceiling.Percent.ToString("0.##", CultureInfo.InvariantCulture)}%. "
                    + "An owner or manager can confirm this order.");
}
