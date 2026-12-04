namespace Cluckwork.Application.Modules.Commerce.Contracts;

public interface ICustomersContract
{
    Task<Result<Guid>> CreateCustomerAsync(CreateCustomerCommand command, Guid accountId, CancellationToken ct);

    Task<Result> UpdateCustomerAsync(UpdateCustomerCommand command, CancellationToken ct);

    Task<IReadOnlyList<CustomerDetails>> SearchCustomersAsync(
        string? search, int limit, int offset, CancellationToken ct);

    Task<CustomerDetails?> GetCustomerAsync(Guid id, CancellationToken ct);

    // A missing key is a customer outside the tenant or gone.
    Task<IReadOnlyDictionary<Guid, CustomerReference>> GetCustomerNamesAsync(
        IReadOnlyCollection<Guid> customerIds, CancellationToken ct);
}

public sealed record CustomerDetails(
    Guid Id, string Name, string Phone, string? Email, string? Address, string? Note, int Version);
