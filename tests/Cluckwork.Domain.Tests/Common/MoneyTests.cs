using Cluckwork.Domain.Common;

namespace Cluckwork.Domain.Tests.Common;

public sealed class MoneyTests
{
    [Fact]
    public void Add_SameCurrency_ReturnsSum()
    {
        var a = new Money(1000, "USD", 2);
        var b = new Money(250, "USD", 2);
        var result = a.Add(b);
        Assert.Equal(1250, result.MinorUnits);
        Assert.Equal("USD", result.CurrencyCode);
    }

    [Fact]
    public void Add_DifferentCurrency_Throws()
    {
        var a = new Money(1000, "USD", 2);
        var b = new Money(500, "EUR", 2);
        Assert.Throws<InvalidOperationException>(() => a.Add(b));
    }

    [Fact]
    public void Subtract_SameCurrency_ReturnsDifference()
    {
        var a = new Money(1000, "USD", 2);
        var b = new Money(300, "USD", 2);
        Assert.Equal(700, a.Subtract(b).MinorUnits);
    }

    [Fact]
    public void Multiply_ReturnsScaledAmount()
    {
        var price = new Money(150, "USD", 2);
        Assert.Equal(750, price.Multiply(5).MinorUnits);
    }

    // #1529 — an amount that does not fit the stored long is an error, never a
    // wrapped value. Each test also takes the last amount that does fit.
    [Fact]
    public void Add_PastTheStorableRange_Throws()
    {
        var one = new Money(1, "USD", 2);
        Assert.Equal(long.MaxValue, new Money(long.MaxValue - 1, "USD", 2).Add(one).MinorUnits);
        Assert.Throws<OverflowException>(() => new Money(long.MaxValue, "USD", 2).Add(one));
    }

    [Fact]
    public void Subtract_PastTheStorableRange_Throws()
    {
        var one = new Money(1, "USD", 2);
        Assert.Equal(long.MinValue, new Money(long.MinValue + 1, "USD", 2).Subtract(one).MinorUnits);
        Assert.Throws<OverflowException>(() => new Money(long.MinValue, "USD", 2).Subtract(one));
    }

    [Fact]
    public void Multiply_PastTheStorableRange_Throws()
    {
        var half = new Money(long.MaxValue / 2, "USD", 2);
        Assert.Equal(long.MaxValue - 1, half.Multiply(2).MinorUnits);
        Assert.Throws<OverflowException>(() => half.Multiply(3));
    }

    [Fact]
    public void ToDecimal_ConvertsMinorUnitsCorrectly()
    {
        var money = new Money(1099, "USD", 2);
        Assert.Equal(10.99m, money.ToDecimal());
    }

    [Fact]
    public void Zero_HasZeroMinorUnits()
    {
        var zero = Money.Zero("GBP");
        Assert.Equal(0, zero.MinorUnits);
        Assert.False(zero.IsNegative);
    }
}
