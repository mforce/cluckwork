import { useState } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, fireEvent, act, waitFor } from "@testing-library/react";
import { SalesPage } from "./SalesPage";
import { renderWithProviders } from "../../test/renderWithProviders";
import { account, farmState } from "../../test/fixtures";
import { FarmContext } from "../../farm/FarmContext";
import i18n from "../../i18n";
import { en } from "../../i18n/en";
import { confirmOrder } from "../../api/cluckwork";
import type { Account, OrderItem, Product, SalesOrder } from "../../api/cluckwork";
import { ApiError } from "../../api/client";
import { cssVar } from "../../test/cssVar";
import {
  ADMIN,
  CONVERSIONS,
  CUSTOMER_A,
  DRAFT_TWO,
  GRADE,
  GUID_A,
  ITEM_A,
  PRODUCT_A,
  PRODUCT_B,
  createDraft,
  dialog,
  draftEmpty,
  draftWithItem,
  mockAddOrderItem,
  mockGetCustomer,
  mockGetOrder,
  mockListCustomers,
  mockListEggGrades,
  mockListEggUnitConversions,
  mockListOrders,
  mockListProducts,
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

describe("SalesPage new-order customer picker (#512)", () => {
  it("closes after commit or outside pointer and lets the dialog own Escape", async () => {
    await renderReady();
    fireEvent.click(screen.getByRole("button", { name: "New order" }));

    const initialInput = await within(dialog()).findByRole("combobox", { name: "Customer" });
    fireEvent.keyDown(initialInput, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "New order" }));
    const newOrder = dialog();
    const customerInput = () => within(newOrder).queryByRole("combobox");
    const committedTrigger = () => within(newOrder).getByRole("textbox", { name: "Customer" });

    fireEvent.click(await within(newOrder).findByRole("option", { name: "Acme Eggs" }));
    await waitFor(() => expect(customerInput()).not.toBeInTheDocument());
    expect(committedTrigger()).toBeVisible();
    expect(committedTrigger()).toHaveValue("Acme Eggs");

    fireEvent.click(committedTrigger());
    await within(newOrder).findByRole("combobox", { name: "Customer" });
    fireEvent.mouseDown(within(newOrder).getByLabelText("Date"));
    await waitFor(() => expect(customerInput()).not.toBeInTheDocument());
    expect(committedTrigger()).toBeVisible();
  });
});

describe("SalesPage i18n", () => {
  function withOverride(ns: string, key: string, value: string, run: () => Promise<void> | void) {
    const original = i18n.getResource("en", ns, key) as string;
    i18n.addResource("en", ns, key, value);
    return Promise.resolve(run()).finally(() => {
      i18n.addResource("en", ns, key, original);
    });
  }

  it("renders its heading and primary action from the sales i18n catalog (#182)", async () => {
    await renderReady();

    // Pinned to i18n.t, not the literal — proves the screen is reading the
    // catalog rather than a string that happens to still match it.
    expect(screen.getByRole("heading", { name: i18n.t("sales:title") })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: i18n.t("sales:newOrder") })).toBeInTheDocument();
  });

  // #182 reconciliation: the status-filter labels now read the shared
  // enums:status family via statusLabel(), NOT the removed sales-local
  // statusDraft/statusConfirmed/… duplicate. Overriding the enums key flows
  // through to the option TEXT while the option VALUE (the server filter param)
  // stays the raw status code — the two read from different places. A
  // regression that re-added a local sales:statusConfirmed key, or hardcoded
  // the label, would break this.
  it("reads the status-filter option text from enums:status while its value stays the raw code (#182)", async () => {
    await withOverride("enums", "status.Confirmed", "CONFIRMED-ENUM-MARKER", async () => {
      await renderReady();
      const option = screen.getByRole("option", { name: "CONFIRMED-ENUM-MARKER" }) as HTMLOptionElement;
      expect(option.value).toBe("Confirmed");
      expect(screen.queryByRole("option", { name: "Confirmed" })).not.toBeInTheDocument();
    });
  });
});

describe("SalesPage setup read failure (#1593)", () => {
  it("closes the workspace and shows the load error when a setup read fails after the orders loaded", async () => {
    let rejectProducts!: (e: Error) => void;
    mockListProducts.mockReturnValue(new Promise<never>((_, reject) => { rejectProducts = reject; }));
    renderWithProviders(<SalesPage />, { token: ADMIN });
    await screen.findByRole("heading", { name: en.sales.ordersHeading });

    await act(async () => { rejectProducts(new Error("boom")); });
    expect(screen.getByText(en.sales.loadSalesDataFailed)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: en.sales.ordersHeading })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: en.sales.newOrder })).not.toBeInTheDocument();
  });
});

