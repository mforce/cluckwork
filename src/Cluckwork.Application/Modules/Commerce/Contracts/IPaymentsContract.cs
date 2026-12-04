using Cluckwork.Domain.Modules.Commerce.Contracts;

namespace Cluckwork.Application.Modules.Commerce.Contracts;

public interface IPaymentsContract
{
    Task<Result<Guid>> RecordPaymentAsync(RecordPaymentCommand command, Guid accountId, CancellationToken ct);

    Task<Result> VoidPaymentAsync(VoidPaymentCommand command, CancellationToken ct);

    Task<PaymentDetails?> GetPaymentAsync(Guid id, CancellationToken ct);

    Task<IReadOnlyList<PaymentDetails>> ListOrderPaymentsAsync(Guid salesOrderId, CancellationToken ct);

    Task<long> SumNonVoidedPaymentsAsync(Guid salesOrderId, CancellationToken ct);

    Task<IReadOnlyList<CustomerBalance>> ListCustomerBalancesAsync(CancellationToken ct);

    // Largest outstanding first, ties by customer id; at most limit rows from the database.
    Task<IReadOnlyList<CustomerBalance>> ListCustomerBalancesAsync(int limit, int offset, CancellationToken ct);
}

public sealed record PaymentDetails(
    Guid Id, Guid SalesOrderId, Guid CustomerId, DateOnly PaymentDate, long AmountMinorUnits,
    string CurrencyCode, int CurrencyMinorUnit, PaymentMethod Method, string? ReferenceNumber,
    string? Note, bool Voided, string? VoidReason, int Version);
