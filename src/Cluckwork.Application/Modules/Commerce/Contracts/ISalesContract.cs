using Cluckwork.Domain.Modules.Commerce.Contracts;
using Cluckwork.Domain.Modules.Commerce.Sales;

namespace Cluckwork.Application.Modules.Commerce.Contracts;

public interface ISalesContract
{
    // The EntityType Commerce writes on a sales order's audit rows; provenance reads key by it.
    const string SalesOrderAuditEntityType = nameof(SalesOrder);

    Task<Result<Guid>> CreateSalesOrderAsync(CreateSalesOrderCommand command, Guid accountId, CancellationToken ct);

    Task<Result<Guid>> AddOrderItemAsync(AddOrderItemCommand command, Guid accountId, CancellationToken ct);

    Task<Result> UpdateOrderItemAsync(UpdateOrderItemCommand command, CancellationToken ct);

    Task<Result> RemoveOrderItemAsync(Guid orderId, Guid itemId, CancellationToken ct);

    Task<Result> CancelSalesOrderAsync(Guid orderId, CancellationToken ct);

    Task<Result<ConfirmSaleResponse>> ConfirmSaleAsync(
        ConfirmSaleCommand command, Guid accountId, Guid actingUserId, CancellationToken ct);

    Task<Result<VoidSaleResponse>> VoidSaleAsync(VoidSaleCommand command, Guid accountId, CancellationToken ct);

    Task<SalesOrderDetails?> GetSalesOrderAsync(Guid id, CancellationToken ct);

    Task<IReadOnlyList<SalesOrderListItem>> ListSalesOrdersAsync(
        SalesOrderListFilter filter, int limit, int offset, CancellationToken ct);
}

public sealed record SalesOrderDetails(
    Guid Id, Guid CustomerId, string ReferenceNumber, DateOnly OrderDate, SalesOrderStatus Status,
    Money TotalAmount, string? VoidReason, IReadOnlyList<SalesOrderItemDetails> Items,
    DiscountReasonCode? DiscountReasonCode, string? DiscountReasonNote);

public sealed record SalesOrderItemDetails(
    Guid Id, Guid ProductId, Guid EggGradeId, ProductUnit Unit, int BaseUnitFactor, int Quantity,
    int QuantityBase, Money UnitPrice, long? ListUnitPriceMinorUnits, ListPriceBasis ListPriceBasis);

// What the order still owes; see SalesOrderListRow.
public sealed record SalesOrderListItem(SalesOrderDetails Order, long? OutstandingMinorUnits);
