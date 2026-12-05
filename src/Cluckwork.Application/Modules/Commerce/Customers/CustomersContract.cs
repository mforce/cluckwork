using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Application.Modules.Commerce.Customers.CreateCustomer;
using Cluckwork.Application.Modules.Commerce.Customers.UpdateCustomer;
using Cluckwork.Domain.Modules.Commerce.Sales;

namespace Cluckwork.Application.Modules.Commerce.Customers;

public sealed class CustomersContract(
    ICustomerRepository customers,
    CreateCustomerHandler createCustomer,
    UpdateCustomerHandler updateCustomer) : ICustomersContract
{
    public Task<Result<Guid>> CreateCustomerAsync(CreateCustomerCommand command, Guid accountId, CancellationToken ct) =>
        createCustomer.HandleAsync(command, accountId, ct);

    public Task<Result> UpdateCustomerAsync(UpdateCustomerCommand command, CancellationToken ct) =>
        updateCustomer.HandleAsync(command, ct);

    public async Task<IReadOnlyList<CustomerDetails>> SearchCustomersAsync(
        string? search, int limit, int offset, CancellationToken ct) =>
        (await customers.SearchAsync(search, limit, offset, ct)).Select(ToDetails).ToList();

    public async Task<CustomerDetails?> GetCustomerAsync(Guid id, CancellationToken ct) =>
        await customers.GetByIdAsync(id, ct) is { } customer ? ToDetails(customer) : null;

    public Task<IReadOnlyDictionary<Guid, CustomerReference>> GetCustomerNamesAsync(
        IReadOnlyCollection<Guid> customerIds, CancellationToken ct) =>
        customers.GetDisplayNamesAsync(customerIds, ct);

    private static CustomerDetails ToDetails(Customer c) =>
        new(c.Id, c.Name, c.Phone, c.Email, c.Address, c.Note, c.Version);
}