// #612 — the persistent, generic notice for a restricted plain Worker under
// AllFarmFlocks: this farm setting lets their confirmations draw from
// outside their assigned flocks.
describe("SalesPage farm-wide allocation notice (#612)", () => {
  it("shows the notice when the account flags it", async () => {
    renderWithProviders(<SalesPage />, {
      token: ADMIN,
      farm: account({ showFarmWideSaleAllocationNotice: true }),
    });
    await screen.findByRole("button", { name: "New order" });

    // Pinned to i18n.t, not the literal — proves the screen reads the
    // catalog rather than a hardcoded string (same convention as the
    // "SalesPage i18n" describe block above).
    expect(screen.getByRole("status")).toHaveTextContent(i18n.t("sales:farmWideAllocationNotice"));
  });

  it("shows nothing when the account does not flag it", async () => {
    renderWithProviders(<SalesPage />, {
      token: ADMIN,
      farm: account({ showFarmWideSaleAllocationNotice: false }),
    });
    await screen.findByRole("button", { name: "New order" });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("reads the notice text from the sales i18n catalog, not a hardcoded literal", async () => {
    const original = i18n.getResource("en", "sales", "farmWideAllocationNotice") as string;
    i18n.addResource("en", "sales", "farmWideAllocationNotice", "NOTICE-MARKER");
    try {
      renderWithProviders(<SalesPage />, {
        token: ADMIN,
        farm: account({ showFarmWideSaleAllocationNotice: true }),
      });
      await screen.findByRole("button", { name: "New order" });
      expect(screen.getByRole("status")).toHaveTextContent("NOTICE-MARKER");
    } finally {
      i18n.addResource("en", "sales", "farmWideAllocationNotice", original);
    }
  });
});

// #250 — the quantity fields use the shared NumberField stepper (F134): −/+
// beside the input, floored at 1 (a zero-quantity sale line is meaningless).
// Steps land through the keyboard/click path here; the hold-to-repeat physics
// are NumberField.test.tsx's job, not re-proven per screen.
describe("SalesPage quantity steppers (#250)", () => {
  it("steps the add-line quantity with −/+ and floors it at 1", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    // Role query, not getByLabelText: the wrapping <label> makes every control
    // inside it (the −/+ buttons too) answer to "Quantity"; only the input has
    // the spinbutton role. Since #445 the label names the unit too — the first
    // sellable product (PRODUCT_A) defaults to Dozen.
    const qty = screen.getByRole("spinbutton", { name: "Quantity (dozen)" });
    fireEvent.change(qty, { target: { value: "2" } });
    expect(qty).toHaveValue(2);

    const minus = screen.getByRole("button", { name: "Decrease quantity (dozen)" });
    fireEvent.click(minus);
    expect(qty).toHaveValue(1);
    // At the floor the − disables rather than silently no-opping…
    expect(minus).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Increase quantity (dozen)" }));
    expect(qty).toHaveValue(2);

    // …and typing below it clamps back up.
    fireEvent.change(qty, { target: { value: "0" } });
    expect(qty).toHaveValue(1);
  });

  it("steps the inline-edit quantity with −/+ and floors it at 1", async () => {
    const row = await openOrder(DRAFT_TWO, /Grade A Dozen/);
    fireEvent.click(within(row).getByRole("button", { name: "edit" }));

    const qty = screen.getByRole("spinbutton", { name: "Edit quantity" }); // sr-only label in the cell
    expect(qty).toHaveValue(3); // seeded from the line (ITEM_A)

    fireEvent.click(screen.getByRole("button", { name: "Decrease edit quantity" }));
    fireEvent.click(screen.getByRole("button", { name: "Decrease edit quantity" }));
    expect(qty).toHaveValue(1);
    expect(screen.getByRole("button", { name: "Decrease edit quantity" })).toBeDisabled();

    fireEvent.change(qty, { target: { value: "0" } });
    expect(qty).toHaveValue(1);
  });
});

// #398 — a fractional quantity (e.g. 2.5) used to reach the server and fail
// during minimal-API JSON binding (Quantity is an int), surfacing the raw
// internal "Failed to read parameter ..." message. These pin the CLIENT-side
// half of the fix: reject before any network call, with a localized message.
// NumberField's typed input isn't step-constrained (no wrapping <form>, per
// the "Deliberately NOT a <form>" comment in SalesPage.tsx), so typing "2.5"
// really does land a fractional value in `qty`/`editQty` here, same as #250's
// steppers tests above prove integer steps land cleanly.
describe("SalesPage quantity must be a whole number (#398)", () => {
  it("rejects a fractional add-line quantity before sending, with a localized message", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    const qty = screen.getByRole("spinbutton", { name: "Quantity (dozen)" });
    fireEvent.change(qty, { target: { value: "2.5" } });
    expect(qty).toHaveValue(2.5);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });

    expect(mockAddOrderItem).not.toHaveBeenCalled();
    expect(await screen.findByText(i18n.t("sales:quantityMustBeWholeNumber"))).toBeInTheDocument();
  });

  it("rejects a fractional inline-edit quantity before sending, with a localized message", async () => {
    const row = await openOrder(DRAFT_TWO, /Grade A Dozen/);
    fireEvent.click(within(row).getByRole("button", { name: "edit" }));
    const editRow = screen.getByRole("row", { name: /Grade A Dozen/ });

    const qty = within(editRow).getByRole("spinbutton", { name: "Edit quantity" });
    fireEvent.change(qty, { target: { value: "1.5" } });
    expect(qty).toHaveValue(1.5);

    await act(async () => {
      fireEvent.click(within(editRow).getByRole("button", { name: "save" }));
    });

    expect(mockUpdateOrderItem).not.toHaveBeenCalled();
    expect(await screen.findByText(i18n.t("sales:quantityMustBeWholeNumber"))).toBeInTheDocument();
  });
});

