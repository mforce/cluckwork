namespace Cluckwork.Application.Modules.Access.Contracts;

// Both reads use the caller's scoped context and current transaction without caching.
// Access and flock-scope middleware call this port directly. Platform's
// SaleActorLookup calls it on Commerce's behalf.
public interface IAccessLookup
{
    // Null when the user is not an ACTIVE member of the account (#612).
    Task<Cluckwork.Domain.Modules.Farm.Contracts.EffectiveAccountRole?> GetEffectiveRoleAsync(
        Guid accountId, Guid userId, CancellationToken ct = default);

    // Null means account-wide access: zero rows or any farm-wide row.
    // Pass the resolved actor's id or an id already verified in this tenant;
    // this assignment read does not verify membership.
    // Throws when the tenant is unresolved, because the read would then find
    // no rows and grant account-wide access.
    Task<IReadOnlySet<Guid>?> GetAssignedFlocksAsync(
        Guid userId, CancellationToken ct = default);
}
