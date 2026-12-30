import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, fireEvent, act, waitFor } from "@testing-library/react";
import { SalesPage } from "./SalesPage";
import { renderWithProviders } from "../../test/renderWithProviders";
import { NO_RECORD_HISTORY, RECORD_HISTORY } from "../../test/fixtures";
import i18n from "../../i18n";
import type { DiscountReasonValue } from "../../i18n/enums";
import { cancelOrder, confirmOrder, removeOrderItem, voidOrder, voidPayment } from "../../api/cluckwork";
import type { Customer, EggUnitConversion, Product, SalesOrder } from "../../api/cluckwork";
import { ApiError } from "../../api/client";
import {
  CUSTOMER_A,
  CUSTOMER_B,
  DRAFT_TWO,
  DRAFT_TWO_AT_LIST,
  GUID_A,
  GUID_B,
  GUID_MALFORMED,
  ITEM_A,
  ITEM_B,
  PRODUCT_A,
  PRODUCT_B,
  capturedNavigate,
  createDraft,
  dialog,
  draftEmpty,
  mockAddOrderItem,
  mockCreateOrder,
  mockGetCustomer,
  mockGetOrder,
  mockListCustomers,
  mockListEggUnitConversions,
  mockListOrderPayments,
  mockListOrders,
  mockListProducts,
  mockRecordPayment,
  mockUpdateOrderItem,
  openOrder,
  probeSearch,
  renderReady,
  renderReadyWithProbe,
  resetSalesMocks,
} from "../../test/salesPageHarness";

vi.mock("../../api/cluckwork", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/cluckwork")>();
  return {
    ...actual,
    listCustomers: vi.fn(),
    listProducts: vi.fn(),
    listEggGrades: vi.fn(),
    listEggUnitConversions: vi.fn(),
    listOrders: vi.fn(),
    listOrderPayments: vi.fn(),
    createOrder: vi.fn(),
    getOrder: vi.fn(),
    addOrderItem: vi.fn(),
    updateOrderItem: vi.fn(),
    removeOrderItem: vi.fn(),
    cancelOrder: vi.fn(),
    confirmOrder: vi.fn(),
    voidOrder: vi.fn(),
    recordPayment: vi.fn(),
    voidPayment: vi.fn(),
    getFlock: vi.fn(),
    getCustomer: vi.fn(),
  };
});

beforeEach(resetSalesMocks);

// #769 — the Outstanding column and the URL-owned unpaid filter.
//
// Cell indices for a money-tier caller: Reference, Date, Customer, Status,
// Discount, Total, Outstanding, Provenance, actions — so the new column is
// index 6, and the #724 assertions on index 4 above are untouched by design.
describe("SalesPage Orders-list outstanding column (#769)", () => {
  const WORKER = { sub: "u1" };

  // A confirmed two-line order (ITEM_A 900 + ITEM_B 2000 = 2900) carrying a
  // given settlement figure. Two lines so the row also exercises the discount
  // cell beside this one — the two columns are neighbours and must not
  // interfere.
  function settled(id: string, outstanding: number | null, total = 2900): SalesOrder {
    return {
      ...NO_RECORD_HISTORY,
      id, customerId: "c1", customerName: "Acme Eggs", referenceNumber: `SO-${id}`,
      orderDate: "2026-07-20", status: "Confirmed", totalMinorUnits: total,
      currencyCode: "USD", currencyMinorUnit: 2, voidReason: null,
      discountReasonCode: null, discountReasonNote: null,
      outstandingMinorUnits: outstanding, items: [ITEM_A, ITEM_B],
    };
  }

  const outstandingCell = (reference: RegExp) =>
    within(screen.getByRole("row", { name: reference })).getAllByRole("cell")[6];

  it("labels a fully settled order and shows no amount beside it", async () => {
    mockListOrders.mockResolvedValue([settled("paid", 0)]);
    await renderReady();

    const cell = outstandingCell(/SO-paid/);
    expect(within(cell).getByText(i18n.t("sales:settledBadge")))
      .not.toHaveClass("badge");
    expect(cell).not.toHaveTextContent("$0.00");
    expect(cell).not.toHaveTextContent("0.00");
  });

  it("shows the remaining amount and says part of it is paid on a partial payment", async () => {
    mockListOrders.mockResolvedValue([settled("part", 900)]);
    await renderReady();

    const cell = outstandingCell(/SO-part/);
    expect(cell).toHaveTextContent("$9.00");
    expect(cell).toHaveAccessibleName("$9.00");
    expect(cell).toHaveAccessibleDescription("part of this order is paid");
    expect(cell).toHaveAttribute("title", "part of this order is paid");
    expect(within(cell).queryByText(i18n.t("sales:settledBadge"))).toBeNull();
  });

  it("shows the amount alone when nothing has been paid", async () => {
    mockListOrders.mockResolvedValue([settled("owes", 2900)]);
    await renderReady();

    const cell = outstandingCell(/SO-owes/);
    expect(cell).toHaveTextContent("$29.00");
    // The three states must be distinguishable from each other, not just from
    // empty: no part-paid note and no settled pill on an order owing all of it.
    expect(cell).not.toHaveAccessibleDescription();
    expect(within(cell).queryByText(i18n.t("sales:settledBadge"))).toBeNull();
  });

  it("renders an em dash when the order carries no figure at all", async () => {
    // Null on a row the caller CAN see money on means the order is not
    // Confirmed. Assert the cell by index: a bare "—" lookup is ambiguous
    // because the neighbouring discount and provenance cells render one too.
    mockListOrders.mockResolvedValue([settled("draft", null)]);
    await renderReady();

    expect(outstandingCell(/SO-draft/)).toHaveTextContent("—");
  });

  it("gives a caller outside the money tier no column, no filter and no request for one", async () => {
    mockListOrders.mockResolvedValue([settled("hidden", null)]);
    renderWithProviders(<SalesPage />, { token: WORKER, route: "/sales?unpaid=1" });
    await screen.findByRole("button", { name: "New order" });

    expect(screen.queryByRole("columnheader", { name: new RegExp(i18n.t("sales:outstanding")) }))
      .toBeNull();
    expect(screen.queryByLabelText(i18n.t("sales:unpaidOnlyFilter"))).toBeNull();
    // Index 6 is the provenance cell for this caller, so asserting the header
    // is absent is the claim; the row must also be one cell shorter.
    expect(within(screen.getByRole("row", { name: /SO-hidden/ })).getAllByRole("cell"))
      .toHaveLength(8);
    // A `unpaid=1` a worker typed or was sent is treated as absent, never
    // forwarded — the server would 403 it, so the 403 is unreachable here.
    await waitFor(() => expect(mockListOrders).toHaveBeenCalledWith(
      expect.objectContaining({ unpaid: undefined })));
  });
});

