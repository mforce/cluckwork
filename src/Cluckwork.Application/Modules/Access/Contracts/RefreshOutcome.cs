namespace Cluckwork.Application.Modules.Access.Contracts;

public abstract record RefreshOutcome
{
    private RefreshOutcome() { }
    public sealed record Issued(TokenPair Tokens) : RefreshOutcome;
    public sealed record Refused(Error Error) : RefreshOutcome;
    public sealed record RetiredByLogout : RefreshOutcome;

    public sealed override string ToString() => "[redacted]";
}
