using Cluckwork.Application.Modules.Commerce.Sales.ConfirmSale;
using Cluckwork.Domain.Modules.Commerce.Contracts;
using Cluckwork.Domain.Modules.Commerce.Sales;
using Cluckwork.Domain.Modules.Farm.Contracts;

namespace Cluckwork.Application.Tests.Sales;

public sealed class SaleConfirmationPolicyTests
{
    [Theory]
    [InlineData(null, null)]
    [InlineData("Volume", DiscountReasonCode.Volume)]
    public void ParsesOptionalReason(string? raw, DiscountReasonCode? expected) =>
        Assert.Equal(expected, SaleConfirmationPolicy.ParseDiscountReason(raw).Value);

    [Fact]
    public void UnknownReasonReturnsValidationFailure()
    {
        var reason = SaleConfirmationPolicy.ParseDiscountReason("unknown");
        Assert.True(reason.IsFailure);
        Assert.Equal("SalesOrder.DiscountReasonUnknown", reason.Error.Code);
    }

    [Theory]
    [InlineData(EffectiveAccountRole.Owner, true)]
    [InlineData(EffectiveAccountRole.Manager, true)]
    [InlineData(EffectiveAccountRole.Sales, true)]
    [InlineData(EffectiveAccountRole.Worker, true)]
    [InlineData(EffectiveAccountRole.ReadOnly, false)]
    [InlineData(EffectiveAccountRole.Denied, false)]
    public void ChecksFreshRole(EffectiveAccountRole role, bool expected) =>
        Assert.Equal(expected, SaleConfirmationPolicy.AllowedToConfirm(role));

    [Fact]
    public void UnmeasurableDiscountOmitsPercent()
    {
        var error = SaleConfirmationPolicy.CeilingRefusal(
            new CeilingBreach(Guid.NewGuid(), LineCeilingStatus.Unmeasurable, null),
            DiscountCeiling.FromBasisPoints(1250), "Large");
        Assert.Equal("SalesOrder.DiscountNotMeasurable", error.Code);
        Assert.Contains("Large", error.Description);
        Assert.DoesNotContain("%", error.Description);
    }

    [Fact]
    public void ExceededCeilingShowsBothPercentages()
    {
        var error = SaleConfirmationPolicy.CeilingRefusal(
            new CeilingBreach(Guid.NewGuid(), LineCeilingStatus.Exceeds, 20.27m),
            DiscountCeiling.FromBasisPoints(1250), "Large");
        Assert.Equal("SalesOrder.DiscountCeilingExceeded", error.Code);
        Assert.Contains("Large", error.Description);
        Assert.Contains("12.5%", error.Description);
        Assert.Contains("20.3%", error.Description);
    }
}