// #769 — the filter lives in the URL beside `customerId`, so one link carries
// both. Same clone-and-set discipline as the #512 customer filter above.
describe("SalesPage URL-owned unpaid filter (#769)", () => {
  it("sends unpaid to the server when the URL asks for it", async () => {
    await renderReady("/sales?unpaid=1");

    await waitFor(() => expect(mockListOrders).toHaveBeenCalledWith(
      expect.objectContaining({ unpaid: true })));
    expect(screen.getByLabelText(i18n.t("sales:unpaidOnlyFilter"))).toBeChecked();
  });

  it("treats any value other than 1 as absent", async () => {
    await renderReady("/sales?unpaid=yes");

    await waitFor(() => expect(mockListOrders).toHaveBeenCalledWith(
      expect.objectContaining({ unpaid: undefined })));
    expect(screen.getByLabelText(i18n.t("sales:unpaidOnlyFilter"))).not.toBeChecked();
  });

  it("ticking the box sets unpaid while preserving unrelated query keys", async () => {
    // The customer filter's exact GET must be stubbed, or the picker's resolve
    // rejects and takes the render down before the checkbox exists.
    mockGetCustomer.mockResolvedValue(CUSTOMER_A);
    await renderReadyWithProbe(`/sales?customerId=${GUID_A}&foo=bar`);

    fireEvent.click(screen.getByLabelText(i18n.t("sales:unpaidOnlyFilter")));

    await waitFor(() => expect(probeSearch()).toContain("unpaid=1"));
    expect(probeSearch()).toContain(`customerId=${GUID_A}`);
    expect(probeSearch()).toContain("foo=bar");
    await waitFor(() => expect(mockListOrders).toHaveBeenCalledWith(
      expect.objectContaining({ unpaid: true })));
  });

  it("unticking removes only unpaid, preserving unrelated query keys", async () => {
    await renderReadyWithProbe("/sales?unpaid=1&foo=bar");

    fireEvent.click(screen.getByLabelText(i18n.t("sales:unpaidOnlyFilter")));

    await waitFor(() => expect(probeSearch()).not.toContain("unpaid"));
    expect(probeSearch()).toContain("foo=bar");
  });

  it("Clear filters drops unpaid along with the rest", async () => {
    mockListOrders.mockResolvedValue([]);
    await renderReadyWithProbe("/sales?unpaid=1&foo=bar");

    fireEvent.click(await screen.findByRole("button", { name: i18n.t("common:clearFiltersButton") }));

    await waitFor(() => expect(probeSearch()).not.toContain("unpaid"));
    expect(probeSearch()).toContain("foo=bar");
  });
});

// F131: taking a payment is a discrete per-order action, so it moved behind a
// "Record payment" button into a dialog. Payments had no coverage before this
// slice — the money path is asserted at a 3-decimal scale so a hard-coded ×100
// cannot pass.
describe("SalesPage payment dialog", () => {
  // A confirmed BHD order (3dp) with 12.000 outstanding.
  const CONFIRMED: SalesOrder = {
    ...draftEmpty(3, "BHD", "o9"), referenceNumber: "SO-9", status: "Confirmed",
    totalMinorUnits: 12000, items: [ITEM_A],
  };

  async function openWithOutstanding() {
    mockListOrderPayments.mockResolvedValue({
      items: [], paidMinorUnits: 0, outstandingMinorUnits: 12000, totalMinorUnits: 12000,
      currencyCode: "BHD", currencyMinorUnit: 3,
    });
    await openOrder(CONFIRMED, /Grade A Dozen/);
    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }));
  }

  it("records the payment with the full body at the order's currency scale, then closes", async () => {
    mockRecordPayment.mockResolvedValue({ id: "pay1" });
    await openWithOutstanding();

    // every field off its default (date = today, method = Cash, blanks)
    fireEvent.change(within(dialog()).getByLabelText("Date"), { target: { value: "2026-07-21" } });
    fireEvent.change(within(dialog()).getByLabelText(/Amount/), { target: { value: "1.5" } }); // BHD 3dp → 1500
    fireEvent.change(within(dialog()).getByLabelText("Method"), { target: { value: "BankTransfer" } });
    fireEvent.change(within(dialog()).getByLabelText(/Reference/), { target: { value: "TRX-7" } });
    fireEvent.change(within(dialog()).getByLabelText(/Note/), { target: { value: "part payment" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Record payment" }));
    });

    expect(mockRecordPayment.mock.calls[0][0]).toBe("o9");
    expect(mockRecordPayment.mock.calls[0][1]).toEqual({
      paymentDate: "2026-07-21",
      amountMinorUnits: 1500, // "1.5" at 3dp — a 2dp path would send 150
      method: "BankTransfer",
      referenceNumber: "TRX-7",
      note: "part payment",
    });
    expect(mockRecordPayment.mock.calls[0][2]).toEqual(expect.any(String)); // idempotency key
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument()); // success dismisses it
  });

  it("nulls the blank optional fields", async () => {
    mockRecordPayment.mockResolvedValue({ id: "pay2" });
    await openWithOutstanding();

    fireEvent.change(within(dialog()).getByLabelText(/Amount/), { target: { value: "2" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Record payment" }));
    });

    const body = mockRecordPayment.mock.calls[0][1];
    expect(body.referenceNumber).toBeNull();
    expect(body.note).toBeNull();
  });

  it("closes on Cancel without recording anything", async () => {
    await openWithOutstanding();
    fireEvent.change(within(dialog()).getByLabelText(/Amount/), { target: { value: "5" } });

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockRecordPayment).not.toHaveBeenCalled();
  });
});

