namespace Cluckwork.Infrastructure.SharedState;

// #1626 — carries the bound SharedState:Redis:KeyNamespace so consumers
// registered before AddCluckworkSharedState (such as PasswordVerificationGate)
// resolve the exact configured namespace through DI without re-binding config.
internal sealed class SharedStateNamespace
{
    public SharedStateNamespace(string value)
    {
        ArgumentNullException.ThrowIfNull(value);
        Value = value;
    }

    public string Value { get; }
}