// #445 — users typed the EGG TOTAL into the quantity field (60 eggs → 60 trays
// = 1,800 eggs sold, silently 30x over). Three reinforcing surfaces make the
// unit visible AT ENTRY TIME: the unit in the quantity label, a live "= N eggs"
// preview, and the unit size on the product option. All display-only — the
// unit math itself is the server's (snapshotted per line, spec §9.7).
describe("SalesPage quantity unit clarity (#445)", () => {
  it("previews stock commitment while a line changes without writing", async () => {
    const row = await openOrder(DRAFT_TWO, /Grade A Dozen/);
    const settlement = screen.getByRole("complementary", { name: "Settlement" });
    expect(within(settlement).getByText("(96 eggs)")).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: "edit" }));
    fireEvent.change(within(row).getByRole("spinbutton", { name: "Edit quantity" }), { target: { value: "4" } });
    expect(within(settlement).getByText("(108 eggs)")).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: "cancel" }));
    expect(within(settlement).getByText("(96 eggs)")).toBeInTheDocument();
    expect(mockUpdateOrderItem).not.toHaveBeenCalled();
    expect(confirmOrder).not.toHaveBeenCalled();
  });

  it("names the selected unit in the quantity label and follows the Per picker", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    // First sellable product (PRODUCT_A) defaults the unit to Dozen.
    expect(screen.getByRole("spinbutton", { name: "Quantity (dozen)" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Per"), { target: { value: "Tray" } });
    expect(screen.getByRole("spinbutton", { name: "Quantity (tray)" })).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton", { name: "Quantity (dozen)" })).not.toBeInTheDocument();
  });

  it("previews the resulting egg count live while the quantity changes", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    // qty starts at 30, unit Dozen (12/unit) → 360. THE reported mistake:
    // "60" meant as an egg count reads back as 720 eggs, not 60.
    expect(screen.getByText("= 360 eggs")).toBeInTheDocument();
    const qty = screen.getByRole("spinbutton", { name: "Quantity (dozen)" });
    fireEvent.change(qty, { target: { value: "60" } });
    expect(screen.getByText("= 720 eggs")).toBeInTheDocument();

    // Factor follows the Per picker too: 60 trays → 1,800 eggs.
    fireEvent.change(screen.getByLabelText("Per"), { target: { value: "Tray" } });
    expect(screen.getByText("= 1800 eggs")).toBeInTheDocument();
  });

  it("keeps a packed unit deliberately defined as 1 egg/unit visible — suppression is by identity, not factor", async () => {
    // Only "Individual" is pinned to 1 server-side; a farm CAN define Dozen
    // as 1 egg/unit, and that nonstandard setup is exactly what must stay
    // visible at entry time (codex review of #445). An `f > 1` threshold
    // would hide it — this pins the identity-based rule, and the singular
    // _one catalog forms with it.
    mockListEggUnitConversions.mockResolvedValue([
      { id: "cv2", unitCode: "Dozen", eggsPerUnit: 1, active: true, version: 1 },
    ]);
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    expect(screen.getByRole("option", { name: "Grade A Dozen (1 egg/dozen)" })).toBeInTheDocument();
    expect(screen.getByText("= 30 eggs")).toBeInTheDocument(); // qty 30 × 1
    fireEvent.change(screen.getByRole("spinbutton", { name: "Quantity (dozen)" }),
      { target: { value: "1" } });
    expect(screen.getByText("= 1 egg")).toBeInTheDocument(); // singular form
  });

  it("shows no preview for the per-egg unit — '= 30 eggs' under 30 eggs is noise", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    fireEvent.change(screen.getByLabelText("Per"), { target: { value: "Egg" } });
    // Suppressed by unit IDENTITY (Egg needs no translation), not by factor.
    expect(screen.getByRole("spinbutton", { name: "Quantity (egg)" })).toBeInTheDocument();
    expect(screen.queryByText(/= \d+ eggs?/)).not.toBeInTheDocument();
  });

  it("degrades to the labeled field with no preview when the unit has no active definition", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    // CONVERSIONS carries Case as INACTIVE — the label (pure i18n) keeps the
    // unit, the hint (needs a factor) disappears rather than showing a stale
    // or wrong number. The server's own SalesOrder.NoUnitConversion check
    // still decides at add time.
    fireEvent.change(screen.getByLabelText("Per"), { target: { value: "Case" } });
    expect(screen.getByRole("spinbutton", { name: "Quantity (case)" })).toBeInTheDocument();
    expect(screen.queryByText(/= \d+ eggs/)).not.toBeInTheDocument();
  });

  it("annotates product options with the default unit's size, leaving factor-1 products bare", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    // PRODUCT_A sells by the dozen → annotated. Both products are offered
    // (PRODUCT_B's grade is unsaleable, so only A is in the picker) — assert
    // via the option list, not the line table (which renders bare names).
    expect(screen.getByRole("option", { name: "Grade A Dozen (12 eggs/dozen)" })).toBeInTheDocument();
  });

  it("keeps bare product names and no preview when the conversions read fails (graceful degrade)", async () => {
    mockListEggUnitConversions.mockRejectedValue(new Error("boom"));
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    // The screen still works — the supplementary surfaces just vanish.
    expect(screen.getByRole("option", { name: "Grade A Dozen" })).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Quantity (dozen)" })).toBeInTheDocument();
    expect(screen.queryByText(/= \d+ eggs/)).not.toBeInTheDocument();
  });

  it("binds the previewed factor to the write — expectedEggsPerUnit rides the add-item request", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));
    mockAddOrderItem.mockResolvedValue({ orderId: "o1", itemId: "new" });

    // Dozen previews 12 → the write carries 12, so the server can refuse if
    // an admin redefined the unit after this page read its conversions.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });
    expect(mockAddOrderItem.mock.calls[0][1]).toMatchObject({
      productId: "p1", quantity: 30, unit: "Dozen", expectedEggsPerUnit: 12,
    });
  });

  it("omits expectedEggsPerUnit when nothing was previewed (per-egg unit)", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));
    mockAddOrderItem.mockResolvedValue({ orderId: "o1", itemId: "new" });

    fireEvent.change(screen.getByLabelText("Per"), { target: { value: "Egg" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });
    // No preview was shown, so there is no displayed factor to hold the
    // server to — the write must not fabricate one.
    expect(mockAddOrderItem.mock.calls[0][1].expectedEggsPerUnit).toBeUndefined();
  });

  it("refreshes the conversions after a rejected add, so the preview leaves the stale factor", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));
    // The server refuses: the definition changed under the page.
    mockAddOrderItem.mockRejectedValue(new ApiError(422, "SalesOrder.UnitDefinitionChanged",
      "The eggs-per-unit definition for 'Dozen' is now 6, not 12 — re-check the quantity and try again."));
    mockListEggUnitConversions.mockResolvedValue([
      { id: "cv2", unitCode: "Dozen", eggsPerUnit: 6, active: true, version: 2 },
    ]);

    expect(screen.getByText("= 360 eggs")).toBeInTheDocument(); // 30 × stale 12
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });

    // The refusal surfaces AND the preview now shows the current factor —
    // without the refetch every retry would loop on the stale 12.
    expect(await screen.findByText(/is now 6, not 12/)).toBeInTheDocument();
    expect(await screen.findByText("= 180 eggs")).toBeInTheDocument(); // 30 × fresh 6
  });

  it("sends the product's list price as the expectation on the add-item request", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));
    mockAddOrderItem.mockResolvedValue({ orderId: "o1", itemId: "new" });

    // PRODUCT_A's own default (300), not the typed price — the point is to
    // catch the CATALOGUE moving, not to echo what the seller typed.
    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: "2.00" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });
    expect(mockAddOrderItem.mock.calls[0][1]).toMatchObject({ expectedListUnitPriceMinorUnits: 300 });
  });

  it("sends expectedListPriceIsUnset when the shown product has no list price", async () => {
    // #720 R2 — "the seller saw no list price" is an expectation, distinct
    // from having no opinion at all; it must ride as its OWN flag, not be
    // silently dropped alongside "no value".
    mockListProducts.mockResolvedValue([{ ...PRODUCT_A, defaultPriceMinorUnits: null }, PRODUCT_B]);
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));
    mockAddOrderItem.mockResolvedValue({ orderId: "o1", itemId: "new" });

    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: "2.00" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });
    const body = mockAddOrderItem.mock.calls[0][1];
    expect(body).toMatchObject({ expectedListPriceIsUnset: true });
    expect(body).not.toHaveProperty("expectedListUnitPriceMinorUnits");
  });

  it("sends neither list-price field once the selected product drops out of the refreshed list", async () => {
    // No opinion, not "the seller saw nothing": productId still names p1
    // after a rejection-triggered refresh whose response no longer carries
    // it — the same reachable-staleness shape as the refetch test below.
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));
    mockAddOrderItem.mockRejectedValueOnce(new ApiError(422, "SalesOrder.ListPriceChanged",
      "This product's list price is now 999, not 300 — re-check the price and try again."));
    mockListProducts.mockResolvedValue([PRODUCT_B]); // p1 (PRODUCT_A) is gone

    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: "2.00" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });
    expect(await screen.findByText(/is now 999, not 300/)).toBeInTheDocument();

    mockAddOrderItem.mockResolvedValue({ orderId: "o1", itemId: "new" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });
    const body = mockAddOrderItem.mock.calls[1][1];
    expect(body).not.toHaveProperty("expectedListUnitPriceMinorUnits");
    expect(body).not.toHaveProperty("expectedListPriceIsUnset");
  });

  it("refreshes products after a ListPriceChanged rejection, so the retry carries the current list price", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));
    mockAddOrderItem.mockRejectedValueOnce(new ApiError(422, "SalesOrder.ListPriceChanged",
      "This product's list price is now 999, not 300 — re-check the price and try again."));
    mockListProducts.mockResolvedValue([{ ...PRODUCT_A, defaultPriceMinorUnits: 999 }, PRODUCT_B]);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });
    expect(await screen.findByText(/is now 999, not 300/)).toBeInTheDocument();

    mockAddOrderItem.mockResolvedValue({ orderId: "o1", itemId: "new" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });
    // Without the refetch this would still send the stale 300.
    expect(mockAddOrderItem.mock.calls[1][1]).toMatchObject({ expectedListUnitPriceMinorUnits: 999 });
  });

  it("hints a below-list amount and percent while the typed price undercuts the product's list price", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    // PRODUCT_A lists at 300; typing 200 is 100 under, 33.3%.
    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: "2.00" } });
    expect(screen.getByText("$1.00 below list (33.3%)")).toBeInTheDocument();
  });

  it("hints an above-list amount and percent while the typed price exceeds the product's list price", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    // PRODUCT_A lists at 300; typing 400 is 100 over, 33.3%.
    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: "4.00" } });
    expect(screen.getByText("$1.00 above list (33.3%)")).toBeInTheDocument();
  });

  // #1160 — PRODUCT_A lists at 300 per dozen, so a tray of 30 lists at 750.
  it("re-prefills the unit price scaled to the new unit when Per changes", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    fireEvent.change(screen.getByLabelText("Per"), { target: { value: "Tray" } });
    expect(screen.getByLabelText(/Unit price/)).toHaveValue(7.5);
    fireEvent.change(screen.getByLabelText("Per"), { target: { value: "Egg" } });
    expect(screen.getByLabelText(/Unit price/)).toHaveValue(0.25);
  });

  it("sends the list price scaled to the line's unit as the expectation", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));
    mockAddOrderItem.mockResolvedValue({ orderId: "o1", itemId: "new" });

    fireEvent.change(screen.getByLabelText("Per"), { target: { value: "Tray" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });
    expect(mockAddOrderItem.mock.calls[0][1]).toMatchObject(
      { unit: "Tray", unitPriceMinorUnits: 750, expectedListUnitPriceMinorUnits: 750 });
  });

  it("hints against the list price scaled to the line's unit", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    fireEvent.change(screen.getByLabelText("Per"), { target: { value: "Tray" } });
    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: "6.00" } });
    expect(screen.getByText("$1.50 below list (20.0%)")).toBeInTheDocument();
  });

  it("leaves the price blank and sends no list-price expectation when the line's unit has no active definition", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));
    mockAddOrderItem.mockResolvedValue({ orderId: "o1", itemId: "new" });

    // CONVERSIONS carries Case as inactive; the server applies its own default.
    fireEvent.change(screen.getByLabelText("Per"), { target: { value: "Case" } });
    expect(screen.getByLabelText(/Unit price/)).toHaveValue(null);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });
    const body = mockAddOrderItem.mock.calls[0][1];
    expect(body.unitPriceMinorUnits).toBeUndefined();
    expect(body).not.toHaveProperty("expectedListUnitPriceMinorUnits");
    expect(body).not.toHaveProperty("expectedListPriceIsUnset");
  });

  // #1160 — exact integer arithmetic at the edge of the safe range, where a
  // float quotient lands on the wrong side of a whole minor unit.
  it.each([
    // 9007199254740991 / 3 = …330.33, rounded up to …331.
    ["Carton", 9007199254740991, "Egg", 3002399751580331],
    // 9007199254740988 × 12 / 30 = …395.2, rounded up to …396; floats give …395.
    ["Tray", 9007199254740988, "Dozen", 3602879701896396],
  ])("sends the exactly scaled list price for a %s product at %i sold per %s", async (own, price, line, expected) => {
    mockListEggUnitConversions.mockResolvedValue([
      ...CONVERSIONS,
      { id: "cv5", unitCode: "Carton", eggsPerUnit: 3, active: true, version: 1 },
    ]);
    mockListProducts.mockResolvedValue([{ ...PRODUCT_A, defaultUnit: own, defaultPriceMinorUnits: price }, PRODUCT_B]);
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));
    mockAddOrderItem.mockResolvedValue({ orderId: "o1", itemId: "new" });

    fireEvent.change(screen.getByLabelText("Per"), { target: { value: line } });
    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: "1.00" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });
    expect(mockAddOrderItem.mock.calls[0][1]).toMatchObject({ expectedListUnitPriceMinorUnits: expected });
  });

  it("treats a scaled list price beyond the safe integer range as unknown", async () => {
    mockListProducts.mockResolvedValue(
      [{ ...PRODUCT_A, defaultUnit: "Egg", defaultPriceMinorUnits: Number.MAX_SAFE_INTEGER }, PRODUCT_B]);
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));
    mockAddOrderItem.mockResolvedValue({ orderId: "o1", itemId: "new" });

    fireEvent.change(screen.getByLabelText("Per"), { target: { value: "Tray" } });
    expect(screen.getByLabelText(/Unit price/)).toHaveValue(null);
    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: "1.00" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });
    const body = mockAddOrderItem.mock.calls[0][1];
    expect(body).not.toHaveProperty("expectedListUnitPriceMinorUnits");
    expect(body).not.toHaveProperty("expectedListPriceIsUnset");
  });

  // #720 R11 — R8 (a hint inside its own grid cell) and R9 (position:absolute
  // out of that cell) both broke on the SAME shape: a cell taller than its
  // siblings floats above the row under .form-grid's align-items:end, and a
  // fixed out-of-flow reservation for the hint overlapped Add line once a
  // translation wrapped past one line. R11 removes the cell entirely — the
  // hint is a normal block AFTER .form-grid, not a child of it — so the row
  // is what holds the invariant now, not the hint's own positioning. This
  // asserts the two facts that actually matter: every field (Unit price
  // included) still shares one row with Add line, and the hint is NOT inside
  // that row to begin with.
  it("keeps the Unit price field in the same row as Add line, with the hint OUTSIDE that row (#720 R11)", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: "2.00" } });
    const hint = screen.getByText("$1.00 below list (33.3%)");
    const priceField = screen.getByLabelText(/Unit price/);
    const addLineBtn = screen.getByRole("button", { name: "Add line" });
    const row = priceField.closest(".MuiStack-root");

    expect(row).not.toBeNull();
    expect(addLineBtn.closest(".MuiStack-root")).toBe(row);
    expect(row).not.toContainElement(hint);
  });

  it("hints an above-list amount with NO percent when the product's list price is zero", async () => {
    mockListProducts.mockResolvedValue([{ ...PRODUCT_A, defaultPriceMinorUnits: 0 }, PRODUCT_B]);
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: "5.00" } });
    expect(screen.getByText("$5.00 above list")).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it("hints a below-list amount with NO percent when the product's list price is zero", async () => {
    // <input min={0}> is a validation constraint, not an input filter — a
    // negative typed price is reachable (paste, keyboard) and would divide
    // by a zero list price for the below branch's percent.
    mockListProducts.mockResolvedValue([{ ...PRODUCT_A, defaultPriceMinorUnits: 0 }, PRODUCT_B]);
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: "-5.00" } });
    expect(screen.getByText("$5.00 below list")).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it("shows no hint when the selected product has no list price", async () => {
    mockListProducts.mockResolvedValue([{ ...PRODUCT_A, defaultPriceMinorUnits: null }, PRODUCT_B]);
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));

    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: "2.00" } });
    expect(screen.queryByText(/(?:below|above) list/)).not.toBeInTheDocument();
  });

  it("tracks the edited quantity live in the eggs column during an inline edit", async () => {
    const row = await openOrder(DRAFT_TWO, /Grade A Dozen/);
    fireEvent.click(within(row).getByRole("button", { name: "edit" }));
    const editRow = screen.getByRole("row", { name: /Grade A Dozen/ });

    // ITEM_A: factor 12, qty 3 → the eggs cell shows 36 (not the old "—")…
    expect(within(editRow).getByText("36")).toBeInTheDocument();
    const cells = within(editRow).getAllByRole("cell");
    expect(cells[2]).toHaveTextContent("36");
    expect(cells[3]).toHaveTextContent("$3.75");
    expect(cells[2]).toHaveStyle({ color: cssVar("--muted") });
    expect(cells[3]).toHaveStyle({ color: cssVar("--muted") });
    // …and follows the edit: 60 dozen is visibly 720 eggs before save.
    const qty = within(editRow).getByRole("spinbutton", { name: "Edit quantity" });
    fireEvent.change(qty, { target: { value: "60" } });
    expect(within(editRow).getByText("720")).toBeInTheDocument();
    expect(within(editRow).queryByText("36")).not.toBeInTheDocument();
  });

  it("reads the label, preview, and option annotation from the sales catalog, not literals", async () => {
    const withOverride = (key: string, value: string) => {
      const original = i18n.getResource("en", "sales", key) as string;
      i18n.addResource("en", "sales", key, value);
      return () => i18n.addResource("en", "sales", key, original);
    };
    const restores = [
      withOverride("quantityWithUnit", "QTY-MARKER {{unit}}"),
      withOverride("equalsEggs", "EGGS-MARKER {{count}}"),
      withOverride("productOptionWithUnit", "OPT-MARKER {{name}} {{count}} {{unit}}"),
    ];
    try {
      await renderReady();
      await createDraft(draftEmpty(2, "USD"));
      expect(screen.getByRole("spinbutton", { name: "QTY-MARKER dozen" })).toBeInTheDocument();
      expect(screen.getByText("EGGS-MARKER 360")).toBeInTheDocument();
      expect(screen.getByRole("option", { name: "OPT-MARKER Grade A Dozen 12 dozen" })).toBeInTheDocument();
    } finally {
      restores.forEach((r) => r());
    }
  });
});