// #769 made the Orders list carry a payment-derived figure, so recording or
// voiding a payment became a WRITE to that list. Both handlers refreshed only
// the open panel's payments, which left the row showing what was owed before
// the money moved. The unpaid filter is that same figure seen through a
// predicate, so it stranded the settled order in the list too.
describe("SalesPage payment writes refresh the Orders list (#769)", () => {
  // USD 2dp, 10.00 owed in full, so one payment settles it and the row changes
  // STATE rather than only its digits.
  const OWES: SalesOrder = {
    ...draftEmpty(2, "USD", "o9"), referenceNumber: "SO-9", status: "Confirmed",
    totalMinorUnits: 1000, items: [ITEM_A], outstandingMinorUnits: 1000,
  };
  const SETTLED: SalesOrder = { ...OWES, outstandingMinorUnits: 0 };

  // Cell 6 of a money-tier row is Outstanding, per the column block above.
  const outstandingCell = () =>
    within(screen.getByRole("row", { name: /SO-9/ })).getAllByRole("cell")[6];

  it("settles the row after a payment is recorded", async () => {
    mockListOrderPayments.mockResolvedValue({
      items: [], paidMinorUnits: 0, outstandingMinorUnits: 1000, totalMinorUnits: 1000,
      currencyCode: "USD", currencyMinorUnit: 2,
    });
    await openOrder(OWES, /Grade A Dozen/);
    expect(outstandingCell()).toHaveTextContent("$10.00");

    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }));
    mockRecordPayment.mockResolvedValue({ id: "pay1" });
    // What the server holds once the payment lands. The list must be re-read
    // to see it; nothing on the client can derive it.
    mockListOrders.mockResolvedValue([SETTLED]);
    mockListOrderPayments.mockResolvedValue({
      items: [], paidMinorUnits: 1000, outstandingMinorUnits: 0, totalMinorUnits: 1000,
      currencyCode: "USD", currencyMinorUnit: 2,
    });
    fireEvent.change(within(dialog()).getByLabelText(/Amount/), { target: { value: "10" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Record payment" }));
    });

    // The ROW, not the panel: the Orders page is where the figure is read and
    // where the unpaid filter acts on it.
    await waitFor(() => expect(within(outstandingCell())
      .getByText(i18n.t("sales:settledBadge"))).toBeInTheDocument());
    expect(outstandingCell()).not.toHaveTextContent("$10.00");
  });

  it("puts the amount back on the row after a payment is voided", async () => {
    mockListOrderPayments.mockResolvedValue({
      items: [{
        id: "pay1", salesOrderId: "o9", customerId: "c1", amountMinorUnits: 1000,
        currencyCode: "USD", currencyMinorUnit: 2, method: "Cash", paymentDate: "2026-07-20",
        referenceNumber: null, note: null, voided: false, voidReason: null, version: 3,
      }],
      paidMinorUnits: 1000, outstandingMinorUnits: 0, totalMinorUnits: 1000,
      currencyCode: "USD", currencyMinorUnit: 2,
    });
    await openOrder(SETTLED, /Grade A Dozen/);
    expect(within(outstandingCell()).getByText(i18n.t("sales:settledBadge"))).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "void" }));
    });
    vi.mocked(voidPayment).mockResolvedValue(undefined as never);
    mockListOrders.mockResolvedValue([OWES]);
    fireEvent.change(within(dialog()).getByRole("textbox", { name: "Reason *" }),
      { target: { value: "posted to the wrong order" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Void payment" }));
    });

    await waitFor(() => expect(outstandingCell()).toHaveTextContent("$10.00"));
    expect(within(outstandingCell()).queryByText(i18n.t("sales:settledBadge"))).toBeNull();
  });
});

