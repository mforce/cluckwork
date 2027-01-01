import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, fireEvent, act, waitFor } from "@testing-library/react";
import { SalesPage } from "./SalesPage";
import { renderWithProviders } from "../../test/renderWithProviders";
import { stubMatchMedia } from "../../test/matchMedia";
import { NO_RECORD_HISTORY } from "../../test/fixtures";
import i18n from "../../i18n";
import { confirmOrder } from "../../api/cluckwork";
import type { SalesOrder } from "../../api/cluckwork";
import { ApiError } from "../../api/client";
import { cssVar } from "../../test/cssVar";
import { responsiveStyle } from "../../test/renderedStyle";
import {
  ADMIN,
  CUSTOMER,
  DRAFT_TWO,
  ITEM_A,
  ITEM_B,
  deferredOrder,
  dialog,
  mockCreateOrder,
  mockGetOrder,
  mockListOrderPayments,
  mockListOrders,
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

// #713 — reconcile the live editor whenever accepted order data changes.
describe("Sales live editor (#713)", () => {
  const changed = (): SalesOrder => ({ ...DRAFT_TWO, items: [
    { ...ITEM_A, quantity: 9, quantityBase: 108, unitPriceMinorUnits: 400 }, ITEM_B,
  ] });
  const beginEdit = async () => {
    const row = await openOrder(DRAFT_TWO, /Grade A Dozen/);
    fireEvent.click(within(row).getByRole("button", { name: i18n.t("sales:edit") }));
  };
  const refresh = async (order: SalesOrder) => {
    mockGetOrder.mockResolvedValue(order);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:open") })); });
  };
  const quantity = () => screen.getByLabelText(i18n.t("sales:editQuantityAriaLabel"));
  const price = () => screen.getByLabelText(i18n.t("sales:editUnitPriceAriaLabel"));
  const save = () => screen.getByRole("button", { name: i18n.t("sales:save") });

  it.each(["Confirmed", "Cancelled", "Voided", "UnknownFutureStatus"])("%s refresh discards the editor, including if Draft data later returns", async (status) => {
    await beginEdit();
    await refresh({ ...DRAFT_TWO, status });
    expect(screen.queryByRole("button", { name: i18n.t("sales:save") })).not.toBeInTheDocument();
    await refresh(DRAFT_TWO);
    expect(screen.queryByRole("button", { name: i18n.t("sales:save") })).not.toBeInTheDocument();
    expect(mockUpdateOrderItem).not.toHaveBeenCalled();
  });

  it("Confirm through the dialog ends editing after the follow-up read", async () => {
    await beginEdit();
    mockGetOrder.mockResolvedValue({ ...DRAFT_TWO, status: "Confirmed" });
    vi.mocked(confirmOrder).mockResolvedValue(undefined as never);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:confirmOrderButton") }));
    fireEvent.click(within(dialog()).getByRole(
      "radio", { name: i18n.t("enums:discountReason.Volume") }));
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: i18n.t("sales:confirmOrderConfirmLabel") })); });
    expect(confirmOrder).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: i18n.t("sales:save") })).not.toBeInTheDocument();
  });

  it("a removed line cannot regain its discarded editor when it reappears", async () => {
    await beginEdit();
    await refresh({ ...DRAFT_TWO, items: [ITEM_B] });
    expect(screen.queryByRole("button", { name: i18n.t("sales:save") })).not.toBeInTheDocument();
    await refresh(DRAFT_TWO);
    expect(screen.queryByRole("button", { name: i18n.t("sales:save") })).not.toBeInTheDocument();
  });

  it("switching orders and back discards the old editor even with a reused item ID", async () => {
    const other = { ...DRAFT_TWO, id: "other", referenceNumber: "SO-OTHER" };
    mockListOrders.mockResolvedValue([DRAFT_TWO, other]);
    mockGetOrder.mockImplementation(async (id) => id === other.id ? other : DRAFT_TWO);
    await renderReady();
    const open = async (reference: string) => {
      await act(async () => { fireEvent.click(within(screen.getByRole("row", { name: new RegExp(reference) }))
        .getByRole("button", { name: i18n.t("sales:open") })); });
    };
    await open(DRAFT_TWO.referenceNumber);
    fireEvent.click(within(screen.getByRole("row", { name: /Grade A Dozen/ })).getByRole("button", { name: i18n.t("sales:edit") }));
    await open(other.referenceNumber);
    expect(screen.queryByRole("button", { name: i18n.t("sales:save") })).not.toBeInTheDocument();
    await open(DRAFT_TWO.referenceNumber);
    expect(screen.queryByRole("button", { name: i18n.t("sales:save") })).not.toBeInTheDocument();
  });

  it.each([false, true])("clean editor follows fresh server values (changed: %s) and can Save", async (isChanged) => {
    await beginEdit();
    const fresh = isChanged ? changed() : DRAFT_TWO;
    await refresh(fresh);
    expect(quantity()).toHaveValue(fresh.items[0].quantity);
    expect(price()).toHaveValue(fresh.items[0].unitPriceMinorUnits / 100);
    expect(save()).toBeEnabled();
    await act(async () => { fireEvent.click(save()); });
    expect(mockUpdateOrderItem).toHaveBeenCalledWith(DRAFT_TWO.id, ITEM_A.id,
      { quantity: fresh.items[0].quantity, unitPriceMinorUnits: fresh.items[0].unitPriceMinorUnits }, expect.any(String));
  });

  it("unchanged server values preserve both dirty fields and Save their values", async () => {
    await beginEdit();
    fireEvent.change(quantity(), { target: { value: "5" } });
    fireEvent.change(price(), { target: { value: "6.25" } });
    await refresh(DRAFT_TWO);
    expect(quantity()).toHaveValue(5);
    expect(price()).toHaveValue(6.25);
    expect(save()).toBeEnabled();
    await act(async () => { fireEvent.click(save()); });
    expect(mockUpdateOrderItem).toHaveBeenCalledWith(DRAFT_TWO.id, ITEM_A.id,
      { quantity: 5, unitPriceMinorUnits: 625 }, expect.any(String));
  });

  it.each(["quantity", "price"] as const)("a server %s conflict preserves both inputs until Reload, then Save uses the new baseline", async (field) => {
    await beginEdit();
    fireEvent.change(quantity(), { target: { value: "5" } });
    const fresh = { ...DRAFT_TWO, items: [{ ...ITEM_A,
      ...(field === "quantity" ? { quantity: 9, quantityBase: 108 } : { unitPriceMinorUnits: 400 }),
    }, ITEM_B] };
    await refresh(fresh);
    expect(quantity()).toHaveValue(5);
    expect(price()).toHaveValue(3);
    expect(save()).toBeDisabled();
    fireEvent.click(save());
    expect(mockUpdateOrderItem).not.toHaveBeenCalled();
    expect(screen.getByText(i18n.t("sales:editConflict"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:reloadLine") }));
    expect(quantity()).toHaveValue(fresh.items[0].quantity);
    expect(price()).toHaveValue(fresh.items[0].unitPriceMinorUnits / 100);
    expect(save()).toBeEnabled();
    expect(screen.queryByText(i18n.t("sales:editConflict"))).not.toBeInTheDocument();
    await refresh(fresh);
    expect(save()).toBeEnabled();
    await act(async () => { fireEvent.click(save()); });
    expect(mockUpdateOrderItem).toHaveBeenCalledWith(DRAFT_TWO.id, ITEM_A.id,
      { quantity: fresh.items[0].quantity, unitPriceMinorUnits: fresh.items[0].unitPriceMinorUnits }, expect.any(String));
  });

  it("blank price input is retained on conflict", async () => {
    await beginEdit();
    fireEvent.change(price(), { target: { value: "" } });
    await refresh(changed());
    expect(quantity()).toHaveValue(3);
    expect(price()).toHaveValue(null);
    expect(save()).toBeDisabled();
  });

  it.each([false, true])("a pending read respects later editor cancellation (cancel: %s)", async (cancel) => {
    await beginEdit();
    let settle!: (order: SalesOrder) => void;
    mockGetOrder.mockReturnValueOnce(new Promise<SalesOrder>((resolve) => { settle = resolve; }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:open") })); });
    if (cancel) fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:cancelEdit") }));
    else fireEvent.change(quantity(), { target: { value: "5" } });
    await act(async () => { settle(changed()); });
    if (cancel) expect(screen.queryByRole("button", { name: i18n.t("sales:save") })).not.toBeInTheDocument();
    else {
      expect(quantity()).toHaveValue(5);
      expect(price()).toHaveValue(3);
      expect(save()).toBeDisabled();
    }
  });

  it("a failed refetch retains input and a later retry detects the conflict", async () => {
    await beginEdit();
    fireEvent.change(quantity(), { target: { value: "5" } });
    mockGetOrder.mockRejectedValueOnce(new Error("Refresh unavailable"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:open") })); });
    expect(quantity()).toHaveValue(5);
    expect(save()).toBeEnabled();
    expect(screen.getByText("Refresh unavailable")).toBeInTheDocument();
    await refresh(changed());
    expect(quantity()).toHaveValue(5);
    expect(save()).toBeDisabled();
  });
});

// #927 fix: save/cancel had regressed to two separate boxy Buttons that
// stacked vertically in the actions cell instead of sitting beside each
// other like the row's edit/remove text-link pair. Pin the DOM structure
// that keeps them inline: one shared parent, save immediately before
// cancel — the shape that broke when they were rendered as two independent
// TableCell children instead of one flex group.
it("#927 save sits before cancel in one shared inline group", async () => {
  const row = await openOrder(DRAFT_TWO, /Grade A Dozen/);
  fireEvent.click(within(row).getByRole("button", { name: i18n.t("sales:edit") }));
  const saveButton = screen.getByRole("button", { name: i18n.t("sales:save") });
  const cancelButton = screen.getByRole("button", { name: i18n.t("sales:cancelEdit") });
  expect(saveButton.parentElement).toBe(cancelButton.parentElement);
  expect(saveButton.compareDocumentPosition(cancelButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("#713 editor quantity steppers apply consecutive functional updates", async () => {
  const row = await openOrder(DRAFT_TWO, /Grade A Dozen/);
  fireEvent.click(within(row).getByRole("button", { name: i18n.t("sales:edit") }));
  const increase = within(row).getByRole("button", { name: i18n.t("numberField:increaseLabel", { label: i18n.t("sales:editQuantityAriaLabel").toLowerCase() }) });
  fireEvent.click(increase);
  fireEvent.click(increase);
  expect(screen.getByLabelText(i18n.t("sales:editQuantityAriaLabel"))).toHaveValue(5);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:save") })); });
  expect(mockUpdateOrderItem).toHaveBeenCalledWith(DRAFT_TWO.id, ITEM_A.id,
    { quantity: 5, unitPriceMinorUnits: 300 }, expect.any(String));
});

it("#713 clean refresh seeds from the incoming order currency scale", async () => {
  const row = await openOrder(DRAFT_TWO, /Grade A Dozen/);
  fireEvent.click(within(row).getByRole("button", { name: i18n.t("sales:edit") }));
  const fresh = { ...DRAFT_TWO, currencyCode: "JPY", currencyMinorUnit: 0,
    items: [{ ...ITEM_A, unitPriceMinorUnits: 400, currencyCode: "JPY", currencyMinorUnit: 0 }, ITEM_B] };
  mockGetOrder.mockResolvedValue(fresh);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:open") })); });
  expect(screen.getByLabelText(i18n.t("sales:editUnitPriceAriaLabel"))).toHaveValue(400);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:save") })); });
  expect(mockUpdateOrderItem).toHaveBeenCalledWith(DRAFT_TWO.id, ITEM_A.id,
    { quantity: 3, unitPriceMinorUnits: 400 }, expect.any(String));
});

// #713 review — retry the same line-update payload, but give changed intent a new key.
describe("Sales line-update retry intent (#713)", () => {
  beforeEach(() => { mockUpdateOrderItem.mockReset().mockResolvedValue(undefined); });
  const edit = () => fireEvent.click(within(screen.getByRole("row", { name: /Grade A Dozen/ }))
    .getByRole("button", { name: i18n.t("sales:edit") }));
  const begin = async () => { await openOrder(DRAFT_TWO, /Grade A Dozen/); edit(); };
  const quantity = (value: string) => fireEvent.change(screen.getByLabelText(i18n.t("sales:editQuantityAriaLabel")), { target: { value } });
  const price = (value: string) => fireEvent.change(screen.getByLabelText(i18n.t("sales:editUnitPriceAriaLabel")), { target: { value } });
  const save = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:save") })); }); };
  const key = (call: number) => mockUpdateOrderItem.mock.calls[call][3];

  it("Reload after a lost success response gives the changed payload a new key", async () => {
    await begin();
    quantity("5");
    mockUpdateOrderItem.mockRejectedValueOnce(new Error("Successful response lost"));
    await save();
    mockGetOrder.mockResolvedValue({ ...DRAFT_TWO, items: [{ ...ITEM_A, quantity: 9, quantityBase: 108 }, ITEM_B] });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:open") })); });
    expect(screen.getByRole("button", { name: i18n.t("sales:save") })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:reloadLine") }));
    await save();
    expect(mockUpdateOrderItem.mock.calls.map((call) => call[2].quantity)).toEqual([5, 9]);
    expect(key(1)).not.toBe(key(0));
  });

  it.each(["quantity", "price"])("changed %s gets a fresh key, including when returning to an earlier payload", async (field) => {
    await begin();
    mockUpdateOrderItem.mockRejectedValue(new Error("Response unavailable"));
    await save();
    if (field === "quantity") quantity("5"); else price("4.00");
    await save();
    if (field === "quantity") quantity("3"); else price("3.00");
    await save();
    expect(mockUpdateOrderItem).toHaveBeenCalledTimes(3);
    expect(mockUpdateOrderItem.mock.calls[1][2]).not.toEqual(mockUpdateOrderItem.mock.calls[0][2]);
    expect(mockUpdateOrderItem.mock.calls[2][2]).toEqual(mockUpdateOrderItem.mock.calls[0][2]);
    expect(new Set([key(0), key(1), key(2)]).size).toBe(3);
  });

  it("an identical retry retains its key even after raw price formatting changes", async () => {
    await begin();
    quantity("5");
    price("3.0");
    mockUpdateOrderItem.mockRejectedValueOnce(new Error("Response unavailable"));
    await save();
    price("3.00");
    await save();
    expect(mockUpdateOrderItem).toHaveBeenCalledTimes(2);
    expect(mockUpdateOrderItem.mock.calls[1][2]).toEqual(mockUpdateOrderItem.mock.calls[0][2]);
    expect(key(1)).toBe(key(0));
  });

  it.each([false, true])("a failed follow-up read retains the key only for the identical payload (changed: %s)", async (changed) => {
    await begin();
    quantity("5");
    mockGetOrder.mockRejectedValueOnce(new Error("Refresh unavailable"));
    await save();
    edit();
    quantity(changed ? "6" : "5");
    await save();
    expect(mockUpdateOrderItem).toHaveBeenCalledTimes(2);
    expect(mockUpdateOrderItem.mock.calls[1][2].quantity).toBe(changed ? 6 : 5);
    if (changed) expect(key(1)).not.toBe(key(0)); else expect(key(1)).toBe(key(0));
  });

  it("a completed write and refresh release the key for the next intent", async () => {
    await begin();
    await save();
    edit();
    await save();
    expect(mockUpdateOrderItem).toHaveBeenCalledTimes(2);
    expect(mockUpdateOrderItem.mock.calls[1][2]).toEqual(mockUpdateOrderItem.mock.calls[0][2]);
    expect(key(1)).not.toBe(key(0));
  });

  it("cancelling and reopening the editor retains an identical ambiguous retry", async () => {
    await begin();
    quantity("5");
    mockUpdateOrderItem.mockRejectedValueOnce(new Error("Response unavailable"));
    await save();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:cancelEdit") }));
    edit();
    quantity("5");
    await save();
    expect(mockUpdateOrderItem).toHaveBeenCalledTimes(2);
    expect(key(1)).toBe(key(0));
  });
});

// #713 review — accepting fresh server values begins a new retry intent.
describe("Sales accepted edit baseline (#713)", () => {
  beforeEach(() => { mockUpdateOrderItem.mockReset().mockResolvedValue(undefined); });
  it.each([
    ["reload", "quantity"], ["reload", "price"], ["reopen", "quantity"],
    ["clean refresh", "quantity"], ["baseline round trip", "quantity"],
  ] as const)("%s lets an earlier %s value be applied again instead of replaying old success", async (path, field) => {
    let server = DRAFT_TWO;
    const completed = new Set<string>();
    let loseResponse = true;
    const row = await openOrder(server, /Grade A Dozen/);
    mockGetOrder.mockImplementation(async () => server);
    mockUpdateOrderItem.mockImplementation(async (_orderId, _itemId, payload, key) => {
      if (!key) throw new Error("Missing request key");
      // A completed idempotency key replays success without another mutation.
      if (completed.has(key)) return;
      completed.add(key);
      server = { ...server, items: [{ ...ITEM_A, quantity: payload.quantity,
        quantityBase: payload.quantity * ITEM_A.baseUnitFactor,
        unitPriceMinorUnits: payload.unitPriceMinorUnits }, ITEM_B] };
      if (loseResponse) { loseResponse = false; throw new Error("Successful response lost"); }
    });
    const edit = () => fireEvent.click(within(screen.getByRole("row", { name: /Grade A Dozen/ }))
      .getByRole("button", { name: i18n.t("sales:edit") }));
    const type = (value: string) => fireEvent.change(screen.getByLabelText(i18n.t(field === "quantity"
      ? "sales:editQuantityAriaLabel" : "sales:editUnitPriceAriaLabel")), { target: { value } });
    const save = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:save") })); }); };
    const refresh = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:open") })); }); };
    fireEvent.click(within(row).getByRole("button", { name: i18n.t("sales:edit") }));
    const desired = path === "clean refresh" ? "3" : field === "quantity" ? "5" : "4.00";
    if (path !== "clean refresh") type(desired);
    await save();
    expect(completed.size).toBe(1);
    server = { ...server, items: [{ ...server.items[0],
      ...(field === "quantity" ? { quantity: 9, quantityBase: 108 } : { unitPriceMinorUnits: 900 }),
    }, ITEM_B] };
    await refresh();
    if (path === "reopen") {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:cancelEdit") }));
      edit();
    } else if (path !== "clean refresh") {
      expect(screen.getByRole("button", { name: i18n.t("sales:save") })).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:reloadLine") }));
    }
    if (path === "baseline round trip") { server = DRAFT_TWO; await refresh(); }
    type(desired);
    await save();
    expect(mockUpdateOrderItem).toHaveBeenCalledTimes(2);
    expect(mockUpdateOrderItem.mock.calls[1][2]).toEqual(mockUpdateOrderItem.mock.calls[0][2]);
    expect(screen.queryByRole("button", { name: i18n.t("sales:save") })).not.toBeInTheDocument();
    expect(field === "quantity" ? server.items[0].quantity : server.items[0].unitPriceMinorUnits)
      .toBe(field === "quantity" ? Number(desired) : 400);
    expect(completed.size).toBe(2);
  });

  it("unchanged accepted values and continued typing preserve an identical ambiguous retry", async () => {
    const row = await openOrder(DRAFT_TWO, /Grade A Dozen/);
    fireEvent.click(within(row).getByRole("button", { name: i18n.t("sales:edit") }));
    const type = (value: string) => fireEvent.change(screen.getByLabelText(i18n.t("sales:editQuantityAriaLabel")), { target: { value } });
    const save = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:save") })); }); };
    type("5");
    mockUpdateOrderItem.mockRejectedValueOnce(new Error("Response unavailable"));
    await save();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("sales:open") })); });
    type("6");
    type("5");
    await save();
    expect(mockUpdateOrderItem).toHaveBeenCalledTimes(2);
    expect(mockUpdateOrderItem.mock.calls[1][3]).toBe(mockUpdateOrderItem.mock.calls[0][3]);
  });
});

describe("Sales Field Console context and settlement", () => {
  it("mutes voided payment cells without muting active payment cells", async () => {
    const payment = {
      salesOrderId: DRAFT_TWO.id, customerId: CUSTOMER.id, amountMinorUnits: 500,
      currencyCode: "USD", currencyMinorUnit: 2, method: "Cash",
      paymentDate: "2026-07-20", note: null, version: 1,
    };
    mockListOrderPayments.mockResolvedValue({
      items: [
        { ...payment, id: "voided-payment", referenceNumber: "VOID-PAY", voided: true, voidReason: "duplicate" },
        { ...payment, id: "active-payment", referenceNumber: "LIVE-PAY", voided: false, voidReason: null },
      ],
      paidMinorUnits: 500, outstandingMinorUnits: 2400, totalMinorUnits: 2900,
      currencyCode: "USD", currencyMinorUnit: 2,
    });
    await openOrder({ ...DRAFT_TWO, status: "Confirmed", outstandingMinorUnits: 2400 }, /Grade A Dozen/);
    const settlement = screen.getByRole("complementary", { name: "Settlement" });
    const voided = await within(settlement).findByRole("row", { name: /VOID-PAY/ });
    const active = within(settlement).getByRole("row", { name: /LIVE-PAY/ });
    for (const cell of within(voided).getAllByRole("cell")) {
      expect(cell).toHaveStyle({ color: cssVar("--muted") });
    }
    for (const cell of within(active).getAllByRole("cell")) {
      expect(cell).not.toHaveStyle({ color: cssVar("--muted") });
    }
  });

  it.each(["Draft", "Confirmed"] as const)("keeps labelled manifest prices available to screen readers for %s orders", async (status) => {
    const order: SalesOrder = {
      ...DRAFT_TWO, status, totalMinorUnits: 912,
      items: [{ ...ITEM_A, quantity: 24, quantityBase: 288,
        unitPriceMinorUnits: 38, listUnitPriceMinorUnits: 38 }],
    };
    await openOrder(order, /Grade A Dozen/);
    const panel = screen.getByRole("region", { name: "SO-2 — Acme Eggs" });
    const row = within(panel).getByRole("row", { name: /Grade A Dozen/ });
    // Phone-only summary: jsdom 31 applies media at a fixed 1024px, so pin the
    // phone rule, then apply it inline to read the row as a phone reader would.
    const summary = within(row).getByText("Unit price $0.38, Line total $9.12");
    expect(summary).toHaveClass("sr-only");
    expect(responsiveStyle(summary, "(min-width:0px)", "display")).toBe("inline");
    expect(responsiveStyle(summary, "(min-width:900px)", "display")).toBe("none");
    expect(summary.style.display).toBe("");
    summary.style.display = "inline";
    expect(row).toHaveAccessibleName(/Unit price \$0\.38, Line total \$9\.12/);
  });

  it("offers Clear filters even when the commercial ledger is populated", async () => {
    await renderReadyWithProbe("/sales?unpaid=1&foo=bar");
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "Draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(probeSearch()).toBe("?foo=bar"));
    expect(screen.getByLabelText("Status")).toHaveValue("");
  });

  it("labels the paper separately from its status and names the settlement", async () => {
    await openOrder(DRAFT_TWO, /Grade A Dozen/);
    const region = screen.getByRole("region", { name: "SO-2 — Acme Eggs" });
    expect(within(region).getByText("Draft order")).toBeInTheDocument();
    expect(within(region).getByText("Draft", { exact: true })).not.toHaveClass("MuiChip-root");
    expect(within(screen.getByRole("complementary", { name: "Settlement" })).getByText("Settlement")).toBeInTheDocument();
  });

  it.each([
    { price: 1100, label: "Above list" },
    { price: 1000, label: "At list" },
  ])("labels a $price-cent line against a 1000-cent list price as $label in settlement", async ({ price, label }) => {
    const order: SalesOrder = {
      ...DRAFT_TWO,
      totalMinorUnits: price,
      items: [{ ...ITEM_A, quantity: 1, quantityBase: 12,
        unitPriceMinorUnits: price, listUnitPriceMinorUnits: 1000 }],
    };
    await openOrder(order, /Grade A Dozen/);
    const settlement = screen.getByRole("complementary", { name: "Settlement" });
    const values = within(settlement).getAllByRole("definition");
    expect(values[0]).toHaveTextContent("$10.00");
    expect(values[1]).toHaveTextContent(new RegExp(`^${label}$`));
  });

  it("shows draft context without inventing an outstanding balance and groups its actions", async () => {
    await openOrder(DRAFT_TWO, /Grade A Dozen/);
    const context = screen.getByLabelText("Order context");
    expect(context).toHaveTextContent("SO-2 · Draft");
    expect(context).toHaveTextContent("$29.00");
    expect(context).toHaveTextContent("Outstanding—");
    const actions = screen.getByRole("group", { name: "Draft actions" });
    expect(within(actions).getAllByRole("button").map(button => button.textContent)).toEqual(["Cancel draft", "Confirm order (allocates stock)"]);
    expect(within(actions).queryByRole("button", { name: "close" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "close" })).toBeInTheDocument();
  });

  it("shows the complete recorded list value before the discount and stock commitment", async () => {
    await openOrder(DRAFT_TWO, /Grade A Dozen/);
    const settlement = screen.getByRole("complementary", { name: "Settlement" });
    expect(within(settlement).getByLabelText("List value")).toHaveTextContent("$35.25");
    expect(within(settlement).getAllByRole("term").map(term => term.textContent)).toEqual(["List value", "Discount", "Stock commitment"]);
    expect(within(settlement).getByTestId("order-discount")).toHaveTextContent("$6.25");
    expect(within(settlement).getByText("(96 eggs)")).toBeInTheDocument();
  });

  it.each(["partial", "unknown"] as const)("withholds a full list value when prices are %s", async (kind) => {
    const order = { ...DRAFT_TWO, items: DRAFT_TWO.items.map((item, index) => kind === "unknown" || index === 0
      ? { ...item, listUnitPriceMinorUnits: null, listPriceBasis: "ProductUnpriced" as const } : item) };
    await openOrder(order, /Grade A Dozen/);
    const settlement = screen.getByRole("complementary", { name: "Settlement" });
    const list = within(settlement).getByLabelText("List value");
    expect(list).toHaveTextContent("—");
    expect(list).toHaveAttribute("title", "Full list value unavailable: one or more lines have no comparable list price.");
    expect(settlement).toHaveTextContent(kind === "partial" ? "part of this order has no list price" : "No list price on any line");
  });

  it("uses the loaded payment balance in the confirmed-order context", async () => {
    mockListOrderPayments.mockResolvedValue({ items: [], paidMinorUnits: 2100, outstandingMinorUnits: 800,
      totalMinorUnits: 2900, currencyCode: "USD", currencyMinorUnit: 2 });
    await openOrder({ ...DRAFT_TWO, status: "Confirmed", outstandingMinorUnits: 2900 }, /Grade A Dozen/);
    await waitFor(() => expect(screen.getByLabelText("Order context")).toHaveTextContent("Outstanding$8.00"));
  });

  it("keeps settlement balances out of a Worker's order context", async () => {
    const order: SalesOrder = { ...DRAFT_TWO, status: "Confirmed", outstandingMinorUnits: 800 };
    mockListOrders.mockResolvedValue([order]);
    mockGetOrder.mockResolvedValue(order);
    renderWithProviders(<SalesPage />, { token: { sub: "worker", role: "Worker" } });
    fireEvent.click(await screen.findByRole("button", { name: "open" }));
    const context = await screen.findByLabelText("Order context");
    expect(context).toHaveTextContent("SO-2 · Confirmed");
    expect(context).not.toHaveTextContent("Outstanding");
    expect(mockListOrderPayments).not.toHaveBeenCalled();
  });
});

// #987 — below 900px the nine-column orders table becomes one two-line button
// per order, the filter bar becomes three chips, and the payments rail gets
// the same two-line rows.
describe("phone orders list", () => {
  const CONFIRMED_DUE: SalesOrder = {
    ...NO_RECORD_HISTORY,
    id: "op1", customerId: "c1", customerName: "Acme Eggs", referenceNumber: "SO-DUE",
    orderDate: "2026-07-18", status: "Confirmed", totalMinorUnits: 900,
    currencyCode: "USD", currencyMinorUnit: 2, voidReason: null,
    discountReasonCode: null, discountReasonNote: null, outstandingMinorUnits: 810,
    // list 375 against a 300 unit price over 3 units: $2.25 off, 20% of list.
    items: [ITEM_A],
  };
  const SETTLED_AT_LIST: SalesOrder = {
    ...CONFIRMED_DUE, id: "op2", referenceNumber: "SO-PAID", outstandingMinorUnits: 0,
    items: [{ ...ITEM_A, listUnitPriceMinorUnits: ITEM_A.unitPriceMinorUnits }],
  };

  beforeEach(() => {
    stubMatchMedia(false);
    mockListOrders.mockResolvedValue([CONFIRMED_DUE, SETTLED_AT_LIST]);
  });

  const phoneRow = (name: string | RegExp) => screen.getByRole("button", { name });

  it("shows two-line rows carrying customer, total, status, settlement, discount and reference", async () => {
    renderWithProviders(<SalesPage />, { token: ADMIN });
    const due = await screen.findByRole("button", { name: /SO-DUE/ });
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(due).toHaveTextContent("Acme Eggs");
    expect(due).toHaveTextContent("$9.00");
    expect(due).toHaveTextContent("Confirmed · $8.10 due · 20.0% off · SO-DUE");
    expect(phoneRow(/SO-PAID/)).toHaveTextContent("Confirmed · Settled · At list · SO-PAID");
  });

  it("opens order Details with the columns the two lines drop, plus both actions", async () => {
    renderWithProviders(<SalesPage />, { token: ADMIN });
    fireEvent.click(await screen.findByRole("button", { name: /SO-DUE/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "SO-DUE · Acme Eggs" })).toBeInTheDocument();
    for (const label of ["Date", "Status", "Lines", "Discount", "Total", "Outstanding", "History"]) {
      expect(within(dialog).getByText(label)).toBeInTheDocument();
    }
    // The Details discount keeps the amount the row's short form drops.
    expect(within(dialog).getByText("20.0% · $2.25")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Audit history" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "open" })).toBeInTheDocument();
  });

  it("withholds settlement and the audit link from a Worker, and keeps open", async () => {
    renderWithProviders(<SalesPage />, { token: { sub: "w1" } });
    const due = await screen.findByRole("button", { name: /SO-DUE/ });
    expect(due).not.toHaveTextContent("$8.10 due");
    fireEvent.click(due);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByText("Outstanding")).toBeNull();
    expect(within(dialog).queryByRole("link", { name: "Audit history" })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "open" })).toBeInTheDocument();
  });

  it("open closes the peek and mounts the order workspace", async () => {
    mockGetOrder.mockResolvedValue(CONFIRMED_DUE);
    renderWithProviders(<SalesPage />, { token: ADMIN });
    fireEvent.click(await screen.findByRole("button", { name: /SO-DUE/ }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "open" }));
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockGetOrder).toHaveBeenCalledWith("op1");
    expect(await screen.findByRole("heading", { name: /SO-DUE — Acme Eggs/ })).toBeInTheDocument();
  });

  // Round 1 of #986 left a failure behind the dialog that started it.
  it("shows a failed open on the page with the peek closed", async () => {
    mockGetOrder.mockRejectedValue(new Error("Order is gone."));
    renderWithProviders(<SalesPage />, { token: ADMIN });
    fireEvent.click(await screen.findByRole("button", { name: /SO-DUE/ }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "open" }));
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText("Order is gone.")).toBeVisible();
  });

  it("collapses the filter bar into three chips that open one dialog", async () => {
    renderWithProviders(<SalesPage />, { token: ADMIN });
    await screen.findByRole("button", { name: /SO-DUE/ });
    expect(screen.getByRole("button", { name: "All statuses" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unpaid only" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "All customers" }));
    const dialog = screen.getByRole("dialog", { name: "Filters" });
    expect(within(dialog).getByLabelText("Status")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Unpaid only")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Clear filters" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("names the chosen status on its chip", async () => {
    renderWithProviders(<SalesPage />, { token: ADMIN });
    await screen.findByRole("button", { name: /SO-DUE/ });
    fireEvent.click(screen.getByRole("button", { name: "All statuses" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Status"), { target: { value: "Draft" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Draft" })).toBeInTheDocument());
  });

  it("gives a Worker no Unpaid-only chip", async () => {
    renderWithProviders(<SalesPage />, { token: { sub: "w1" } });
    await screen.findByRole("button", { name: /SO-DUE/ });
    expect(screen.queryByRole("button", { name: "Unpaid only" })).toBeNull();
  });
});

describe("phone payments rail", () => {
  const CONFIRMED: SalesOrder = {
    ...NO_RECORD_HISTORY,
    id: "op1", customerId: "c1", customerName: "Acme Eggs", referenceNumber: "SO-DUE",
    orderDate: "2026-07-18", status: "Confirmed", totalMinorUnits: 900,
    currencyCode: "USD", currencyMinorUnit: 2, voidReason: null,
    discountReasonCode: null, discountReasonNote: null, outstandingMinorUnits: 400, items: [ITEM_A],
  };
  const LIVE = {
    id: "pay1", salesOrderId: "op1", customerId: "c1", paymentDate: "2026-07-19",
    amountMinorUnits: 500, currencyCode: "USD", currencyMinorUnit: 2, method: "Cash",
    referenceNumber: "R-1", note: "part payment", voided: false, voidReason: null, version: 1,
  };
  const VOIDED = { ...LIVE, id: "pay2", method: "Check", amountMinorUnits: 200, voided: true, voidReason: "bounced" };

  beforeEach(() => {
    stubMatchMedia(false);
    mockListOrders.mockResolvedValue([CONFIRMED]);
    mockGetOrder.mockResolvedValue(CONFIRMED);
    mockListOrderPayments.mockResolvedValue({
      items: [LIVE, VOIDED], paidMinorUnits: 500, outstandingMinorUnits: 400,
      totalMinorUnits: 900, currencyCode: "USD", currencyMinorUnit: 2,
    });
  });

  async function openRail(token: Record<string, unknown>) {
    renderWithProviders(<SalesPage />, { token });
    fireEvent.click(await screen.findByRole("button", { name: /SO-DUE/ }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "open" }));
    });
    return screen.findByRole("list", { name: "Payments" });
  }

  it("shows two-line payment rows, with the voided one carrying its reference and reason", async () => {
    const rail = await openRail(ADMIN);
    const rows = within(rail).getAllByRole("button");
    expect(rows[0]).toHaveTextContent("Cash$5.00part payment");
    expect(rows[1]).toHaveTextContent("Check$2.00Voided · R-1 · bounced");
  });

  it("opens payment Details and offers void on a live payment only", async () => {
    const rail = await openRail(ADMIN);
    fireEvent.click(within(rail).getAllByRole("button")[0]);
    const dialog = screen.getByRole("dialog");
    for (const label of ["Amount", "Method", "Reference", "Note", "Status"]) {
      expect(within(dialog).getByText(label)).toBeInTheDocument();
    }
    expect(within(dialog).getByText("Recorded")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "void" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /close/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(within(rail).getAllByRole("button")[1]);
    const voided = screen.getByRole("dialog");
    expect(within(voided).getByText("Void reason")).toBeInTheDocument();
    expect(within(voided).getByText("bounced")).toBeInTheDocument();
    expect(within(voided).queryByRole("button", { name: "void" })).toBeNull();
  });

  it("withholds void from a non-admin settler", async () => {
    const rail = await openRail({ sub: "s1", role: "Sales" });
    fireEvent.click(within(rail).getAllByRole("button")[0]);
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: "void" })).toBeNull();
  });
});