describe("SalesPage line display", () => {
  it("shows per-line base eggs and money, with the order total distinct from any single line", async () => {
    const rowA = await openOrder(DRAFT_TWO, /Grade A Dozen/);

    // baseUnitFactor > 1 → the "(N eggs)" note; quantityBase in the Eggs column
    expect(within(rowA).getByText(/per dozen \(12 eggs\)/)).toBeInTheDocument();
    expect(within(rowA).getByText("36")).toBeInTheDocument();
    // line total = unitPrice × quantity (300 × 3), NOT the order total
    expect(within(rowA).getByText("$3.00")).toBeInTheDocument();
    expect(within(rowA).getByText("$9.00")).toBeInTheDocument();
    expect(within(rowA).getByText("$9.00")).toHaveStyle({ textAlign: "right" });
    expect(within(rowA).getByText("36")).toHaveStyle({ textAlign: "right" });
    expect(within(rowA).getByText(/Grade A Dozen/)).not.toHaveStyle({ textAlign: "right" });

    const rowB = screen.getByRole("row", { name: /Grade B Tray/ });
    expect(within(rowB).getByText("60")).toBeInTheDocument();
    expect(within(rowB).getByText("$20.00")).toBeInTheDocument(); // 1000 × 2

    // order total (2900) differs from both line totals (900, 2000) → this pins
    // that the line cell renders its own line, not active.totalMinorUnits
    expect(screen.getByLabelText("Total: $29.00")).toBeInTheDocument();
  });

  it("omits the egg-multiplier note and shows eggs === quantity for a per-egg line (factor 1)", async () => {
    const eggItem: OrderItem = { ...ITEM_A, id: "it9", unit: "Egg", baseUnitFactor: 1, quantity: 30, quantityBase: 30 };
    const order: SalesOrder = { ...DRAFT_TWO, id: "o3", items: [eggItem], totalMinorUnits: 9000 };
    const row = await openOrder(order, /Grade A Dozen/);

    expect(within(row).getByText(/per egg/)).toBeInTheDocument();
    expect(within(row).queryByText(/eggs\)/)).not.toBeInTheDocument(); // no "(… eggs)" suffix at factor 1
    expect(within(row).getAllByText("30")).toHaveLength(2); // quantity and quantityBase coincide at factor 1
  });

  it("renders line money at the order's currency scale (3-decimal)", async () => {
    // 1500 minor units @ 3 decimals → "BHD 1.500" (would read "15.00" at 2dp) —
    // proves formatMoney uses the item's currencyMinorUnit, not a hard-coded 2.
    const row = await openOrder(draftWithItem(3, "BHD", 1500, "o4"), /Grade A Dozen/);
    expect(within(row).getByText("BHD 1.500")).toBeInTheDocument(); // unit price
    expect(within(row).getByText("BHD 4.500")).toBeInTheDocument(); // line total 1500 × 3
  });
});

