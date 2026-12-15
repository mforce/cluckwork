using Cluckwork.Domain.Modules.Farm.Contracts;

namespace Cluckwork.Application.Modules.Commerce.Contracts;

// Both reads use the caller's transaction after the account and order locks.
public interface ISaleActorLookup
{
    // Null means the actor is not an active member of this account.
    Task<EffectiveAccountRole?> GetEffectiveRoleAsync(Guid accountId, Guid actingUserId, CancellationToken ct);

    // Only for a verified Worker who passed the ceiling check. Null means unrestricted.
    Task<IReadOnlySet<Guid>?> GetAssignedFlocksAsync(Guid actingUserId, CancellationToken ct);
}