// F135: the four one-way order actions asked through window.confirm /
// window.prompt. They now ask in the app's own dialog — same guards, same
// idempotency scoping, but the reason checks land inline instead of after the
// popup has already thrown the text away.
describe("SalesPage one-way actions", () => {
  const CONFIRMED: SalesOrder = {
    ...draftEmpty(2, "USD", "o9"), referenceNumber: "SO-9", status: "Confirmed",
    totalMinorUnits: 2900, items: [ITEM_A, ITEM_B],
  };

  it("allocates nothing until the confirm is answered, then confirms", async () => {
    // At list, so this stays the plain yes/no path. The below-list path has its
    // own block below (#721).
    await openOrder(DRAFT_TWO_AT_LIST, /Grade A Dozen/);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Confirm order/ }));
    });

    expect(dialog()).toHaveAccessibleName("Confirm this order?");
    expect(vi.mocked(confirmOrder)).not.toHaveBeenCalled();

    vi.mocked(confirmOrder).mockResolvedValue(undefined as never);
    mockGetOrder.mockResolvedValue({ ...DRAFT_TWO, status: "Confirmed" });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Confirm order" }));
    });

    // No body at all for an at-list order: the server refuses a discount reason
    // on an order that gave nothing away (#721).
    expect(vi.mocked(confirmOrder)).toHaveBeenCalledWith("o2", undefined, expect.any(String));
  });

  // #612 — the distinct, generic 422 a restricted Worker gets is not a dialog
  // scope (only create-order/record-payment are), so it lands on the SAME
  // page-level error paragraph as every other confirm failure — the smallest
  // existing error-display mechanism, not a bespoke banner. client.ts (#612)
  // is what turns the domain-error TITLE into this localized text; here the
  // mocked confirmOrder rejects with the ALREADY-resolved message, same as a
  // real ApiError leaving the fetch client.
  it("shows the localized assigned-flocks-insufficient-stock warning on the page, generically", async () => {
    await openOrder(DRAFT_TWO_AT_LIST, /Grade A Dozen/);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Confirm order/ }));
    });

    const localized = i18n.t("errors:EggLot.AssignedFlocksInsufficientStock");
    vi.mocked(confirmOrder).mockRejectedValue(
      new ApiError(422, "EggLot.AssignedFlocksInsufficientStock", localized));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Confirm order" }));
    });

    expect(screen.getByText(localized)).toBeInTheDocument();
  });

  // #721 — a below-list order cannot be confirmed without a reason, so the
  // plain yes/no is replaced by a picklist. The predicate is lineDiscount's
  // "below", the same one the row markers use, so an at-list or above-list
  // order is untouched (covered by the at-list case above).
  describe("discount reason at confirm (#721)", () => {
    const reason = (value: DiscountReasonValue) =>
      within(dialog()).getByRole("radio", { name: i18n.t(`enums:discountReason.${value}`) });
    const accept = () =>
      within(dialog()).getByRole("button", { name: i18n.t("sales:confirmOrderConfirmLabel") });

    async function openBelowListAndAsk() {
      await openOrder(DRAFT_TWO, /Grade A Dozen/);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:confirmOrderButton") }));
      });
    }

    it("asks for a reason instead of the plain confirmation", async () => {
      await openBelowListAndAsk();

      // Same title and same FIFO prose as the plain confirmation — the reason
      // is one more required field on the confirm, not a separate scolding.
      expect(dialog()).toHaveAccessibleName(i18n.t("sales:confirmOrderTitle"));
      expect(within(dialog()).getByText(i18n.t("sales:confirmOrderBody"))).toBeInTheDocument();
      expect(within(dialog()).getAllByRole("radio").length).toBeGreaterThan(0);
      expect(vi.mocked(confirmOrder)).not.toHaveBeenCalled();
    });

    // The mockup on #721: "the person confirming sees what they are giving away
    // before they justify it." Both figures come from the same
    // orderDiscount/lineDiscount the screen behind the dialog renders.
    it("shows what the order gives away, and on which lines", async () => {
      await openBelowListAndAsk();

      // ITEM_A: 375 list, sold at 300, x3 -> 2.25 off, 20%.
      // ITEM_B: 1200 list, sold at 1000, x2 -> 4.00 off, 16.7%.
      // Order: 6.25 off a list value of 375x3 + 1200x2 = 3525 -> 17.7%.
      expect(screen.getByTestId("confirm-discount-headline")).toHaveTextContent(
        "This order is $6.25 below list price, 17.7% of the order, across 2 of 2 lines.");
      const lines = within(screen.getByTestId("confirm-discount-lines")).getAllByRole("listitem");
      expect(lines.map((li) => li.textContent)).toEqual([
        "Grade A Dozen20.0% · $2.25",
        "Grade B Tray16.7% · $4.00",
      ]);
    });

    it("lists only the lines that are actually below list", async () => {
      const atList = { ...ITEM_B, id: "atlist", listUnitPriceMinorUnits: ITEM_B.unitPriceMinorUnits };
      await openOrder({ ...DRAFT_TWO, items: [ITEM_A, atList] }, /Grade A Dozen/);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:confirmOrderButton") }));
      });

      const lines = within(screen.getByTestId("confirm-discount-lines")).getAllByRole("listitem");
      expect(lines).toHaveLength(1);
      expect(lines[0]).toHaveTextContent("Grade A Dozen");
      expect(screen.getByTestId("confirm-discount-headline")).toHaveTextContent("across 1 of 2 lines");
    });

    // Literal labels, not a map over the same constant SalesPage renders: that
    // comparison moves with any rename and would stay green. The wire VALUES
    // are pinned against the C# enum from the other side, by
    // DiscountReasonVocabularyTests.
    it("offers every reason, labelled, most routine first", async () => {
      await openBelowListAndAsk();

      const radios = within(dialog()).getAllByRole("radio");
      expect(radios.map((r) => r.getAttribute("value"))).toEqual([
        "Volume", "DamagedStock", "LongStandingCustomer", "ManagerApproved", "Other",
      ]);
      expect(radios.map((r) => r.closest("label")?.textContent)).toEqual([
        "Volume", "Damaged stock", "Long-standing customer", "Manager approved", "Other",
      ]);
    });

    it("sends the chosen reason with the confirm", async () => {
      await openBelowListAndAsk();
      vi.mocked(confirmOrder).mockResolvedValue(undefined as never);
      mockGetOrder.mockResolvedValue({ ...DRAFT_TWO, status: "Confirmed" });

      fireEvent.click(reason("DamagedStock"));
      await act(async () => { fireEvent.click(accept()); });

      expect(vi.mocked(confirmOrder)).toHaveBeenCalledWith(
        DRAFT_TWO.id, { discountReasonCode: "DamagedStock" }, expect.any(String));
    });

    it("sends a note when one is typed", async () => {
      await openBelowListAndAsk();
      vi.mocked(confirmOrder).mockResolvedValue(undefined as never);
      mockGetOrder.mockResolvedValue({ ...DRAFT_TWO, status: "Confirmed" });

      fireEvent.click(reason("Other"));
      fireEvent.change(
        within(dialog()).getByRole("textbox", { name: i18n.t("sales:discountReasonNoteLabel") }),
        { target: { value: "  agreed with the buyer  " } });
      await act(async () => { fireEvent.click(accept()); });

      expect(vi.mocked(confirmOrder)).toHaveBeenCalledWith(
        DRAFT_TWO.id,
        { discountReasonCode: "Other", discountReasonNote: "agreed with the buyer" },
        expect.any(String));
    });

    it("refuses to confirm with no reason chosen, and keeps the dialog open", async () => {
      await openBelowListAndAsk();

      await act(async () => { fireEvent.click(accept()); });

      expect(within(dialog()).getByText(i18n.t("sales:discountReasonRequired"))).toBeInTheDocument();
      expect(vi.mocked(confirmOrder)).not.toHaveBeenCalled();
    });

    it("demands a note for Other, inline, without losing the chosen reason", async () => {
      await openBelowListAndAsk();

      fireEvent.click(reason("Other"));
      await act(async () => { fireEvent.click(accept()); });

      expect(within(dialog()).getByText(i18n.t("sales:discountReasonNoteRequired"))).toBeInTheDocument();
      expect(vi.mocked(confirmOrder)).not.toHaveBeenCalled();
      expect(reason("Other")).toBeChecked();
    });

    it("takes the other reasons with no note", async () => {
      await openBelowListAndAsk();
      vi.mocked(confirmOrder).mockResolvedValue(undefined as never);
      mockGetOrder.mockResolvedValue({ ...DRAFT_TWO, status: "Confirmed" });

      fireEvent.click(reason("Volume"));
      await act(async () => { fireEvent.click(accept()); });

      expect(vi.mocked(confirmOrder)).toHaveBeenCalledWith(
        DRAFT_TWO.id, { discountReasonCode: "Volume" }, expect.any(String));
    });

    it("confirms nothing when the dialog is dismissed", async () => {
      await openBelowListAndAsk();

      await act(async () => {
        fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
      });

      expect(vi.mocked(confirmOrder)).not.toHaveBeenCalled();
    });

    it("shows the stored reason on the confirmed order and in the Orders list", async () => {
      const confirmed: SalesOrder = {
        ...DRAFT_TWO, status: "Confirmed",
        discountReasonCode: "ManagerApproved", discountReasonNote: "signed off by Ana",
      };
      await openOrder(confirmed, /Grade A Dozen/);

      expect(screen.getByTestId("order-discount-reason")).toHaveTextContent(
        i18n.t("sales:discountReasonSummaryWithNote", {
          reason: i18n.t("enums:discountReason.ManagerApproved"),
          note: "signed off by Ana",
        }));
      expect(screen.getByTestId("row-discount-reason")).toHaveTextContent(
        i18n.t("enums:discountReason.ManagerApproved"));
    });

    it("renders the reason without a note when none was recorded", async () => {
      const confirmed: SalesOrder = {
        ...DRAFT_TWO, status: "Confirmed",
        discountReasonCode: "Volume", discountReasonNote: null,
      };
      await openOrder(confirmed, /Grade A Dozen/);

      expect(screen.getByTestId("order-discount-reason")).toHaveTextContent(
        i18n.t("sales:discountReasonSummary", {
          reason: i18n.t("enums:discountReason.Volume"),
        }));
    });

    // No backfill: an order confirmed before #721 has no reason, and the screen
    // must say nothing rather than imply the order took no discount.
    it("shows nothing for an order confirmed before the reason existed", async () => {
      await openOrder({ ...DRAFT_TWO, status: "Confirmed" }, /Grade A Dozen/);

      expect(screen.queryByTestId("order-discount-reason")).not.toBeInTheDocument();
      expect(screen.queryByTestId("row-discount-reason")).not.toBeInTheDocument();
    });
  });

  it("leaves the draft alone when the cancel is dismissed", async () => {
    await openOrder(DRAFT_TWO, /Grade A Dozen/);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel draft" }));
    });

    expect(dialog()).toHaveAccessibleName("Cancel this draft?");
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(vi.mocked(cancelOrder)).not.toHaveBeenCalled();
    // The draft is still open and still workable — dismissing is not a dead end.
    expect(screen.getByRole("button", { name: "Cancel draft" })).toBeEnabled();
  });

  it("refuses a blank void reason inline, then sends the trimmed one", async () => {
    await openOrder(CONFIRMED, /Grade A Dozen/);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Void order/ }));
    });

    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Void order" }));
    });
    expect(screen.getByText("A reason is required.")).toBeInTheDocument();
    expect(vi.mocked(voidOrder)).not.toHaveBeenCalled();

    vi.mocked(voidOrder).mockResolvedValue(undefined as never);
    mockGetOrder.mockResolvedValue({ ...CONFIRMED, status: "Voided", voidReason: "double sold" });
    fireEvent.change(within(dialog()).getByRole("textbox", { name: "Reason *" }),
      { target: { value: "  double sold  " } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Void order" }));
    });

    expect(vi.mocked(voidOrder)).toHaveBeenCalledWith("o9", "double sold", expect.any(String));
  });

  it("voids a payment with its own reason and loaded version", async () => {
    mockListOrderPayments.mockResolvedValue({
      items: [{
        id: "pay1", salesOrderId: "o9", customerId: "c1", amountMinorUnits: 500, currencyCode: "USD",
        currencyMinorUnit: 2, method: "Cash", paymentDate: "2026-07-20",
        referenceNumber: null, note: null, voided: false, voidReason: null, version: 3,
      }],
      paidMinorUnits: 500, outstandingMinorUnits: 2400, totalMinorUnits: 2900,
      currencyCode: "USD", currencyMinorUnit: 2,
    });
    await openOrder(CONFIRMED, /Grade A Dozen/);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "void" }));
    });
    expect(dialog()).toHaveAccessibleName("Void this payment?");

    vi.mocked(voidPayment).mockResolvedValue(undefined as never);
    fireEvent.change(within(dialog()).getByRole("textbox", { name: "Reason *" }),
      { target: { value: "posted to the wrong order" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Void payment" }));
    });

    expect(vi.mocked(voidPayment)).toHaveBeenCalledWith(
      "pay1", { version: 3, reason: "posted to the wrong order" }, expect.any(String));
  });
});

