using Cluckwork.Application.Modules.Access.Contracts;
using FluentValidation;

namespace Cluckwork.Api.Modules.Access.Auth;

// #308, #1443 — exactly one of Password (with optional Code) and Passkey.
// Password stays MAX-length-only, matching LoginRequestValidator's rationale:
// an empty/short password must still flow to IStepUpGrantService.IssueAsync and
// come back as the same non-enumerating "Current password is incorrect."
public sealed class StepUpRequestValidator : AbstractValidator<StepUpRequest>
{
    public StepUpRequestValidator()
    {
        When(x => x.Passkey is null, () =>
        {
            RuleFor(x => x.Password)
                .Cascade(CascadeMode.Stop)
                .Must(v => v is not null).WithMessage("Password is required.").WithErrorCode("Auth.Password.Required")
                .MaximumLength(PasswordRules.MaxLength).WithErrorCode("Auth.Password.MaxLength");
        });

        When(x => x.Passkey is not null, () =>
        {
            RuleFor(x => x.Password)
                .Must(string.IsNullOrWhiteSpace).WithMessage("Send a password or a passkey, not both.").WithErrorCode("Auth.StepUp.MultipleProofs");
            RuleFor(x => x.Code)
                .Must(string.IsNullOrWhiteSpace).WithMessage("Send a password or a passkey, not both.").WithErrorCode("Auth.StepUp.MultipleProofs");
        });
    }
}
