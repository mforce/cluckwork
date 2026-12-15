namespace Cluckwork.Application.Modules.Access.Contracts;

public sealed record SetStepperUnitCommand(string? Unit)
{
    public static readonly Error InvalidUnit = Error.Validation(
        "Me.StepperUnit.Format", "Stepper unit must be one of the farm's egg units, for example Individual or Tray.");
}