// #236 — the pending-state migration. Every held flight uses a deferred
// promise (same idiom as client.test.ts): assert what the screen shows BEFORE
// the request settles, no timing guesses.
describe("SalesPage pending states (#236)", () => {
  function deferred<T>() {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  const CONFIRMED_PAID: SalesOrder = {
    ...draftEmpty(2, "USD", "o9"), referenceNumber: "SO-9", status: "Confirmed",
    totalMinorUnits: 2900, items: [ITEM_A],
  };
  const payment = (id: string, ref: string) => ({
    id, salesOrderId: "o9", customerId: "c1", amountMinorUnits: 500, currencyCode: "USD",
    currencyMinorUnit: 2, method: "Cash", paymentDate: "2026-07-20",
    referenceNumber: ref, note: null, voided: false, voidReason: null, version: 1,
  });

  it("spins only the voided payment's own button; every other verb disables without aria-busy", async () => {
    mockListOrderPayments.mockResolvedValue({
      items: [payment("pay1", "R1"), payment("pay2", "R2")],
      paidMinorUnits: 1000, outstandingMinorUnits: 1900, totalMinorUnits: 2900,
      currencyCode: "USD", currencyMinorUnit: 2,
    });
    const gate = deferred<void>();
    vi.mocked(voidPayment).mockReturnValue(gate.promise as never);
    await openOrder(CONFIRMED_PAID, /Grade A Dozen/);

    await act(async () => {
      fireEvent.click(within(screen.getByRole("row", { name: /R1/ })).getByRole("button", { name: "void" }));
    });
    fireEvent.change(within(dialog()).getByRole("textbox", { name: "Reason *" }), { target: { value: "wrong order" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Void payment" }));
    });

    // The clicked verb is the ONE pending indicator… (the askReason dialog is
    // still finishing its exit transition, so the page behind it is
    // aria-hidden — every page-level query below needs `hidden: true`.)
    const voidR1 = within(screen.getByRole("row", { name: /R1/, hidden: true }))
      .getByRole("button", { name: "void", hidden: true });
    expect(voidR1).toHaveAttribute("aria-busy", "true");
    expect(voidR1).toBeDisabled();
    // …while the sibling row's same verb, and the order's own void, merely
    // disable — a second spinner would lie about what is being worked on.
    const voidR2 = within(screen.getByRole("row", { name: /R2/, hidden: true }))
      .getByRole("button", { name: "void", hidden: true });
    expect(voidR2).toBeDisabled();
    expect(voidR2).not.toHaveAttribute("aria-busy");
    const voidOrderButton = screen.getByRole("button", { name: /Void order/, hidden: true });
    expect(voidOrderButton).toBeDisabled();
    expect(voidOrderButton).not.toHaveAttribute("aria-busy");

    await act(async () => { gate.resolve(); });
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
    await waitFor(() => expect(screen.getByRole("button", { name: /Void order/ })).toBeEnabled());
  });

  it("spins only the removed line's own verb on a row that carries two", async () => {
    const gate = deferred<void>();
    vi.mocked(removeOrderItem).mockReturnValue(gate.promise as never);
    const rowA = await openOrder(DRAFT_TWO, /Grade A Dozen/);

    await act(async () => {
      fireEvent.click(within(rowA).getByRole("button", { name: "remove" }));
    });

    const rowANow = screen.getByRole("row", { name: /Grade A Dozen/ });
    const removeA = within(rowANow).getByRole("button", { name: "remove" });
    expect(removeA).toHaveAttribute("aria-busy", "true");
    expect(removeA).toBeDisabled();
    // The SAME row's other verb disables without spinning…
    const editA = within(rowANow).getByRole("button", { name: "edit" });
    expect(editA).toBeDisabled();
    expect(editA).not.toHaveAttribute("aria-busy");
    // …as does the sibling row's copy of the clicked verb.
    const removeB = within(screen.getByRole("row", { name: /Grade B Tray/ })).getByRole("button", { name: "remove" });
    expect(removeB).toBeDisabled();
    expect(removeB).not.toHaveAttribute("aria-busy");

    await act(async () => { gate.resolve(); });
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it("closes the New order dialog only after the held create settles — nothing left busy, no act warning", async () => {
    const errorSpy = vi.spyOn(console, "error");
    const order = draftEmpty(2, "USD");
    const gate = deferred<{ id: string }>();
    mockCreateOrder.mockReturnValue(gate.promise as never);
    mockGetOrder.mockResolvedValue(order);
    await renderReady();

    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    });

    // Held: the dialog stays up and its submit is the pending indicator.
    const submit = within(dialog()).getByRole("button", { name: "New draft order" });
    expect(submit).toHaveAttribute("aria-busy", "true");
    expect(submit).toBeDisabled();

    await act(async () => { gate.resolve({ id: order.id }); });

    // Close + busy-clear land together (React batching, pinned here): no
    // stale pending scope anywhere on the screen, and the dialog itself is
    // gone once MUI's exit transition finishes.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    await screen.findByRole("heading", { name: new RegExp(order.referenceNumber) });
    expect(errorSpy.mock.calls.filter(([first]) => String(first).includes("act("))).toEqual([]);
    errorSpy.mockRestore();
  });
});

// #494 — the record-history column is a shared component, well tested on its
// own; what is NOT tested by that unit suite is the per-page WIRING that hands
// it the CORRECT row's history object. A page passing the wrong variable (a
// different row, or a stray constant) would go uncaught otherwise.
describe("SalesPage record history column (#494)", () => {
  it("shows the record history column for the row that has one", async () => {
    const HISTORY_ORDER: SalesOrder = {
      ...draftEmpty(2, "USD", "o-hist"), ...RECORD_HISTORY, referenceNumber: "SO-HIST",
    };
    mockListOrders.mockResolvedValue([DRAFT_TWO, HISTORY_ORDER]);
    await renderReady();

    const historyRow = screen.getByRole("row", { name: /SO-HIST/ });
    // #653 — the visible line shows the CHANGER (the more recent event);
    // both facts still live in the title, unchanged from #494.
    expect(within(historyRow).getByText(/bo/)).toBeInTheDocument();
    // getByTitle normalizes whitespace by default, so the embedded newline
    // collapses to a single space here even though the DOM attribute keeps it.
    expect(within(historyRow).getByTitle(
      "Created by ana@farm.test on 2026-05-01 08:00:00 Last changed by bo@farm.test on 2026-05-03 14:30:00",
    )).toBeInTheDocument();

    // The OTHER row must not carry the history row's data — this is what
    // catches every row being wired to the same object.
    const otherRow = screen.getByRole("row", { name: /SO-2/ });
    expect(within(otherRow).queryByTitle(/./)).not.toBeInTheDocument();
  });
});

// #493 — full audit trail, distinct from the two-point summary above.
describe("SalesPage audit history link (#493)", () => {
  it("links each row to its own entity-scoped audit history", async () => {
    mockListOrders.mockResolvedValue([DRAFT_TWO]);
    await renderReady();
    const row = screen.getByRole("row", { name: /SO-2/ });
    expect(within(row).getByRole("link", { name: "Audit history" }))
      .toHaveAttribute("href", "/audit?entityId=o2");
  });

  // codex review of #516 — /api/v1/audit is AdminOnly; the Sales role (which
  // can view and settle orders here) would otherwise hit a 403.
  it("hides the link from a non-admin", async () => {
    mockListOrders.mockResolvedValue([DRAFT_TWO]);
    renderWithProviders(<SalesPage />, { token: { sub: "u1", role: "Sales" } });
    await screen.findByRole("row", { name: /SO-2/ });
    expect(screen.queryByRole("link", { name: "Audit history" })).not.toBeInTheDocument();
  });
});

// #512 US4 (T043/T052) — an order row's own customerName is null (the
// customer left the caller's tenant scope between reads), even though the
// SAME id is present in the page's own capped customer catalog under a
// DIFFERENT-looking name. The row must show the translated unavailable
// label, never that catalog substitution and never a raw id fragment.
describe("SalesPage row-owned customer name (#512 US4)", () => {
  it("a row whose own customerName is null shows the translated unavailable label — never the catalog's name for that id, never an id fragment", async () => {
    const GONE: SalesOrder = { ...DRAFT_TWO, id: "o-gone", customerName: null };
    mockListOrders.mockResolvedValue([GONE]);
    await renderReady();

    const row = screen.getByRole("row", { name: /SO-2/ });
    expect(within(row).getByText(i18n.t("sales:rowCustomerUnavailable"))).toBeInTheDocument();
    expect(within(row).queryByText("Acme Eggs")).not.toBeInTheDocument();
    expect(within(row).queryByText("c1")).not.toBeInTheDocument();
  });

  // page-adoption.md: "active order heading uses row-owned customer" — the
  // SAME rowCustomerName function, exercised at its OTHER call site.
  it("the active order panel's heading shows the translated unavailable label when the order's own customerName is null", async () => {
    const GONE: SalesOrder = { ...DRAFT_TWO, id: "o-gone2", referenceNumber: "SO-GONE", customerName: null };
    await renderReady();
    await createDraft(GONE);

    const heading = screen.getByRole("heading", { name: /SO-GONE/ });
    expect(heading).toHaveTextContent(i18n.t("sales:rowCustomerUnavailable"));
    expect(heading).not.toHaveTextContent("Acme Eggs");
  });
});

// #512 US5 (T055, FR-045..050) — the canonical `customerId` URL identity is
// the sole truth for the Sales customer filter: validation/normalization,
// select/clear preserving unrelated keys, malformed absence, unavailable
// Retry/Clear, Back/Forward, and synchronous stale-row hiding.
describe("SalesPage URL-owned customer filter (#512 US5)", () => {
  it("shows a neutral loading label while a URL customer is still resolving", async () => {
    let resolveCustomer!: (customer: Customer) => void;
    mockGetCustomer.mockReturnValue(new Promise((resolve) => { resolveCustomer = resolve; }));
    await renderReady(`/sales?customerId=${GUID_A}`);

    const trigger = () => screen.getByRole("textbox", { name: "Customer" });
    expect(trigger()).toHaveValue(i18n.t("namedEntityPicker:loading"));
    expect(trigger()).not.toHaveValue(i18n.t("sales:filterCustomerUnavailable"));

    await act(async () => { resolveCustomer(CUSTOMER_A); });
    await waitFor(() => expect(trigger()).toHaveValue("Filtered Farm A"));
  });

  it("normalizes a mixed-case canonical GUID to lowercase before requesting and resolving — direct navigation is the source of truth", async () => {
    const MIXED = GUID_A.toUpperCase();
    mockGetCustomer.mockResolvedValue(CUSTOMER_A);
    await renderReady(`/sales?customerId=${MIXED}`);

    await waitFor(() => expect(mockGetCustomer).toHaveBeenCalledWith(GUID_A));
    expect(mockGetCustomer).not.toHaveBeenCalledWith(MIXED);
    await waitFor(() => expect(mockListOrders).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: GUID_A })));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Customer" })).toHaveValue("Filtered Farm A"));
  });

  it("treats a malformed customerId as absent — no filtered request, no exact GET, trigger shows All", async () => {
    await renderReady(`/sales?customerId=${GUID_MALFORMED}`);

    expect(mockGetCustomer).not.toHaveBeenCalled();
    await waitFor(() => expect(mockListOrders).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: undefined })));
    expect(screen.getByRole("textbox", { name: "Customer" })).toHaveValue(i18n.t("sales:allOption"));
  });

  it("selecting a customer sets customerId while preserving unrelated query keys", async () => {
    mockListCustomers.mockResolvedValue([CUSTOMER_A, CUSTOMER_B]);
    await renderReadyWithProbe("/sales?status=Draft&foo=bar");

    fireEvent.click(screen.getByRole("textbox", { name: "Customer" }));
    const option = await screen.findByRole("option", { name: "Filtered Farm A" });
    fireEvent.click(option);

    await waitFor(() => expect(probeSearch()).toContain(`customerId=${GUID_A}`));
    expect(probeSearch()).toContain("status=Draft");
    expect(probeSearch()).toContain("foo=bar");
  });

  it("clearing the filter removes only customerId, preserving unrelated query keys", async () => {
    mockGetCustomer.mockResolvedValue(CUSTOMER_A);
    await renderReadyWithProbe(`/sales?customerId=${GUID_A}&status=Draft`);
    const trigger = () => screen.getByRole("textbox", { name: "Customer" });
    await waitFor(() => expect(trigger()).toHaveValue("Filtered Farm A"));

    fireEvent.click(trigger());
    fireEvent.click(await screen.findByRole("button", { name: i18n.t("namedEntityPicker:clear") }));

    await waitFor(() => expect(probeSearch()).not.toContain("customerId"));
    expect(probeSearch()).toContain("status=Draft");
  });

  it("closes the customer filter on Escape or an outside pointer without changing the URL", async () => {
    await renderReadyWithProbe("/sales?foo=bar");

    fireEvent.click(screen.getByRole("textbox", { name: i18n.t("sales:customer") }));
    const input = await screen.findByRole("combobox", { name: i18n.t("sales:customer") });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("combobox", { name: i18n.t("sales:customer") })).not.toBeInTheDocument();
    expect(probeSearch()).toContain("foo=bar");

    fireEvent.click(screen.getByRole("textbox", { name: i18n.t("sales:customer") }));
    await screen.findByRole("combobox", { name: i18n.t("sales:customer") });
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("combobox", { name: i18n.t("sales:customer") })).not.toBeInTheDocument();
    expect(probeSearch()).toContain("foo=bar");
  });

  it("a well-formed but inaccessible customerId enters unavailable with Retry — never rewritten to All, never a raw id", async () => {
    mockGetCustomer.mockRejectedValueOnce(new Error("not found"));
    await renderReady(`/sales?customerId=${GUID_A}`);

    const trigger = () => screen.getByRole("textbox", { name: "Customer" });
    const unavailableLabel = i18n.t("sales:filterCustomerUnavailable");
    await waitFor(() => expect(trigger()).toHaveValue(unavailableLabel));
    expect(screen.queryByText(GUID_A)).not.toBeInTheDocument();
    // Neither rewritten to All nor silently dropped — the URL still carries it.
    expect(trigger()).not.toHaveValue(i18n.t("sales:allOption"));

    const retryBtn = screen.getByRole("button", { name: i18n.t("namedEntityPicker:retry") });
    mockGetCustomer.mockResolvedValueOnce(CUSTOMER_A);
    fireEvent.click(retryBtn);
    await waitFor(() => expect(trigger()).toHaveValue("Filtered Farm A"));

  });

  it("clear is available while the filter is unavailable, not just once something is committed", async () => {
    mockGetCustomer.mockRejectedValueOnce(new Error("not found"));
    await renderReadyWithProbe(`/sales?customerId=${GUID_A}`);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Customer" })).toHaveValue(i18n.t("sales:filterCustomerUnavailable")));

    const clearBtn = await screen.findByRole("button", { name: i18n.t("namedEntityPicker:clear") });
    fireEvent.click(clearBtn);
    await waitFor(() => expect(probeSearch()).not.toContain("customerId"));
  });

  it("Back restores the prior URL identity and its filtered rows; Forward restores the newer one", async () => {
    mockGetCustomer.mockImplementation(async (id: string) => id === GUID_A ? CUSTOMER_A : CUSTOMER_B);
    mockListOrders.mockImplementation(async (p?: { customerId?: string }) =>
      p?.customerId === GUID_A ? [{ ...DRAFT_TWO, id: "oa", referenceNumber: "SO-A", customerName: "Filtered Farm A" }]
        : p?.customerId === GUID_B ? [{ ...DRAFT_TWO, id: "ob", referenceNumber: "SO-B", customerName: "Filtered Farm B" }]
        : []);
    await renderReadyWithProbe(`/sales?customerId=${GUID_A}`);
    await screen.findByRole("row", { name: /SO-A/ });

    await act(async () => { await capturedNavigate!(`/sales?customerId=${GUID_B}`); });
    await screen.findByRole("row", { name: /SO-B/ });
    expect(screen.queryByRole("row", { name: /SO-A/ })).not.toBeInTheDocument();

    await act(async () => { await capturedNavigate!(-1); }); // Back
    await screen.findByRole("row", { name: /SO-A/ });
    expect(screen.queryByRole("row", { name: /SO-B/ })).not.toBeInTheDocument();

    await act(async () => { await capturedNavigate!(1); }); // Forward
    await screen.findByRole("row", { name: /SO-B/ });
    expect(screen.queryByRole("row", { name: /SO-A/ })).not.toBeInTheDocument();
  });

  it("hides the previous identity's rows and trigger name SYNCHRONOUSLY on a URL identity change — never a paint of stale data under the new id", async () => {
    let releaseB!: (rows: SalesOrder[]) => void;
    mockGetCustomer.mockImplementation(async (id: string) => id === GUID_A ? CUSTOMER_A : CUSTOMER_B);
    mockListOrders.mockImplementation(async (p?: { customerId?: string }) => {
      if (p?.customerId === GUID_A) return [{ ...DRAFT_TWO, id: "oa", referenceNumber: "SO-A", customerName: "Filtered Farm A" }];
      if (p?.customerId === GUID_B) return new Promise<SalesOrder[]>((r) => { releaseB = r; });
      return [];
    });
    await renderReadyWithProbe(`/sales?customerId=${GUID_A}`);
    await screen.findByRole("row", { name: /SO-A/ });
    const trigger = () => screen.getByRole("textbox", { name: "Customer" });
    await waitFor(() => expect(trigger()).toHaveValue("Filtered Farm A"));

    // Navigate to B; its list read is HELD. Neither the A row nor the A
    // trigger name may still be on screen — synchronous hide, not "hidden
    // once B's request settles."
    let navigation!: void | Promise<void>;
    act(() => { navigation = capturedNavigate!(`/sales?customerId=${GUID_B}`); });
    expect(screen.queryByRole("row", { name: /SO-A/ })).not.toBeInTheDocument();
    expect(trigger()).not.toHaveValue("Filtered Farm A");
    await act(async () => { await navigation; });

    await act(async () => { releaseB([{ ...DRAFT_TWO, id: "ob", referenceNumber: "SO-B", customerName: "Filtered Farm B" }]); });
    await screen.findByRole("row", { name: /SO-B/ });
  });
});