describe("SalesPage unit-price parsing", () => {
  // Different currency scales prove parseMoneyToMinorUnits uses the order's
  // currencyMinorUnit: "5" is 5 in JPY (0dp) but would be 500 at 2dp.
  it.each([
    { code: "USD", minorUnit: 2, typed: "1.50", expected: 150 },
    { code: "JPY", minorUnit: 0, typed: "5", expected: 5 },
    { code: "BHD", minorUnit: 3, typed: "1.5", expected: 1500 },
  ])("parses the entered price into $code minor units on add ($typed → $expected)", async ({ code, minorUnit, typed, expected }) => {
    const order = draftEmpty(minorUnit, code);
    await renderReady();
    await createDraft(order);
    mockAddOrderItem.mockResolvedValue({ orderId: order.id, itemId: "new" });

    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: typed } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });

    // full body: a swapped/dropped field (quantity, unit, productId) would fail too
    expect(mockAddOrderItem.mock.calls[0][1]).toMatchObject({
      productId: "p1", quantity: 30, unit: "Dozen", unitPriceMinorUnits: expected,
    });
  });

  it("omits the unit price from the request when the field is blank", async () => {
    await renderReady();
    await createDraft(draftEmpty(2, "USD"));
    mockAddOrderItem.mockResolvedValue({ orderId: "o1", itemId: "new" });

    fireEvent.change(screen.getByLabelText(/Unit price/), { target: { value: "" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    });

    const body = mockAddOrderItem.mock.calls[0][1];
    expect(body).toMatchObject({ productId: "p1", quantity: 30, unit: "Dozen" });
    expect(body.unitPriceMinorUnits).toBeUndefined(); // server falls back to the product default
  });

  it.each([
    { code: "USD", minorUnit: 2, seedPrice: 300, typed: "2.50", expected: 250 },
    { code: "JPY", minorUnit: 0, seedPrice: 100, typed: "5", expected: 5 },
  ])("parses the edited price into $code minor units on update ($typed → $expected)", async ({ code, minorUnit, seedPrice, typed, expected }) => {
    mockUpdateOrderItem.mockResolvedValue(undefined);
    const row = await openOrder(draftWithItem(minorUnit, code, seedPrice), /Grade A Dozen/);

    fireEvent.click(within(row).getByRole("button", { name: "edit" }));
    const editRow = screen.getByRole("row", { name: /Grade A Dozen/ });
    // query the price input by its accessible name (not a positional spinbutton index)
    fireEvent.change(within(editRow).getByRole("spinbutton", { name: /unit price/i }), { target: { value: typed } });
    await act(async () => {
      fireEvent.click(within(editRow).getByRole("button", { name: "save" }));
    });

    expect(mockUpdateOrderItem.mock.calls[0][2]).toMatchObject({
      quantity: 3, unitPriceMinorUnits: expected, // quantity prefilled from the item, unchanged
    });
  });
});

