namespace Cluckwork.Application.Modules.Access.Contracts;

public enum InitialOwnerMatch { None, Disabled, Active }

// Only for provision-account. Check an occupied code before resolving a new tenant.
public interface IInitialOwnerProvisioning
{
    Task<InitialOwnerMatch> MatchAsync(Guid accountId, string ownerEmail, CancellationToken ct);

    Task<Result<AccountProvisionOutcome>> CreateAsync(string slug, string ownerEmail, CancellationToken ct);
}
