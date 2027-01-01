import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, fireEvent, act, waitFor } from "@testing-library/react";
import i18n from "../../i18n";
import { en } from "../../i18n/en";
import { addOrderItem, cancelOrder, confirmOrder, listOrderPayments, removeOrderItem, updateOrderItem, voidOrder, voidPayment } from "../../api/cluckwork";
import type { OrderPayments, SalesOrder } from "../../api/cluckwork";
import { ApiError } from "../../api/client";
import {
  CUSTOMER,
  DRAFT_TWO,
  ITEM_A,
  ITEM_B,
  PRODUCT_A,
  createDraft,
  dialog,
  draftEmpty,
  mockAddOrderItem,
  mockCreateOrder,
  mockGetOrder,
  mockListOrderPayments,
  mockListOrders,
  mockRecordPayment,
  mockUpdateOrderItem,
  openOrder,
  renderReady,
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

// #474 — the screen renders the error paragraph three times: once per dialog
// and once for the page. All three carried the PAGE's guard (`!creatingOrder &&
// !paying`), which is false exactly when the dialog holding that copy is open —
// so a mutation that failed under a dialog cleared its spinner and said
// nothing. The dialog copies are guarded by the Dialog itself (it renders
// nothing while closed), and the page copy keeps the suppression so the message
// is never duplicated.
describe("SalesPage in-dialog errors (#474)", () => {
  it("shows a failed create-order inside the new-order dialog", async () => {
    await renderReady();
    mockCreateOrder.mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "Order date cannot be in the future."));

    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    });

    // The dialog stays up (a throw keeps it open) and now says why.
    expect(within(dialog()).getByText("Order date cannot be in the future.")).toBeInTheDocument();
    // Exactly one copy: the page-level paragraph stays suppressed behind the
    // open dialog, so a fix that simply dropped the page guard fails here.
    expect(screen.getAllByText("Order date cannot be in the future.")).toHaveLength(1);
  });

  // codex review of this branch. Both of these are about MONEY, which is why
  // they are pinned rather than argued about.
  it("still announces a payment that succeeded after its dialog was abandoned", async () => {
    // #477 calls this message "stray". It is not: the money was recorded.
    // Withholding the confirmation because the user closed the dialog leaves
    // them believing it did not happen, and the likely next act is paying twice.
    mockListOrderPayments.mockResolvedValue({
      items: [], paidMinorUnits: 0, outstandingMinorUnits: 12000, totalMinorUnits: 12000,
      currencyCode: "BHD", currencyMinorUnit: 3,
    });
    await openOrder(
      { ...draftEmpty(3, "BHD", "o9"), referenceNumber: "SO-9", status: "Confirmed", totalMinorUnits: 12000, items: [ITEM_A] },
      /Grade A Dozen/);
    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }));

    let resolvePay!: (v: unknown) => void;
    mockRecordPayment.mockReturnValueOnce(new Promise((res) => { resolvePay = res; }) as never);
    fireEvent.change(within(dialog()).getByLabelText(/Amount/), { target: { value: "5" } });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Record payment" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await act(async () => { resolvePay({}); });

    expect(screen.getByText("Payment recorded.")).toBeInTheDocument(); // the catalogue string ends in a period
  });

  it("starts a new payment session with an empty amount", async () => {
    // An attempt abandoned and then succeeded leaves its amount in the field
    // otherwise — ready to be sent again under a fresh key, which is a second
    // payment of money already taken.
    mockListOrderPayments.mockResolvedValue({
      items: [], paidMinorUnits: 0, outstandingMinorUnits: 12000, totalMinorUnits: 12000,
      currencyCode: "BHD", currencyMinorUnit: 3,
    });
    await openOrder(
      { ...draftEmpty(3, "BHD", "o9"), referenceNumber: "SO-9", status: "Confirmed", totalMinorUnits: 12000, items: [ITEM_A] },
      /Grade A Dozen/);
    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }));

    let resolvePay!: (v: unknown) => void;
    mockRecordPayment.mockReturnValueOnce(new Promise((res) => { resolvePay = res; }) as never);
    fireEvent.change(within(dialog()).getByLabelText(/Amount/), { target: { value: "5" } });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Record payment" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await act(async () => { resolvePay({}); });
    // MUI defers the abandoned dialog's DOM removal to its exit transition —
    // wait for it to actually leave before reopening a fresh session.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }));

    expect(within(dialog()).getByLabelText(/Amount/)).toHaveValue(null);
  });

  it("starts a new payment session with the default method", async () => {
    // CodeRabbit: the method is as much part of the abandoned attempt as the
    // amount. Clearing three of the four fields leaves the next payment
    // preselected with a method it was never given.
    mockListOrderPayments.mockResolvedValue({
      items: [], paidMinorUnits: 0, outstandingMinorUnits: 12000, totalMinorUnits: 12000,
      currencyCode: "BHD", currencyMinorUnit: 3,
    });
    await openOrder(
      { ...draftEmpty(3, "BHD", "o9"), referenceNumber: "SO-9", status: "Confirmed", totalMinorUnits: 12000, items: [ITEM_A] },
      /Grade A Dozen/);
    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }));

    let resolvePay!: (v: unknown) => void;
    mockRecordPayment.mockReturnValueOnce(new Promise((res) => { resolvePay = res; }) as never);
    fireEvent.change(within(dialog()).getByLabelText(/Amount/), { target: { value: "5" } });
    fireEvent.change(within(dialog()).getByLabelText(/Method/), { target: { value: "BankTransfer" } });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Record payment" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await act(async () => { resolvePay({}); });
    // MUI defers the abandoned dialog's DOM removal to its exit transition —
    // wait for it to actually leave before reopening a fresh session.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }));

    expect(within(dialog()).getByLabelText(/Method/)).toHaveValue("Cash");
  });

  it("shows a failed payment inside the payment dialog", async () => {
    mockListOrderPayments.mockResolvedValue({
      items: [], paidMinorUnits: 0, outstandingMinorUnits: 12000, totalMinorUnits: 12000,
      currencyCode: "BHD", currencyMinorUnit: 3,
    });
    await openOrder(
      { ...draftEmpty(3, "BHD", "o9"), referenceNumber: "SO-9", status: "Confirmed", totalMinorUnits: 12000, items: [ITEM_A] },
      /Grade A Dozen/);
    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }));

    mockRecordPayment.mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "Payment exceeds the outstanding balance."));
    fireEvent.change(within(dialog()).getByLabelText(/Amount/), { target: { value: "99" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Record payment" }));
    });

    expect(within(dialog()).getByText("Payment exceeds the outstanding balance.")).toBeInTheDocument();
    expect(screen.getAllByText("Payment exceeds the outstanding balance.")).toHaveLength(1);
  });

  // Codex review of #476: `error` is ONE state shared by every action on the
  // screen, and neither dialog trigger is disabled while another request is in
  // flight. So an unconditional in-dialog render presents someone else's
  // failure — a payments read, a write started before the dialog opened — as
  // the dialog's own. The error carries the scope that raised it, and each
  // dialog shows only its own.
  const CONFIRMED_9: SalesOrder = {
    ...draftEmpty(2, "USD", "o9"), referenceNumber: "SO-9", status: "Confirmed",
    totalMinorUnits: 2900, items: [ITEM_A],
  };

  it("keeps an unrelated failure out of the new-order dialog", async () => {
    let rejectPayments!: (e: unknown) => void;
    mockListOrderPayments.mockReturnValueOnce(
      new Promise((_, rej) => { rejectPayments = rej; }) as never);
    await openOrder(CONFIRMED_9, /Grade A Dozen/);

    // The trigger is live while that read is still out.
    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => { rejectPayments(new Error("boom")); });

    const message = "Could not load this order's payments.";
    expect(within(dialog()).queryByText(message)).not.toBeInTheDocument();
    // Not swallowed either — it belongs to the page, and says so there.
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it("keeps a panel write's failure out of the new-order dialog", async () => {
    // The other source: not a background read but another WRITE, started
    // before the dialog was opened. Its scope is the one run() was called
    // with, so tagging every failure alike would land it here.
    await openOrder(DRAFT_TWO, /Grade A Dozen/);
    let rejectAdd!: (e: unknown) => void;
    vi.mocked(addOrderItem).mockReturnValue(
      new Promise((_, rej) => { rejectAdd = rej; }) as never);
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));

    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => { rejectAdd(new ApiError(422, "Validation failed", "That product is no longer sellable.")); });

    expect(within(dialog()).queryByText("That product is no longer sellable.")).not.toBeInTheDocument();
    expect(screen.getByText("That product is no longer sellable.")).toBeInTheDocument();
  });

  it("keeps an unrelated failure out of the payment dialog", async () => {
    mockListOrderPayments.mockResolvedValue({
      items: [{
        id: "pay1", salesOrderId: "o9", customerId: "c1", amountMinorUnits: 500,
        currencyCode: "USD", currencyMinorUnit: 2, method: "Cash", paymentDate: "2026-07-20",
        referenceNumber: "R1", note: null, voided: false, voidReason: null, version: 1,
      }],
      paidMinorUnits: 500, outstandingMinorUnits: 2400, totalMinorUnits: 2900,
      currencyCode: "USD", currencyMinorUnit: 2,
    });
    let rejectVoid!: (e: unknown) => void;
    vi.mocked(voidPayment).mockReturnValue(
      new Promise((_, rej) => { rejectVoid = rej; }) as never);
    await openOrder(CONFIRMED_9, /Grade A Dozen/);

    // Start voiding a payment, leave it in flight…
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "void" }));
    });
    fireEvent.change(within(dialog()).getByRole("textbox", { name: "Reason *" }), { target: { value: "wrong order" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Void payment" }));
    });
    // …then open the payment dialog and let the void fail underneath it. The
    // askReason dialog is still finishing its exit transition, so the page's
    // own trigger is aria-hidden until it does.
    fireEvent.click(screen.getByRole("button", { name: "Record payment", hidden: true }));
    await act(async () => { rejectVoid(new ApiError(409, "Conflict", "That payment was already voided.")); });

    expect(within(dialog()).queryByText("That payment was already voided.")).not.toBeInTheDocument();
    expect(screen.getByText("That payment was already voided.")).toBeInTheDocument();
  });

  it("drops the dialog's own error when the dialog is dismissed", async () => {
    // #474's own complaint, the other way round: a message about an abandoned
    // attempt, left on the page after its dialog is gone, "reads as a
    // page-level error with no context". The attempt is over — so is the
    // message.
    await renderReady();
    mockCreateOrder.mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "Order date cannot be in the future."));
    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    });
    expect(within(dialog()).getByText("Order date cannot be in the future.")).toBeInTheDocument();

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByText("Order date cannot be in the future.")).not.toBeInTheDocument();
  });

  it("says nothing when the dialog is dismissed before its write fails", async () => {
    // Codex P2 + pi, same hole: dismissing only cleared an error that had
    // ALREADY landed. A slow request the user gave up on still reported at
    // page level afterwards — the context-free message again, now with the
    // form that explains it gone. Cancel is live during `busy`, and Escape and
    // the backdrop close the dialog too, so this is the ordinary case.
    await renderReady();
    let rejectCreate!: (e: unknown) => void;
    mockCreateOrder.mockReturnValueOnce(new Promise((_, rej) => { rejectCreate = rej; }) as never);
    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await act(async () => {
      rejectCreate(new ApiError(422, "Validation failed", "Order date cannot be in the future."));
    });

    expect(screen.queryByText("Order date cannot be in the future.")).not.toBeInTheDocument();
  });

  it("does not report an abandoned attempt against the session that replaced it", async () => {
    // The dismissal alone is not enough. Nothing gates the trigger on `busy`,
    // so the user can reopen the same dialog while the attempt they gave up on
    // is still out — and its failure would then be shown against the form they
    // are filling in now, describing an attempt that no longer exists.
    await renderReady();
    let rejectCreate!: (e: unknown) => void;
    mockCreateOrder.mockReturnValueOnce(new Promise((_, rej) => { rejectCreate = rej; }) as never);
    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    // The abandoned dialog is still finishing its exit transition, so the
    // page's own trigger is aria-hidden until it does — but the user really
    // can click it that fast, which is exactly the race this test covers.
    fireEvent.click(screen.getByRole("button", { name: "New order", hidden: true })); // second session
    await act(async () => {
      rejectCreate(new ApiError(422, "Validation failed", "Order date cannot be in the future."));
    });

    expect(within(dialog()).queryByText("Order date cannot be in the future.")).not.toBeInTheDocument();
    expect(screen.queryByText("Order date cannot be in the future.")).not.toBeInTheDocument();
  });

  // #477 part 2 — the abandonment marker covers the FAILURE path only. A stale
  // SUCCESS still ran its side effects unconditionally: it swapped the order
  // panel to the abandoned attempt's order and force-closed the dialog the user
  // had reopened and was typing into, discarding what they had entered.
  it("does not let an abandoned attempt's success hijack the session that replaced it", async () => {
    await renderReady();
    let resolveCreate!: (v: { id: string }) => void;
    mockCreateOrder.mockReturnValueOnce(new Promise((res) => { resolveCreate = res; }) as never);
    mockGetOrder.mockResolvedValue(DRAFT_TWO);

    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getByRole("button", { name: "New order", hidden: true })); // second session
    await act(async () => { resolveCreate({ id: DRAFT_TWO.id }); });

    // The session the user is in must survive its predecessor landing.
    expect(screen.queryByRole("dialog")).toBeInTheDocument();
    // …and the panel must not have been swapped to the order they gave up on.
    // Asserted on the READ rather than on rendered text: `setActive` lands in a
    // state update that has not necessarily flushed by the time this line runs,
    // so a `queryByText` here passes while the swap is still queued — it let the
    // panel-swap mutant survive until a diagnostic caught the fetch happening
    // anyway. The fetch is the earliest deterministic evidence of the swap.
    expect(mockGetOrder).not.toHaveBeenCalled();
  });

  // Found by an internal review seat against this fix's own first version: the
  // gate was checked after the POST, then a SECOND await (`getOrder`) ran and
  // its result was written unguarded. The whole bug, shifted one round trip
  // later — the dialog survives, but the panel still gets hijacked.
  it("does not swap the panel when the session is abandoned during the follow-up read", async () => {
    await renderReady();
    let resolveCreate!: (v: { id: string }) => void;
    let resolveGet!: (v: SalesOrder) => void;
    mockCreateOrder.mockReturnValueOnce(new Promise((res) => { resolveCreate = res; }) as never);
    mockGetOrder.mockReturnValueOnce(new Promise((res) => { resolveGet = res; }) as never);

    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    // The POST lands while the user is still in the session that started it, so
    // the first gate passes and the follow-up read begins.
    await act(async () => { resolveCreate({ id: DRAFT_TWO.id }); });

    // Only NOW does the user give up and start again.
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "New order", hidden: true }));
    await act(async () => { resolveGet(DRAFT_TWO); });

    // A REGEX, not the bare string: the panel heading renders
    // "SO-2 — Acme Eggs [Draft]" in one element, and `queryByText("SO-2")`
    // demands the element's whole text equal that — so the exact-string form
    // can never match and the assertion passes whatever the code does. A
    // positive control (a clean create, which SHOULD show the order) proved it
    // vacuous before this was corrected.
    expect(screen.queryByText(/SO-2/)).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeInTheDocument();
  });

  // codex review of this branch: the key was released only AFTER the follow-up
  // read, which can fail. A succeeded POST plus a failed GET therefore stranded
  // a spent key, and the next order replayed the first one — the customer the
  // user actually chose never got an order. The payment path already states
  // this rule ("the key rotates the moment the WRITE lands", #90); create-order
  // did not follow it.
  it("releases the idempotency key when the write succeeds but the follow-up read fails", async () => {
    await renderReady();
    mockCreateOrder.mockResolvedValueOnce({ id: DRAFT_TWO.id } as never);
    mockGetOrder.mockRejectedValueOnce(new ApiError(500, "Server error", "read failed"));

    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    });
    const spentKey = mockCreateOrder.mock.calls[0][1];

    mockCreateOrder.mockResolvedValueOnce({ id: "o9" } as never);
    mockGetOrder.mockResolvedValueOnce(DRAFT_TWO as never);
    // The first dialog stayed open on the failed follow-up read (its own
    // error, not a dismissal), so the page's trigger behind it is genuinely
    // aria-hidden.
    fireEvent.click(screen.getByRole("button", { name: "New order", hidden: true }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    });

    expect(mockCreateOrder).toHaveBeenCalledTimes(2);
    expect(mockCreateOrder.mock.calls[1][1]).not.toBe(spentKey);
  });

  // The POST succeeded, so the attempt is spent whether or not anyone is still
  // watching. Its idempotency key MUST be released: `keys` holds one entry per
  // scope until cleared, so a gate that skipped `clearKey` would make the next
  // order reuse a spent key — the server replays the abandoned order and the
  // customer the user actually chose never gets one.
  it("releases the idempotency key when an abandoned attempt succeeds", async () => {
    await renderReady();
    let resolveCreate!: (v: { id: string }) => void;
    mockCreateOrder.mockReturnValueOnce(new Promise((res) => { resolveCreate = res; }) as never);
    mockGetOrder.mockResolvedValue(DRAFT_TWO);

    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await act(async () => { resolveCreate({ id: DRAFT_TWO.id }); });

    const abandonedKey = mockCreateOrder.mock.calls[0][1];
    mockCreateOrder.mockResolvedValueOnce({ id: "o9" } as never);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    });

    expect(mockCreateOrder).toHaveBeenCalledTimes(2);
    expect(mockCreateOrder.mock.calls[1][1]).not.toBe(abandonedKey);
  });

  it("reports the next attempt after an abandoned one", async () => {
    // The abandonment is per-attempt, not permanent: reopening and failing
    // again must still say so, or the first Cancel would mute the dialog for
    // the rest of the session.
    await renderReady();
    let rejectCreate!: (e: unknown) => void;
    mockCreateOrder.mockReturnValueOnce(new Promise((_, rej) => { rejectCreate = rej; }) as never);
    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await act(async () => { rejectCreate(new ApiError(500, "Server error", "abandoned")); });

    mockCreateOrder.mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "Order date cannot be in the future."));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    });

    expect(within(dialog()).getByText("Order date cannot be in the future.")).toBeInTheDocument();
  });

  it("does not let a background read wipe the open dialog's own message", async () => {
    // Codex, third round: with one slot, a `payments` failure that lands while
    // the dialog is up REPLACES the actionable 422 the user is reading — the
    // form's own explanation vanishes underneath them. The two live in
    // separate state, so neither can overwrite the other.
    let rejectPayments!: (e: unknown) => void;
    mockListOrderPayments.mockReturnValueOnce(
      new Promise((_, rej) => { rejectPayments = rej; }) as never);
    await openOrder(CONFIRMED_9, /Grade A Dozen/);

    mockCreateOrder.mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "Order date cannot be in the future."));
    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    });
    expect(within(dialog()).getByText("Order date cannot be in the future.")).toBeInTheDocument();

    await act(async () => { rejectPayments(new Error("boom")); });

    // Still there, and still the dialog's own.
    expect(within(dialog()).getByText("Order date cannot be in the future.")).toBeInTheDocument();
    // The read's failure is reported too — on the page, where it belongs.
    expect(screen.getByText("Could not load this order's payments.")).toBeInTheDocument();
  });

  it("keeps a page failure the user has not dealt with when a dialog opens", async () => {
    // The other half of the split: opening a form clears what the last attempt
    // at THAT form said, not an unrelated failure standing on the page.
    mockListOrderPayments.mockRejectedValueOnce(new Error("boom"));
    await openOrder(CONFIRMED_9, /Grade A Dozen/);
    expect(await screen.findByText("Could not load this order's payments.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "New order" }));

    expect(screen.getByText("Could not load this order's payments.")).toBeInTheDocument();
    expect(within(dialog()).queryByText("Could not load this order's payments.")).not.toBeInTheDocument();
  });

  it("keeps a page failure while a dialog write runs and fails", async () => {
    // Each attempt clears its OWN slot before it starts. Clearing both would
    // make an unrelated page failure disappear the moment the user tries
    // something else — dismissed by an action that never addressed it.
    mockListOrderPayments.mockRejectedValueOnce(new Error("boom"));
    await openOrder(CONFIRMED_9, /Grade A Dozen/);
    expect(await screen.findByText("Could not load this order's payments.")).toBeInTheDocument();

    mockCreateOrder.mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "Order date cannot be in the future."));
    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    });

    expect(within(dialog()).getByText("Order date cannot be in the future.")).toBeInTheDocument();
    expect(screen.getByText("Could not load this order's payments.")).toBeInTheDocument();
  });

  it("keeps someone else's error when a dialog is dismissed", async () => {
    // Only the dialog's OWN message goes with it. A failure that was never
    // this dialog's is still the page's to report.
    let rejectPayments!: (e: unknown) => void;
    mockListOrderPayments.mockReturnValueOnce(
      new Promise((_, rej) => { rejectPayments = rej; }) as never);
    await openOrder(CONFIRMED_9, /Grade A Dozen/);
    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => { rejectPayments(new Error("boom")); });

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    // The name promised a dismissal; assert one happened, or this passes with
    // Cancel wired to nothing (internal review of #478).
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Could not load this order's payments.")).toBeInTheDocument();
  });

  it("shows a dialog's failure only in the dialog that raised it, even with both open", async () => {
    // I had written "they are modal, so at most one is ever open" in the
    // source and shared one slot between them on that basis. Nothing enforces
    // it: `creatingOrder` and `paying` are independent, and both triggers stay
    // mounted and enabled. Only the CSS backdrop stops a mouse — not a screen
    // reader's virtual cursor, and not a second click racing the paint
    // (internal review of #478).
    mockListOrderPayments.mockResolvedValue({
      items: [], paidMinorUnits: 0, outstandingMinorUnits: 12000, totalMinorUnits: 12000,
      currencyCode: "USD", currencyMinorUnit: 2,
    });
    await openOrder(CONFIRMED_9, /Grade A Dozen/);
    fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
    // The payment dialog is now the topmost of a stack the page's own
    // trigger sits behind, so it needs `hidden: true` to be found.
    fireEvent.click(screen.getByRole("button", { name: "New order", hidden: true }));
    const dialogs = screen.getAllByRole("dialog", { hidden: true });
    expect(dialogs).toHaveLength(2); // the state this fixture exists to cover

    const newOrder = dialogs.find((d) => within(d).queryByRole("button", { name: "New draft order" }))!;
    const payment = dialogs.find((d) => d !== newOrder)!;
    mockCreateOrder.mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "Order date cannot be in the future."));
    await act(async () => {
      fireEvent.click(within(newOrder).getByRole("button", { name: "New draft order" }));
    });

    expect(within(newOrder).getByText("Order date cannot be in the future.")).toBeInTheDocument();
    // The payment form did not fail. It must not say it did.
    expect(within(payment).queryByText("Order date cannot be in the future.")).not.toBeInTheDocument();

    // The other direction — and each form keeps its own. A single slot held
    // one message, so this second failure ERASED the first: the new-order form
    // lost its explanation with nothing happening inside it and no way for the
    // user to know why (internal review of #481). Each dialog owns its entry.
    mockRecordPayment.mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "Payment exceeds the outstanding balance."));
    fireEvent.change(within(payment).getByLabelText(/Amount/), { target: { value: "99" } });
    // `payment` is not the topmost dialog (`newOrder` is still open above
    // it), so its own controls need `hidden: true` too.
    await act(async () => {
      fireEvent.click(within(payment).getByRole("button", { name: "Record payment", hidden: true }));
    });

    expect(within(payment).getByText("Payment exceeds the outstanding balance.")).toBeInTheDocument();
    expect(within(newOrder).queryByText("Payment exceeds the outstanding balance.")).not.toBeInTheDocument();
    expect(within(newOrder).getByText("Order date cannot be in the future.")).toBeInTheDocument();

    // And clearing one entry clears ONE entry: dismissing and reopening the
    // payment form drops its own message and leaves the new-order form's.
    fireEvent.click(within(payment).getByRole("button", { name: "Cancel", hidden: true }));
    // Wait for the dismissed payment dialog to actually leave the DOM (its
    // exit transition), or its own submit button still matches "Record
    // payment" alongside the page trigger.
    await waitFor(() => expect(screen.getAllByRole("dialog", { hidden: true })).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Record payment", hidden: true }));

    const reopened = screen.getAllByRole("dialog", { hidden: true })
      .find((d) => within(d).queryByRole("button", { name: "New draft order", hidden: true }) === null)!;
    expect(within(reopened).queryByText("Payment exceeds the outstanding balance.")).not.toBeInTheDocument();
    expect(within(newOrder).getByText("Order date cannot be in the future.")).toBeInTheDocument();
  });

  it("does not carry a payment failure across to another order", async () => {
    // Codex on #481: the payment form belongs to the OPEN ORDER, but its key
    // does not say so. Per-dialog entries survive longer than the shared slot
    // did, so a failure left behind when the active order changes would be
    // shown against a different order's money — the worst possible place for a
    // message about a wrong amount.
    mockListOrderPayments.mockResolvedValue({
      items: [], paidMinorUnits: 0, outstandingMinorUnits: 12000, totalMinorUnits: 12000,
      currencyCode: "USD", currencyMinorUnit: 2,
    });
    await openOrder(CONFIRMED_9, /Grade A Dozen/);
    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }));
    mockRecordPayment.mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "Payment exceeds the outstanding balance."));
    fireEvent.change(within(dialog()).getByLabelText(/Amount/), { target: { value: "99" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Record payment" }));
    });
    expect(within(dialog()).getByText("Payment exceeds the outstanding balance.")).toBeInTheDocument();

    // Open a different confirmed order while that message is still up. The
    // payment dialog is still open, so the row's own trigger is aria-hidden.
    mockGetOrder.mockResolvedValue({ ...CONFIRMED_9, id: "o10", referenceNumber: "SO-10" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "open", hidden: true }));
    });

    expect(screen.queryByText("Payment exceeds the outstanding balance.")).not.toBeInTheDocument();
    // …and the form itself does not reopen on the new order either.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  // #1593 — SO-9's payments read is still out when SO-10 opens. Landing
  // afterwards, it would put SO-9's payment, or SO-9's failure, under SO-10's
  // heading. Each order is its own row, read by id, and SO-10 has a payment of
  // its own that has to survive the late answer.
  const CONFIRMED_10: SalesOrder = { ...CONFIRMED_9, id: "o10", referenceNumber: "SO-10" };
  const onePayment = (salesOrderId: string, referenceNumber: string): OrderPayments => ({
    items: [{
      id: `pay-${salesOrderId}`, salesOrderId, customerId: "c1", amountMinorUnits: 500, currencyCode: "USD",
      currencyMinorUnit: 2, method: "Cash", paymentDate: "2026-07-20",
      referenceNumber, note: null, voided: false, voidReason: null, version: 3,
    }],
    paidMinorUnits: 500, outstandingMinorUnits: 2400, totalMinorUnits: 2900,
    currencyCode: "USD", currencyMinorUnit: 2,
  });
  async function openNineThenTen(heldReadForNine: Promise<OrderPayments>) {
    mockListOrders.mockResolvedValue([CONFIRMED_9, CONFIRMED_10]);
    mockGetOrder.mockImplementation(async (id) => id === CONFIRMED_10.id ? CONFIRMED_10 : CONFIRMED_9);
    mockListOrderPayments.mockImplementation((id) =>
      id === CONFIRMED_9.id ? heldReadForNine : Promise.resolve(onePayment(CONFIRMED_10.id, "PAY-TEN")));
    await renderReady();
    for (const order of [CONFIRMED_9, CONFIRMED_10]) {
      await act(async () => {
        fireEvent.click(within(screen.getByRole("row", { name: new RegExp(order.referenceNumber) }))
          .getByRole("button", { name: en.sales.open }));
      });
      await screen.findByRole("heading", { name: new RegExp(order.referenceNumber) });
    }
    await screen.findByText("PAY-TEN");
  }

  it("does not paint the previous order's payments under the next order", async () => {
    let resolveNine!: (p: OrderPayments) => void;
    await openNineThenTen(new Promise((resolve) => { resolveNine = resolve; }));

    await act(async () => { resolveNine(onePayment(CONFIRMED_9.id, "PAY-STALE")); });
    expect(screen.getByText("PAY-TEN")).toBeInTheDocument();
    expect(screen.queryByText("PAY-STALE")).not.toBeInTheDocument();
  });

  it("does not report the previous order's payments failure under the next order", async () => {
    let rejectNine!: (e: unknown) => void;
    await openNineThenTen(new Promise<never>((_, reject) => { rejectNine = reject; }));

    await act(async () => { rejectNine(new Error("boom")); });
    expect(screen.getByText("PAY-TEN")).toBeInTheDocument();
    expect(screen.queryByText(en.sales.loadPaymentsFailed)).not.toBeInTheDocument();
  });

  it("opens the next order's payment form without the last order's failure", async () => {
    // #479 — until now the trigger cleared the slot on the way in, so this was
    // covered by accident. The clear moved onto the dismissal, and the screen
    // closing the form because the ORDER changed is not a dismissal: without an
    // explicit clear there, a 422 about SO-9's money is sitting in SO-10's form
    // when the user opens it. The test therefore has to REOPEN — the previous
    // test stops at "the message is not on screen", which a closed dialog
    // satisfies whether or not the slot was emptied.
    mockListOrderPayments.mockResolvedValue({
      items: [], paidMinorUnits: 0, outstandingMinorUnits: 12000, totalMinorUnits: 12000,
      currencyCode: "USD", currencyMinorUnit: 2,
    });
    await openOrder(CONFIRMED_9, /Grade A Dozen/);
    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }));
    mockRecordPayment.mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "Payment exceeds the outstanding balance."));
    fireEvent.change(within(dialog()).getByLabelText(/Amount/), { target: { value: "99" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Record payment" }));
    });
    expect(within(dialog()).getByText("Payment exceeds the outstanding balance.")).toBeInTheDocument();

    mockGetOrder.mockResolvedValue({ ...CONFIRMED_9, id: "o10", referenceNumber: "SO-10" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "open", hidden: true }));
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }));

    expect(within(dialog()).queryByText("Payment exceeds the outstanding balance."))
      .not.toBeInTheDocument();
  });

  it("clears the form's last message while its next attempt is in flight", async () => {
    // A form mid-save must not still be showing why the PREVIOUS attempt
    // failed — the user cannot tell whether it is a stale message or the
    // verdict on what they just submitted.
    await renderReady();
    mockCreateOrder.mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "Order date cannot be in the future."));
    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    });
    expect(within(dialog()).getByText("Order date cannot be in the future.")).toBeInTheDocument();

    mockCreateOrder.mockReturnValueOnce(new Promise(() => {}) as never); // never settles
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    });

    expect(within(dialog()).queryByText("Order date cannot be in the future.")).not.toBeInTheDocument();
  });

  it("opening the other dialog leaves the first one's message alone", async () => {
    // The clear is per dialog. Clearing the slot outright would blank a
    // message the OTHER form is still displaying — and the user is still
    // looking at it.
    mockListOrderPayments.mockResolvedValue({
      items: [], paidMinorUnits: 0, outstandingMinorUnits: 12000, totalMinorUnits: 12000,
      currencyCode: "USD", currencyMinorUnit: 2,
    });
    await openOrder(CONFIRMED_9, /Grade A Dozen/);
    mockCreateOrder.mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "Order date cannot be in the future."));
    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    });

    // The new-order dialog is open, so the page's other trigger is
    // aria-hidden; once the payment dialog opens on top, new-order itself
    // becomes the non-topmost (hidden) one.
    fireEvent.click(screen.getByRole("button", { name: "Record payment", hidden: true })); // the other dialog

    const newOrder = screen.getAllByRole("dialog", { hidden: true })
      .find((d) => within(d).queryByRole("button", { name: "New draft order", hidden: true }))!;
    expect(within(newOrder).getByText("Order date cannot be in the future.")).toBeInTheDocument();
  });

  it("reopening a dialog does not show the message its last attempt left", async () => {
    // The dismissal empties the slot (#479 moved it there from the reopen).
    // Without that, a form opens already accusing the user of a mistake they
    // made minutes ago, about a submission they never made this time.
    await renderReady();
    mockCreateOrder.mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "Order date cannot be in the future."));
    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
    });
    expect(within(dialog()).getByText("Order date cannot be in the future.")).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    // The dismissed dialog is still finishing its exit transition, so the
    // page's own trigger is aria-hidden until it does.
    fireEvent.click(screen.getByRole("button", { name: "New order", hidden: true }));

    expect(within(dialog()).queryByText("Order date cannot be in the future.")).not.toBeInTheDocument();
  });

  it("still renders a page-level error with no dialog open", async () => {
    // The panel's own writes are not behind a dialog — their errors must keep
    // landing on the page, which is what the page copy's guard exists for.
    await openOrder(DRAFT_TWO, /Grade A Dozen/);
    vi.mocked(addOrderItem).mockRejectedValueOnce(
      new ApiError(422, "Validation failed", "That product is no longer sellable."));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });

    expect(screen.getByText("That product is no longer sellable.")).toBeInTheDocument();
  });
});

