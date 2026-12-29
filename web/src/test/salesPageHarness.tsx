import { expect, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useLocation, useNavigate } from "react-router";
import { SalesPage } from "../routes/sales/SalesPage";
import { renderWithProviders } from "./renderWithProviders";
import { stubMatchMedia } from "./matchMedia";
import { NO_RECORD_HISTORY } from "./fixtures";
import {
  addOrderItem,
  createOrder,
  getCustomer,
  getOrder,
  listCustomers,
  listEggGrades,
  listEggUnitConversions,
  listOrderPayments,
  listOrders,
  listProducts,
  recordPayment,
  updateOrderItem,
} from "../api/cluckwork";
import type {
  Customer,
  EggGrade,
  EggUnitConversion,
  OrderItem,
  Product,
  SalesOrder,
} from "../api/cluckwork";

export const mockListCustomers = vi.mocked(listCustomers);
export const mockListProducts = vi.mocked(listProducts);
export const mockListEggGrades = vi.mocked(listEggGrades);
export const mockListEggUnitConversions = vi.mocked(listEggUnitConversions);
export const mockListOrders = vi.mocked(listOrders);
export const mockListOrderPayments = vi.mocked(listOrderPayments);
export const mockCreateOrder = vi.mocked(createOrder);
export const mockGetOrder = vi.mocked(getOrder);
export const mockAddOrderItem = vi.mocked(addOrderItem);
export const mockUpdateOrderItem = vi.mocked(updateOrderItem);
export const mockRecordPayment = vi.mocked(recordPayment);
export const mockGetCustomer = vi.mocked(getCustomer);

export const CUSTOMER: Customer = {
  id: "c1", name: "Acme Eggs", phone: "555", email: null, address: null, note: null, version: 0,
};

// #512 US5 (T055) — canonical 8-4-4-4-12 GUIDs for the URL-owned customer
// filter. GUID_A is deliberately typed UPPERCASE in a URL to exercise
// normalization; GUID_MALFORMED is a well-formed-LOOKING but short value.
export const GUID_A = "aaaaaaaa-1111-1111-1111-111111111111";
export const GUID_B = "22222222-2222-2222-2222-222222222222";
export const GUID_MALFORMED = "not-a-guid";
export const CUSTOMER_A: Customer = { ...CUSTOMER, id: GUID_A, name: "Filtered Farm A" };
export const CUSTOMER_B: Customer = { ...CUSTOMER, id: GUID_B, name: "Filtered Farm B" };

// A sibling of SalesPage inside the SAME MemoryRouter: exposes the live
// location (for asserting `search`) and captures `navigate` (module-scoped,
// reused across renders in the same test) so a test can drive selection,
// Back (`navigate(-1)`), and Forward (`navigate(1)`) the same way a real
// browser would — MemoryRouter's own history stack, not window.history.
export let capturedNavigate: ReturnType<typeof useNavigate> | null = null;
function RouterProbe() {
  const location = useLocation();
  capturedNavigate = useNavigate();
  return <div data-testid="location-probe">{location.pathname}{location.search}</div>;
}
export function probeSearch(): string {
  return screen.getByTestId("location-probe").textContent!.replace(/^\/sales/, "");
}

// Only gr1 is saleable → the picker offers PRODUCT_A only; gr2/PRODUCT_B exists
// solely to resolve the second line's display name (allProducts).
export const GRADE: EggGrade = {
  ...NO_RECORD_HISTORY,
  id: "gr1", farmId: "farm1", name: "Grade A", gradeType: "Size", sortOrder: 1,
  isSaleable: true, dailyEntryKind: "Manual", active: true, lowStockFloor: null,
};
export const PRODUCT_A: Product = {
  id: "p1", name: "Grade A Dozen", productType: "Egg", defaultUnit: "Dozen",
  defaultPriceMinorUnits: 300, currencyCode: "USD", currencyMinorUnit: 2,
  eggGradeId: "gr1", notes: null, active: true, version: 1,
};
export const PRODUCT_B: Product = {
  id: "p2", name: "Grade B Tray", productType: "Egg", defaultUnit: "Tray",
  defaultPriceMinorUnits: 1000, currencyCode: "USD", currencyMinorUnit: 2,
  eggGradeId: "gr2", notes: null, active: true, version: 1,
};

// An empty draft in the given currency — used to prove the parse honours the
// ORDER's currencyMinorUnit, not a hard-coded 2.
export function draftEmpty(currencyMinorUnit: number, currencyCode: string, id = "o1"): SalesOrder {
  return {
    ...NO_RECORD_HISTORY,
    id, customerId: "c1", customerName: "Acme Eggs", referenceNumber: "SO-1", orderDate: "2026-07-20",
    status: "Draft", totalMinorUnits: 0, currencyCode, currencyMinorUnit, voidReason: null,
    // A draft has no settlement figure at all — payments attach to confirmed
    // orders only (#769).
    discountReasonCode: null, discountReasonNote: null, outstandingMinorUnits: null, items: [],
  };
}

// A single-line draft for edit/display, price + scale parametrised by currency.
export function draftWithItem(currencyMinorUnit: number, currencyCode: string, unitPrice: number, id = "o5"): SalesOrder {
  const item: OrderItem = {
    id: "e1", productId: "p1", eggGradeId: "gr1", eggGradeName: "Large", unit: "Dozen", baseUnitFactor: 12,
    quantity: 3, quantityBase: 36, unitPriceMinorUnits: unitPrice, currencyCode, currencyMinorUnit,
    listUnitPriceMinorUnits: null, listPriceBasis: "ProductUnpriced",
  };
  return { ...draftEmpty(currencyMinorUnit, currencyCode, id), referenceNumber: "SO-5", items: [item], totalMinorUnits: unitPrice * 3 };
}

