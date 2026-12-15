using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Cluckwork.Infrastructure.Persistence;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed class InitialOwnerProvisioning(
    IAccountUserDirectory users,
    IUserAdministrationService identity,
    TenantContext tenant,
    ICurrentTransaction transaction,
    ICurrentUser actor,
    IAuditWriter audit) : IInitialOwnerProvisioning
{
    public async Task<InitialOwnerMatch> MatchAsync(Guid accountId, string ownerEmail, CancellationToken ct)
    {
        if (tenant.IsResolved)
            throw new InvalidOperationException("Check for an existing Owner before resolving a tenant.");
        EnsureProvisioningActor();

        var candidate = await users.FindByAccountEmailAsync(accountId, ownerEmail, ct);
        if (candidate is null)
            return InitialOwnerMatch.None;

        var owners = await users.FindByAccountRoleAsync(accountId, Roles.Owner, ct);
        if (!owners.Any(owner => owner.Id == candidate.Id))
            return InitialOwnerMatch.None;

        return candidate.DisabledAt is null ? InitialOwnerMatch.Active : InitialOwnerMatch.Disabled;
    }

    public async Task<Result<AccountProvisionOutcome>> CreateAsync(string slug, string ownerEmail, CancellationToken ct)
    {
        if (!tenant.IsResolved)
            throw new InvalidOperationException("Creating the initial Owner requires a resolved tenant.");
        if (transaction.Id is null)
            throw new InvalidOperationException("Creating the initial Owner requires the provisioning transaction.");
        EnsureProvisioningActor();

        var accountId = tenant.AccountId;
        await audit.WriteAsync(
            AuditActions.AccountProvisioned, "Account", accountId,
            details: new { Slug = slug }, ct: ct);

        var password = TemporaryPassword.Generate();
        var created = await identity.CreateUserAsync(
            accountId, ownerEmail, password, Roles.Owner,
            name: "Administrator", mustChangePassword: true, ct: ct);
        return created.IsFailure
            ? Result.Failure<AccountProvisionOutcome>(created.Error)
            : Result.Success(new AccountProvisionOutcome(accountId, slug, ownerEmail, password));
    }

    private void EnsureProvisioningActor()
    {
        if (!actor.IsResolved || actor.UserId != Guid.Empty || actor.Email != SystemActors.ProvisionAccount)
            throw new InvalidOperationException("Only provision-account can match or create the initial Owner.");
    }
}