// #703 PR 5 — Close remains available throughout panel writes and reads.
describe("SalesPage panel liveness (#703 PR 5)", () => {
  it.each(["write", "refresh"])("keeps panel closed after removal settles when closed during %s", async (phase) => {
    let resolveWrite!: () => void;
    let resolveRead!: (order: SalesOrder) => void;
    const write = new Promise<void>((resolve) => { resolveWrite = resolve; });
    const read = new Promise<SalesOrder>((resolve) => { resolveRead = resolve; });
    vi.mocked(removeOrderItem).mockReturnValueOnce(write);
    const row = await openOrder(DRAFT_TWO, /Grade A Dozen/);
    mockGetOrder.mockReturnValueOnce(read);
    await act(async () => {
      fireEvent.click(within(row).getByRole("button", { name: "remove" }));
    });
    expect(vi.mocked(removeOrderItem)).toHaveBeenCalledTimes(1);
    if (phase === "refresh") {
      await act(async () => { resolveWrite(); });
      expect(mockGetOrder).toHaveBeenCalledTimes(2);
    }
    const close = screen.getByRole("button", { name: i18n.t("sales:close") });
    expect(close).toBeEnabled();
    fireEvent.click(close);
    expect(screen.queryByRole("region", { hidden: true })).toBeNull();
    await act(async () => {
      resolveWrite();
      resolveRead({ ...DRAFT_TWO, items: [ITEM_B] });
    });
    expect(mockGetOrder).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "open" })).toBeEnabled();
    expect(screen.queryByRole("region", { hidden: true })).toBeNull();
  });
});