// #123 — the price field is READ at one scale and WRITTEN at another, and the
// two used to be different objects: the prefill divided by the PRODUCT's minor
// unit while the submit multiplied by the ORDER's. Every case below gives the
// product a scale the order does not share, so the old code renders a value a
// hundred or a thousand times out and these fail. They cannot diverge in
// production (#159 locks a priced product to the farm currency), which is
// exactly why only a test can hold the line.
describe("SalesPage price scale", () => {
  // The screen mounts before any order exists, so its first prefill has only
  // the farm to go on — and the order it will be typed into carries the farm's
  // currency.
  const KWD_FARM = account({ currencyCode: "KWD", currencyMinorUnit: 3 });

  async function renderWithFarm(farm = KWD_FARM) {
    renderWithProviders(<SalesPage />, { token: ADMIN, farm });
    await screen.findByRole("button", { name: "New order" });
  }

  it("prefills the first product at the FARM's scale, not the product's", async () => {
    await renderWithFarm();
    await createDraft(draftEmpty(3, "KWD"));

    // PRODUCT_A: 300 minor units, its own row says 2dp. At the farm's 3dp that
    // is 0.300; reading the product's would show 3.00 — the same number priced
    // ten times higher.
    expect(screen.getByLabelText(/Unit price/)).toHaveValue(0.3);
  });

  it("re-prefills at the ORDER's scale when the product is changed", async () => {
    // Both grades saleable, so the picker offers two products to switch between.
    mockListEggGrades.mockResolvedValue([GRADE, { ...GRADE, id: "gr2", name: "Grade B" }]);
    await renderWithFarm();
    await createDraft(draftEmpty(3, "KWD"));

    fireEvent.change(screen.getByLabelText("Product"), { target: { value: "p2" } });

    // PRODUCT_B: 1000 minor units. Order 3dp → 1.000; the product's 2dp would
    // put 10.00 in the field.
    expect(screen.getByLabelText(/Unit price/)).toHaveValue(1);
  });

  it("prefills the row editor at the ORDER's scale, not the line's own snapshot", async () => {
    // A line whose stored scale disagrees with its order's. The edit is
    // submitted at the order's, so it must be read at the order's too.
    const order: SalesOrder = {
      ...draftEmpty(3, "KWD", "o7"),
      referenceNumber: "SO-7",
      totalMinorUnits: 4500,
      items: [{
        id: "e7", productId: "p1", eggGradeId: "gr1", eggGradeName: "Large", unit: "Dozen", baseUnitFactor: 12,
        quantity: 3, quantityBase: 36, unitPriceMinorUnits: 1500,
        currencyCode: "KWD", currencyMinorUnit: 2,
        listUnitPriceMinorUnits: 1200, listPriceBasis: "Recorded",
      }],
    };
    mockListOrders.mockResolvedValue([order]);
    mockGetOrder.mockResolvedValue(order);
    await renderWithFarm();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "open" })); });

    const row = await screen.findByRole("row", { name: /Grade A Dozen/ });
    fireEvent.click(within(row).getByRole("button", { name: "edit" }));

    // 1500 at the order's 3dp is 1.500; at the line's 2dp it would read 15.00.
    const editRow = screen.getByRole("row", { name: /Grade A Dozen/ });
    expect(within(editRow).getByRole("spinbutton", { name: /unit price/i })).toHaveValue(1.5);
  });

  it("leaves the price blank rather than guessing when no farm has loaded", async () => {
    // /account failed: the scale is unknown, and an empty field falls back to
    // the server's own default for the line. A guessed 2dp would be a silent
    // 100x on a JPY or KWD farm.
    renderWithProviders(<SalesPage />, { token: ADMIN });
    await screen.findByRole("button", { name: "New order" });
    await createDraft(draftEmpty(3, "KWD"));

    // The mount prefill ran with no scale to divide by. The old code divided by
    // the product's and would show 3.00 here.
    expect(screen.getByLabelText(/Unit price/)).toHaveValue(null);
  });

  // The shell holds its children until the account loads, but a failed first
  // /account read recovered by the retry banner can deliver the farm between
  // mount and the setup read settling. The prefill must use the scale known
  // when the read settles, and the farm arriving must not refetch.
  it("prefills at the farm's scale when the farm arrives while the setup read is in flight", async () => {
    let releaseProducts!: (products: Product[]) => void;
    mockListProducts.mockReturnValue(new Promise<Product[]>((r) => { releaseProducts = r; }));
    let setFarm!: (farm: Account) => void;
    function LateFarm() {
      const [farm, set] = useState<Account | null>(null);
      setFarm = set;
      return <FarmContext.Provider value={farmState({ farm })}><SalesPage /></FarmContext.Provider>;
    }
    renderWithProviders(<LateFarm />, { token: ADMIN });
    await waitFor(() => expect(mockListProducts).toHaveBeenCalledTimes(1));

    act(() => { setFarm(KWD_FARM); });
    await act(async () => { releaseProducts([PRODUCT_A, PRODUCT_B]); });
    await screen.findByRole("button", { name: "New order" });
    await createDraft(draftEmpty(3, "KWD"));

    expect(screen.getByLabelText(/Unit price/)).toHaveValue(0.3);
    expect(mockListProducts).toHaveBeenCalledTimes(1);
    expect(mockListEggGrades).toHaveBeenCalledTimes(1);
  });
});

