using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Domain.Modules.Farm.Contracts;

namespace Cluckwork.Api.Modules.Commerce.Sales;

public sealed class SaleActorLookup(IAccessLookup access) : ISaleActorLookup
{
    public Task<EffectiveAccountRole?> GetEffectiveRoleAsync(Guid accountId, Guid actingUserId, CancellationToken ct) =>
        access.GetEffectiveRoleAsync(accountId, actingUserId, ct);

    public Task<IReadOnlySet<Guid>?> GetAssignedFlocksAsync(Guid actingUserId, CancellationToken ct) =>
        access.GetAssignedFlocksAsync(actingUserId, ct);
}