// These behavioral checks retain the real dialog, pending-action and list hooks.
describe("SalesPage panel write contracts (#703 PR 5)", () => {
  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((res) => { resolve = res; });
    return { promise, resolve };
  }

  const CONFIRMED: SalesOrder = { ...DRAFT_TWO, status: "Confirmed" };
  // confirm/void submit through a useConfirm dialog whose exit transition is
  // still finishing when these run, so the page behind it is genuinely
  // aria-hidden for a moment — `hidden: true` is harmless for add/update,
  // which never open one.
  const closePanel = () => {
    const close = screen.getByRole("button", { name: i18n.t("sales:close"), hidden: true });
    expect(close).toBeEnabled();
    fireEvent.click(close);
    expect(screen.queryByRole("region", { hidden: true })).toBeNull();
  };
  const openButton = () => screen.getByRole("button", { name: i18n.t("sales:open"), hidden: true });

  async function submit(action: "add" | "update" | "confirm" | "void" | "cancel") {
    if (action === "add") {
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:addLine") })); });
    } else if (action === "update") {
      const row = screen.getByRole("row", { name: /Grade A Dozen/ });
      fireEvent.click(within(row).getByRole("button", { name: i18n.t("sales:edit") }));
      await act(async () => { fireEvent.click(within(row).getByRole("button", { name: i18n.t("sales:save") })); });
    } else {
      const trigger = action === "confirm" ? "confirmOrderButton" : action === "void" ? "voidOrderButton" : "cancelDraft";
      const accept = action === "confirm" ? "confirmOrderConfirmLabel" : action === "void" ? "voidOrderConfirmLabel" : "cancelDraft";
      // A previous ask-dialog from an earlier `submit()` call in the same
      // test may still be finishing its exit transition, aria-hiding this
      // trigger for a moment.
      fireEvent.click(screen.getByRole("button", { name: i18n.t(`sales:${trigger}`), hidden: true }));
      // DRAFT_TWO is below list, so #721 puts the discount-reason picklist
      // between the trigger and the confirm.
      if (action === "confirm") {
        fireEvent.click(within(dialog()).getByRole(
          "radio", { name: i18n.t("enums:discountReason.Volume") }));
      }
      if (action === "void") {
        fireEvent.change(within(dialog()).getByRole("textbox", { name: i18n.t("useConfirm:reasonLabel") }), { target: { value: "wrong order" } });
      }
      await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: i18n.t(`sales:${accept}`) })); });
    }
  }

  for (const action of ["add", "update", "confirm", "void"] as const) {
    it.each(["write", "refresh"])(`does not reopen after ${action} settles following Close during %s`, async (phase) => {
      const write = deferred<void>();
      const read = deferred<SalesOrder>();
      const api = vi.mocked({ add: addOrderItem, update: updateOrderItem, confirm: confirmOrder, void: voidOrder }[action]);
      api.mockReturnValueOnce(write.promise as never);
      const order = action === "void" ? CONFIRMED : DRAFT_TWO;
      await openOrder(order, /Grade A Dozen/);
      const listCalls = mockListOrders.mock.calls.length;
      mockGetOrder.mockReturnValueOnce(read.promise);
      await submit(action);
      expect(api).toHaveBeenCalledTimes(1);
      expect(api.mock.calls[0][0]).toBe(order.id);
      if (phase === "refresh") {
        await act(async () => { write.resolve(); });
        expect(mockGetOrder).toHaveBeenCalledTimes(2);
      }
      expect(openButton()).toBeDisabled();
      closePanel();
      expect(openButton()).toBeDisabled();
      await act(async () => { write.resolve(); });
      expect(mockGetOrder).toHaveBeenLastCalledWith(order.id);
      expect(mockGetOrder).toHaveBeenCalledTimes(2);
      expect(openButton()).toBeDisabled();
      await act(async () => { read.resolve({ ...order, status: action === "confirm" ? "Confirmed" : action === "void" ? "Voided" : "Draft" }); });
      expect(openButton()).toBeEnabled();
      expect(screen.queryByRole("region", { hidden: true })).toBeNull();
      if (action === "confirm" || action === "void") {
        expect(screen.queryByText(i18n.t(action === "confirm" ? "sales:orderConfirmed" : "sales:orderVoided", { ref: order.referenceNumber }))).not.toBeInTheDocument();
        expect(mockListOrders).toHaveBeenCalledTimes(listCalls + 1);
      }
    });
  }

  it("does not report a cancelled draft after Close but still refreshes the list", async () => {
    const write = deferred<void>();
    vi.mocked(cancelOrder).mockReturnValueOnce(write.promise);
    await openOrder(DRAFT_TWO, /Grade A Dozen/);
    const listCalls = mockListOrders.mock.calls.length;
    await submit("cancel");
    expect(vi.mocked(cancelOrder)).toHaveBeenCalledWith(DRAFT_TWO.id, expect.any(String));
    expect(openButton()).toBeDisabled();
    closePanel();
    await act(async () => { write.resolve(); });
    expect(openButton()).toBeEnabled();
    expect(screen.queryByRole("region", { hidden: true })).toBeNull();
    expect(screen.queryByText(i18n.t("sales:draftOrderCancelled"))).not.toBeInTheDocument();
    expect(mockListOrders).toHaveBeenCalledTimes(listCalls + 1);
  });

  it("reports a current-panel successful cancel and closes it", async () => {
    vi.mocked(cancelOrder).mockResolvedValueOnce(undefined);
    await openOrder(DRAFT_TWO, /Grade A Dozen/);
    const listCalls = mockListOrders.mock.calls.length;
    await submit("cancel");
    expect(vi.mocked(cancelOrder)).toHaveBeenCalledWith(DRAFT_TWO.id, expect.any(String));
    expect(screen.queryByRole("region", { hidden: true })).toBeNull();
    expect(screen.getByText(i18n.t("sales:draftOrderCancelled"))).toBeInTheDocument();
    expect(mockListOrders).toHaveBeenCalledTimes(listCalls + 1);
  });

  it("refreshes a live panel opened by create-order", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD", DRAFT_TWO.id));
    expect(screen.queryByRole("row", { name: /Grade A Dozen/ })).not.toBeInTheDocument();
    mockAddOrderItem.mockResolvedValueOnce({ orderId: DRAFT_TWO.id, itemId: ITEM_A.id });
    mockGetOrder.mockResolvedValueOnce(DRAFT_TWO);
    await submit("add");
    expect(mockAddOrderItem).toHaveBeenCalledWith(DRAFT_TWO.id, expect.objectContaining({ productId: PRODUCT_A.id }), expect.any(String));
    expect(screen.getByRole("row", { name: /Grade A Dozen/ })).toBeInTheDocument();
    expect(mockGetOrder).toHaveBeenLastCalledWith(DRAFT_TWO.id);
  });

  it.each(["add", "confirm"] as const)("keeps the order/line key when the detail refresh fails for %s", async (action) => {
    const api = vi.mocked(action === "add" ? addOrderItem : confirmOrder);
    api.mockResolvedValue(undefined as never);
    await openOrder(DRAFT_TWO, /Grade A Dozen/);
    mockGetOrder.mockRejectedValueOnce(new Error("detail read unavailable"));
    await submit(action);
    expect(screen.getByText("detail read unavailable")).toBeInTheDocument();
    expect(api).toHaveBeenCalledTimes(1);
    const first = api.mock.calls[0];
    const key = first[first.length - 1];
    expect(key).toEqual(expect.any(String));
    // Deliberately return a draft again: the fake backend lets the same
    // status request be retried so this isolates the client key policy.
    await submit(action);
    expect(api).toHaveBeenCalledTimes(2);
    expect(api.mock.calls[1]).toEqual(first);
    expect(mockGetOrder).toHaveBeenCalledTimes(3);
  });

  it("rotates the order/line key after an abandoned successful refresh", async () => {
    const write = deferred<Awaited<ReturnType<typeof addOrderItem>>>();
    mockAddOrderItem.mockReturnValueOnce(write.promise);
    await openOrder(DRAFT_TWO, /Grade A Dozen/);
    await submit("add");
    expect(mockAddOrderItem).toHaveBeenCalledTimes(1);
    const first = mockAddOrderItem.mock.calls[0];
    expect(first[2]).toEqual(expect.any(String));
    closePanel();
    await act(async () => { write.resolve({ orderId: DRAFT_TWO.id, itemId: ITEM_A.id }); });
    expect(mockGetOrder).toHaveBeenCalledTimes(2);
    expect(mockGetOrder).toHaveBeenLastCalledWith(DRAFT_TWO.id);
    expect(screen.queryByRole("region", { hidden: true })).toBeNull();
    expect(openButton()).toBeEnabled();
    // The fixture deliberately remains a draft, allowing the identical add
    // request after reopening without simulating backend line merging.
    await act(async () => { fireEvent.click(openButton()); });
    mockAddOrderItem.mockResolvedValueOnce({ orderId: DRAFT_TWO.id, itemId: ITEM_A.id });
    await submit("add");
    expect(mockAddOrderItem).toHaveBeenCalledTimes(2);
    expect(mockAddOrderItem.mock.calls[1].slice(0, 2)).toEqual(first.slice(0, 2));
    expect(mockAddOrderItem.mock.calls[1][2]).not.toBe(first[2]);
    expect(mockGetOrder).toHaveBeenCalledTimes(4);
  });
});

