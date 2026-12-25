namespace Cluckwork.Infrastructure.Modules.Access.Identity;

internal abstract record PasswordStepOutcome<T>
{
    private PasswordStepOutcome() { }

    public sealed record Completed(T Result) : PasswordStepOutcome<T>;

    public sealed record NeedsSecondFactor(ApplicationUser User) : PasswordStepOutcome<T>;
}