// #1183 — a line change moves the order's total, so its Orders list row must
// re-read too, not only the open panel.
describe("SalesPage Orders list row after a line change (#1183)", () => {
  const AFTER: SalesOrder = { ...DRAFT_TWO, totalMinorUnits: 3800 };
  const listRow = () => screen.getByRole("row", { name: /SO-2/ });

  it.each([
    ["add", async () => {
      mockAddOrderItem.mockResolvedValue({ orderId: "o2", itemId: "new" });
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Add line" })); });
    }],
    ["inline edit", async () => {
      mockUpdateOrderItem.mockResolvedValue(undefined as never);
      fireEvent.click(within(screen.getByRole("row", { name: /Grade A Dozen/ })).getByRole("button", { name: "edit" }));
      const editRow = screen.getByRole("row", { name: /Grade A Dozen/ });
      fireEvent.change(within(editRow).getByRole("spinbutton", { name: "Edit quantity" }), { target: { value: "6" } });
      await act(async () => { fireEvent.click(within(editRow).getByRole("button", { name: "save" })); });
    }],
    ["remove", async () => {
      vi.mocked(removeOrderItem).mockResolvedValue(undefined as never);
      await act(async () => {
        fireEvent.click(within(screen.getByRole("row", { name: /Grade A Dozen/ })).getByRole("button", { name: "remove" }));
      });
    }],
  ])("refreshes the row's total after %s", async (_name, mutate) => {
    await openOrder(DRAFT_TWO, /Grade A Dozen/);
    expect(within(listRow()).getByText("$29.00")).toBeInTheDocument();

    mockListOrders.mockResolvedValue([AFTER]);
    mockGetOrder.mockResolvedValue(AFTER);
    await mutate();

    await waitFor(() => expect(within(listRow()).getByText("$38.00")).toBeInTheDocument());
    expect(within(listRow()).queryByText("$29.00")).not.toBeInTheDocument();
  });
});