describe("SalesPage payment panel contracts (#703 PR 5)", () => {
  const order: SalesOrder = { ...DRAFT_TWO, status: "Confirmed" };
  const ledger: Awaited<ReturnType<typeof listOrderPayments>> = {
    items: [{
      id: "pay1", salesOrderId: order.id, customerId: CUSTOMER.id, amountMinorUnits: 500,
      currencyCode: "USD", currencyMinorUnit: 2, method: "Cash", paymentDate: "2026-07-20",
      referenceNumber: "PR5 receipt", note: null, voided: false, voidReason: null, version: 3,
    }],
    paidMinorUnits: 500, outstandingMinorUnits: 2400, totalMinorUnits: 2900,
    currencyCode: "USD", currencyMinorUnit: 2,
  };

  async function openPaidOrder() {
    mockListOrderPayments.mockResolvedValue(ledger);
    await openOrder(order, /Grade A Dozen/);
    await screen.findByText("PR5 receipt");
  }

  async function submitVoidPayment() {
    // A previous void-payment ask dialog may still be finishing its exit
    // transition when this runs a second time in the same test.
    fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:voidPaymentButton"), hidden: true }));
    fireEvent.change(within(dialog()).getByRole("textbox", { name: i18n.t("useConfirm:reasonLabel") }), { target: { value: "wrong order" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: i18n.t("sales:voidPaymentConfirmLabel") }));
    });
  }

  it.each(["refresh", "transport", "ApiError"] as const)("void-payment key policy after %s failure", async (failure) => {
    await openPaidOrder();
    const api = vi.mocked(voidPayment);
    api.mockResolvedValue(undefined as never);
    if (failure === "refresh") mockListOrderPayments.mockRejectedValueOnce(new Error("payment refresh failed"));
    else api.mockRejectedValueOnce(failure === "transport"
      ? new Error("payment transport failed")
      : new ApiError(409, "Conflict", "payment version changed"));
    await submitVoidPayment();
    expect(api).toHaveBeenCalledTimes(1);
    const first = api.mock.calls[0];
    expect(first).toEqual(["pay1", { version: 3, reason: "wrong order" }, expect.any(String)]);
    expect(screen.getByText(failure === "refresh" ? "payment refresh failed" : failure === "transport" ? "payment transport failed" : "payment version changed")).toBeInTheDocument();
    expect(mockListOrderPayments).toHaveBeenCalledTimes(failure === "refresh" ? 2 : 1);
    // Keep the fake ledger unvoided to retry the identical versioned request.
    await submitVoidPayment();
    expect(api).toHaveBeenCalledTimes(2);
    expect(api.mock.calls[1].slice(0, 2)).toEqual(first.slice(0, 2));
    if (failure === "transport") expect(api.mock.calls[1][2]).toBe(first[2]);
    else expect(api.mock.calls[1][2]).not.toBe(first[2]);
    expect(mockListOrderPayments).toHaveBeenCalledTimes(failure === "refresh" ? 3 : 2);
  });

  it.each(["write", "refresh"])("keeps page-owned payment success after Close during %s and reaches the late helper", async (phase) => {
    let resolveWrite!: (value: Awaited<ReturnType<typeof voidPayment>>) => void;
    let resolveRead!: (value: typeof ledger) => void;
    const write = new Promise<Awaited<ReturnType<typeof voidPayment>>>((resolve) => { resolveWrite = resolve; });
    const read = new Promise<typeof ledger>((resolve) => { resolveRead = resolve; });
    await openPaidOrder();
    vi.mocked(voidPayment).mockReturnValueOnce(write);
    mockListOrderPayments.mockReturnValueOnce(read);
    await submitVoidPayment();
    expect(vi.mocked(voidPayment)).toHaveBeenCalledWith("pay1", { version: 3, reason: "wrong order" }, expect.any(String));
    if (phase === "refresh") {
      await act(async () => { resolveWrite(undefined as never); });
      expect(mockListOrderPayments).toHaveBeenCalledTimes(2);
    }
    // The void-payment ask dialog is still finishing its exit transition, so
    // the page behind it (Close, Open) is genuinely aria-hidden until it does.
    const close = screen.getByRole("button", { name: i18n.t("sales:close"), hidden: true });
    expect(close).toBeEnabled();
    fireEvent.click(close);
    expect(screen.queryByRole("region", { hidden: true })).toBeNull();
    expect(screen.getByRole("button", { name: i18n.t("sales:open"), hidden: true })).toBeDisabled();
    await act(async () => { resolveWrite(undefined as never); });
    expect(mockListOrderPayments).toHaveBeenCalledTimes(2);
    expect(mockListOrderPayments).toHaveBeenLastCalledWith(order.id);
    await act(async () => { resolveRead({ ...ledger, items: [{ ...ledger.items[0], referenceNumber: "late receipt", voided: true }] }); });
    expect(screen.getByText(i18n.t("sales:paymentVoided"))).toBeInTheDocument();
    expect(screen.queryByRole("region", { hidden: true })).toBeNull();
    expect(screen.queryByText("late receipt")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: i18n.t("sales:open"), hidden: true })).toBeEnabled();
    // DOM absence cannot observe a hidden setPayments overwrite: reopening
    // clears payments in the existing effect. The calls plus success prove
    // the helper completed; M7 records this observation limit separately.
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:open"), hidden: true })); });
    expect(mockListOrderPayments).toHaveBeenCalledTimes(3);
    expect(screen.getByText("PR5 receipt")).toBeInTheDocument();
    expect(screen.queryByText("late receipt")).not.toBeInTheDocument();
  });
});