describe("SalesPage empty states (#655)", () => {
  // #655 — a customer filter narrowing the list to zero is "filtered to
  // nothing" (offer Clear filters), distinct from the truly-empty "New
  // order" state every other test in this file exercises by default.
  it("offers Clear filters, not New order, when a customer filter matches no orders", async () => {
    mockGetCustomer.mockResolvedValue(CUSTOMER_A);
    renderWithProviders(<SalesPage />, { token: ADMIN, route: `/sales?customerId=${GUID_A}` });
    const trigger = () => screen.getByRole("textbox", { name: "Customer" });
    await waitFor(() => expect(trigger()).toHaveValue("Filtered Farm A"));

    expect(await screen.findByText("No orders match.")).toBeInTheDocument();
    // The book isn't empty (the header's own New order stays) — only ONE
    // action comes from the empty state itself, and it clears the filter.
    expect(screen.getAllByRole("button", { name: "New order" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(trigger()).toHaveValue(i18n.t("sales:allOption")));
  });

  // #655 — role/data-aware: the same condition AND handler as the page-head
  // button (customers.length > 0), reused rather than re-derived — a
  // customer-less farm sees the sentence alone here too.
  it("withholds the create action when there are no customers to bill", async () => {
    mockListCustomers.mockResolvedValue([]);
    renderWithProviders(<SalesPage />, { token: ADMIN });
    expect(await screen.findByText("No orders yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New order" })).not.toBeInTheDocument();
  });
});

// jsdom cannot measure placeholder overlap; the shrink class verifies label placement.
describe("SalesPage status filter label", () => {
  it("shrinks the Status select's label instead of sitting it on top of the placeholder option text", async () => {
    await renderReady();
    const label = screen.getByText("Status", { selector: "label" });
    expect(label).toHaveClass("MuiInputLabel-shrink");
  });
});

describe("SalesPage list failures (#469)", () => {
  // The old behaviour: ANY rejection from the order-list fetch set a
  // `loadError` that nothing ever cleared, and the render replaced the whole
  // workspace with it — so a transient blip during a filter change threw away
  // an order the user was part-way through editing, for the rest of the
  // session. Both halves are fixed: the error is a banner, and it heals.
  it("keeps the workspace and shows a banner when the order list fails", async () => {
    await renderReady();

    mockListOrders.mockRejectedValueOnce(new Error("boom"));
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Status"), { target: { value: "Draft" } });
    });

    expect(screen.getByRole("alert")).toHaveTextContent("Could not load orders.");
    // The workspace survives — this is what the full-screen replacement ate.
    expect(screen.getByRole("button", { name: "New order" })).toBeInTheDocument();
    expect(screen.getByLabelText("Status")).toBeInTheDocument();
  });

  it("heals the banner on the next successful load", async () => {
    await renderReady();
    mockListOrders.mockRejectedValueOnce(new Error("boom"));
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Status"), { target: { value: "Draft" } });
    });
    expect(screen.getByRole("alert")).toBeInTheDocument();

    mockListOrders.mockResolvedValueOnce([]);
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Status"), { target: { value: "Confirmed" } });
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ignores a stale filter response that lands after a newer one", async () => {
    await renderReady();

    let releaseStale!: (orders: SalesOrder[]) => void;
    mockListOrders.mockReturnValueOnce(new Promise((r) => { releaseStale = r; }));
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "Draft" } });
    mockListOrders.mockResolvedValueOnce([{ ...DRAFT_TWO, referenceNumber: "SO-FRESH" }]);
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Status"), { target: { value: "Confirmed" } });
    });
    expect(screen.getByText("SO-FRESH")).toBeInTheDocument();

    await act(async () => {
      releaseStale([{ ...DRAFT_TWO, id: "stale", referenceNumber: "SO-STALE" }]);
    });
    expect(screen.getByText("SO-FRESH")).toBeInTheDocument();
    expect(screen.queryByText("SO-STALE")).not.toBeInTheDocument();
  });
});

describe("SalesPage cross-window display while loading (#469)", () => {
  it("hides the previous filter's orders while the new one loads", async () => {
    mockListOrders.mockResolvedValueOnce([{ ...DRAFT_TWO, referenceNumber: "SO-OLD" }]);
    await renderReady();
    expect(screen.getByText("SO-OLD")).toBeInTheDocument();

    mockListOrders.mockReturnValueOnce(new Promise(() => {}));
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Status"), { target: { value: "Draft" } });
    });

    // One window's orders must never sit under another window's filters.
    expect(screen.queryByText("SO-OLD")).not.toBeInTheDocument();
  });
});
