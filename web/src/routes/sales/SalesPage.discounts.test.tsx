import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, fireEvent, act } from "@testing-library/react";
import { SalesPage } from "./SalesPage";
import { renderWithProviders } from "../../test/renderWithProviders";
import { account, NO_RECORD_HISTORY } from "../../test/fixtures";
import i18n from "../../i18n";
import type { OrderItem, SalesOrder } from "../../api/cluckwork";
import { cssVar } from "../../test/cssVar";
import {
  ADMIN,
  DRAFT_TWO,
  ITEM_A,
  ITEM_B,
  draftEmpty,
  draftWithItem,
  mockGetOrder,
  mockListOrders,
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

// #720 — the list price snapshot and the discount it implies, rendered per
// line. Four states: none, at list, below list, above list.
describe("SalesPage list price and discount (#720)", () => {
  it('shows "No list price" when the line has none — in the chip AND in the discount cell', async () => {
    const row = await openOrder(draftWithItem(2, "USD", 500, "o-nolist"), /Grade A Dozen/);
    // #723 — TWO mentions, deliberately: the chip beside the product names the
    // state where the eye lands, and the Discount cell keeps the wording #720
    // shipped and the Help text documents. Pinned at exactly 2 so a future
    // change that drops either one goes red rather than silently halving it.
    expect(within(row).getAllByText(i18n.t("enums:listPriceBasis.ProductUnpriced"))).toHaveLength(2);
  });

  it("puts No list price in the DISCOUNT cell and an em dash in the LIST PRICE cell", async () => {
    const row = await openOrder(draftWithItem(2, "USD", 500, "o-nolist-cells"), /Grade A Dozen/);
    const cells = within(row).getAllByRole("cell");

    // The design's four-state table, and the owner's mockup, put these two the
    // way round below. It is not cosmetic: if "No list price" sits in the List
    // price cell, the Discount cell falls through to an em dash — which is
    // exactly what an AT-LIST line renders, so "we do not know" becomes
    // indistinguishable from "no discount was given" (INV-3, criterion 6).
    expect(cells[3]).toHaveTextContent("—");
    expect(cells[5]).toHaveTextContent(i18n.t("enums:listPriceBasis.ProductUnpriced"));
    // #720 R7 — "we do not know" is not a discount either.
    expect(cells[5]).not.toHaveClass("discount");
  });

  it("shows an em dash for the discount when the line sold exactly at list", async () => {
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-atlist"),
      referenceNumber: "SO-ATLIST",
      totalMinorUnits: 900,
      items: [{
        id: "it-atlist", productId: "p1", eggGradeId: "gr1", eggGradeName: "Large", unit: "Dozen", baseUnitFactor: 12,
        quantity: 3, quantityBase: 36, unitPriceMinorUnits: 300, currencyCode: "USD", currencyMinorUnit: 2,
        listUnitPriceMinorUnits: 300, listPriceBasis: "Recorded",
      }],
    };
    const row = await openOrder(order, /Grade A Dozen/);
    // The list price cell and the unit price cell show the same amount at list.
    expect(within(row).getAllByText("$3.00")).toHaveLength(2);
    expect(within(row).getByText("—")).toBeInTheDocument();
    // #720 R7 — at list is not a discount; emphasising it would be the same
    // "unknown reads as a discount" conflation this slice has already fixed
    // twice (once for "No list price" landing in the wrong cell, R2).
    expect(within(row).getByText("—")).not.toHaveClass("discount");
  });

  it("shows an amount and a percent when the line sold below list, emphasised", async () => {
    // ITEM_B: sold 1000, list 1200 → 400 minor units back (200/unit × 2), 16.7%.
    const row = await openOrder(DRAFT_TWO, /Grade B Tray/);
    expect(within(row).getByText("$12.00")).toBeInTheDocument(); // list price
    // #720 R7 — a text-only check would pass against an unstyled cell; the
    // emphasis IS the point of this render, so the class is asserted too.
    expect(within(row).getByText("$4.00 · 16.7%")).toHaveClass("discount");
  });

  it("shows Above list when the line sold above list", async () => {
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-above"),
      referenceNumber: "SO-ABOVE",
      totalMinorUnits: 900,
      items: [{
        id: "it-above", productId: "p1", eggGradeId: "gr1", eggGradeName: "Large", unit: "Dozen", baseUnitFactor: 12,
        quantity: 3, quantityBase: 36, unitPriceMinorUnits: 300, currencyCode: "USD", currencyMinorUnit: 2,
        listUnitPriceMinorUnits: 250, listPriceBasis: "Recorded",
      }],
    };
    const row = await openOrder(order, /Grade A Dozen/);
    expect(within(row).getByText("$2.50")).toBeInTheDocument(); // list price
    expect(within(row).getByText(i18n.t("sales:aboveList"))).toBeInTheDocument();
    // #720 R8 — a line that gave nothing away is not a discount either;
    // applying the emphasis here survived as an untested mutant (M20) until
    // this assertion existed.
    expect(within(row).getByText(i18n.t("sales:aboveList"))).not.toHaveClass("discount");
  });

  // jsdom exposes declared backgrounds but does not resolve their custom properties.
  it("marks a below-list price with exception text and no row tint", async () => {
    // ITEM_B: sold 1000 against a list of 1200 → below list.
    const row = await openOrder(DRAFT_TWO, /Grade B Tray/);
    const badge = within(row).getByText(i18n.t("sales:belowListBadge"));
    expect(badge).toHaveClass("discount");
    expect(badge).not.toHaveClass("badge");
    expect(row).not.toHaveStyle({ backgroundColor: cssVar("--tint-warn", "background-color") });
    // The list-price money is struck through — the <s> element, not a class, so
    // it survives a stylesheet change and reads as struck to a screen reader.
    expect(within(row).getByText("$12.00").closest("s")).not.toBeNull();
  });

  it("gives an at-list row no chip, no strikethrough and no row class", async () => {
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-atlist-mark"),
      referenceNumber: "SO-ATLIST-MARK",
      totalMinorUnits: 900,
      items: [{
        id: "it-atlist-mark", productId: "p1", eggGradeId: "gr1", eggGradeName: "Large", unit: "Dozen", baseUnitFactor: 12,
        quantity: 3, quantityBase: 36, unitPriceMinorUnits: 300, currencyCode: "USD", currencyMinorUnit: 2,
        listUnitPriceMinorUnits: 300, listPriceBasis: "Recorded",
      }],
    };
    const row = await openOrder(order, /Grade A Dozen/);
    expect(within(row).queryByText(i18n.t("sales:belowListBadge"))).toBeNull();
    expect(row).not.toHaveStyle({ backgroundColor: cssVar("--tint-warn", "background-color") });
    // The fixture renders $3.00 in the List price AND the Unit price cell.
    // Checking only the first let an implementation that struck the other pass.
    for (const match of within(row).getAllByText("$3.00")) {
      expect(match.closest("s")).toBeNull();
    }
  });

  it("chips a no-list-price row without marking it discounted", async () => {
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-null-mark"),
      referenceNumber: "SO-NULL-MARK",
      totalMinorUnits: 900,
      items: [{
        id: "it-null-mark", productId: "p1", eggGradeId: "gr1", eggGradeName: "Large", unit: "Dozen", baseUnitFactor: 12,
        quantity: 3, quantityBase: 36, unitPriceMinorUnits: 300, currencyCode: "USD", currencyMinorUnit: 2,
        listUnitPriceMinorUnits: null, listPriceBasis: "ProductUnpriced",
      }],
    };
    const row = await openOrder(order, /Grade A Dozen/);
    // The chip names the state beside the product; the Discount cell keeps the
    // wording #720 shipped and the Help text documents. Both, deliberately.
    const noListMatches = within(row).getAllByText(i18n.t("enums:listPriceBasis.ProductUnpriced"));
    expect(noListMatches).toHaveLength(2);
    // One is the chip beside the product (cell 0), the other is the Discount
    // cell's own wording. Counting alone let two plain strings in any two cells
    // satisfy a test named for a chip.
    const productCell = within(row).getAllByRole("cell")[0];
    expect(within(productCell).getByText(i18n.t("enums:listPriceBasis.ProductUnpriced"))).toHaveClass("badge");
    expect(row).not.toHaveStyle({ backgroundColor: cssVar("--tint-warn", "background-color") });
  });

  // #773 — the two answers side by side on ONE order. Before this, both lines
  // read "No list price" and the screen told the reader the pre-dating product
  // had no price, which is a claim nobody recorded.
  it("distinguishes a PreDating line from an unpriced one, in the cell AND the chip", async () => {
    const predating: OrderItem = {
      ...ITEM_A, id: "lp-pre", listUnitPriceMinorUnits: null, listPriceBasis: "PreDating",
    };
    const unpriced: OrderItem = {
      ...ITEM_B, id: "lp-unp", listUnitPriceMinorUnits: null, listPriceBasis: "ProductUnpriced",
    };
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-mixedbasis"), referenceNumber: "SO-MIXEDBASIS",
      totalMinorUnits: 2900, items: [predating, unpriced],
    };
    await openOrder(order, /Grade A Dozen/);

    const preRow = screen.getByRole("row", { name: /Grade A Dozen/ });
    const unpRow = screen.getByRole("row", { name: /Grade B Tray/ });

    // Two mentions each, same shape the unpriced case has carried since #723:
    // the chip beside the product and the Discount cell. Counting the text
    // alone is not enough — both copies could land in the Discount cell and
    // the count would still be 2 — so the chip is pinned as a .badge ELEMENT
    // and the cell copy is pinned to its own cell (astra review round 1).
    expect(within(preRow).getAllByText(i18n.t("enums:listPriceBasis.PreDating"))).toHaveLength(2);
    expect(within(unpRow).getAllByText(i18n.t("enums:listPriceBasis.ProductUnpriced"))).toHaveLength(2);
    for (const [row, key] of [[preRow, "PreDating"], [unpRow, "ProductUnpriced"]] as const) {
      const chip = within(row).getAllByText(i18n.t(`enums:listPriceBasis.${key}`))
        .find((el) => el.classList.contains("badge"));
      expect(chip, `the ${key} chip beside the product is not a .badge`).toBeDefined();
      // The chip lives in the product cell; the OTHER copy is the Discount
      // cell. Located by content rather than by index, because this panel
      // table and the Orders list number their columns differently and a
      // hardcoded index here silently asserted against Unit price.
      const cells = within(row).getAllByRole("cell");
      expect(cells[0]).toContainElement(chip!);
      const elsewhere = cells.slice(1).filter(
        (c) => c.textContent?.includes(i18n.t(`enums:listPriceBasis.${key}`)));
      expect(elsewhere, `${key} appears only as the chip, never in its own cell`)
        .toHaveLength(1);
    }
    // The claim that makes this test worth having: neither row borrows the
    // other's wording.
    expect(within(preRow).queryByText(i18n.t("enums:listPriceBasis.ProductUnpriced"))).toBeNull();
    expect(within(unpRow).queryByText(i18n.t("enums:listPriceBasis.PreDating"))).toBeNull();
  });

  // #773 — the collapse, exercised rather than asserted about. NotComparable
  // (the product's denominations did not match the order's) is a recorded fact
  // just like ProductUnpriced, so it must read "No list price" and NOT borrow
  // the pre-dating wording. Nothing else in the suite renders this basis, so
  // re-pointing its key in LIST_PRICE_BASIS_KEYS would otherwise stay green.
  it("renders a NotComparable line with the unpriced wording, never the PreDating one", async () => {
    const notComparable: OrderItem = {
      ...ITEM_A, id: "lp-nc", listUnitPriceMinorUnits: null, listPriceBasis: "NotComparable",
    };
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-notcomp"), referenceNumber: "SO-NOTCOMP",
      totalMinorUnits: 900, items: [notComparable],
    };
    const row = await openOrder(order, /Grade A Dozen/);

    expect(within(row).getAllByText(i18n.t("enums:listPriceBasis.ProductUnpriced"))).toHaveLength(2);
    expect(within(row).queryByText(i18n.t("enums:listPriceBasis.PreDating"))).toBeNull();
  });

  // #773 — the order panel's sentence. An order EVERY line of which predates
  // capture gets the "we never recorded this" wording; one that merely has no
  // comparable price keeps #723's.
  it("tells an all-PreDating order it predates capture, on the order panel", async () => {
    const a: OrderItem = { ...ITEM_A, id: "pp1", listUnitPriceMinorUnits: null, listPriceBasis: "PreDating" };
    const b: OrderItem = { ...ITEM_B, id: "pp2", listUnitPriceMinorUnits: null, listPriceBasis: "PreDating" };
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-allpre"), referenceNumber: "SO-ALLPRE",
      totalMinorUnits: 2900, items: [a, b],
    };
    await openOrder(order, /Grade A Dozen/);

    const note = screen.getByTestId("order-discount-unknown");
    expect(note).toHaveTextContent(i18n.t("sales:discountUnrecordedOrder"));
    expect(note).not.toHaveTextContent(i18n.t("sales:discountUnknownOrder"));
  });

  // #773 — the `every` in orderListPriceBasis, and the reason it is not `some`.
  // ONE line that genuinely had no comparable price makes "this order predates
  // list-price capture" false of the order, however many lines do predate it.
  it("claims neither universal for a MIXED order, on the panel and in the Orders list", async () => {
    const predating: OrderItem = { ...ITEM_A, id: "mx1", listUnitPriceMinorUnits: null, listPriceBasis: "PreDating" };
    const unpriced: OrderItem = { ...ITEM_B, id: "mx2", listUnitPriceMinorUnits: null, listPriceBasis: "ProductUnpriced" };
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-mixedorder"), referenceNumber: "SO-MIXEDORDER",
      totalMinorUnits: 2900, items: [predating, unpriced],
    };
    await openOrder(order, /Grade A Dozen/);

    // #773 round 2 — a mixed order may claim NEITHER universal. "No list price
    // on any line" is false (the pre-dating line's price is unknown, not
    // absent), and "this order predates capture" is false too (one line does
    // not). Saying either is the exact misstatement this issue exists to end,
    // one level up from the line.
    const note = screen.getByTestId("order-discount-unknown");
    expect(note).toHaveTextContent(i18n.t("sales:discountPartlyUnrecordedOrder"));
    expect(note).not.toHaveTextContent(i18n.t("sales:discountUnknownOrder"));
    expect(note).not.toHaveTextContent(i18n.t("sales:discountUnrecordedOrder"));

    // The same order in the Orders-list Discount cell, which reads the same
    // helper. Cell 4 per the index comment on the em-dash test below.
    const listRow = screen.getByRole("row", { name: /SO-MIXEDORDER/ });
    // The cell is one short label, so it reports the weaker truth: at least
    // one line's price was never recorded. "No list price" would assert the
    // pre-dating line HAD none, which nobody knows.
    const cell = within(listRow).getAllByRole("cell")[4];
    expect(cell).toHaveTextContent(i18n.t("enums:listPriceBasis.PreDating"));
    expect(cell).not.toHaveTextContent(i18n.t("enums:listPriceBasis.ProductUnpriced"));
  });

  // #773 — the same mixed order with its lines the OTHER way round. Without
  // this, `items[items.length - 1].listPriceBasis === "PreDating"` passes every
  // order-level test above: the all-PreDating order ends in PreDating and the
  // mixed one ends in ProductUnpriced, so a positional read looks total.
  it("does not decide a mixed order from one line's position", async () => {
    const unpriced: OrderItem = { ...ITEM_A, id: "rx1", listUnitPriceMinorUnits: null, listPriceBasis: "ProductUnpriced" };
    const predating: OrderItem = { ...ITEM_B, id: "rx2", listUnitPriceMinorUnits: null, listPriceBasis: "PreDating" };
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-revmixed"), referenceNumber: "SO-REVMIXED",
      totalMinorUnits: 2900, items: [unpriced, predating],
    };
    await openOrder(order, /Grade A Dozen/);

    expect(screen.getByTestId("order-discount-unknown"))
      .toHaveTextContent(i18n.t("sales:discountPartlyUnrecordedOrder"));
    const cell = within(screen.getByRole("row", { name: /SO-REVMIXED/ })).getAllByRole("cell")[4];
    expect(cell).toHaveTextContent(i18n.t("enums:listPriceBasis.PreDating"));
  });

  // #723 — the order-level figure. Percent is off LIST, over comparable lines
  // only: DRAFT_TWO is ITEM_A (3 x 300 against list 375) + ITEM_B (2 x 1000
  // against list 1200), so the give-away is 3x75 + 2x200 = 625 and the list
  // value is 3x375 + 2x1200 = 3525 → 17.7%.
  it("totals the order's discount below the order total", async () => {
    await openOrder(DRAFT_TWO, /Grade B Tray/);
    const paragraph = screen.getByTestId("order-discount");
    expect(paragraph).toHaveTextContent(i18n.t("sales:discountTotal", { amount: "$6.25", percent: "17.7" }));
    const total = screen.getByLabelText("Total: $29.00");
    expect(total.compareDocumentPosition(paragraph) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // The one arithmetic error the PROTECTED helper exists to prevent: an
  // ABOVE-list line is comparable and belongs in the DENOMINATOR, never in the
  // numerator. Line 1 sells 110 against a list of 100 (above); line 2 sells 90
  // against a list of 100 (below, giving 10 back). List value is 100 + 100 =
  // 200, so the answer is $0.10 and 5.0% — not the 10% an implementation that
  // drops above-list lines from the denominator would print.
  it("counts an above-list line in the denominator but never in the discount", async () => {
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-above-mix"),
      referenceNumber: "SO-ABOVE-MIX",
      totalMinorUnits: 200,
      items: [
        { id: "it-am1", productId: "p1", eggGradeId: "gr1", eggGradeName: "Large", unit: "Dozen", baseUnitFactor: 12,
          quantity: 1, quantityBase: 12, unitPriceMinorUnits: 110, currencyCode: "USD", currencyMinorUnit: 2,
          listUnitPriceMinorUnits: 100, listPriceBasis: "Recorded" },
        { id: "it-am2", productId: "p2", eggGradeId: "gr2", eggGradeName: "Large", unit: "Tray", baseUnitFactor: 30,
          quantity: 1, quantityBase: 30, unitPriceMinorUnits: 90, currencyCode: "USD", currencyMinorUnit: 2,
          listUnitPriceMinorUnits: 100, listPriceBasis: "Recorded" },
      ],
    };
    await openOrder(order, /Grade A Dozen/);
    expect(screen.getByTestId("order-discount"))
      .toHaveTextContent(i18n.t("sales:discountTotal", { amount: "$0.10", percent: "5.0" }));
  });

  it("says the figure covers only part of an order carrying a no-list-price line", async () => {
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-partial"),
      referenceNumber: "SO-PARTIAL",
      totalMinorUnits: 1200,
      items: [
        { id: "it-p1", productId: "p1", eggGradeId: "gr1", eggGradeName: "Large", unit: "Dozen", baseUnitFactor: 12,
          quantity: 1, quantityBase: 12, unitPriceMinorUnits: 300, currencyCode: "USD", currencyMinorUnit: 2,
          listUnitPriceMinorUnits: 400, listPriceBasis: "Recorded" },
        { id: "it-p2", productId: "p2", eggGradeId: "gr2", eggGradeName: "Large", unit: "Tray", baseUnitFactor: 30,
          quantity: 1, quantityBase: 30, unitPriceMinorUnits: 900, currencyCode: "USD", currencyMinorUnit: 2,
          listUnitPriceMinorUnits: null, listPriceBasis: "ProductUnpriced" },
      ],
    };
    await openOrder(order, /Grade A Dozen/);
    // Scoped to the paragraph. `openOrder` stubs listOrders with this SAME
    // order (SalesPage.test.tsx:197-205) and the Orders table renders outside
    // the `{active && …}` panel, so once Increment 3 lands its cell prints the
    // same note a second time — and a page-wide getByText throws on two
    // matches. Scoping here keeps Increment 2's test green at 3c.
    expect(within(screen.getByTestId("order-discount"))
      .getByText(i18n.t("sales:discountPartialNote"), { exact: false })).toBeInTheDocument();
  });

  it("shows no Discount total when every comparable line sold at list", async () => {
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-atlist-total"),
      referenceNumber: "SO-ATLIST-TOTAL",
      totalMinorUnits: 900,
      items: [{
        id: "it-atlist-total", productId: "p1", eggGradeId: "gr1", eggGradeName: "Large", unit: "Dozen", baseUnitFactor: 12,
        quantity: 3, quantityBase: 36, unitPriceMinorUnits: 300, currencyCode: "USD", currencyMinorUnit: 2,
        listUnitPriceMinorUnits: 300, listPriceBasis: "Recorded",
      }],
    };
    await openOrder(order, /Grade A Dozen/);
    // #723 acceptance: an at-list order carries no discount treatment at all.
    // Asserted on the paragraph's own hook, NOT on a regex: a regex built from
    // another fixture's numbers matches nothing whatever the code does, so it
    // is a test that cannot fail. This one goes red if the paragraph renders
    // for an at-list order at all — including as "−$0.00 · 0.0% of list".
    expect(screen.queryByTestId("order-discount")).toBeNull();
  });

  // A ZERO list price is legal — Product.cs:38 rejects only negatives — so the
  // denominator can be zero with a comparable line present. Dividing by it
  // yields Infinity, which would render as an "∞%" discount.
  it("omits the percent when every comparable line has a zero list price", async () => {
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-zero-list"),
      referenceNumber: "SO-ZERO-LIST",
      totalMinorUnits: 0,
      items: [{
        id: "it-zero-list", productId: "p1", eggGradeId: "gr1", eggGradeName: "Large", unit: "Dozen", baseUnitFactor: 12,
        quantity: 1, quantityBase: 12, unitPriceMinorUnits: -100, currencyCode: "USD", currencyMinorUnit: 2,
        listUnitPriceMinorUnits: 0, listPriceBasis: "Recorded",
      }],
    };
    await openOrder(order, /Grade A Dozen/);
    // Both assertions are scoped to the ORDER paragraph, which is what this
    // test is named for. A page-wide sweep for ∞ also catches #720's shipped
    // per-LINE Discount cell, which has no such fallback and does render "∞%"
    // for this fixture — a different surface, owned by a shipped slice, and one
    // no API caller can reach: UpdateOrderItemValidator.cs:11 requires
    // UnitPriceMinorUnits >= 0, and a below-list line against a zero list price
    // needs a NEGATIVE unit price.
    const paragraph = screen.getByTestId("order-discount");
    expect(paragraph).toHaveTextContent(i18n.t("sales:discountTotalNoPct", { amount: "$1.00" }));
    // textContent, not within(...).queryByText: the percent is text in the <p>
    // itself, not in a descendant element, so a queryByText inside the
    // paragraph would return null however wrong the code went.
    expect(paragraph.textContent).not.toMatch(/∞|Infinity|NaN/);
  });

  // Round 1, render-states seat. An order with nothing discounted but something
  // unmeasurable must NOT read as a measured at-list order.
  it("says so when nothing was discounted but part of the order has no list price", async () => {
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-atlist-partial"),
      referenceNumber: "SO-ATLIST-PARTIAL",
      totalMinorUnits: 1200,
      items: [
        { id: "it-ap1", productId: "p1", eggGradeId: "gr1", eggGradeName: "Large", unit: "Dozen", baseUnitFactor: 12,
          quantity: 1, quantityBase: 12, unitPriceMinorUnits: 300, currencyCode: "USD", currencyMinorUnit: 2,
          listUnitPriceMinorUnits: 300, listPriceBasis: "Recorded" },
        { id: "it-ap2", productId: "p2", eggGradeId: "gr2", eggGradeName: "Large", unit: "Tray", baseUnitFactor: 30,
          quantity: 1, quantityBase: 30, unitPriceMinorUnits: 900, currencyCode: "USD", currencyMinorUnit: 2,
          listUnitPriceMinorUnits: null, listPriceBasis: "ProductUnpriced" },
      ],
    };
    await openOrder(order, /Grade A Dozen/);
    expect(screen.getByTestId("order-discount-partial"))
      .toHaveTextContent(i18n.t("sales:discountPartialOnly"));
    expect(screen.getByTestId("order-discount-partial")).toHaveClass("discount-note");
  });

  // Round 2. The Orders list says "Unknown" for an order no line of which can
  // be measured; the panel said nothing at all, so opening the order made the
  // warning disappear.
  it("says the order cannot be measured at all when no line has a list price", async () => {
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "o-unknown-panel"),
      referenceNumber: "SO-UNKNOWN-PANEL",
      totalMinorUnits: 900,
      items: [{
        id: "it-up1", productId: "p1", eggGradeId: "gr1", eggGradeName: "Large", unit: "Dozen", baseUnitFactor: 12,
        quantity: 3, quantityBase: 36, unitPriceMinorUnits: 300, currencyCode: "USD", currencyMinorUnit: 2,
        listUnitPriceMinorUnits: null, listPriceBasis: "ProductUnpriced",
      }],
    };
    await openOrder(order, /Grade A Dozen/);
    expect(screen.getByTestId("order-discount-unknown"))
      .toHaveTextContent(i18n.t("sales:discountUnknownOrder"));
    expect(screen.getByTestId("order-discount-unknown")).toHaveClass("discount-note");
  });
});

