namespace Cluckwork.Application.Modules.Access.Contracts;

public sealed record SetStepperUnitCommand(string? Unit)
{
    public static readonly Error InvalidUnit = Error.Validation(
        "Me.StepperUnit.Format", "Stepper unit must be one of the farm's egg units, for example Individual or Tray.");

    public static Error NoUnitConversion(string unit) => Error.Validation(
        "Me.StepperUnit.NoUnitConversion",
        $"No active eggs-per-unit definition for '{unit}' — set one on the Products screen.");
}
