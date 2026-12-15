using Cluckwork.Application.Modules.Access.Contracts;
using FluentValidation;

namespace Cluckwork.Application.Modules.Access.Users.SetStepperUnit;

public sealed class SetStepperUnitValidator : AbstractValidator<SetStepperUnitCommand>
{
    public SetStepperUnitValidator(IStepperUnitPolicy policy)
    {
        RuleFor(x => x.Unit)
            .Must(unit => unit is null || policy.IsDefined(unit))
            .WithMessage(SetStepperUnitCommand.InvalidUnit.Description)
            .WithErrorCode(SetStepperUnitCommand.InvalidUnit.Code);
    }
}