describe("SalesPage Orders-list discount column (#724)", () => {
  // `renderReady()` is this file's own mount helper (SalesPage.test.tsx:171):
  // it renders <SalesPage/> with the ADMIN token and awaits the "New order"
  // button, and the file's beforeEach already stubs every other network call.
  // Do NOT call renderWithProviders directly here — the page would race its
  // own setup reads.
  // The list route returns items — SaleEndpoints.ToResponse projects
  // o.Items for both /sales and /sales/{id}, and SalesOrderRepository.ListAsync
  // Includes them — so the cell is computed from data already on the page.
  function listedOrder(
    id: string, items: OrderItem[], totalMinorUnits: number,
    outstandingMinorUnits: number | null = null,
  ): SalesOrder {
    return {
      ...NO_RECORD_HISTORY,
      id, customerId: "c1", customerName: "Acme Eggs", referenceNumber: `SO-${id}`,
      orderDate: "2026-07-20", status: "Confirmed", totalMinorUnits,
      currencyCode: "USD", currencyMinorUnit: 2, voidReason: null,
      discountReasonCode: null, discountReasonNote: null, outstandingMinorUnits, items,
    };
  }

  it("emphasises a discounted order with plain exception text", async () => {
    mockListOrders.mockResolvedValue([listedOrder("disc", [ITEM_A, ITEM_B], 2900)]);
    await renderReady();
    const row = screen.getByRole("row", { name: /SO-disc/ });
    const cell = within(row).getAllByRole("cell")[4];
    expect(within(cell).getByText(
      i18n.t("sales:discountBadge", { percent: "17.7", amount: "$6.25" }),
    )).toHaveClass("discount");
  });

  it.each([
    ["en", "At list"],
    ["es", "A precio de lista"],
    ["tl", "Sa presyong nasa listahan"],
  ])("names an order sold entirely at list as a status in %s", async (locale, status) => {
    const atList: OrderItem = { ...ITEM_A, id: "at1", listUnitPriceMinorUnits: 300 };
    mockListOrders.mockResolvedValue([listedOrder("atlist", [atList], 900)]);
    await renderReady();
    await act(async () => { await i18n.changeLanguage(locale); });
    const row = screen.getByRole("row", { name: /SO-atlist/ });
    // #724: scope to Discount because provenance cells can also contain an em dash.
    const cell = within(row).getAllByRole("cell")[4];
    expect(cell).toHaveAccessibleName(status);
    expect(cell).not.toHaveAccessibleName(i18n.t("sales:listPrice"));
    expect(within(row).queryByText(/%/)).toBeNull();
  });

  it("an order with no lines reads as an em dash, not as a list-price basis", async () => {
    // The Orders list ALREADY renders empty orders — SalesPage.test.tsx:1310
    // lists HISTORY_ORDER, built from draftEmpty (:102) with items: []. An
    // empty draft is not an order we cannot measure; calling it Unknown would
    // be a user-visible lie, so the empty case is pinned here rather than left
    // to the "no comparable line" branch.
    mockListOrders.mockResolvedValue([listedOrder("empty", [], 0)]);
    await renderReady();
    const row = screen.getByRole("row", { name: /SO-empty/ });
    expect(within(row).getAllByRole("cell")[4]).toHaveTextContent("—");
    // #773 — BOTH labels, because `[].every()` is true: dropping
    // orderDiscount's empty-order bail (SalesPage.tsx:180) makes an empty
    // order render "List price not recorded", verified by removing it. The em
    // dash above is what goes red first; these two name WHICH wrong label the
    // empty case produces, which the old single assertion got backwards.
    expect(within(row).queryByText(i18n.t("enums:listPriceBasis.ProductUnpriced"))).toBeNull();
    expect(within(row).queryByText(i18n.t("enums:listPriceBasis.PreDating"))).toBeNull();
    mockGetOrder.mockResolvedValue(listedOrder("empty", [], 0));
    fireEvent.click(within(row).getByRole("button", { name: "open" }));
    const settlement = await screen.findByRole("complementary", { name: "Settlement" });
    expect(within(settlement).getAllByRole("definition")[1]).toHaveTextContent(/^—$/);
  });

  it("names an order predating the list-price snapshot as unrecorded, not unpriced", async () => {
    const preSnapshot: OrderItem = { ...ITEM_A, id: "pre1", listUnitPriceMinorUnits: null, listPriceBasis: "PreDating" };
    mockListOrders.mockResolvedValue([listedOrder("pre", [preSnapshot], 900)]);
    await renderReady();
    const row = screen.getByRole("row", { name: /SO-pre/ });
    // #719: an order with no snapshot never reads as a clean zero. #773: and it
    // says WHICH kind of nothing — this one predates capture, so "no list price"
    // (the recorded fact) would be a different and wrong claim.
    expect(within(row).getAllByRole("cell")[4]).toHaveTextContent(i18n.t("enums:listPriceBasis.PreDating"));
    expect(within(row).getAllByRole("cell")[4])
      .toHaveAccessibleName(i18n.t("enums:listPriceBasis.PreDating"));
    expect(within(row).getByText(i18n.t("enums:listPriceBasis.PreDating"))).not.toHaveClass("sr-only");
    expect(within(row).getAllByRole("cell")[4])
      .toHaveAccessibleDescription(i18n.t("enums:listPriceBasis.PreDating"));
  });

  it.each(["ProductUnpriced", "PreDating"] as const)("visibly qualifies partial %s list prices without calling the order at list", async (listPriceBasis) => {
    const atList: OrderItem = { ...ITEM_A, id: "ap1", listUnitPriceMinorUnits: 300 };
    const noList: OrderItem = { ...ITEM_B, id: "ap2", listUnitPriceMinorUnits: null, listPriceBasis };
    mockListOrders.mockResolvedValue([listedOrder("partial", [atList, noList], 2900)]);
    await renderReady();
    const row = screen.getByRole("row", { name: /SO-partial/ });
    const cell = within(row).getAllByRole("cell")[4];
    expect(cell).toHaveAccessibleName("part of this order has no list price");
    expect(within(cell).getByText("part of this order has no list price")).not.toHaveClass("sr-only");
    expect(cell).toHaveAccessibleDescription("part of this order has no list price");
    expect(cell).toHaveAttribute("title", "part of this order has no list price");
  });

  it("describes the unmeasurable part of a discounted order", async () => {
    const below: OrderItem = { ...ITEM_A, id: "bp1", listUnitPriceMinorUnits: 375 };
    const noList: OrderItem = { ...ITEM_B, id: "bp2", listUnitPriceMinorUnits: null, listPriceBasis: "ProductUnpriced" };
    mockListOrders.mockResolvedValue([listedOrder("belowpartial", [below, noList], 2900)]);
    await renderReady();
    const row = screen.getByRole("row", { name: /SO-belowpartial/ });
    const cell = within(row).getAllByRole("cell")[4];
    expect(within(cell).getByText(/%/)).toHaveClass("discount");
    expect(cell).toHaveAccessibleName("20.0% · $2.25 part of this order has no list price");
    expect(within(cell).getByText("part of this order has no list price")).not.toHaveClass("sr-only");
    expect(cell).toHaveAccessibleDescription("part of this order has no list price");
    expect(cell).toHaveAttribute("title", "part of this order has no list price");
  });
});