// #703 PR 5 — dismissal owns the editor reset; a late write cannot preserve a stale draft.
it.each([false, true])("discards the line editor on Close before same-order reload (write pending: %s)", async (pending) => {
  let settle!: () => void;
  if (pending) mockUpdateOrderItem.mockReturnValueOnce(new Promise<void>((resolve) => { settle = resolve; }));
  const row = await openOrder(DRAFT_TWO, /Grade A Dozen/);
  fireEvent.click(within(row).getByRole("button", { name: "edit" }));
  if (pending) await act(async () => { fireEvent.click(within(row).getByRole("button", { name: "save" })); });
  fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:close") }));
  expect(screen.queryByRole("region", { hidden: true })).toBeNull();
  if (pending) await act(async () => { settle(); });
  expect(screen.queryByRole("region", { hidden: true })).toBeNull();
  // Another writer changed the line while this panel was closed. A fresh Open
  // must show that fetched row, not the dismissed editor's old quantity/price.
  mockGetOrder.mockResolvedValue({ ...DRAFT_TWO, items: [{ ...ITEM_A, quantity: 9, quantityBase: 108, unitPriceMinorUnits: 400 }, ITEM_B] });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "open" })); });
  const reopened = screen.getByRole("row", { name: /Grade A Dozen/ });
  expect(within(reopened).queryByRole("button", { name: "save" })).not.toBeInTheDocument();
  fireEvent.click(within(reopened).getByRole("button", { name: "edit" }));
  expect(within(reopened).getByLabelText(i18n.t("sales:editQuantityAriaLabel"))).toHaveValue(9);
  expect(within(reopened).getByLabelText(i18n.t("sales:editUnitPriceAriaLabel"))).toHaveValue(4);
});