describe("SalesPage mount and post-write refresh races (#1606)", () => {
  it("does not let a slow initial conversions read overwrite a newer post-rejection refresh", async () => {
    let releaseMountConversions!: (c: EggUnitConversion[]) => void;
    mockListEggUnitConversions
      .mockReturnValueOnce(new Promise<EggUnitConversion[]>((r) => { releaseMountConversions = r; }))
      .mockResolvedValueOnce([{ id: "cv2", unitCode: "Dozen", eggsPerUnit: 6, active: true, version: 2 }]);

    await renderReady();
    await createDraft(draftEmpty(2, "USD"));
    mockAddOrderItem.mockRejectedValueOnce(new ApiError(422, "SalesOrder.UnitDefinitionChanged",
      "The eggs-per-unit definition for 'Dozen' is now 6, not 12."));

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Add line" })); });
    expect(await screen.findByText("= 180 eggs")).toBeInTheDocument();

    await act(async () => {
      releaseMountConversions([{ id: "cv1", unitCode: "Dozen", eggsPerUnit: 12, active: true, version: 1 }]);
    });

    expect(screen.queryByText("= 180 eggs")).not.toBeNull();
    expect(screen.queryByText("= 360 eggs")).toBeNull();
  });

  it("does not let an earlier post-rejection product refresh overwrite a newer one", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    let releaseFirstRefresh!: (p: Product[]) => void;
    mockAddOrderItem
      .mockRejectedValueOnce(new ApiError(422, "SalesOrder.ListPriceChanged", "Price moved to 400."))
      .mockRejectedValueOnce(new ApiError(422, "SalesOrder.ListPriceChanged", "Price moved to 999."))
      .mockResolvedValueOnce({ orderId: "o1", itemId: "new" });
    mockListProducts
      .mockReturnValueOnce(new Promise<Product[]>((r) => { releaseFirstRefresh = r; }))
      .mockResolvedValueOnce([{ ...PRODUCT_A, defaultPriceMinorUnits: 999 }, PRODUCT_B]);

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Add line" })); });
    expect(await screen.findByText(/Price moved to 400/)).toBeInTheDocument();

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Add line" })); });
    expect(await screen.findByText(/Price moved to 999/)).toBeInTheDocument();

    await act(async () => {
      releaseFirstRefresh([{ ...PRODUCT_A, defaultPriceMinorUnits: 400 }, PRODUCT_B]);
    });

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Add line" })); });
    expect(mockAddOrderItem.mock.calls[2][1]).toMatchObject({ expectedListUnitPriceMinorUnits: 999 });
  });
});
