namespace Cluckwork.Api.Modules.Commerce.Sales;

// CurrencyMinorUnit included so clients render non-2-decimal currencies (JPY,
// KWD) correctly instead of assuming cents.
public sealed record SalesOrderResponse(
    Guid Id, Guid CustomerId, string ReferenceNumber, DateOnly OrderDate, string Status,
    long TotalMinorUnits, string CurrencyCode, int CurrencyMinorUnit,
    string? VoidReason,
    IReadOnlyList<SalesOrderItemResponse> Items,
    // #494 provenance, derived from the audit trail: null together for a
    // record created before that shipped (no backfill).
    string? CreatedByEmail, DateTimeOffset? CreatedAtUtc,
    string? LastChangedByEmail, DateTimeOffset? LastChangedAtUtc,
    // #494 — when the order was confirmed, i.e. when its stock was allocated.
    // Carried separately because a self-confirm is excluded from LastChanged*.
    DateTimeOffset? MadeOfficialAtUtc,
    // #512 US4 — the customer's CURRENT name, additive, so a sales list row reads
    // as a customer rather than an id. Null only when the customer is outside the
    // caller's tenant.
    string? CustomerName = null,
    // #721 — why this order was sold below list. Both NULL on an order confirmed
    // before that shipped (no backfill), which reads as "not recorded", never as
    // "no discount". The code is the enum MEMBER NAME; the SPA renders it
    // through i18n/enums.ts and never displays it raw.
    string? DiscountReasonCode = null, string? DiscountReasonNote = null,
    // #769 — what this order still owes: confirmed total − non-voided
    // payments. NULL means the figure does not exist for this row, and it has
    // exactly two causes: the order is not Confirmed (payments attach to
    // confirmed orders only, so a 0 would read as settled), or the caller is
    // outside the money tier — for whom the repository never queries Payments
    // at all. One field, never a paid companion: paid is total − outstanding,
    // so there is no second number to drift.
    long? OutstandingMinorUnits = null);

public sealed record CreateSalesOrderRequest(Guid CustomerId, DateOnly OrderDate);

public sealed record VoidSaleRequest(string Reason);

// Optional on purpose: every existing caller POSTs /confirm with no body at all.
// See the `.Accepts` call on the route for why the wildcard content type there
// is what makes that keep working.
public sealed record ConfirmSaleRequest(
    string? DiscountReasonCode = null, string? DiscountReasonNote = null);

public sealed record AddOrderItemRequest(
    Guid ProductId, int Quantity, string? Unit, long? UnitPriceMinorUnits,
    int? ExpectedEggsPerUnit = null, long? ExpectedListUnitPriceMinorUnits = null,
    bool ExpectedListPriceIsUnset = false);

public sealed record UpdateOrderItemRequest(int Quantity, long UnitPriceMinorUnits);

// Quantity is selling units; QuantityBase is individual eggs (Quantity ×
// BaseUnitFactor, snapshotted at line creation — spec §10.5/§9.7).
public sealed record SalesOrderItemResponse(
    Guid Id, Guid ProductId, Guid EggGradeId, string EggGradeName, string Unit, int BaseUnitFactor,
    int Quantity, int QuantityBase,
    long UnitPriceMinorUnits, string CurrencyCode, int CurrencyMinorUnit,
    // #720 — the list price this line was sold against, in the SAME currency
    // and minor unit as UnitPriceMinorUnits above. NULL is one of three
    // states, and ListPriceBasis below is what names which; read surfaces
    // render it as text, never as 0.
    long? ListUnitPriceMinorUnits,
    // #773 — WHY ListUnitPriceMinorUnits is what it is, as the enum MEMBER
    // NAME, like DiscountReasonCode (#721). Required and never defaulted: the
    // domain decides the value and its basis in one expression so they cannot
    // disagree (AddOrderItemHandler.cs:142), and a default here would be the
    // one place they could. The SPA renders it through i18n/enums.ts, never raw.
    string ListPriceBasis);
