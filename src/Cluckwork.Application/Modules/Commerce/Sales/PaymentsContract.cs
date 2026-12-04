using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Application.Modules.Commerce.Sales.RecordPayment;
using Cluckwork.Application.Modules.Commerce.Sales.VoidPayment;
using Cluckwork.Domain.Modules.Commerce.Sales;

namespace Cluckwork.Application.Modules.Commerce.Sales;

public sealed class PaymentsContract(
    IPaymentRepository payments,
    RecordPaymentHandler recordPayment,
    VoidPaymentHandler voidPayment) : IPaymentsContract
{
    public Task<Result<Guid>> RecordPaymentAsync(RecordPaymentCommand command, Guid accountId, CancellationToken ct) =>
        recordPayment.HandleAsync(command, accountId, ct);

    public Task<Result> VoidPaymentAsync(VoidPaymentCommand command, CancellationToken ct) =>
        voidPayment.HandleAsync(command, ct);

    public async Task<PaymentDetails?> GetPaymentAsync(Guid id, CancellationToken ct) =>
        await payments.GetByIdAsync(id, ct) is { } payment ? ToDetails(payment) : null;

    public async Task<IReadOnlyList<PaymentDetails>> ListOrderPaymentsAsync(Guid salesOrderId, CancellationToken ct) =>
        (await payments.ListByOrderAsync(salesOrderId, ct)).Select(ToDetails).ToList();

    public Task<long> SumNonVoidedPaymentsAsync(Guid salesOrderId, CancellationToken ct) =>
        payments.SumNonVoidedByOrderAsync(salesOrderId, ct);

    public Task<IReadOnlyList<CustomerBalance>> ListCustomerBalancesAsync(CancellationToken ct) =>
        payments.ListCustomerBalancesAsync(ct);

    public Task<IReadOnlyList<CustomerBalance>> ListCustomerBalancesAsync(int limit, int offset, CancellationToken ct) =>
        payments.ListCustomerBalancesAsync(limit, offset, ct);

    private static PaymentDetails ToDetails(Payment p) =>
        new(p.Id, p.SalesOrderId, p.CustomerId, p.PaymentDate, p.AmountMinorUnits, p.CurrencyCode,
            p.CurrencyMinorUnit, p.Method, p.ReferenceNumber, p.Note, p.Voided, p.VoidReason, p.Version);
}
