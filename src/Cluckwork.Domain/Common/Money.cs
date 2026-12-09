namespace Cluckwork.Domain.Common;

// All money is stored as integer minor units (e.g. 1099 = $10.99 USD).
// Never use decimal/float for money; only convert to decimal for display.
// Arithmetic is checked: a result that does not fit the stored long throws
// OverflowException, never a wrapped amount (#1529).
public sealed record Money(long MinorUnits, string CurrencyCode, int CurrencyMinorUnit)
{
    public static Money Zero(string currencyCode, int minorUnit = 2) =>
        new(0, currencyCode, minorUnit);

    public Money Add(Money other)
    {
        AssertSameCurrency(other);
        return this with { MinorUnits = checked(MinorUnits + other.MinorUnits) };
    }

    public Money Subtract(Money other)
    {
        AssertSameCurrency(other);
        return this with { MinorUnits = checked(MinorUnits - other.MinorUnits) };
    }

    public Money Multiply(int factor) =>
        this with { MinorUnits = checked(MinorUnits * factor) };

    public bool IsNegative => MinorUnits < 0;

    public decimal ToDecimal() =>
        (decimal)MinorUnits / (decimal)Math.Pow(10, CurrencyMinorUnit);

    public override string ToString() =>
        $"{ToDecimal().ToString($"F{CurrencyMinorUnit}")} {CurrencyCode}";

    internal void AssertSameCurrency(Money other)
    {
        if (CurrencyCode != other.CurrencyCode)
            throw new InvalidOperationException(
                $"Currency mismatch: {CurrencyCode} vs {other.CurrencyCode}.");
    }
}
