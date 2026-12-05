using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Application.Modules.Commerce.Sales.AddOrderItem;
using Cluckwork.Application.Modules.Commerce.Sales.CancelSalesOrder;
using Cluckwork.Application.Modules.Commerce.Sales.ConfirmSale;
using Cluckwork.Application.Modules.Commerce.Sales.CreateSalesOrder;
using Cluckwork.Application.Modules.Commerce.Sales.RemoveOrderItem;
using Cluckwork.Application.Modules.Commerce.Sales.UpdateOrderItem;
using Cluckwork.Application.Modules.Commerce.Sales.VoidSale;
using Cluckwork.Domain.Modules.Commerce.Sales;

namespace Cluckwork.Application.Modules.Commerce.Sales;

public sealed class SalesContract(
    ISalesOrderRepository orders,
    CreateSalesOrderHandler createOrder,
    AddOrderItemHandler addItem,
    UpdateOrderItemHandler updateItem,
    RemoveOrderItemHandler removeItem,
    CancelSalesOrderHandler cancelOrder,
    ConfirmSaleHandler confirmSale,
    VoidSaleHandler voidSale) : ISalesContract
{
    public Task<Result<Guid>> CreateSalesOrderAsync(CreateSalesOrderCommand command, Guid accountId, CancellationToken ct) =>
        createOrder.HandleAsync(command, accountId, ct);

    public Task<Result<Guid>> AddOrderItemAsync(AddOrderItemCommand command, Guid accountId, CancellationToken ct) =>
        addItem.HandleAsync(command, accountId, ct);

    public Task<Result> UpdateOrderItemAsync(UpdateOrderItemCommand command, CancellationToken ct) =>
        updateItem.HandleAsync(command, ct);

    public Task<Result> RemoveOrderItemAsync(Guid orderId, Guid itemId, CancellationToken ct) =>
        removeItem.HandleAsync(orderId, itemId, ct);

    public Task<Result> CancelSalesOrderAsync(Guid orderId, CancellationToken ct) =>
        cancelOrder.HandleAsync(orderId, ct);

    public Task<Result<ConfirmSaleResponse>> ConfirmSaleAsync(
        ConfirmSaleCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        confirmSale.HandleAsync(command, accountId, actingUserId, ct);

    public Task<Result<VoidSaleResponse>> VoidSaleAsync(VoidSaleCommand command, Guid accountId, CancellationToken ct) =>
        voidSale.HandleAsync(command, accountId, ct);

    public async Task<SalesOrderDetails?> GetSalesOrderAsync(Guid id, CancellationToken ct) =>
        await orders.GetReadOnlyAsync(id, ct) is { } order ? ToDetails(order) : null;

    public async Task<IReadOnlyList<SalesOrderListItem>> ListSalesOrdersAsync(
        SalesOrderListFilter filter, int limit, int offset, CancellationToken ct) =>
        (await orders.ListAsync(filter, limit, offset, ct))
            .Select(r => new SalesOrderListItem(ToDetails(r.Order), r.OutstandingMinorUnits)).ToList();

    private static SalesOrderDetails ToDetails(SalesOrder o) =>
        new(o.Id, o.CustomerId, o.ReferenceNumber, o.OrderDate, o.Status, o.TotalAmount, o.VoidReason,
            o.Items.Select(i => new SalesOrderItemDetails(
                i.Id, i.ProductId, i.EggGradeId, i.Unit, i.BaseUnitFactor, i.Quantity, i.QuantityBase,
                i.UnitPrice, i.ListUnitPriceMinorUnits, i.ListPriceBasis)).ToList(),
            o.DiscountReasonCode, o.DiscountReasonNote);
}