// #712 — primary Open reads respect a later panel dismissal.
describe.each(["Draft", "Confirmed"] as const)("Sales Open dismissal (#712), %s panel", (status) => {
  it.each([false, true])("stays closed after a held Open settles (different order: %s), then allows a fresh Open", async (different) => {
    const original: SalesOrder = { ...DRAFT_TWO, status };
    const target: SalesOrder = different
      ? { ...original, id: "other-order", referenceNumber: "SO-OTHER" }
      : original;
    mockListOrders.mockResolvedValue(different ? [original, target] : [original]);
    mockGetOrder.mockResolvedValue(original);
    await renderReady();
    const openRow = async (order: SalesOrder) => {
      await act(async () => {
        fireEvent.click(within(screen.getByRole("row", { name: new RegExp(order.referenceNumber) }))
          .getByRole("button", { name: i18n.t("sales:open") }));
      });
    };
    await openRow(original);
    expect(screen.queryByRole("region", { hidden: true })).not.toBeNull();

    let resolveRead!: (order: SalesOrder) => void;
    mockGetOrder.mockReturnValueOnce(new Promise<SalesOrder>((resolve) => { resolveRead = resolve; }));
    await openRow(target);
    const close = screen.getByRole("button", { name: i18n.t("sales:close") });
    expect(close).toBeEnabled();
    expect(within(screen.getByRole("row", { name: new RegExp(target.referenceNumber) }))
      .getByRole("button", { name: i18n.t("sales:open") })).toBeDisabled();
    fireEvent.click(close);
    expect(screen.queryByRole("region", { hidden: true })).toBeNull();
    await act(async () => { resolveRead(target); });
    expect(screen.queryByRole("region", { hidden: true })).toBeNull();

    mockGetOrder.mockResolvedValue(target);
    await openRow(target);
    expect(screen.queryByRole("region", { hidden: true })).not.toBeNull();
    expect(within(screen.getByRole("region"))
      .getByText(new RegExp(target.referenceNumber))).toBeInTheDocument();
  });
});