// #752 — the discount treatment under inline edit, and the rounding boundary.
describe("SalesPage discount markers under inline edit (#752)", () => {
  // Cell order inside an editing row: product, quantity, eggs, list, price,
  // DISCOUNT, line total, actions.
  const DISCOUNT_CELL = 5;

  const beginEdit = async () => {
    const row = await openOrder(DRAFT_TWO, /Grade A Dozen/);
    fireEvent.click(within(row).getByRole("button", { name: i18n.t("sales:edit") }));
    return row;
  };
  const typePrice = (value: string) =>
    fireEvent.change(screen.getByLabelText(i18n.t("sales:editUnitPriceAriaLabel")), { target: { value } });

  it("keeps the exception label and Discount cell agreeing as the price is edited", async () => {
    const row = await beginEdit();
    // ITEM_A: 3 x $3.00 against a $3.75 list — below list before a key is pressed.
    expect(within(row).getByText(i18n.t("sales:belowListBadge"))).toHaveClass("discount");
    expect(within(row).getAllByRole("cell")[DISCOUNT_CELL]).toHaveTextContent("$2.25");

    // Typed UP to the list price: no longer a discount, so every marker goes.
    typePrice("3.75");
    expect(row).not.toHaveStyle({ backgroundColor: cssVar("--tint-warn", "background-color") });
    expect(within(row).queryByText(i18n.t("sales:belowListBadge"))).toBeNull();
    expect(within(row).getAllByRole("cell")[DISCOUNT_CELL]).toHaveTextContent("—");

    // Typed ABOVE list: the Discount cell is this line's only marker, and it
    // used to be blanked to "—" for the whole edit.
    typePrice("4.00");
    expect(within(row).getAllByRole("cell")[DISCOUNT_CELL]).toHaveTextContent(i18n.t("sales:aboveList"));
    expect(row).not.toHaveStyle({ backgroundColor: cssVar("--tint-warn", "background-color") });

    // Back below list: the markers come back rather than sticking.
    typePrice("2.00");
    expect(within(row).getByText(i18n.t("sales:belowListBadge"))).toHaveClass("discount");
  });

  it("falls back to the saved line rather than flickering when the price box is unparseable", async () => {
    const row = await beginEdit();
    typePrice("");
    expect(within(row).getByText(i18n.t("sales:belowListBadge"))).toHaveClass("discount");
    expect(within(row).getAllByRole("cell")[DISCOUNT_CELL]).not.toHaveTextContent(i18n.t("enums:listPriceBasis.ProductUnpriced"));
  });

  it("says <0.1% rather than 0.0% when a real discount rounds below the rendered precision", async () => {
    // 1 minor unit off a 1,000,000 list is 0.0001% — non-zero, and "0.0%"
    // beside a non-zero amount contradicts itself.
    const tiny: OrderItem = {
      ...ITEM_A, id: "tiny", quantity: 1, quantityBase: 12,
      unitPriceMinorUnits: 999_999, listUnitPriceMinorUnits: 1_000_000, listPriceBasis: "Recorded",
    };
    const order: SalesOrder = {
      ...draftEmpty(2, "USD", "otiny"), referenceNumber: "SO-tiny",
      totalMinorUnits: 999_999, items: [tiny],
    };
    const row = await openOrder(order, /SO-tiny/);
    // By content, not column index: a non-editing row has a different column
    // count from the editing row DISCOUNT_CELL is measured against.
    const cell = within(row).getByText(/·/).closest("td");
    expect(cell).toHaveTextContent("$0.01");
    expect(cell).toHaveTextContent("<0.1%");
    expect(cell).not.toHaveTextContent("0.0%");

    const panel = screen.getByTestId("order-discount");
    expect(panel).toHaveTextContent("<0.1%");
    expect(panel).not.toHaveTextContent("0.0%");
  });
});