// #988 review r1 (Codex gpt-6-sol) — the partial-discount badge, the inert row
// during a write, and a peek that tracks the list it was opened from.
describe("phone orders list under review round 1", () => {
  // One line $2.25 under list, one line with no comparable list price: the
  // order is `below` AND `partial`, which is the shape whose badge went
  // missing.
  const PARTIAL_DISCOUNT: SalesOrder = {
    ...NO_RECORD_HISTORY,
    id: "op3", customerId: "c1", customerName: "Acme Eggs", referenceNumber: "SO-PART",
    orderDate: "2026-07-17", status: "Confirmed", totalMinorUnits: 2900,
    currencyCode: "USD", currencyMinorUnit: 2, voidReason: null,
    discountReasonCode: null, discountReasonNote: null, outstandingMinorUnits: 0,
    items: [ITEM_A, { ...ITEM_B, listUnitPriceMinorUnits: null, listPriceBasis: "ProductUnpriced" }],
  };

  beforeEach(() => { stubMatchMedia(false); });

  it("keeps the discount badge on a partially discounted order and leaves the note to Details", async () => {
    mockListOrders.mockResolvedValue([PARTIAL_DISCOUNT]);
    renderWithProviders(<SalesPage />, { token: ADMIN });
    const row = await screen.findByRole("button", { name: /SO-PART/ });
    expect(row).toHaveTextContent("20.0% off");
    expect(row).not.toHaveTextContent("part of this order has no list price");
    fireEvent.click(row);
    const peek = screen.getByRole("dialog");
    expect(within(peek).getByText("part of this order has no list price")).toBeInTheDocument();
    expect(within(peek).getByText(/20\.0% · \$2\.25/)).toBeInTheDocument();
  });

  // #988 review r2 (Codex gpt-6-sol) — the action closes the peek and disables
  // its row in one commit, so Dialog's own restore is spent long before a real
  // request settles. Held open deliberately: a resolved promise would let the
  // restore succeed and prove nothing.
  it("moves focus into the order workspace when a slow open settles", async () => {
    const gate = deferredOrder();
    mockListOrders.mockResolvedValue([PARTIAL_DISCOUNT]);
    mockGetOrder.mockReturnValue(gate.promise);
    renderWithProviders(<SalesPage />, { token: ADMIN });
    fireEvent.click(await screen.findByRole("button", { name: /SO-PART/ }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "open" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // The row that opened the peek is disabled for the whole flight, so
    // nothing on the page can hold focus meanwhile.
    expect(document.activeElement).toBe(document.body);

    await act(async () => { gate.resolve(PARTIAL_DISCOUNT); });
    const heading = await screen.findByRole("heading", { name: /SO-PART — Acme Eggs/ });
    expect(document.activeElement).toBe(heading);
  });

  it("puts focus back on the order row when a slow open fails", async () => {
    const gate = deferredOrder();
    mockListOrders.mockResolvedValue([PARTIAL_DISCOUNT]);
    mockGetOrder.mockReturnValue(gate.promise);
    renderWithProviders(<SalesPage />, { token: ADMIN });
    const row = await screen.findByRole("button", { name: /SO-PART/ });
    fireEvent.click(row);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "open" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await act(async () => { gate.reject(new ApiError(500, "Sales.LoadFailed", "Server error.")); });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /SO-PART/ }));
  });

  it("makes every order row inert while a write is in flight", async () => {
    const gate = deferredOrder();
    mockListOrders.mockResolvedValue([PARTIAL_DISCOUNT]);
    mockGetOrder.mockReturnValue(gate.promise);
    renderWithProviders(<SalesPage />, { token: ADMIN });
    fireEvent.click(await screen.findByRole("button", { name: /SO-PART/ }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "open" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const row = screen.getByRole("button", { name: /SO-PART/ });
    expect(row).toBeDisabled();
    fireEvent.click(row);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await act(async () => { gate.resolve(PARTIAL_DISCOUNT); });
  });

  it("reconciles an open peek with the refreshed order window", async () => {
    mockListOrders.mockResolvedValue([PARTIAL_DISCOUNT]);
    mockCreateOrder.mockResolvedValue({ id: "op9" });
    mockGetOrder.mockResolvedValue({ ...PARTIAL_DISCOUNT, id: "op9" });
    renderWithProviders(<SalesPage />, { token: ADMIN });
    fireEvent.click(await screen.findByRole("button", { name: /SO-PART/ }));
    expect(within(screen.getByRole("dialog")).getByText("Confirmed")).toBeInTheDocument();

    // A write reached from behind the peek — #480 established the backdrop
    // stops a mouse, not a screen reader's virtual cursor.
    mockListOrders.mockResolvedValue([{ ...PARTIAL_DISCOUNT, status: "Voided" }]);
    fireEvent.click(screen.getByRole("button", { name: /New order/, hidden: true }));
    await act(async () => {
      fireEvent.click(within(screen.getAllByRole("dialog").at(-1)!)
        .getByRole("button", { name: "New draft order" }));
    });

    const peek = await screen.findByRole("dialog", { name: "SO-PART · Acme Eggs" });
    expect(within(peek).getByText("Voided")).toBeInTheDocument();
  });

  it("does not reopen a peek when its order returns to the window", async () => {
    mockListOrders.mockResolvedValue([PARTIAL_DISCOUNT]);
    mockCreateOrder.mockResolvedValue({ id: "op9" });
    mockGetOrder.mockResolvedValue({ ...PARTIAL_DISCOUNT, id: "op9" });
    renderWithProviders(<SalesPage />, { token: ADMIN });
    fireEvent.click(await screen.findByRole("button", { name: /SO-PART/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const refresh = async () => {
      fireEvent.click(screen.getByRole("button", { name: /New order/, hidden: true }));
      await act(async () => {
        fireEvent.click(within(screen.getAllByRole("dialog").at(-1)!)
          .getByRole("button", { name: "New draft order" }));
      });
    };
    mockListOrders.mockResolvedValue([]);
    await refresh();
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "SO-PART · Acme Eggs", hidden: true })).toBeNull());

    // The id is retired with the row, so the order coming back is not a
    // reason to put a dialog on screen nobody asked for.
    mockListOrders.mockResolvedValue([PARTIAL_DISCOUNT]);
    await refresh();
    expect(screen.queryByRole("dialog", { name: "SO-PART · Acme Eggs", hidden: true })).toBeNull();
  });

  it("reconciles an open payment peek with the refreshed rail", async () => {
    const LIVE = {
      id: "pay1", salesOrderId: "op3", customerId: "c1", paymentDate: "2026-07-19",
      amountMinorUnits: 500, currencyCode: "USD", currencyMinorUnit: 2, method: "Cash",
      referenceNumber: "R-1", note: "part payment", voided: false, voidReason: null, version: 1,
    };
    const CONFIRMED = { ...PARTIAL_DISCOUNT, outstandingMinorUnits: 400 };
    mockListOrders.mockResolvedValue([CONFIRMED]);
    mockGetOrder.mockResolvedValue(CONFIRMED);
    mockListOrderPayments.mockResolvedValue({
      items: [LIVE], paidMinorUnits: 500, outstandingMinorUnits: 400,
      totalMinorUnits: 900, currencyCode: "USD", currencyMinorUnit: 2,
    });
    mockRecordPayment.mockResolvedValue({ id: "pay2" });
    renderWithProviders(<SalesPage />, { token: ADMIN });
    fireEvent.click(await screen.findByRole("button", { name: /SO-PART/ }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "open" }));
    });
    const rail = await screen.findByRole("list", { name: "Payments" });
    fireEvent.click(within(rail).getAllByRole("button")[0]);
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "void" })).toBeInTheDocument();

    // The rail's own Record payment sits behind the peek and refreshes the
    // settlement list under it (#480: the backdrop stops a mouse, not a
    // screen reader's virtual cursor).
    mockListOrderPayments.mockResolvedValue({
      items: [{ ...LIVE, voided: true, voidReason: "cheque returned" }],
      paidMinorUnits: 0, outstandingMinorUnits: 900,
      totalMinorUnits: 900, currencyCode: "USD", currencyMinorUnit: 2,
    });
    fireEvent.click(screen.getByRole("button", { name: "Record payment", hidden: true }));
    const form = screen.getAllByRole("dialog").at(-1)!;
    fireEvent.change(within(form).getByLabelText(/Amount/), { target: { value: "1.00" } });
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Record payment" }));
    });

    const peek = await screen.findByRole("dialog", { name: /Cash/ });
    expect(within(peek).getByText("Voided")).toBeInTheDocument();
    expect(within(peek).queryByRole("button", { name: "void" })).toBeNull();
  });

  it("closes an open peek when its order leaves the window", async () => {
    mockListOrders.mockResolvedValue([PARTIAL_DISCOUNT]);
    mockCreateOrder.mockResolvedValue({ id: "op9" });
    mockGetOrder.mockResolvedValue({ ...PARTIAL_DISCOUNT, id: "op9" });
    renderWithProviders(<SalesPage />, { token: ADMIN });
    fireEvent.click(await screen.findByRole("button", { name: /SO-PART/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    mockListOrders.mockResolvedValue([]);
    fireEvent.click(screen.getByRole("button", { name: /New order/, hidden: true }));
    await act(async () => {
      fireEvent.click(within(screen.getAllByRole("dialog").at(-1)!)
        .getByRole("button", { name: "New draft order" }));
    });

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "SO-PART · Acme Eggs", hidden: true })).toBeNull());
  });
});
