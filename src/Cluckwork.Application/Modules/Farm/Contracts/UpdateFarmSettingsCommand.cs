namespace Cluckwork.Application.Modules.Farm.Contracts;

// The whole §4.5 settings block, replaced under the account's Version token.
// UnitSystem and FirstDayOfWeek travel as strings because the API serializes
// enums by name everywhere else (order status, movement type, water source);
// the validator proves they parse before the handler converts them.
public sealed record UpdateFarmSettingsCommand(
    string Name,
    string TimeZoneId,
    string Locale,
    string CurrencyCode,
    string UnitSystem,
    string? FirstDayOfWeek,
    string? DateFormatOverride,
    string? TimeFormatOverride,
    // Curated palette id, validated in the aggregate rather than here so the
    // failure surfaces as 422-with-a-code (#149).
    string Brand,
    // #444 — the farm-default Daily Entry stepper pack unit (e.g. "Tray"),
    // travels as a name like UnitSystem/FirstDayOfWeek above.
    string DefaultStepperUnit,
    // #612 — how a restricted plain Worker's sale confirmation may draw
    // stock, travels as a name like UnitSystem/FirstDayOfWeek above.
    string WorkerSaleAllocationPolicy,
    int Version,
    // #727 — the farm's maximum discount, as a PERCENT: basis points are the
    // storage choice, percent is the wire form. Null clears the ceiling; zero
    // is a different, legal setting meaning "give nothing away".
    decimal? MaxDiscountPercent)
{
    public static readonly Error InvalidStepperUnit = Error.Validation(
        "FarmSettings.DefaultStepperUnit.Allowed",
        "Default stepper unit must be one of the farm's egg units, for example Individual or Tray.");

    public static Error NoUnitConversion(string unit) => Error.Validation(
        "FarmSettings.NoUnitConversion",
        $"No active eggs-per-unit definition for '{unit}' — set one on the Products screen.");
}