// #727 — the per-farm discount ceiling on the Sales screen.
//
// ITEM_A is list 375 / unit 300, which is EXACTLY 20% off. ITEM_B is list 1200 /
// unit 1000, which is 16.67%. So a ceiling of 20 puts A precisely on the
// boundary (allowed), 19 puts it one step past (refused) and B under either —
// which is how these tests get a one-line breach and a boundary case out of the
// fixtures the rest of the file already uses.
describe("SalesPage discount ceiling (#727)", () => {
  async function openWithCeiling(percent: number | null, order: SalesOrder = DRAFT_TWO) {
    mockListOrders.mockResolvedValue([order]);
    mockGetOrder.mockResolvedValue(order);
    renderWithProviders(<SalesPage />, {
      token: ADMIN,
      farm: account({ yourMaxDiscountPercent: percent }),
    });
    await screen.findByRole("button", { name: "New order" });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "open" })); });
    return screen.findByRole("row", { name: /Grade A Dozen/ });
  }

  const notice = () => screen.queryByTestId("discount-ceiling-notice");
  const blocked = () => screen.queryByTestId("order-ceiling-warning");
  const confirmButton = () => screen.getByRole("button", { name: /Confirm order/ });

  it("says nothing at all when the caller is bound by no ceiling", async () => {
    await openWithCeiling(null);
    expect(notice()).not.toBeInTheDocument();
    expect(blocked()).not.toBeInTheDocument();
    expect(screen.queryByText("Over maximum")).not.toBeInTheDocument();
    expect(confirmButton()).toBeEnabled();
  });

  it("states the ceiling persistently whenever one binds this caller, breach or not", async () => {
    await openWithCeiling(25);
    expect(notice()).toHaveTextContent(i18n.t("sales:discountCeilingNotice", { percent: "25" }));
    expect(blocked()).not.toBeInTheDocument();
    expect(confirmButton()).toBeEnabled();
  });

  it("allows a line sitting exactly on the ceiling", async () => {
    const rowA = await openWithCeiling(20);
    expect(within(rowA).queryByText("Over maximum")).not.toBeInTheDocument();
    expect(blocked()).not.toBeInTheDocument();
    expect(confirmButton()).toBeEnabled();
  });

  it("marks only the breaching line, one step past the boundary", async () => {
    const rowA = await openWithCeiling(19);
    const rowB = screen.getByRole("row", { name: /Grade B Tray/ });

    expect(within(rowA).getByText("Over maximum")).toBeInTheDocument();
    expect(within(rowB).queryByText("Over maximum")).not.toBeInTheDocument();
    // Beside the below-list chip, not instead of it: the two say different things.
    expect(within(rowA).getByText("Below list")).toBeInTheDocument();
  });

  it("warns when a line breaches, and leaves Confirm usable", async () => {
    await openWithCeiling(19);
    // Advisory, NOT a gate. This number is fetched once per session and can be
    // a stale lower ceiling, or rounded for a list price past 2^53 — so
    // disabling Confirm here stopped the server's authoritative check from
    // running and left the seller no way to discover why.
    expect(confirmButton()).toBeEnabled();
    expect(blocked()).toHaveTextContent(i18n.t("sales:discountCeilingWarning", { percent: "19" }));
  });

  it("still asks for a discount reason and posts, so the server decides", async () => {
    await openWithCeiling(19);
    await act(async () => { fireEvent.click(confirmButton()); });

    // The reason dialog opens for a line the client believes is over the
    // ceiling. That is the accepted cost of not gating: the client may be
    // wrong, and only the POST can settle it.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("treats a ceiling of 0 as a ceiling, not as an absence", async () => {
    const rowA = await openWithCeiling(0);
    expect(notice()).toHaveTextContent(i18n.t("sales:discountCeilingNotice", { percent: "0" }));
    expect(within(rowA).getByText("Over maximum")).toBeInTheDocument();
    // A ceiling of 0 still WARNS, like any other ceiling. It is the marking
    // that proves 0 is read as a ceiling rather than as an absence; Confirm
    // stays usable here for the same reason it does at 19.
    expect(blocked()).toBeInTheDocument();
  });

  it("marks a row live against the price being typed, before it is saved", async () => {
    const rowA = await openWithCeiling(25);
    expect(within(rowA).queryByText("Over maximum")).not.toBeInTheDocument();

    fireEvent.click(within(rowA).getByRole("button", { name: "edit" }));
    // 2.00 against a 3.75 list is 46.7% off, well past the 25% ceiling.
    fireEvent.change(screen.getByLabelText("Edit unit price"), { target: { value: "2.00" } });

    expect(screen.getByRole("row", { name: /Grade A Dozen/ })).toHaveTextContent("Over maximum");
  });

  it("leaves Confirm enabled while an unsaved edit breaches, because Confirm posts the saved line", async () => {
    const rowA = await openWithCeiling(25);
    fireEvent.click(within(rowA).getByRole("button", { name: "edit" }));
    fireEvent.change(screen.getByLabelText("Edit unit price"), { target: { value: "2.00" } });

    expect(screen.getByRole("row", { name: /Grade A Dozen/ })).toHaveTextContent("Over maximum");
    expect(confirmButton()).toBeEnabled();
    expect(blocked()).not.toBeInTheDocument();
  });

  it("never marks a line that has no comparable list price", async () => {
    const noList: SalesOrder = {
      ...DRAFT_TWO,
      items: [{ ...ITEM_A, listUnitPriceMinorUnits: null, listPriceBasis: "ProductUnpriced" }],
      totalMinorUnits: 900,
    };
    const row = await openWithCeiling(0, noList);

    expect(within(row).queryByText("Over maximum")).not.toBeInTheDocument();
    expect(blocked()).not.toBeInTheDocument();
    expect(confirmButton()).toBeEnabled();
  });

  it("reads its strings from the sales catalog, not hardcoded literals", async () => {
    const original = i18n.getResource("en", "sales", "overMaximumBadge") as string;
    i18n.addResource("en", "sales", "overMaximumBadge", "BADGE-MARKER");
    try {
      const rowA = await openWithCeiling(19);
      expect(within(rowA).getByText("BADGE-MARKER")).toBeInTheDocument();
    } finally {
      i18n.addResource("en", "sales", "overMaximumBadge", original);
    }
  });
});