describe("Sales primary Open controls (#712)", () => {
  it("opens from no panel", async () => {
    mockListOrders.mockResolvedValue([DRAFT_TWO]);
    mockGetOrder.mockResolvedValue(DRAFT_TWO);
    await renderReady();
    expect(screen.queryByRole("region", { hidden: true })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:open") })); });
    expect(screen.queryByRole("region", { hidden: true })).not.toBeNull();
  });

  it("shows an Open failure and allows retry", async () => {
    mockListOrders.mockResolvedValue([DRAFT_TWO]);
    mockGetOrder.mockRejectedValueOnce(new Error("Order read failed")).mockResolvedValue(DRAFT_TWO);
    await renderReady();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:open") })); });
    expect(screen.queryByRole("region", { hidden: true })).toBeNull();
    expect(screen.getByText("Order read failed")).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:open") })); });
    expect(screen.queryByRole("region", { hidden: true })).not.toBeNull();
    expect(screen.queryByText("Order read failed")).not.toBeInTheDocument();
  });

  it("keeps a dismissed Open failure on the page and the panel closed", async () => {
    await openOrder(DRAFT_TWO, /Grade A Dozen/);
    let rejectRead!: (reason: Error) => void;
    mockGetOrder.mockReturnValueOnce(new Promise<SalesOrder>((_, reject) => { rejectRead = reject; }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:open") })); });
    fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:close") }));
    await act(async () => { rejectRead(new Error("Dismissed order read failed")); });
    expect(screen.queryByRole("region", { hidden: true })).toBeNull();
    expect(screen.getByText("Dismissed order read failed")).toBeInTheDocument();
  });
});