// Two lines with DIFFERENT line totals so the order total can't be confused with
// any single line: A = 300×3 = 900 (9.00), B = 1000×2 = 2000 (20.00), order 2900.
export const ITEM_A: OrderItem = {
  id: "it1", productId: "p1", eggGradeId: "gr1", eggGradeName: "Large", unit: "Dozen", baseUnitFactor: 12,
  quantity: 3, quantityBase: 36, unitPriceMinorUnits: 300, currencyCode: "USD", currencyMinorUnit: 2,
  listUnitPriceMinorUnits: 375, listPriceBasis: "Recorded",
};
export const ITEM_B: OrderItem = {
  id: "it2", productId: "p2", eggGradeId: "gr2", eggGradeName: "Large", unit: "Tray", baseUnitFactor: 30,
  quantity: 2, quantityBase: 60, unitPriceMinorUnits: 1000, currencyCode: "USD", currencyMinorUnit: 2,
  listUnitPriceMinorUnits: 1200, listPriceBasis: "Recorded",
};
export const DRAFT_TWO: SalesOrder = {
  ...draftEmpty(2, "USD", "o2"), referenceNumber: "SO-2", totalMinorUnits: 2900, items: [ITEM_A, ITEM_B],
};

// #721 — the same two lines sold AT list, so confirming asks the plain yes/no
// instead of the discount-reason picklist. Unit prices are untouched, so the
// order total is still 2900.
export const DRAFT_TWO_AT_LIST: SalesOrder = {
  ...DRAFT_TWO,
  items: [
    { ...ITEM_A, listUnitPriceMinorUnits: ITEM_A.unitPriceMinorUnits },
    { ...ITEM_B, listUnitPriceMinorUnits: ITEM_B.unitPriceMinorUnits },
  ],
};

// #445 — the conversions feeding the unit-clarity surfaces (unit-aware
// quantity label text comes from i18n; the FACTORS come from here). "Case" is
// deliberately inactive: the no-active-definition fallback (bare labels, no
// hint) needs a real selling unit to exercise it through.
export const CONVERSIONS: EggUnitConversion[] = [
  { id: "cv1", unitCode: "Individual", eggsPerUnit: 1, active: true, version: 1 },
  { id: "cv2", unitCode: "Dozen", eggsPerUnit: 12, active: true, version: 1 },
  { id: "cv3", unitCode: "Tray", eggsPerUnit: 30, active: true, version: 1 },
  { id: "cv4", unitCode: "Case", eggsPerUnit: 360, active: false, version: 1 },
];

// role irrelevant to add/update/display (Admin only unlocks void + payments,
// which these tests don't touch) — just a stable authenticated session.
export const ADMIN = { sub: "u1", role: "Admin" };

export function resetSalesMocks() {
  // These suites assert the desktop table; the phone list has its own
  // tests, which flip the stub (#987).
  stubMatchMedia(true);
  vi.clearAllMocks();
  localStorage.clear();
  mockListCustomers.mockResolvedValue([CUSTOMER]);
  mockListProducts.mockResolvedValue([PRODUCT_A, PRODUCT_B]);
  mockListEggGrades.mockResolvedValue([GRADE]);
  mockListEggUnitConversions.mockResolvedValue(CONVERSIONS);
  mockListOrders.mockResolvedValue([]);
  mockListOrderPayments.mockResolvedValue({
    items: [], paidMinorUnits: 0, outstandingMinorUnits: 0, totalMinorUnits: 0,
    currencyCode: "USD", currencyMinorUnit: 2,
  });
}

// The "New order" action only appears once customers have loaded; wait on it so
// the mount effects have settled.
export async function renderReady(route?: string) {
  renderWithProviders(<SalesPage />, { token: ADMIN, route });
  await screen.findByRole("button", { name: "New order" });
}

// #512 US5 (T055) — same mount contract as renderReady, plus the RouterProbe
// sibling for tests that assert `location.search` or drive Back/Forward.
export async function renderReadyWithProbe(route?: string) {
  capturedNavigate = null;
  renderWithProviders(<><SalesPage /><RouterProbe /></>, { token: ADMIN, route });
  await screen.findByRole("button", { name: "New order" });
}

// F131: starting an order goes through a dialog now.
export const dialog = () => screen.getByRole("dialog");

export async function createDraft(order: SalesOrder) {
  mockCreateOrder.mockResolvedValue({ id: order.id });
  mockGetOrder.mockResolvedValue(order);
  fireEvent.click(screen.getByRole("button", { name: "New order" }));
  await act(async () => {
    fireEvent.click(within(dialog()).getByRole("button", { name: "New draft order" }));
  });
  await screen.findByRole("heading", { name: new RegExp(order.referenceNumber) });
  // MUI defers the dialog's DOM removal to its exit transition — wait for it
  // to actually leave before the caller starts querying the page behind it.
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}

export async function openOrder(order: SalesOrder, rowName: RegExp) {
  mockListOrders.mockResolvedValue([order]);
  mockGetOrder.mockResolvedValue(order);
  await renderReady();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "open" }));
  });
  return screen.findByRole("row", { name: rowName });
}

export function deferredOrder() {
  let resolve!: (v: SalesOrder) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<SalesOrder>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
