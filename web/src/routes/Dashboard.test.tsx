// web/src/routes/Dashboard.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { Dashboard } from "./Dashboard";
import { renderWithProviders } from "../test/renderWithProviders";
import { AuthContext } from "../auth/AuthContext";
import { RecoveryCodesProvider } from "../auth/RecoveryCodesProvider";
import { PasskeysAvailabilityProvider } from "../components/PasskeysAvailability";
import type { Role } from "../auth/claims";
import {
  getProductionReport, getStock, listDailyEntries, listFlocks, listOrders,
} from "../api/cluckwork";
import type { DailyEntry, Flock, ProductionDay, ProductionReport, SalesOrder, StockRow } from "../api/cluckwork";
import { daysBefore, todayIso } from "../lib/dates";
import { bindAccount, clearBoundAccount } from "../auth/tokenStore";
import { DEFAULT_LOCALE, formatDate } from "../lib/format";
import i18n from "../i18n";
import { authState, NO_RECORD_HISTORY, account } from "../test/fixtures";
import { stubMatchMedia } from "../test/matchMedia";
import { getRowByCellText } from "../test/rows";

// The rollover test (#918 round 3, finding 2) needs a role change the SAME
// mounted Dashboard sees, so a hand-built AuthContext stands in for
// AuthProvider — whose own role only updates through a real login/refresh,
// too heavy to simulate for one generation-boundary test.
function AuthOverride({ role, children }: { role: Role; children: ReactNode }) {
  return (
    <AuthContext.Provider value={authState({
      isAdmin: role === "Admin" || role === "Manager",
      role, userId: "u1",
    })}>
      {/* As in App: the slot sits above every route, and the Dashboard's status read follows it (#1281). */}
      <RecoveryCodesProvider>
        <PasskeysAvailabilityProvider>{children}</PasskeysAvailabilityProvider>
      </RecoveryCodesProvider>
    </AuthContext.Provider>
  );
}

// Keep the real formatters; stub the six read endpoints the dashboard fans out.
vi.mock("../api/cluckwork", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/cluckwork")>();
  return {
    ...actual,
    getTwoFactorStatus: vi.fn().mockResolvedValue({ enabled: false, passkeys: 0, recoveryCodesLeft: 0 }),
    listFlocks: vi.fn(),
    listDailyEntries: vi.fn(),
    getStock: vi.fn(),
    listOrders: vi.fn(),
    getProductionReport: vi.fn(),
  };
});

const mockFlocks = vi.mocked(listFlocks);
const mockEntries = vi.mocked(listDailyEntries);
const mockStock = vi.mocked(getStock);
const mockOrders = vi.mocked(listOrders);
const mockReport = vi.mocked(getProductionReport);

const flock = (id: string, status: string): Flock => ({
  ...NO_RECORD_HISTORY,
  id, farmId: "f", houseId: "h", name: `Flock ${id}`, breed: "ISA",
  placementDate: "2026-01-01", initialCount: 100, currentBirds: 98, status, version: 0,
});
const entry = (flockId: string, status: string, totalEggs: number): DailyEntry => ({
  ...NO_RECORD_HISTORY,
  id: `de-${flockId}`, farmId: "f", houseId: "h", flockId, date: "2026-07-21", status,
  totalEggs, crackedEggs: 0, dirtyEggs: 0, discardedEggs: 0, mortalityCount: 0,
  crackedGradeId: null, dirtyGradeId: null, grades: [],
  version: 1, adjustReason: null, voidReason: null, lockedAtUtc: null, adjustedFrom: null,
});
// One house that recorded — the ordinary complete day. `recordedFlocks: 0` is
// the day nobody recorded, and `recordedFlocks < expectedFlocks` the day only
// some houses did; both used to arrive indistinguishable from a real zero.
// `ratedEggs` defaults to `totalEggs` like before, but can be overridden
// independently (#918): the trend fixtures below need the WEEK's summed
// `ratedEggs`/`recordedHenDays` to reproduce an exact periodHenDayPct once
// `splitProductionReport` recomputes it from the days array, which is a
// different constraint than the bar-height figures `totalEggs` drives.
const day = (
  date: string, totalEggs: number, recordedFlocks = 1, expectedFlocks = 1,
  ratedEggs = recordedFlocks > 0 ? totalEggs : 0,
): ProductionDay => ({
  date, totalEggs, cracked: 0, dirty: 0, discarded: 0, sellable: totalEggs, fromCounts: 0,
  deaths: 0, recordedFlocks, expectedFlocks,
  missingFlocks: Math.max(0, expectedFlocks - recordedFlocks),
  henDays: 100,
  recordedHenDays: expectedFlocks > 0 ? Math.round((100 * recordedFlocks) / expectedFlocks) : 0,
  ratedEggs,
  henDayPct: recordedFlocks > 0 ? totalEggs : null,
});
const report = (periodHenDayPct: number | null, days: ProductionDay[]): ProductionReport => ({
  days, totalEggs: 0, totalSellable: 0, totalFromCounts: 0, totalLosses: 0, totalDeaths: 0, totalHenDays: 0, totalRecordedHenDays: 0, totalRatedEggs: 0,
  periodHenDayPct, periodSellablePct: null, periodLossPct: null, gradeTotals: [],
  flockTotals: [], // #1299 — a dashboard split never carries the per-flock breakdown
});
const STOCK: StockRow[] = [
  { eggGradeId: "g1", gradeName: "Grade A", available: 1240, restricted: 0, lowStockFloor: null, belowFloor: false },
  { eggGradeId: "g2", gradeName: "Grade B", available: 320, restricted: 0, lowStockFloor: null, belowFloor: false },
];
const order = (id: string, ref: string, customerName: string | null): SalesOrder => ({
  ...NO_RECORD_HISTORY, id, customerId: "c1", customerName, referenceNumber: ref,
  orderDate: "2026-07-21", status: "Draft", totalMinorUnits: 1000, currencyCode: "USD",
  currencyMinorUnit: 2, voidReason: null, discountReasonCode: null, discountReasonNote: null,
  outstandingMinorUnits: null, items: [],
});

// #918 — the trend window and its comparison window are ONE request, split
// client-side by `splitProductionReport`. #914 — the card's default range is
// 14 days, so that request now covers 28: `daysBefore(today,28)..
// daysBefore(today,1)`, split at `daysBefore(today,14)`.
// The DRAWN fortnight keeps the values it had (307..301 then 327..321), so
// every bar assertion below is unchanged. Each half's `ratedEggs` total sits
// on its own first day (nothing checks a day's own `ratedEggs`), reproducing
// the same periodHenDayPct pair over 14 days of 100 recorded hen-days each:
// round(1192*100/1400, 1) = 85.1, round(1224*100/1400, 1) = 87.4.
const previousDays = (today: string) => Array.from({ length: 14 }, (_, i) =>
  day(daysBefore(today, 28 - i), 300, 1, 1, i === 0 ? 1192 : 0));
const currentDays = (today: string) => [
  ...[7, 6, 5, 4, 3, 2, 1].map((n, i) => day(daysBefore(today, n + 7), 300 + n, 1, 1, i === 0 ? 1224 : 0)),
  ...[7, 6, 5, 4, 3, 2, 1].map((n) => day(daysBefore(today, n), 320 + n, 1, 1, 0)),
];
const fortnightFor = (today: string) => report(null, [...previousDays(today), ...currentDays(today)]);
const reportByWindow = (today: string) => (from: string, to: string) => {
  if (from === daysBefore(today, 28) && to === daysBefore(today, 1)) return Promise.resolve(fortnightFor(today));
  // #918 — Codex review: the Morning collection panel's own yesterday-close
  // caption is its OWN farm-wide, single-day fetch (never `flockId`-scoped),
  // so a from===to request answers with just that one day. 321 matches the
  // trend window's own yesterday slot, so the two sources agree by default.
  if (from === to && from === daysBefore(today, 1)) return Promise.resolve(report(null, [day(daysBefore(today, 1), 321)]));
  return Promise.reject(new Error(`unexpected window ${from}..${to}`));
};

// Outside a FarmProvider useFarmToday() computes today browser-local — the
// same value the screen uses, so the report-call oracle below is exact. The
// farm-scoped test at the bottom is the one that proves the FARM's day wins.
const today = todayIso();
// #914 — every sentence about the card's window names its own dates, in the
// same formatter the screen uses. The default range is fourteen finished days.
const rangeSpan = (days = 14) =>
  `${formatDate(daysBefore(today, days), DEFAULT_LOCALE, null)} – ${formatDate(daysBefore(today, 1), DEFAULT_LOCALE, null)}`;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockFlocks.mockResolvedValue([flock("f1", "Active"), flock("f2", "Active"), flock("f3", "Active")]);
  mockEntries.mockResolvedValue([entry("f1", "Submitted", 178), entry("f2", "Voided", 999)]);
  mockStock.mockResolvedValue(STOCK);
  mockOrders.mockResolvedValue([] as SalesOrder[]);
  mockReport.mockImplementation(reportByWindow(today));
});

// The page renders "Loading…" until every read settles, so a panel is found,
// never got. #829 — sections are no longer `.panel` cards, just a `<section>`
// under a ruled `h3` (MUI `Typography variant="h3"`, which the theme maps to
// a real `<h3>` element).
const panel = async (title: string) =>
  (await screen.findByRole("heading", { name: title, level: 3 })).closest("section") as HTMLElement;

// A Today row's accessible group — `role="group"` named after the flock, so
// a row's status/action/count (siblings of the name link, not nested inside
// it) can be queried together without depending on layout classNames.
const todayRow = (flockName: string) => screen.getByRole("group", { name: flockName });

// The total row's label ("Today so far") and its numeral are separate
// elements (#883 round 4, finding D — the mockup pairs a fixed label with a
// numeral beside it, never a sentence built by interpolating the figure into
// the label). A bare numeral like "178" also appears on individual Today
// rows, so this scopes the read to the label's own sibling rather than an
// unscoped `getByText`, which would be ambiguous whenever a row's count
// happens to match the total.
const todayTotal = async () => {
  const label = await screen.findByText("Today so far");
  return label.parentElement?.querySelector(".num")?.textContent;
};

function withOverride(ns: string, key: string, value: string, run: () => Promise<void> | void) {
  const original = i18n.getResource("en", ns, key) as string;
  i18n.addResource("en", ns, key, value);
  return Promise.resolve(run()).finally(() => { i18n.addResource("en", ns, key, original); });
}

describe("Dashboard capture status (#654, #829 ruled list)", () => {
  it("renders one row per active flock, no-entry rows first, each linking to that flock's entry for today", async () => {
    renderWithProviders(<Dashboard />);
    const f1link = await screen.findByRole("link", { name: "Flock f1: open today's entry" });
    expect(f1link).toHaveAttribute("href", `/daily-entry?flockId=f1&date=${today}`);
    const f1row = todayRow("Flock f1");
    expect(within(f1row).getByText("178")).toBeInTheDocument();
    expect(within(f1row).getByText("Submitted")).toBeInTheDocument();
    const names = screen.getAllByRole("link", { name: /open today's entry/ }).map((a) => a.getAttribute("aria-label"));
    expect(names).toEqual(["Flock f2: no entry yet, open today's entry", "Flock f3: no entry yet, open today's entry", "Flock f1: open today's entry"]);
  });

  it("marks a flock with no entry — and one whose only entry is Voided — as missing (#82)", async () => {
    renderWithProviders(<Dashboard />);
    await screen.findByRole("link", { name: "Flock f2: no entry yet, open today's entry" });
    for (const id of ["f2", "f3"]) {
      const row = todayRow(`Flock ${id}`);
      expect(within(row).getByRole("link", { name: `Record Flock ${id}` })).toBeInTheDocument();
      expect(within(row).getByText("Not recorded")).toBeInTheDocument();
      expect(within(row).queryByText("—")).not.toBeInTheDocument();
      expect(within(row).queryByText("999")).not.toBeInTheDocument();
    }
    expect(within(todayRow("Flock f1")).queryByRole("link", { name: /^Record/ })).not.toBeInTheDocument();
  });

  it("keeps a missing house's short Record action in the count column on the name row", async () => {
    renderWithProviders(<Dashboard />);
    const action = await screen.findByRole("link", { name: "Record Flock f2" });
    const row = todayRow("Flock f2");
    expect(action).toHaveTextContent(/^Record$/);
    expect(action).toHaveClass("MuiButton-outlined", "MuiButton-colorInherit");
    expect(row.children).toHaveLength(3);
    expect(row.children[2]).toBe(action);
    expect(action).toHaveStyle({ gridColumn: "3", gridRow: "1", minHeight: "44px" });
    expect(within(row).queryByText("—")).not.toBeInTheDocument();
  });

  it("offers 'Record today' on hover for a row with no entry, and not on one that has an entry", async () => {
    renderWithProviders(<Dashboard />);
    const missing = await screen.findByRole("link", { name: "Flock f3: no entry yet, open today's entry" });
    expect(missing).toHaveAttribute("title", "Record today");
    // A recorded flock has nothing to record, so it carries no hint at all.
    expect(screen.getByRole("link", { name: "Flock f1: open today's entry" })).not.toHaveAttribute("title");
  });

  it("announces the missing state in the row's accessible name, not only in its colour and badge", async () => {
    renderWithProviders(<Dashboard />);
    // `aria-label` overrides the link's inner content, so the visible "no entry"
    // badge is NOT part of the accessible name — the name has to carry it.
    expect(await screen.findByRole("link", { name: "Flock f3: no entry yet, open today's entry" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Flock f3: open today's entry" })).not.toBeInTheDocument();
    // A recorded flock keeps the plain name.
    expect(screen.getByRole("link", { name: "Flock f1: open today's entry" })).toBeInTheDocument();
  });

  it("reads the short Record label from the catalog while retaining the house in its accessible name", async () => {
    await withOverride("dashboard", "recordAction", "SHORT-RECORD", async () => {
      renderWithProviders(<Dashboard />);
      expect(await screen.findByRole("link", { name: "Record Flock f2" })).toHaveTextContent("SHORT-RECORD");
    });
  });

  it("reads the hover text from the catalog, not a hardcoded literal", async () => {
    await withOverride("dashboard", "recordTodayHint", "RECORD-MARKER", async () => {
      renderWithProviders(<Dashboard />);
      const missing = await screen.findByRole("link", { name: "Flock f3: no entry yet, open today's entry" });
      expect(missing).toHaveAttribute("title", "RECORD-MARKER");
    });
  });

  it("reads the Record action's label from the catalog, not a hardcoded literal", async () => {
    await withOverride("dashboard", "recordHouseAction", "RECORD-ACTION {{flock}}", async () => {
      renderWithProviders(<Dashboard />);
      await screen.findByRole("link", { name: "Flock f2: no entry yet, open today's entry" });
      expect(within(todayRow("Flock f2")).getByRole("link", { name: "RECORD-ACTION Flock f2" })).toBeInTheDocument();
    });
  });

  it("gives a Draft entry a ruled-text Continue action; a Submitted one none", async () => {
    mockEntries.mockResolvedValue([entry("f1", "Submitted", 178), entry("f2", "Draft", 40)]);
    renderWithProviders(<Dashboard />);
    await screen.findByRole("link", { name: "Flock f1: open today's entry" });
    expect(within(todayRow("Flock f2")).getByRole("link", { name: "Continue Flock f2" })).toBeInTheDocument();
    expect(within(todayRow("Flock f1")).queryByRole("link", { name: /^Continue|^Record/ })).not.toBeInTheDocument();
  });

  // #883 round 5 — the owner's read of the PR's screenshots found the
  // Continue action rendering as bold, brand-coloured text on both widths:
  // `Button variant="text"` reads MUI's default text-button styling (bold,
  // primary colour), not the ruled-text row action DIRECTION.md line 7 calls
  // for. The fix drops the Button and reuses the same Typography+Link pattern
  // the sales row's "Review to confirm" action already renders with (below),
  // so this asserts against THAT class rather than inventing a new one: a
  // `MuiTypography-body2` element, never a `MuiButtonBase`/`MuiButton` one.
  it("renders Continue as MUI Typography ruled text, not a MuiButton (#883 round 5)", async () => {
    mockEntries.mockResolvedValue([entry("f2", "Draft", 40)]);
    renderWithProviders(<Dashboard />);
    const action = await screen.findByRole("link", { name: "Continue Flock f2" });
    expect(action.className, "Continue should render as ruled Typography text").toMatch(/\bMuiTypography-body2\b/);
    expect(action.className, "Continue should carry no Button chrome").not.toMatch(/MuiButton/);
  });

  it("sums today's eggs excluding the Voided entry — 178, never 1,177", async () => {
    renderWithProviders(<Dashboard />);
    expect(await todayTotal()).toBe("178");
    expect(screen.queryByText(/1,177/)).not.toBeInTheDocument();
  });

  // #915 — the twelve-row cap and its "N more flocks" link are gone: every
  // house is reachable from the panel itself, missing ones still first.
  it("pages the list, missing houses first, and states where the reader is", async () => {
    const user = userEvent.setup();
    stubMatchMedia(true); // desktop: eight houses a page
    mockFlocks.mockResolvedValue(Array.from({ length: 15 }, (_, i) => flock(`f${i}`, "Active")));
    mockEntries.mockResolvedValue(Array.from({ length: 12 }, (_, i) => entry(`f${i}`, "Submitted", 1))); // f12..f14 missing
    renderWithProviders(<Dashboard />);

    await screen.findByText("Houses 1 to 8 of 15");
    const firstPage = screen.getAllByRole("link", { name: /open today's entry/ });
    expect(firstPage).toHaveLength(8);
    expect(firstPage.slice(0, 3).map((t) => t.getAttribute("aria-label"))).toEqual([
      "Flock f12: no entry yet, open today's entry",
      "Flock f13: no entry yet, open today's entry",
      "Flock f14: no entry yet, open today's entry",
    ]);
    expect(screen.queryByRole("link", { name: /more flocks/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next page of Morning collection" }));
    expect(await screen.findByText("Houses 9 to 15 of 15")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /open today's entry/ })).toHaveLength(7);
    // The last house on the farm is reachable without leaving the Dashboard.
    expect(todayRow("Flock f11")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Previous page of Morning collection" }));
    expect(await screen.findByText("Houses 1 to 8 of 15")).toBeInTheDocument();
  });

  // Cleanup only guarded the final state
  // update, so an abandoned drain kept walking the farm — up to 38 more list
  // requests after the reader had left the screen.
  it("stops asking for later pages once the reader has left", async () => {
    stubMatchMedia(true);
    const many = Array.from({ length: 2600 }, (_, i) => flock(`f${i}`, "Active"));
    const hold: Array<() => void> = [];
    mockFlocks.mockImplementation((params) => {
      const offset = params?.offset ?? 0;
      return new Promise((resolve) => {
        hold.push(() => resolve(many.slice(offset, offset + 500)));
      });
    });
    mockEntries.mockResolvedValue([]);
    const view = renderWithProviders(<Dashboard />);
    await waitFor(() => expect(hold).toHaveLength(1));

    view.unmount();
    hold[0]!(); // the first page lands after the screen is gone
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(mockFlocks.mock.calls.map(([p]) => p?.offset ?? 0)).toEqual([0]);
  });

  // Retry minted its own controller and never aborted it, nor checked whether
  // its answer still belonged to the current role.
  it("lets a role change outrank a Retry that is still running", async () => {
    const user = userEvent.setup();
    const older = [flock("old1", "Active"), flock("old2", "Active")];
    const newer = [flock("new1", "Active")];
    let releaseRetry: (() => void) | null = null;
    mockFlocks
      .mockRejectedValueOnce(new Error("flock list down"))
      .mockImplementationOnce(() => new Promise((resolve) => { releaseRetry = () => resolve(older); }))
      .mockResolvedValue(newer);
    mockEntries.mockResolvedValue([]);

    const { rerender } = render(
      <MemoryRouter><AuthOverride role="Admin"><Dashboard /></AuthOverride></MemoryRouter>,
    );
    await user.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(releaseRetry).not.toBeNull());

    // ReadOnly, because that is a role change the panels batch actually
    // re-runs for (#918): it changes what the screen may read.
    rerender(<MemoryRouter><AuthOverride role="ReadOnly"><Dashboard /></AuthOverride></MemoryRouter>);
    await screen.findByRole("group", { name: "Flock new1" });
    releaseRetry!(); // the abandoned retry answers late
    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(screen.getByRole("group", { name: "Flock new1" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Flock old1" })).not.toBeInTheDocument();
  });

  it("stops a Retry's drain once the reader has left", async () => {
    const user = userEvent.setup();
    const hold: Array<() => void> = [];
    mockFlocks
      .mockRejectedValueOnce(new Error("flock list down"))
      .mockImplementation((params) => {
        const offset = params?.offset ?? 0;
        return new Promise((resolve) => {
          hold.push(() => resolve(Array.from({ length: 500 }, (_, i) => flock(`f${offset + i}`, "Active"))));
        });
      });
    mockEntries.mockResolvedValue([]);
    const view = renderWithProviders(<Dashboard />);
    await user.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(hold).toHaveLength(1));

    view.unmount();
    hold[0]!();
    await new Promise((resolve) => setTimeout(resolve, 60));

    // The failed first load, the retry's first page, and nothing after it.
    expect(mockFlocks.mock.calls.map(([p]) => p?.offset ?? 0)).toEqual([0, 0]);
  });

  // `fetch` has no timeout, so a stalled stock read can hang for the life of
  // the page. Holding the flock result behind it left Retry disabled forever
  // on a flock list that had already come back.
  it("recovers the flock panel on Retry even while another panel hangs", async () => {
    const user = userEvent.setup();
    mockFlocks
      .mockRejectedValueOnce(new Error("flock list down"))
      .mockResolvedValue([flock("back1", "Active")]);
    mockEntries.mockResolvedValue([]);
    mockStock.mockResolvedValueOnce(STOCK).mockImplementation(() => new Promise(() => {}));
    renderWithProviders(<Dashboard />);

    const retry = await screen.findByRole("button", { name: "Retry" });
    await user.click(retry);

    // The flock list is on screen and the panel error is gone, with the stock
    // request still outstanding.
    expect(await screen.findByRole("group", { name: "Flock back1" })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText("Could not load the flock list.")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });

  // `getStock()` carries no timeout, so one stalled read used to hold the
  // WHOLE screen on its full-page loading view — hiding panels that had
  // already answered, and their errors and Retry with them.
  it("shows the panels that answered while another read is still outstanding", async () => {
    mockFlocks.mockResolvedValue([flock("f1", "Active")]);
    mockEntries.mockResolvedValue([entry("f1", "Submitted", 12)]);
    mockStock.mockImplementation(() => new Promise(() => {}));
    renderWithProviders(<Dashboard />);

    // The collection panel is on screen with its row, and the full-page
    // loading view is gone.
    expect(await screen.findByRole("group", { name: "Flock f1" })).toBeInTheDocument();
    expect(screen.queryByText("Loading…")).not.toBeInTheDocument();
    expect(screen.getByText("1 of 1 house in")).toBeInTheDocument();
    // Stock has not answered, so it says so rather than claiming a failure.
    expect(screen.getByRole("progressbar", { name: "Stock" })).toBeInTheDocument();
    expect(within(await panel("Stock")).queryByText("Could not load.")).not.toBeInTheDocument();
  });

  it("shows panel errors and Retry while another read is still outstanding", async () => {
    mockFlocks.mockRejectedValue(new Error("flocks down"));
    mockEntries.mockRejectedValue(new Error("entries down"));
    mockStock.mockImplementation(() => new Promise(() => {}));
    renderWithProviders(<Dashboard />);

    expect(within(await panel("Today")).getByText("Could not load.")).toBeInTheDocument();
    expect(screen.queryByText("Loading…")).not.toBeInTheDocument();
    // The flock-list failure offers its own recovery, not a dead screen.
    expect(screen.getByText("Could not load the flock list.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
    // Two reads failed and one is outstanding, so "everything failed" is not
    // yet a verdict anyone can reach.
    expect(screen.queryByText("Could not load dashboard. Is the API up?")).not.toBeInTheDocument();
  });

  // A read that has not answered YET is not a read that failed, and a
  // generation that follows a failed one must start from a clean slate: the
  // previous failure would otherwise be painted over a request in flight.
  it("shows the collection panel loading, not failed, once a new generation is in flight", async () => {
    mockFlocks.mockResolvedValue([flock("f1", "Active")]);
    mockEntries.mockRejectedValueOnce(new Error("entries down"))
      .mockImplementation(() => new Promise(() => {}));
    mockStock.mockResolvedValue(STOCK);
    const { rerender } = render(
      <MemoryRouter><AuthOverride role="Admin"><Dashboard /></AuthOverride></MemoryRouter>,
    );
    expect(within(await panel("Today")).getByText("Could not load.")).toBeInTheDocument();

    // A role change starts a fresh generation whose entry read never answers.
    rerender(<MemoryRouter><AuthOverride role="ReadOnly"><Dashboard /></AuthOverride></MemoryRouter>);

    const today = await panel("Today");
    await waitFor(() =>
      expect(within(today).queryByText("Could not load.")).not.toBeInTheDocument());
    expect(within(today).getByRole("progressbar", { name: "Morning collection" })).toBeInTheDocument();
  });

  it("gives a phone six houses a page, not the desktop eight", async () => {
    stubMatchMedia(false); // < 900px
    mockFlocks.mockResolvedValue(Array.from({ length: 15 }, (_, i) => flock(`f${i}`, "Active")));
    mockEntries.mockResolvedValue([]);
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("Houses 1 to 6 of 15")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /open today's entry/ })).toHaveLength(6);
  });

  // The progress bar and the "N of M houses in" caption answer for the FARM,
  // never for the page on screen.
  it("counts and measures every house, not only the page shown", async () => {
    stubMatchMedia(true);
    mockFlocks.mockResolvedValue(Array.from({ length: 20 }, (_, i) => flock(`f${i}`, "Active")));
    mockEntries.mockResolvedValue(Array.from({ length: 5 }, (_, i) => entry(`f${i}`, "Submitted", 1)));
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("5 of 20 houses in")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Morning collection" }))
      .toHaveAttribute("aria-valuenow", "25");
  });

  // The panel read one 500-flock page
  // and the "N more flocks" link that used to carry the rest is gone, so a farm
  // past that cap had houses nothing on the Dashboard could reach or count.
  it("reaches every house on a farm larger than one server page", async () => {
    stubMatchMedia(true);
    const many = Array.from({ length: 1201 }, (_, i) => flock(`f${i}`, "Active"));
    mockFlocks.mockImplementation((params) => {
      const offset = params?.offset ?? 0;
      return Promise.resolve(many.slice(offset, offset + (params?.limit ?? 500)));
    });
    mockEntries.mockResolvedValue([]);
    renderWithProviders(<Dashboard />);

    // `todayInCount` interpolates {{count}} raw, so the caption has no
    // thousands separator here while the pager's own figure does.
    expect(await screen.findByText("0 of 1201 houses in")).toBeInTheDocument();
    expect(screen.getByText("Houses 1 to 8 of 1,201")).toBeInTheDocument();
    expect(mockFlocks.mock.calls.map(([p]) => p?.offset ?? 0)).toEqual([0, 500, 1000]);
  });

  // With no entries in that fixture, putting
  // the daily-entry read back to a single 500-row request left the whole suite
  // green — and a farm whose 501st house HAS filed would read as missing, with
  // its eggs left out of the day's total.
  it("reads every house's entry past the first server page", async () => {
    stubMatchMedia(true);
    // 501 flocks and 501 entry rows, so BOTH drains need a second page, while
    // only the 501st house is a TILE: the first 500 are depleted and their one
    // entry each is Voided, which `captureTiles` drops (#82) though the server
    // still serves those rows. Paging 62 rows deep to reach it instead cost
    // 3.6s and timed out under CI's coverage gate.
    const many = Array.from({ length: 501 }, (_, i) =>
      flock(`f${i}`, i === 500 ? "Active" : "Depleted"));
    const filed = many.map((f, i) =>
      (i === 500 ? entry(f.id, "Submitted", 77) : entry(f.id, "Voided", 9)));
    mockFlocks.mockImplementation((params) => {
      const offset = params?.offset ?? 0;
      return Promise.resolve(many.slice(offset, offset + (params?.limit ?? 500)));
    });
    mockEntries.mockImplementation((params) => {
      const offset = params?.offset ?? 0;
      return Promise.resolve(filed.slice(offset, offset + (params?.limit ?? 500)));
    });
    renderWithProviders(<Dashboard />);

    expect(await screen.findByText("1 of 1 house in")).toBeInTheDocument();
    expect(mockFlocks.mock.calls.map(([p]) => p?.offset ?? 0)).toEqual([0, 500]);
    expect(mockEntries.mock.calls.map(([p]) => p?.offset ?? 0)).toEqual([0, 500]);
    expect(await todayTotal()).toBe("77");

    // The house whose entry only the SECOND page carries is recorded, not
    // missing, and carries that page's figure.
    const row = todayRow("Flock f500");
    expect(within(row).getByText("77")).toBeInTheDocument();
    expect(within(row).queryByText("Not recorded")).not.toBeInTheDocument();
  });

  // The drain stops after 20 full pages, and
  // the panel then presented 10,000 as the farm's exact size: the caption, the
  // progress bar and the pager all read the drained array's length. Verified
  // against the render — only the Lay rate card's own caption said "at least".
  it("says the house list is incomplete when the drain hits its ceiling", async () => {
    stubMatchMedia(true);
    const page = Array.from({ length: 500 }, (_, i) => flock(`f${i}`, "Active"));
    mockFlocks.mockImplementation((params) =>
      Promise.resolve(page.map((f) => ({ ...f, id: `${f.id}-${params?.offset ?? 0}` }))));
    mockEntries.mockResolvedValue([]);
    renderWithProviders(<Dashboard />);

    // "At least", never "there are more": twenty full pages do not prove a
    // 10,001st house exists, and a farm of exactly 10,000 is fully counted.
    expect(await screen.findByText("0 of at least 10000 houses in")).toBeInTheDocument();
    expect(screen.getByText("Houses 1 to 8 of at least 10,000")).toBeInTheDocument();
    expect(screen.getByText("Showing the first 10,000 houses. There may be more."))
      .toBeInTheDocument();
    // The bar cannot state a share of an unknown whole.
    expect(screen.getByRole("progressbar", { name: "Morning collection" }))
      .not.toHaveAttribute("aria-valuenow");
  });

  // The reviewer's second half: a truncated ENTRY list is just as incomplete.
  // Houses past its ceiling read as missing and their eggs never reach the
  // day's total, so the panel must not present its figures as the whole farm's
  // even when the FLOCK list finished.
  it("says the list is incomplete when the entries hit the ceiling, not just the flocks", async () => {
    stubMatchMedia(true);
    const houses = Array.from({ length: 40 }, (_, i) => flock(`f${i}`, "Active"));
    mockFlocks.mockImplementation((params) =>
      Promise.resolve((params?.offset ?? 0) === 0 ? houses : []));
    // Every entry page comes back full, so the entry drain never finds an end.
    const page = Array.from({ length: 500 }, (_, i) => entry(`ghost${i}`, "Submitted", 1));
    mockEntries.mockImplementation((params) =>
      Promise.resolve(page.map((e) => ({ ...e, id: `${e.id}-${params?.offset ?? 0}` }))));
    renderWithProviders(<Dashboard />);

    // The flock drain finished, so the house count is exact. Only the entry
    // side is incomplete, and the panel says which.
    expect(await screen.findByText("0 of 40 houses in")).toBeInTheDocument();
    expect(screen.queryByText(/There may be more/)).not.toBeInTheDocument();
    expect(screen.getByText("Some entries could not be read, so today's status and total cover part of the farm."))
      .toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Morning collection" }))
      .toHaveAttribute("aria-valuenow", "0");
  });

  // With entries incomplete, "every house has an entry today" is a claim the
  // data cannot support even when every house the panel read has one.
  it("never claims the whole farm is recorded while entries are incomplete", async () => {
    stubMatchMedia(true);
    const houses = Array.from({ length: 3 }, (_, i) => flock(`f${i}`, "Active"));
    mockFlocks.mockImplementation((params) =>
      Promise.resolve((params?.offset ?? 0) === 0 ? houses : []));
    const page = Array.from({ length: 500 }, (_, i) => entry(`f${i % 3}`, "Submitted", 1));
    mockEntries.mockImplementation((params) =>
      Promise.resolve(page.map((e) => ({ ...e, id: `${e.id}-${params?.offset ?? 0}` }))));
    renderWithProviders(<Dashboard />);

    await screen.findByText("3 of 3 houses in");
    expect(screen.queryByText("Every house has an entry today.")).not.toBeInTheDocument();
  });

  it("states an exact total when the drain reached the end", async () => {
    stubMatchMedia(true);
    mockFlocks.mockImplementation((params) => {
      const offset = params?.offset ?? 0;
      return Promise.resolve(offset === 0
        ? Array.from({ length: 500 }, (_, i) => flock(`f${i}`, "Active"))
        : []);
    });
    mockEntries.mockResolvedValue([]);
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("0 of 500 houses in")).toBeInTheDocument();
    expect(screen.queryByText(/This farm has more/)).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Morning collection" }))
      .toHaveAttribute("aria-valuenow", "0");
  });

  it("offers no pager when every house fits on one page", async () => {
    stubMatchMedia(true);
    renderWithProviders(<Dashboard />);
    await screen.findByText("Today so far");
    expect(screen.queryByRole("button", { name: /page of Morning collection/ })).not.toBeInTheDocument();
  });
});

// #883 round 2, finding 4 — DIRECTION.md line 6: the entry state WITH its
// time ("Recorded 06:40", "Draft, saved 06:52"), farm-local. A house with no
// entry yet carries no time at all — there is nothing to have recorded.
describe("Dashboard Today row entry state time (#883 round 2, finding 4)", () => {
  const farm = account({ timeZoneId: "UTC" });

  it("shows a recorded entry's own time, and a draft's own save time, both farm-local", async () => {
    mockEntries.mockResolvedValue([
      { ...entry("f1", "Submitted", 178), madeOfficialAtUtc: "2026-07-21T06:40:00Z" },
      { ...entry("f2", "Draft", 40), createdAtUtc: "2026-07-21T05:00:00Z", lastChangedAtUtc: "2026-07-21T06:52:00Z" },
    ]);
    renderWithProviders(<Dashboard />, { farm });
    await screen.findByRole("link", { name: "Flock f1: open today's entry" });
    expect(within(todayRow("Flock f1")).getByText("Recorded 06:40")).toBeInTheDocument();
    expect(within(todayRow("Flock f2")).getByText("Draft, saved 06:52")).toBeInTheDocument();
  });

  it("shows no time on a house with no entry yet", async () => {
    renderWithProviders(<Dashboard />, { farm });
    await screen.findByRole("link", { name: "Flock f2: no entry yet, open today's entry" });
    expect(within(todayRow("Flock f2")).queryByText(/^Recorded|^Draft,/)).not.toBeInTheDocument();
    expect(within(todayRow("Flock f3")).queryByText(/^Recorded|^Draft,/)).not.toBeInTheDocument();
  });

  it("falls back to the bare status word when the record has no timestamp to show", async () => {
    // The default `entry()` fixture (NO_RECORD_HISTORY, no madeOfficialAtUtc)
    // — data predating #494, or a fixture that doesn't care.
    renderWithProviders(<Dashboard />, { farm });
    await screen.findByRole("link", { name: "Flock f1: open today's entry" });
    expect(within(todayRow("Flock f1")).getByText("Submitted")).toBeInTheDocument();
  });
});

// #829/#864 — the attention line: one line, missing houses only, folding
// past the attention cap into a count. The desktop-only "Needs attention"
// list combining a second data source (stock floors) was proposed on #864
// and not taken — this line has exactly one source, so it renders nothing
// when every house is in.
describe("Dashboard attention line (#829, #864)", () => {
  it("renders nothing when every house has an entry", async () => {
    mockEntries.mockResolvedValue([entry("f1", "Submitted", 178), entry("f2", "Submitted", 1), entry("f3", "Submitted", 1)]);
    renderWithProviders(<Dashboard />);
    expect(await todayTotal()).toBe("180");
    expect(screen.queryByText(/not recorded/)).not.toBeInTheDocument();
  });

  it("names a single missing house with no fold", async () => {
    mockFlocks.mockResolvedValue([flock("f1", "Active"), flock("f2", "Active")]);
    mockEntries.mockResolvedValue([entry("f1", "Submitted", 178)]); // f2 missing
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("Flock f2 not recorded")).toBeInTheDocument();
    expect(screen.queryByText(/\+\d+ more/)).not.toBeInTheDocument();
  });

  it("shows two missing houses ruled apart at desktop width (md and up), and folds the rest into a count", async () => {
    stubMatchMedia(true); // >= 900px, the md breakpoint AppLayout/BottomNav switch on
    mockFlocks.mockResolvedValue(Array.from({ length: 4 }, (_, i) => flock(`f${i}`, "Active")));
    mockEntries.mockResolvedValue([]); // every one of the four is missing
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("Flock f0 not recorded")).toBeInTheDocument();
    expect(screen.getByText("Flock f1 not recorded")).toBeInTheDocument();
    expect(screen.queryByText("Flock f2 not recorded")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "+2 more" })).toHaveAttribute("href", "/daily-entry");
  });

  // #883 round 2, finding 1: DIRECTION.md's fold point is two items at 1280
  // and ONE at 390 — a flat cap of 2 overcounted on a phone. Below md (900px)
  // MUI's `useMediaQuery` resolves to its `defaultMatches` (false) when
  // `matchMedia` is left unstubbed, so this is also what a test gets by doing
  // nothing — asserted explicitly here rather than left implicit.
  it("shows exactly one missing house below the md breakpoint, and folds the rest into a count", async () => {
    stubMatchMedia(false); // < 900px
    mockFlocks.mockResolvedValue(Array.from({ length: 4 }, (_, i) => flock(`f${i}`, "Active")));
    mockEntries.mockResolvedValue([]);
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("Flock f0 not recorded")).toBeInTheDocument();
    expect(screen.queryByText("Flock f1 not recorded")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "+3 more" })).toHaveAttribute("href", "/daily-entry");
  });

  // CodeRabbit, PR #883 round 1: missingHouses and the "N of M houses in"
  // caption were both derived from the RENDERED row list, which was capped —
  // so a farm with more missing houses than the cap undercounted both, since
  // every row shown was itself missing (missing-first ordering) and nothing
  // past the cap was ever counted. They come from the FULL capture-status
  // list, which #915's paging leaves untouched.
  it("counts every missing house, not only the ones on the page", async () => {
    stubMatchMedia(true); // desktop cap (2 shown) — this test is about the COUNT, not the width
    mockFlocks.mockResolvedValue(Array.from({ length: 15 }, (_, i) => flock(`f${i}`, "Active")));
    mockEntries.mockResolvedValue([]); // all 15 missing
    renderWithProviders(<Dashboard />);
    await screen.findByText("Flock f0 not recorded");
    // 15 missing, 2 shown ruled apart, so the fold count is 13 — not 10,
    // which is what `tiles.shown.length` (capped at 12) minus 2 would give.
    expect(screen.getByRole("link", { name: "+13 more" })).toBeInTheDocument();
    expect(screen.getByText("0 of 15 houses in")).toBeInTheDocument();
  });

  // CodeRabbit, PR #883 round 1: a single-key catalog string could only ever
  // render "houses" — i18next selects the plural on `{{count}}`, and the
  // caption now carries `_one`/`_other` forms.
  it("says 'house', singular, when the farm has exactly one", async () => {
    mockFlocks.mockResolvedValue([flock("f1", "Active")]);
    mockEntries.mockResolvedValue([entry("f1", "Submitted", 1)]);
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("1 of 1 house in")).toBeInTheDocument();
  });
});

// #864 owner amendment (2026-09-16) — a reference under the running total,
// read from the 14-day strip's own last (yesterday) slot: no second fetch,
// and no figure at all when yesterday was not a complete day.
describe("Dashboard 'Yesterday by close' caption (#864)", () => {
  it("shows yesterday's total when the strip's last day is complete", async () => {
    renderWithProviders(<Dashboard />);
    // The yesterday-close fetch's own fixture branch in `reportByWindow`
    // returns 321 for `daysBefore(today,1)`.
    expect(await screen.findByText("Yesterday by close: 321")).toBeInTheDocument();
  });

  it("shows no caption when yesterday was not fully recorded", async () => {
    // Targets the LAST day of whichever window this is, not a hardcoded
    // index 6: the single-day yesterday-close fetch's own array has yesterday
    // at index 0, the 7-day trend window has it at index 6.
    mockReport.mockImplementation((from, to) =>
      reportByWindow(today)(from, to).then((r) => (to === daysBefore(today, 1)
        ? { ...r, days: r.days.map((d, i) => (i === r.days.length - 1 ? { ...d, recordedFlocks: 0, missingFlocks: d.expectedFlocks, totalEggs: 0 } : d)) }
        : r)));
    renderWithProviders(<Dashboard />);
    await todayTotal();
    expect(screen.queryByText(/Yesterday by close/)).not.toBeInTheDocument();
  });
});

describe("Dashboard last 14 days (#654, INV-5)", () => {
  // #918 — Codex review: the account's report-concurrency permits are
  // shared (RateLimitingOptions.ReportsConcurrency: PermitLimit 4,
  // QueueLimit 0 — no queue, so anything past the cap 429s rather than
  // waiting), so a dashboard load must stay well under it. The two adjacent
  // trend windows are one request now, split client-side; this pins the
  // total at two (that request plus the yesterday-close fetch) so the
  // ceiling cannot creep back to three.
  it("asks the production report for exactly one 28-day window plus one single-day yesterday fetch — never more", async () => {
    renderWithProviders(<Dashboard />);
    await todayTotal();
    expect(mockReport).toHaveBeenCalledTimes(2);
    // #916 — the third argument is the flock scope; All flocks (the default)
    // passes undefined, so the report stays farm-wide exactly as before.
    // #918 — Codex review: the fourth argument aborts a superseded request.
    // #914 — one request covers the plotted window AND the equal window before
    // it, which the card splits; the default range makes that 28 days.
    expect(mockReport).toHaveBeenCalledWith(daysBefore(today, 28), daysBefore(today, 1), undefined, expect.any(AbortSignal));
    expect(mockReport).toHaveBeenCalledWith(daysBefore(today, 1), daysBefore(today, 1));
  });

  it("draws the 14 report days oldest-first as bars sized off the peak, and the server's hen-day figures", async () => {
    renderWithProviders(<Dashboard />);
    // 4,396 eggs over 14 recorded days is 314.0 — the average is over the days
    // with an entry, which is a figure that only exists since #780.
    const strip = await screen.findByRole("group", {
      name: `Eggs per day, ${rangeSpan()}. Peak 327, average 314.0. Every flock recorded every day.`,
    });
    // 301..307 then 321..327, so the peak (327) is the 8th day and every other
    // bar is its exact share of it.
    expect(Array.from(strip.querySelectorAll(".day > i")).map((b) => (b as HTMLElement).style.height)).toEqual([
      "93.9%", "93.6%", "93.3%", "93%", "92.7%", "92.4%", "92%",
      "100%", "99.7%", "99.4%", "99.1%", "98.8%", "98.5%", "98.2%",
    ]);
    // Fourteen slots whatever the figures, and the divider on the 8th — the
    // first day of the recent window the hen-day figure below compares.
    const slots = Array.from(strip.querySelectorAll(".day"));
    expect(slots).toHaveLength(14);
    expect(slots.map((d) => d.classList.contains("day-week")).indexOf(true)).toBe(7);
    expect(screen.getByText("87.4%")).toBeInTheDocument();
    expect(screen.getByText("+2.3 pts")).toBeInTheDocument();
    expect(screen.getByText(`Hen-day, ${rangeSpan()} against the 14 days before`)).toBeInTheDocument();
  });

  it("keeps fourteen days in one flex row at 390px", async () => {
    vi.stubGlobal("innerWidth", 390);
    stubMatchMedia(false);
    try {
      renderWithProviders(<Dashboard />);
      const strip = await screen.findByRole("group", { name: /^Eggs per day, / });
      expect(within(strip).getAllByRole("button")).toHaveLength(14);
      const styles = Array.from(document.styleSheets)
        .flatMap((sheet) => Array.from(sheet.cssRules, (rule) => rule.cssText)).join("");
      expect(styles).toMatch(/\.daystrip\s*\{[^}]*display:\s*flex/);
      expect(styles).not.toMatch(/\.daystrip\s*\{[^}]*display:\s*grid/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // Days 4..6 of each window hold no entry at all. `entryCount` is the only
  // field that says so — before #780 these arrived as totalEggs 0, identical
  // to a day the farm recorded as having produced nothing.
  // #918 — `r.days` is now the combined 14-day array (index 0-13, both weeks
  // back to back), so `i % 7 > 3` targets days 4-6 of EACH week (indices 4-6
  // and 11-13) — the same six days the two-call fixture used to zero out.
  const withUnrecordedTail = () =>
    mockReport.mockImplementation((from, to) =>
      reportByWindow(today)(from, to).then((r) => ({
        ...r, days: r.days.map((d, i) => (i % 7 > 3 ? { ...d, totalEggs: 0, recordedFlocks: 0, missingFlocks: d.expectedFlocks } : d)),
      })));

  it("names the days that are not fully recorded, and averages over the rest", async () => {
    withUnrecordedTail();
    renderWithProviders(<Dashboard />);
    expect(await screen.findByRole("group", { name: /6 periods are not fully recorded\.$/ })).toBeInTheDocument();
  });

  // #780 — the branch that exists so the panel never announces a peak it has no
  // evidence for. It shipped unrendered by any test: disabling it left the whole
  // suite green while the label said "Peak 0, average 0".
  it("announces no peak and no average when nothing in the window was recorded", async () => {
    mockReport.mockImplementation((from, to) =>
      reportByWindow(today)(from, to).then((r) => ({
        ...r, periodHenDayPct: null,
        days: r.days.map((d) => ({ ...d, totalEggs: 0, recordedFlocks: 0, missingFlocks: d.expectedFlocks })),
      })));
    renderWithProviders(<Dashboard />);
    const strip = await screen.findByRole("group", {
      name: `Eggs per day, ${rangeSpan()}. No day in this window has an entry.`,
    });
    // No bars at all, and the scale shows a dash rather than a fabricated 0.
    expect(strip.querySelectorAll(".day > i")).toHaveLength(0);
    expect(strip.querySelectorAll(".day")).toHaveLength(14);
    // #918 — Peak and Avg are always sentences now, never hidden: the dash
    // states the absence, it does not omit the word.
    expect(screen.getByText("Peak —", { selector: ".trend-peak" })).toBeInTheDocument();
    expect(screen.getByText("No complete-day average", { selector: ".trend-avg" })).toBeInTheDocument();
  });

  // Recorded, but never by every house — so there is still no complete day to
  // take a peak or an average from, and saying so is a different sentence.
  // #916 — no complete day exists, so this now falls back to the largest
  // partial day's total (327, the fixture's own peak) rather than announcing
  // "no peak or average" over a window whose caption shows a real number.
  it("scales to the partial peak, and says so, when some flocks recorded every day but never all of them", async () => {
    mockReport.mockImplementation((from, to) =>
      reportByWindow(today)(from, to).then((r) => ({
        ...r, days: r.days.map((d) => ({ ...d, recordedFlocks: 1, expectedFlocks: 3, missingFlocks: 2 })),
      })));
    renderWithProviders(<Dashboard />);
    expect(await screen.findByRole("group", {
      name: `Eggs per day, ${rangeSpan()}. Peak 327, partial periods only. No period was recorded by every flock, so there is no average.`,
    })).toBeInTheDocument();
  });

  // A partly recorded day's total is a floor. It gets its own slot state and
  // its own sentence, and it must not drag the average down.
  it("marks a partly recorded day and keeps it out of the average", async () => {
    // `i % 7 === 6` — day 6 of EACH week in the combined 14-entry array.
    mockReport.mockImplementation((from, to) =>
      reportByWindow(today)(from, to).then((r) => ({
        ...r, days: r.days.map((d, i) => (i % 7 === 6 ? { ...d, recordedFlocks: 1, expectedFlocks: 3, missingFlocks: 2 } : d)),
      })));
    renderWithProviders(<Dashboard />);
    const strip = await screen.findByRole("group", { name: /^Eggs per day, / });
    expect(strip.querySelectorAll(".day-partial")).toHaveLength(2); // day 6 of each window
    const names = screen.getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"))
      .filter((n): n is string => n !== null && n.includes("of 3 flocks"));
    expect(names).toHaveLength(2);
    expect(names[0]).toMatch(/eggs, 1 of 3 flocks$/);
  });

  it("draws an empty slot for a day nobody recorded, and a stub for one that produced nothing", async () => {
    withUnrecordedTail();
    renderWithProviders(<Dashboard />);
    const strip = await screen.findByRole("group", { name: /^Eggs per day, / });
    expect(strip.querySelectorAll(".day")).toHaveLength(14);
    // 8 recorded days draw a bar; the 6 with no entry draw nothing.
    expect(strip.querySelectorAll(".day > i")).toHaveLength(8);
  });

  // The pair this issue exists for, on one screen: a day that recorded zero
  // keeps a 2% stub, a day nobody recorded has no bar at all. Before #780 both
  // drew the same nothing.
  it("draws a stub for a recorded zero beside the empty slot of an unrecorded day", async () => {
    mockReport.mockImplementation((from, to) =>
      reportByWindow(today)(from, to).then((r) => ({
        ...r, days: r.days.map((d, i) => (i % 7 > 3 ? { ...d, totalEggs: 0, recordedFlocks: i % 7 > 5 ? 0 : 1, missingFlocks: i % 7 > 5 ? d.expectedFlocks : 0 } : d)),
      })));
    renderWithProviders(<Dashboard />);
    const strip = await screen.findByRole("group", { name: /^Eggs per day, / });
    const heights = Array.from(strip.querySelectorAll(".day > i")).map((b) => (b as HTMLElement).style.height);
    // 8 days with real figures, plus days 4 and 5 of each window at the stub.
    expect(heights).toHaveLength(12);
    expect(heights.filter((h) => h === "2%")).toHaveLength(4);
    expect(strip.querySelectorAll(".day")).toHaveLength(14);
  });

  // The readout's plural selects on the EGG count, which is what the noun
  // beside it is. Selecting on the flock count rendered "1 eggs", and no test
  // used a partly recorded day holding exactly one egg, so the bug was
  // invisible to the whole suite.
  it("says '1 egg' on a partly recorded day that produced one", async () => {
    mockReport.mockImplementation((from, to) =>
      reportByWindow(today)(from, to).then((r) => ({
        ...r,
        days: r.days.map((d, i) => (i % 7 === 6 ? { ...d, totalEggs: 1, recordedFlocks: 1, expectedFlocks: 3, missingFlocks: 2 } : d)),
      })));
    renderWithProviders(<Dashboard />);
    await screen.findByRole("group", { name: /^Eggs per day, / });
    const names = screen.getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"))
      .filter((n): n is string => n !== null && n.includes("of 3 flocks"));
    expect(names).toHaveLength(2);
    expect(names[0]).toMatch(/ 1 egg, 1 of 3 flocks$/);
  });

  it("says 'no entry' for an unrecorded day rather than a count of zero", async () => {
    withUnrecordedTail();
    renderWithProviders(<Dashboard />);
    await screen.findByRole("group", { name: /^Eggs per day, / });
    const names = screen.getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"))
      .filter((n): n is string => n !== null && n.includes("–"));
    expect(names.filter((n) => n.endsWith("no entry"))).toHaveLength(6);
    expect(names.filter((n) => n.endsWith("0 eggs"))).toHaveLength(0);
  });

  it("shows a negative delta with the minus form, one decimal on both figures", async () => {
    // Index 14 is the plotted window's first day, carrying that window's whole
    // `ratedEggs` total (see `currentDays`). 1120/1400 = round(80.0,1); the
    // comparison window's 85.1 stays untouched, so the delta is 80.0-85.1.
    mockReport.mockImplementation((from, to) =>
      reportByWindow(today)(from, to).then((r) => ({
        ...r, days: r.days.map((d, i) => (i === 14 ? { ...d, ratedEggs: 1120 } : d)),
      })));
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("80.0%")).toBeInTheDocument();
    const delta = screen.getByText("−5.1 pts");
    expect(delta.className).toBe("trend-delta is-down");
  });

  // #943 — a hen-day figure above 100% is impossible and means a filing and
  // the bird ledger disagree. The card keeps the server's figure and flags it
  // rather than capping it to a number the report would not reproduce.
  it("flags a hen-day figure above 100% and leaves a plausible one unflagged", async () => {
    const flag = "Above 100%: more eggs were recorded than birds on the ledger. Check the flocks' bird counts.";
    // 1470/1400 = 105.0 on the plotted window; the comparison window's 85.1 stays.
    mockReport.mockImplementation((from, to) =>
      reportByWindow(today)(from, to).then((r) => ({
        ...r, days: r.days.map((d, i) => (i === 14 ? { ...d, ratedEggs: 1470 } : d)),
      })));
    const { unmount } = renderWithProviders(<Dashboard />);
    expect(await screen.findByText("105.0%")).toBeInTheDocument();
    expect(screen.getAllByLabelText(flag)).toHaveLength(1);
    unmount();

    mockReport.mockImplementation(reportByWindow(today));
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("87.4%")).toBeInTheDocument();
    expect(screen.queryByLabelText(flag)).toBeNull();
  });

  it("flags an excess that rounds to 100.0% and leaves exact equality unflagged", async () => {
    const flag = "Above 100%: more eggs were recorded than birds on the ledger. Check the flocks' bird counts.";
    // The plotted window's first day carries 10,000 hen-days beside the other
    // thirteen days' 100 each: 11,301 over 11,300 rounds to 100.0.
    const window = (ratedEggs: number) => (from: string, to: string) =>
      reportByWindow(today)(from, to).then((r) => ({
        ...r, days: r.days.map((d, i) => (i === 14 ? { ...d, ratedEggs, recordedHenDays: 10000 } : d)),
      }));
    mockReport.mockImplementation(window(11301));
    const { unmount } = renderWithProviders(<Dashboard />);
    expect(await screen.findByText("100.0%")).toBeInTheDocument();
    expect(screen.getAllByLabelText(flag)).toHaveLength(1);
    unmount();

    mockReport.mockImplementation(window(11300));
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("100.0%")).toBeInTheDocument();
    expect(screen.queryByLabelText(flag)).toBeNull();
  });

  it("renders — for a null hen-day figure, never 0, and keeps the delta neutral", async () => {
    // periodHenDayPct is null only once a week's OWN exposure is zero
    // (#918 — recomputed from `ratedEggs`/`recordedHenDays`, never taken at
    // face value from the mock's top-level field), so both are zeroed here.
    mockReport.mockImplementation((from, to) =>
      reportByWindow(today)(from, to).then((r) => ({
        ...r, days: r.days.map((d) => ({ ...d, ratedEggs: 0, recordedHenDays: 0 })),
      })));
    renderWithProviders(<Dashboard />);
    const kpi = await screen.findByText("—", { selector: ".trend-fig" });
    expect(kpi).toBeInTheDocument();
    expect(screen.getByText("—", { selector: ".trend-delta" }).className).toBe("trend-delta");
  });
});

describe("Dashboard Lay rate flock scope (#916/#918 fidelity round)", () => {
  // The single selector button, matching the approved mockup: its accessible
  // name is the eyebrow ("Flock") plus the current scope, joined by
  // aria-labelledby, so it changes with the scope rather than a caller
  // guessing at a separately-maintained label. Found by `aria-haspopup`
  // rather than by name text: a flock literally named "Flock f2" gives the
  // picker's own choice button that same "Flock " prefix once its dialog is
  // open, which a name-only query cannot tell apart from the trigger.
  const selectorButton = () => screen.getAllByRole("button")
    .find((b) => b.getAttribute("aria-haspopup") === "dialog") as HTMLElement;
  // #916 review — the picker is now the shared NamedEntityPicker/FlockPicker
  // (MUI Autocomplete), so results sit inside `role="listbox"`, not the
  // bespoke dialog's own `role="list"`; options are plain text nodes, not
  // buttons — matching NamedEntityPicker.test.tsx's own query convention.
  const openPicker = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(selectorButton());
    const listbox = await screen.findByRole("listbox", { hidden: true });
    // Discovery is server-paged and debounced (250ms), so the dialog opens
    // before its results do — wait for the debounced fetch to actually land.
    await waitFor(() => expect(within(listbox).queryAllByText(/^Flock /).length).toBeGreaterThan(0));
    return listbox;
  };
  // MUI's Dialog exit runs on real timers; the trigger stays aria-hidden (a
  // sibling of the still-closing modal, portalled outside it) until the
  // transition finishes, so any assertion reading the closed-state trigger
  // must wait for the dialog to actually leave the DOM first.
  const waitForPickerToClose = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  const boom = () => Promise.reject(new Error("down"));

  it("defaults to All flocks; the selector's accessible name and the context caption both say so", async () => {
    renderWithProviders(<Dashboard />);
    await todayTotal();
    expect(mockReport).toHaveBeenCalledWith(daysBefore(today, 28), daysBefore(today, 1), undefined, expect.any(AbortSignal));
    expect(selectorButton()).toHaveAccessibleName("Flock All flocks");
    // The context caption: "{count} accessible flocks · {range}" — the count
    // is the same 3 the other panels' fixture already assumes.
    expect(screen.getByText(/^3 accessible flocks · /)).toBeInTheDocument();
  });

  // The explicit test the fidelity round asked for: the trigger's own
  // accessible name tracks the scope, not just the visible text.
  it("the selector's accessible name reflects the scope after a pick", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    await todayTotal();
    const listbox = await openPicker(user);
    await user.click(within(listbox).getByText("Flock f2"));
    await waitForPickerToClose();
    expect(selectorButton()).toHaveAccessibleName("Flock Flock f2");
  });

  // #918 P2 review — an independent reviewer found that reopening the picker
  // after a pick marked NOTHING as the active scope: the previously picked
  // flock's own row read `aria-selected="false"` and the pinned "All flocks"
  // choice read `aria-pressed="false"`, because Dashboard never told the
  // shared engine what was already committed, so it always mounted with
  // `value=null`. The shared `Dialog` unmounts its children on close (MUI's
  // default `keepMounted={false}`), so every reopen is a genuinely fresh
  // engine mount — this is not a live-update bug, it is a missing seed at
  // mount time. Both states are covered: a specific flock, and All flocks.
  it("marks the previously picked flock as the active option when the picker is reopened", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    await todayTotal();
    const firstOpen = await openPicker(user);
    await user.click(within(firstOpen).getByText("Flock f2"));
    await waitForPickerToClose();

    const reopened = await openPicker(user);
    const f2Row = within(reopened).getByText("Flock f2").closest("li");
    expect(f2Row).toHaveAttribute("aria-selected", "true");
    // The mockup's pinned choice is the OTHER half of the same indicator:
    // a flock is scoped, so "All flocks" must not also read as active.
    expect(screen.getByRole("button", { name: /^All flocks/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("marks All flocks as the active choice when the picker is reopened after clearing a flock pick", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    await todayTotal();
    // Scope to a flock first, so reopening after picking All flocks again is
    // a genuine transition back, not just the untouched default scope.
    const firstOpen = await openPicker(user);
    await user.click(within(firstOpen).getByText("Flock f2"));
    await waitForPickerToClose();

    await openPicker(user);
    await user.click(screen.getByRole("button", { name: /^All flocks/ }));
    await waitForPickerToClose();

    const reopened = await openPicker(user);
    expect(screen.getByRole("button", { name: /^All flocks/ })).toHaveAttribute("aria-pressed", "true");
    const f2Row = within(reopened).getByText("Flock f2").closest("li");
    expect(f2Row).toHaveAttribute("aria-selected", "false");
  });

  // #918 P2 review — the fix threads the committed flock through
  // `controlledCommitted`, which is also how every other `FlockPicker`
  // caller in the app pre-fills the search field with the committed name on
  // open (#735's own focus effect then select-alls it). That is the
  // documented, standard behaviour for a controlled picker, but it was
  // never exercised for THIS screen, whose bespoke predecessor forced the
  // field blank on every open. Asserted directly against the real `<input>`
  // rather than assumed: the search box DOES seed with the flock's name,
  // exactly as Daily Entry's/Expenses' own committed pickers already do —
  // and the RESULTS are not narrowed by it, because the engine's discovery
  // query is a separate field the sync never touches.
  it("seeds the reopened search field with the committed flock's name, matching every other FlockPicker caller — and does not narrow the results by it", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    await todayTotal();
    const firstOpen = await openPicker(user);
    await user.click(within(firstOpen).getByText("Flock f2"));
    await waitForPickerToClose();

    const reopened = await openPicker(user);
    expect(screen.getByRole("combobox", { name: "Search accessible flocks" })).toHaveValue("Flock f2");
    // Still the full, unfiltered list — not narrowed to matches of "Flock f2".
    expect(within(reopened).getByText("Flock f1")).toBeInTheDocument();
  });

  // #918 P2 review — seeding `controlledCommitted` (above) makes the shared
  // engine's own footer "Clear" link appear once a flock is scoped, which it
  // never did before (the link is gated on a non-null committed entity, and
  // Dashboard never had one). Left unwired, clicking it would reset the
  // ENGINE's own internal selection without touching Dashboard's `scope`,
  // reopening a version of the same desync this fix closes — so `onClear` is
  // wired to the identical reset "All flocks" already performs.
  it("treats the newly-visible Clear link the same as picking All flocks", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    await todayTotal();
    const firstOpen = await openPicker(user);
    await user.click(within(firstOpen).getByText("Flock f2"));
    await waitForPickerToClose();

    await openPicker(user);
    await user.click(screen.getByRole("button", { name: "Clear" }));
    await waitForPickerToClose();
    expect(selectorButton()).toHaveAccessibleName("Flock All flocks");
  });

  // The mockup's #allChoice sits ABOVE .choices, never a row inside it.
  it("keeps the All flocks choice outside the scrolling results list", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    await todayTotal();
    const listbox = await openPicker(user);
    const allFlocksChoice = screen.getByRole("button", { name: /^All flocks/ });
    expect(within(listbox).queryByText(/^All flocks/)).toBeNull();
    expect(listbox.contains(allFlocksChoice)).toBe(false);
  });

  it("renders the strip's three-item legend, Complete/Partial/No entry", async () => {
    renderWithProviders(<Dashboard />);
    const trendPanel = await panel("Lay rate trend");
    await within(trendPanel).findByRole("group", { name: /^Eggs per day/ });
    const items = within(trendPanel).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual(["Complete", "Partial", "No entry"]);
  });

  // Mockup DOM order: scope, context, scale+dock+strip+rule+legend, THEN the
  // hen-day KPI — moved from the top of the card to the bottom.
  it("renders the hen-day KPI after the strip, not before it", async () => {
    renderWithProviders(<Dashboard />);
    const trendPanel = await panel("Lay rate trend");
    const strip = await within(trendPanel).findByRole("group", { name: /^Eggs per day/ });
    const kpi = trendPanel.querySelector(".trend-kpi");
    expect(kpi).not.toBeNull();
    expect(strip.compareDocumentPosition(kpi!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("scopes the whole card to a picked flock, then back to All flocks — never touching the other panels", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    await todayTotal();
    mockReport.mockClear();
    mockEntries.mockClear();

    const listbox = await openPicker(user);
    // Scoped to the listbox: "Flock f2" also names the Today row's own
    // link, ambiguous under a plain, unscoped query.
    await user.click(within(listbox).getByText("Flock f2"));
    await waitForPickerToClose();

    await waitFor(() => expect(mockReport).toHaveBeenCalledWith(
      daysBefore(today, 28), daysBefore(today, 1), "f2", expect.any(AbortSignal)));
    expect(selectorButton()).toHaveAccessibleName("Flock Flock f2");
    // Today's collection panel does not refetch on a Lay rate scope change.
    expect(mockEntries).not.toHaveBeenCalled();

    mockReport.mockClear();
    await openPicker(user);
    await user.click(screen.getByRole("button", { name: /^All flocks/ }));
    await waitForPickerToClose();
    await waitFor(() => expect(mockReport).toHaveBeenCalledWith(
      daysBefore(today, 28), daysBefore(today, 1), undefined, expect.any(AbortSignal)));
    expect(selectorButton()).toHaveAccessibleName("Flock All flocks");
  });

  // #918 — Codex review, P2-1. `yesterdayByClose` (Morning collection's own
  // caption) used to derive from the SAME scoped `trend` the Lay rate card
  // reads, so picking a flock changed a DIFFERENT panel's figure — the exact
  // violation SELECTION.md's "Other dashboard panels do not change" names.
  // The prior "never touching the other panels" test above only asserted
  // that `mockEntries` was not REFETCHED; it never read the Morning
  // collection panel's own DISPLAYED figure, so it passed on the buggy code.
  // This asserts the rendered caption directly, before and after a pick.
  it("keeps the Morning collection panel's yesterday caption farm-wide when a flock is scoped", async () => {
    const user = userEvent.setup();
    // The always-farm-wide single-day fetch (300) is deliberately the ONLY
    // thing this test controls — the scoped trend fetch itself falls
    // through to the default fixture regardless of which flock is picked,
    // because this test's claim is about the OTHER panel entirely.
    mockReport.mockImplementation((from, to) => {
      if (from === to) return Promise.resolve(report(null, [day(daysBefore(today, 1), 300)]));
      return reportByWindow(today)(from, to);
    });

    renderWithProviders(<Dashboard />);
    await todayTotal();
    expect(await screen.findByText("Yesterday by close: 300")).toBeInTheDocument();

    const listbox = await openPicker(user);
    await user.click(within(listbox).getByText("Flock f2"));
    await waitForPickerToClose();
    await waitFor(() => expect(selectorButton()).toHaveAccessibleName("Flock Flock f2"));

    // FAILING BEFORE THE FIX: the caption used to read "Yesterday by close:
    // 100" here — f2's own scoped figure — instead of the untouched 300.
    expect(screen.getByText("Yesterday by close: 300")).toBeInTheDocument();
  });

  // #918 — Codex review, P3-5. `listFlocks` caps at MAX_PAGE (500); a farm
  // with 501 accessible flocks reads as exactly 500 both in the context
  // caption and the picker's own pinned "All flocks" choice, presenting a
  // truncated count as if it were exact.
  // a full first page is no longer truncation: the
  // panel asks for the next one. Truncation is now the drain's own ceiling,
  // and only there does the count become a lower bound.
  it("counts a farm of exactly one server page exactly, having asked for the page after it", async () => {
    mockFlocks.mockImplementation((params) => Promise.resolve(
      (params?.offset ?? 0) === 0 ? Array.from({ length: 500 }, (_, i) => flock(`f${i}`, "Active")) : [],
    ));
    renderWithProviders(<Dashboard />);
    await todayTotal();
    expect(await screen.findByText(/^500 accessible flocks · /)).toBeInTheDocument();
    expect(screen.queryByText(/^500\+ accessible flocks · /)).not.toBeInTheDocument();
    expect(mockFlocks.mock.calls.map(([p]) => p?.offset ?? 0)).toEqual([0, 500]);
  });

  it("presents the accessible count as a lower bound once the drain hits its ceiling", async () => {
    const user = userEvent.setup();
    const page = Array.from({ length: 500 }, (_, i) => flock(`f${i}`, "Active"));
    mockFlocks.mockImplementation((params) =>
      Promise.resolve(page.map((f) => ({ ...f, id: `${f.id}-${params?.offset ?? 0}` }))));
    renderWithProviders(<Dashboard />);
    await todayTotal();
    expect(await screen.findByText(/^10000\+ accessible flocks · /)).toBeInTheDocument();

    await openPicker(user);
    expect(screen.getByText("10000+ accessible flocks")).toBeInTheDocument();
  });

  // #916 SELECTION.md — the only-one-flock view must report the SAME figures
  // as picking that flock out of a longer list: both derive `flockId` through
  // the identical code path (`soleFlockId` folds into the picker's own
  // scope), so this pins the observable half of that parity — the exact same
  // `getProductionReport` call, not a second "just show everything" branch.
  it("shows the sole accessible flock as plain text, with no picker, and scopes to it exactly as a manual pick would", async () => {
    mockFlocks.mockResolvedValue([flock("f1", "Active")]);
    renderWithProviders(<Dashboard />);
    const trendPanel = await panel("Lay rate trend");
    expect(within(trendPanel).getByText("Flock f1")).toBeInTheDocument();
    expect(within(trendPanel).queryByRole("button", { name: /All flocks/ })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("button").some((b) => b.getAttribute("aria-haspopup") === "dialog")).toBe(false);
    await waitFor(() => expect(mockReport).toHaveBeenCalledWith(
      daysBefore(today, 28), daysBefore(today, 1), "f1", expect.any(AbortSignal)));
  });

  // #918 — Codex review, finding 3. `cancelled` is what stops a stale scope's
  // late response from overwriting a newer one; nothing in the suite
  // exercised the race directly. Mutation-verified: deleting the `if
  // (cancelled) return;` line in Dashboard.tsx's trend effect turns this red
  // (the stale "all flocks" figures land last and overwrite "Flock f2"'s),
  // confirmed locally then reverted.
  it("keeps the newer scope's figures when an older scope's request resolves later", async () => {
    const user = userEvent.setup();
    // `from !== to` excludes the Morning collection panel's own single-day
    // yesterday-close fetch, which also carries no flockId and is left
    // pending forever here — irrelevant to this race, harmless unresolved.
    const pending: { from: string; to: string; flockId: string | undefined; resolve: (r: ProductionReport) => void }[] = [];
    mockReport.mockImplementation((from, to, flockId) => new Promise((resolve) => {
      pending.push({ from, to, flockId, resolve });
    }));

    renderWithProviders(<Dashboard />);
    await todayTotal();
    // The initial "all flocks" scope's ONE combined 14-day request (#918).
    await waitFor(() => expect(pending.filter((p) => p.flockId === undefined && p.from !== p.to)).toHaveLength(1));
    const allRequest = pending.filter((p) => p.flockId === undefined && p.from !== p.to)[0]!;

    const listbox = await openPicker(user);
    await user.click(within(listbox).getByText("Flock f2"));
    await waitForPickerToClose();
    await waitFor(() => expect(pending.filter((p) => p.flockId === "f2")).toHaveLength(1));
    const f2Request = pending.filter((p) => p.flockId === "f2")[0]!;

    // The NEWER scope (f2) resolves first, as it would for an ordinary fast
    // response landing after a slow stale one is already in flight.
    f2Request.resolve(fortnightFor(today));
    await screen.findByText("87.4%"); // fortnightFor's current-week hen-day figure

    // The STALE "all flocks" request resolves late, with a figure that would
    // be obviously wrong if it landed. Its own AbortController is already
    // aborted by the scope change, so this settlement is dropped before it
    // is ever split or rendered — proving the abort, not just a stale value.
    allRequest.resolve(report(1.2, [day("2026-01-01", 1)]));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.getByText("87.4%")).toBeInTheDocument();
    expect(screen.queryByText("1.2%")).not.toBeInTheDocument();
    expect(selectorButton()).toHaveAccessibleName("Flock Flock f2");
  });

  // #918 — Codex review, P2-3. A superseded production request used to be
  // merely IGNORED (the `cancelled` flag), not cancelled — it stayed in
  // flight and could hold one of the account's report-concurrency permits
  // until it timed out on its own. Mutation-verified: reverting the trend
  // effect's cleanup to a bare `cancelled = true` flag (no `controller.abort()`)
  // turns this red, confirmed locally then reverted.
  it("aborts a superseded production request on a scope change, rather than only ignoring its result", async () => {
    const user = userEvent.setup();
    const signals: AbortSignal[] = [];
    mockReport.mockImplementation((_from, _to, _flockId, signal) => {
      if (signal) signals.push(signal);
      return new Promise<ProductionReport>(() => {}); // never settles; only `signal.aborted` is under test
    });

    renderWithProviders(<Dashboard />);
    await todayTotal();
    await waitFor(() => expect(signals).toHaveLength(1)); // the initial "all flocks" scope's one combined request

    const listbox = await openPicker(user);
    await user.click(within(listbox).getByText("Flock f2"));
    await waitForPickerToClose();

    // FAILING BEFORE THE FIX: this stayed unaborted, sitting in flight.
    await waitFor(() => expect(signals[0]!.aborted).toBe(true));
  });

  // #916 review — the picker's own discovery mechanics (server paging,
  // debounce timing, stale-response rejection) are the shared engine's,
  // already covered by NamedEntityPicker.test.tsx/namedEntityPicker.p1.test.tsx.
  // What stays here is WIRING: the dialog renders when triggered and a pick
  // updates the card, already covered by "scopes the whole card to a picked
  // flock..." above.

  // #918 — Codex review, round 3, finding 2. `trendOutcomeRef`/`panelsOutcomeRef`
  // used to keep the FIRST-EVER outcome, so an early total failure raised a
  // permanent page error even once a later refresh (a role change flipping
  // `canSeeSales`, the same trigger the code comment names) produced a fresh
  // success. Both are now keyed by `loadGenRef`, bumped once per genuine new
  // load. Mounts Dashboard directly under a hand-built AuthContext so the
  // SAME mounted component sees the role change, rather than a fresh mount
  // that would reset every ref and prove nothing about staleness.
  it("clears a page-level error once a later refresh succeeds — the rollover case", async () => {
    for (const m of [mockFlocks, mockEntries, mockStock, mockReport]) m.mockImplementation(boom);
    const { rerender } = render(
      <MemoryRouter>
        <AuthOverride role="ReadOnly"><Dashboard /></AuthOverride>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Could not load dashboard. Is the API up?")).toBeInTheDocument();

    mockFlocks.mockResolvedValue([flock("f1", "Active")]);
    mockEntries.mockResolvedValue([]);
    mockStock.mockResolvedValue(STOCK);
    mockOrders.mockResolvedValue([]);
    mockReport.mockImplementation(reportByWindow(today));
    rerender(
      <MemoryRouter>
        <AuthOverride role="Admin"><Dashboard /></AuthOverride>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText("Could not load dashboard. Is the API up?")).not.toBeInTheDocument());
    expect(await screen.findByText("87.4%")).toBeInTheDocument();
  });

  // #918 — Codex review, round 4, finding 2. The rollover test above changes
  // the ROLE alone, but its second generation also happens to drop to a sole
  // flock — which changes `soleFlockId` too, and that alone was already
  // enough to rerun the trend effect before this fix. This test holds THREE
  // flocks across both generations, so `soleFlockId` stays null throughout
  // and `canSeeSales` is the only thing that changes: without `canSeeSales`
  // in the trend effect's own deps, no trend outcome is ever recorded for
  // the second generation, and a genuine total failure there is silently
  // swallowed rather than reported. Mutation-verified: dropping
  // `canSeeSales` from that effect's dependency array turns this red
  // (the error never appears), confirmed locally then reverted.
  it("reruns production on a role change alone, so a genuine total failure in the new generation is still reported", async () => {
    mockFlocks.mockResolvedValue([flock("f1", "Active"), flock("f2", "Active"), flock("f3", "Active")]);
    mockEntries.mockResolvedValue([]);
    mockStock.mockResolvedValue(STOCK);
    mockOrders.mockResolvedValue([]);
    mockReport.mockImplementation(reportByWindow(today));
    const { rerender } = render(
      <MemoryRouter>
        <AuthOverride role="Admin"><Dashboard /></AuthOverride>
      </MemoryRouter>,
    );
    expect(await screen.findByText("87.4%")).toBeInTheDocument(); // healthy first generation

    for (const m of [mockFlocks, mockEntries, mockStock, mockReport]) m.mockImplementation(boom);
    rerender(
      <MemoryRouter>
        <AuthOverride role="ReadOnly"><Dashboard /></AuthOverride>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Could not load dashboard. Is the API up?")).toBeInTheDocument();
  });

  // #918 — Codex review, round 3, finding 4. A failed flock-list read used to
  // render as "0 accessible flocks" / "No matching flocks" — indistinguishable
  // from a genuinely empty farm. It now shows the existing panel-error
  // pattern with a Retry that re-issues only this read.
  it("shows the flock list as unavailable, not an empty farm, when the flock read fails; Retry recovers it", async () => {
    const user = userEvent.setup();
    mockFlocks.mockRejectedValueOnce(new Error("down"));
    renderWithProviders(<Dashboard />);
    const trendPanel = await panel("Lay rate trend");
    expect(await within(trendPanel).findByText("Could not load the flock list.")).toBeInTheDocument();
    expect(within(trendPanel).queryByText(/accessible flocks ·/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Flock /i })).not.toBeInTheDocument();

    // #918 — Codex review, round 4, finding 4. Retry used to clear
    // `flocksFailed` the instant it was clicked, before the retried read
    // settled, so the card briefly rendered the ordinary selector reading
    // "0 accessible flocks" — indistinguishable from a genuinely empty farm.
    // A deferred response holds that gap open long enough to assert the
    // unavailable state (Retry now disabled, showing the shared "loading"
    // label) stays up across it.
    let resolveRetry: ((f: Flock[]) => void) | null = null;
    mockFlocks.mockImplementationOnce(() => new Promise((resolve) => { resolveRetry = resolve; }));
    await user.click(within(trendPanel).getByRole("button", { name: "Retry" }));

    expect(within(trendPanel).getByText("Could not load the flock list.")).toBeInTheDocument();
    const retryButton = within(trendPanel).getByRole("button", { name: "Loading…" });
    expect(retryButton).toBeDisabled();
    expect(within(trendPanel).queryByText(/accessible flocks ·/)).not.toBeInTheDocument();

    resolveRetry!([flock("f1", "Active"), flock("f2", "Active"), flock("f3", "Active")]);
    expect(await within(trendPanel).findByText(/^3 accessible flocks · /)).toBeInTheDocument();
    expect(within(trendPanel).queryByText("Could not load the flock list.")).not.toBeInTheDocument();
  });
});

describe("Dashboard stock bar (#654, INV-4)", () => {
  it("renders the grade bands with exact widths and a ledger row per grade, totalling the Stock screen's figure", async () => {
    renderWithProviders(<Dashboard />);
    const stock = await panel("Stock");
    await within(stock).findByText("1,560");
    const spans = Array.from(stock.querySelectorAll(".meter-stack > span")) as HTMLElement[];
    expect(spans.map((s) => [s.style.width, s.className])).toEqual([["79.5%", "grade-1"], ["20.5%", "grade-2"]]);
    // The ledger, not the band, is what names a grade and carries its share.
    const table = within(stock).getByRole("table", { name: "Stock by grade" });
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Grade", "Count", "Share"]);
    const rows = within(table).getAllByRole("row").slice(1).map((row) => Array.from(row.children).map((cell) => cell.textContent));
    expect(rows).toEqual([["Grade A", "1,240", "79.5%"], ["Grade B", "320", "20.5%"]]);
    expect(within(stock).queryByText(/restricted/)).not.toBeInTheDocument();
  });

  it("shows the restricted line only when something is restricted", async () => {
    mockStock.mockResolvedValue([{ ...STOCK[0], restricted: 12 }, STOCK[1]]);
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("12 restricted")).toBeInTheDocument();
  });

  it("says 'egg available' — singular — when exactly one egg is in stock", async () => {
    mockStock.mockResolvedValue([{ eggGradeId: "g1", gradeName: "Grade A", available: 1, restricted: 0, lowStockFloor: null, belowFloor: false }]);
    renderWithProviders(<Dashboard />);
    const stock = await panel("Stock");
    expect(stock.querySelector(".stock-total")?.textContent).toBe("1 egg available");
  });

  it("still renders a restricted-only stock (0 available, 4 restricted) — that is not the empty state", async () => {
    mockStock.mockResolvedValue([{ eggGradeId: "g1", gradeName: "Grade A", available: 0, restricted: 4, lowStockFloor: null, belowFloor: false }]);
    renderWithProviders(<Dashboard />);
    const stock = await panel("Stock");
    expect(await within(stock).findByText("4 restricted")).toBeInTheDocument();
    expect(stock.querySelector(".stock-total")?.textContent).toBe("0 eggs available");
    expect(stock.querySelectorAll(".meter-stack > span")).toHaveLength(0);
    // The ledger names the grade even at zero. Only the bar drops it — a
    // zero-width span draws nothing.
    const table = within(stock).getByRole("table", { name: "Stock by grade" });
    expect(within(table).getAllByRole("row").slice(1).map((row) => Array.from(row.children).map((c) => c.textContent)))
      .toEqual([["Grade A", "0", "0.0%"]]);
    expect(within(stock).queryByText("No stock yet — record and submit a daily entry.")).not.toBeInTheDocument();
  });
});

// #911 — the low-stock fact in the morning brief and the mark on the stock
// ledger. The fact comes from the stock read, beside the house facts rather
// than inside them, so each survives the other's failure.
describe("Dashboard low-stock floors (#911)", () => {
  const below = (name: string, available: number, floor: number): StockRow =>
    ({ eggGradeId: name, gradeName: name, available, restricted: 0, lowStockFloor: floor, belowFloor: true });

  it("names the one short grade in the brief and links it to Stock", async () => {
    mockStock.mockResolvedValue([STOCK[0], below("Cracked", 1500, 2000)]);
    renderWithProviders(<Dashboard />);
    const brief = await screen.findByRole("region", { name: "Morning brief" });

    const fact = within(brief).getByRole("link", { name: "Cracked stock is 500 below floor" });
    expect(fact).toHaveAttribute("href", "/stock");
  });

  it("counts them instead once more than one grade is short", async () => {
    mockStock.mockResolvedValue([below("Cracked", 1500, 2000), below("Small", 4320, 5000)]);
    renderWithProviders(<Dashboard />);
    const brief = await screen.findByRole("region", { name: "Morning brief" });

    expect(within(brief).getByText("2 grades below floor")).toBeInTheDocument();
    expect(within(brief).queryByText(/Cracked stock is/)).not.toBeInTheDocument();
  });

  it("keeps the house facts beside the low-stock fact", async () => {
    mockFlocks.mockResolvedValue([flock("f1", "Active"), flock("f2", "Active")]);
    mockEntries.mockResolvedValue([entry("f1", "Submitted", 178)]); // f2 missing
    mockStock.mockResolvedValue([below("Cracked", 1500, 2000)]);
    renderWithProviders(<Dashboard />);

    expect(await screen.findByText("Flock f2 not recorded")).toBeInTheDocument();
    expect(screen.getByText("Cracked stock is 500 below floor")).toBeInTheDocument();
  });

  it("drops the fact when the stock read fails, and keeps the house facts", async () => {
    mockFlocks.mockResolvedValue([flock("f1", "Active"), flock("f2", "Active")]);
    mockEntries.mockResolvedValue([entry("f1", "Submitted", 178)]);
    mockStock.mockRejectedValue(new Error("down"));
    renderWithProviders(<Dashboard />);

    expect(await screen.findByText("Flock f2 not recorded")).toBeInTheDocument();
    expect(screen.queryByText(/below floor/)).not.toBeInTheDocument();
  });

  it("marks the ledger row of a grade that has run out", async () => {
    // The case the floor exists for: nothing left to sell. Built off the bar's
    // segments, the row vanished from the ledger and left the brief's fact
    // with nothing to point at.
    mockStock.mockResolvedValue([STOCK[0], below("Cracked", 0, 2000)]);
    renderWithProviders(<Dashboard />);
    const stock = await panel("Stock");

    const table = within(stock).getByRole("table", { name: "Stock by grade" });
    expect(within(table).getByRole("img", { name: "Cracked is below its low-stock floor" }))
      .toBeInTheDocument();
    expect(within(table).getAllByRole("row").slice(1).map((row) => Array.from(row.children).map((c) => c.textContent)))
      .toEqual([["Grade A", "1,240", "100.0%"], ["Cracked", "0", "0.0%"]]);
  });

  it("keeps the ledger when every grade is empty", async () => {
    mockStock.mockResolvedValue([below("Cracked", 0, 2000), below("Small", 0, 5000)]);
    renderWithProviders(<Dashboard />);
    const stock = await panel("Stock");

    const table = within(stock).getByRole("table", { name: "Stock by grade" });
    expect(within(table).getAllByRole("row")).toHaveLength(3); // header + two grades
    expect(stock.querySelectorAll(".meter-stack > span")).toHaveLength(0);
    expect(within(stock).getByText("2 grades are below their low-stock floor")).toBeInTheDocument();
  });

  it("drops a stale warning when a later stock read fails", async () => {
    // A warning is a claim about the farm right now, so a stock read that
    // failed must not leave the previous one's claim on screen. The house
    // facts come from their own read and stay.
    const user = userEvent.setup();
    mockFlocks
      .mockRejectedValueOnce(new Error("flock list down"))
      .mockResolvedValue([flock("f1", "Active"), flock("f2", "Active")]);
    mockEntries.mockResolvedValue([entry("f1", "Submitted", 178)]); // f2 missing
    mockStock
      .mockResolvedValueOnce([STOCK[0], below("Cracked", 1500, 2000)])
      .mockRejectedValue(new Error("stock down"));

    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("Cracked stock is 500 below floor")).toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Flock f2 not recorded")).toBeInTheDocument();
    expect(screen.queryByText(/below floor/)).not.toBeInTheDocument();
    const stock = await panel("Stock");
    expect(within(stock).getByText("Could not load.")).toBeInTheDocument();
    expect(within(stock).queryByRole("table", { name: "Stock by grade" })).not.toBeInTheDocument();
  });

  it("marks the ledger row and captions the panel without relying on colour", async () => {
    mockStock.mockResolvedValue([STOCK[0], below("Cracked", 1500, 2000)]);
    renderWithProviders(<Dashboard />);
    const stock = await panel("Stock");

    const table = within(stock).getByRole("table", { name: "Stock by grade" });
    expect(within(table).getByRole("img", { name: "Cracked is below its low-stock floor" }))
      .toBeInTheDocument();
    expect(within(table).queryByRole("img", { name: /Grade A/ })).not.toBeInTheDocument();
    expect(within(stock).getByText("Cracked stock is 500 below its 2,000 floor")).toBeInTheDocument();
  });
});

// One rejection at a time: the failed panel shows the panel error, every other
// panel still shows its real figures, and no zero appears where the failed
// figure would be (INV-1).
describe("Dashboard degrades one panel at a time (#654, INV-1)", () => {
  const boom = () => Promise.reject(new Error("down"));
  const asSales = { token: { sub: "u1", role: "Sales" } };
  const expectOthersIntact = async (except: "today" | "trend" | "stock" | "sales") => {
    if (except !== "today") expect(await todayTotal()).toBe("178");
    if (except !== "trend") expect(await screen.findByText("87.4%")).toBeInTheDocument();
    if (except !== "stock") expect(await screen.findByText("1,560")).toBeInTheDocument();
    if (except !== "sales") expect(await screen.findByText("No orders yet.")).toBeInTheDocument();
  };

  it("flocks failed → Today panel errors, others intact", async () => {
    mockFlocks.mockImplementation(boom);
    renderWithProviders(<Dashboard />, asSales);
    expect(within(await panel("Today")).getByText("Could not load.")).toBeInTheDocument();
    expect(screen.queryByText("Today so far")).not.toBeInTheDocument();
    await expectOthersIntact("today");
  });
  it("entries failed → Today panel errors, others intact", async () => {
    mockEntries.mockImplementation(boom);
    renderWithProviders(<Dashboard />, asSales);
    expect(within(await panel("Today")).getByText("Could not load.")).toBeInTheDocument();
    expect(screen.queryByText("Today so far")).not.toBeInTheDocument();
    await expectOthersIntact("today");
  });
  // #918 — Codex review: the current and previous weeks used to be two
  // separate requests, each independently failable; folding them into one
  // `daysBefore(today,14)..daysBefore(today,1)` call means a production
  // failure now always fails BOTH weeks together, so there is only one
  // failure mode left to test, not two.
  it("the production report failed → trend panel errors, others intact", async () => {
    mockReport.mockImplementation(boom);
    renderWithProviders(<Dashboard />, asSales);
    expect(within(await panel("Lay rate trend")).getByText("Could not load.")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByText(/Hen-day/)).not.toBeInTheDocument();
    await expectOthersIntact("trend");
  });
  it("stock failed → Stock panel errors, others intact", async () => {
    mockStock.mockImplementation(boom);
    renderWithProviders(<Dashboard />, asSales);
    expect(within(await panel("Stock")).getByText("Could not load.")).toBeInTheDocument();
    expect(screen.queryByText(/eggs available/)).not.toBeInTheDocument();
    await expectOthersIntact("stock");
  });
  it("orders failed → Recent sales panel errors, others intact", async () => {
    mockOrders.mockImplementation(boom);
    renderWithProviders(<Dashboard />, asSales);
    expect(within(await panel("Recent sales")).getByText("Could not load.")).toBeInTheDocument();
    await expectOthersIntact("sales");
  });
  it("every issued fetch failed → the page-level message, not four panel errors", async () => {
    for (const m of [mockFlocks, mockEntries, mockStock, mockOrders]) m.mockImplementation(boom);
    mockReport.mockImplementation(boom);
    renderWithProviders(<Dashboard />, asSales);
    expect(await screen.findByText("Could not load dashboard. Is the API up?")).toBeInTheDocument();
    expect(screen.queryByText("Could not load.")).not.toBeInTheDocument();
  });

  // #918 — Codex review, finding 2. The production report became its own
  // effect (#916) so a scope change never re-fetches the other four; the
  // page-level "everything failed" gate has to keep watching BOTH effects,
  // or a farm where only the four failed would hide an already-loaded Lay
  // rate card behind the full-page error the four alone used to justify.
  it("the OTHER four failing does not hide a Lay rate card the production report loaded successfully", async () => {
    for (const m of [mockFlocks, mockEntries, mockStock, mockOrders]) m.mockImplementation(boom);
    renderWithProviders(<Dashboard />, asSales);
    // The page itself renders — not the full-page error — and the Lay rate
    // card carries real, successfully-fetched figures.
    expect(await screen.findByText("87.4%")).toBeInTheDocument();
    expect(screen.queryByText("Could not load dashboard. Is the API up?")).not.toBeInTheDocument();
    // The four that genuinely failed still show their own panel errors —
    // "degrades one panel at a time" holds even when three of the four are
    // the SAME failure.
    expect(within(await panel("Today")).getByText("Could not load.")).toBeInTheDocument();
    expect(within(await panel("Stock")).getByText("Could not load.")).toBeInTheDocument();
  });

  // #918 — Retry used to update `flocks`/`flocksFailed` but never the panels
  // outcome, so the ORIGINAL "all four panels failed" record survived a
  // successful retry and the page-level gate hid a dashboard that had just
  // recovered. Retry now re-runs the panels batch, which decides that verdict
  // freshly.
  it("keeps the recovered dashboard up after Retry, even when the auto-triggered sole-flock production read then fails", async () => {
    const user = userEvent.setup();
    for (const m of [mockFlocks, mockEntries, mockStock, mockOrders]) m.mockImplementation(boom);
    renderWithProviders(<Dashboard />, asSales);
    expect(await screen.findByText("87.4%")).toBeInTheDocument(); // the setup above's own healthy state
    const trendPanel = await panel("Lay rate trend");
    await within(trendPanel).findByText("Could not load the flock list.");

    mockFlocks.mockResolvedValueOnce([flock("f1", "Active")]); // Retry recovers exactly one flock
    mockReport.mockImplementation(boom); // the auto-triggered sole-flock read then fails
    await user.click(within(trendPanel).getByRole("button", { name: "Retry" }));

    // FAILING BEFORE THE FIX: the whole dashboard used to disappear behind
    // "Could not load dashboard..." here, hiding the selector that just
    // recovered.
    await waitFor(() => expect(within(trendPanel).getByText("Could not load.")).toBeInTheDocument());
    expect(screen.queryByText("Could not load dashboard. Is the API up?")).not.toBeInTheDocument();
    expect(within(await panel("Today")).getByText("Could not load.")).toBeInTheDocument();
  });

  // "Everything failed" is a verdict on a FINISHED batch. With the retried
  // batch still in flight, the previous batch's verdict must not be paired
  // with a production read that fails in the gap.
  it("reaches no page-level verdict while a Retry batch is still in flight", async () => {
    const user = userEvent.setup();
    for (const m of [mockFlocks, mockEntries, mockStock, mockOrders]) m.mockImplementation(boom);
    renderWithProviders(<Dashboard />, asSales);
    expect(await screen.findByText("87.4%")).toBeInTheDocument();
    const trendPanel = await panel("Lay rate trend");
    await within(trendPanel).findByText("Could not load the flock list.");

    mockFlocks.mockResolvedValueOnce([flock("f1", "Active")]); // one flock, so production is read again for it
    mockStock.mockImplementation(() => new Promise(() => {})); // and the batch never finishes
    mockReport.mockImplementation(boom);
    await user.click(within(trendPanel).getByRole("button", { name: "Retry" }));

    await waitFor(async () =>
      expect(within(await panel("Lay rate trend")).getByText("Could not load.")).toBeInTheDocument());
    expect(screen.queryByText("Could not load dashboard. Is the API up?")).not.toBeInTheDocument();
  });

  it("every issued fetch failed for a ReadOnly user too — the inert sales placeholder does not count as a success", async () => {
    for (const m of [mockFlocks, mockEntries, mockStock]) m.mockImplementation(boom);
    mockReport.mockImplementation(boom);
    renderWithProviders(<Dashboard />, { token: { sub: "u1", role: "ReadOnly" } });
    expect(await screen.findByText("Could not load dashboard. Is the API up?")).toBeInTheDocument();
    expect(screen.queryByText("Could not load.")).not.toBeInTheDocument();
    expect(mockOrders).not.toHaveBeenCalled();
  });

  // #1167 — the verdict chain used to end without a rejection handler, so a
  // throw inside the verdict surfaced only as an unhandled rejection. A null
  // result makes the verdict's own `issued.filter` throw.
  it("logs a failure in the page-level verdict instead of leaving it unhandled", async () => {
    const settled = vi.spyOn(Promise, "allSettled").mockImplementationOnce(() => Promise.resolve(null as never));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    renderWithProviders(<Dashboard />, asSales);
    await waitFor(() => expect(logged).toHaveBeenCalledWith("dashboard: panels verdict failed", expect.any(TypeError)));
    settled.mockRestore();
    logged.mockRestore();
  });
});

// #127 — the customer/sales reads 403 for ReadOnly; the dashboard must not
// fetch them or render the sales panel.
describe("Dashboard sales panel role gate (#127)", () => {
  it("neither fetches nor shows sales for a ReadOnly user", async () => {
    renderWithProviders(<Dashboard />, { token: { sub: "u1", role: "ReadOnly" } });
    expect(await todayTotal()).toBe("178");
    expect(screen.queryByText("Recent sales")).not.toBeInTheDocument();
    expect(mockOrders).not.toHaveBeenCalled();
  });
  it("neither fetches nor shows sales for a Denied user", async () => {
    renderWithProviders(<Dashboard />, { token: { sub: "u1", role: "Denied" } });
    expect(await todayTotal()).toBe("178");
    expect(screen.queryByText("Recent sales")).not.toBeInTheDocument();
    expect(mockOrders).not.toHaveBeenCalled();
  });
  it("fetches and shows the sales panel for a non-ReadOnly user", async () => {
    renderWithProviders(<Dashboard />, { token: { sub: "u1", role: "Sales" } });
    expect(await screen.findByRole("heading", { name: "Recent sales" })).toBeInTheDocument();
    expect(mockOrders).toHaveBeenCalled();
  });
});

// #512 US4/US5 — rows carry their own customerName; the link goes to Sales
// filtered by the canonical customerId; never an id fragment.
describe("Dashboard recent sales rows (#512)", () => {
  it("renders a compact list row with the row-owned name linked to /sales?customerId=<id>", async () => {
    mockOrders.mockResolvedValue([order("o-1", "SO-3", "Filtered Farm")]);
    renderWithProviders(<Dashboard />, { token: { sub: "u1", role: "Sales" } });
    const row = await screen.findByRole("listitem", { name: /SO-3/ });
    expect(within(row).getByRole("link", { name: "Filtered Farm" })).toHaveAttribute("href", "/sales?customerId=c1");
    expect(within(row).getByText("Draft")).toBeInTheDocument();
    expect(within(row).getByText("$10.00")).toBeInTheDocument();
  });
  it("gives each row its own name and its own customer link, never the first row's", async () => {
    mockOrders.mockResolvedValue([
      { ...order("o-1", "SO-10", "First Farm") },
      { ...order("o-2", "SO-11", "Second Farm"), customerId: "c2" },
    ]);
    renderWithProviders(<Dashboard />, { token: { sub: "u1", role: "Sales" } });

    const first = await screen.findByRole("listitem", { name: /SO-10/ });
    const second = screen.getByRole("listitem", { name: /SO-11/ });
    expect(within(first).getByRole("link", { name: "First Farm" })).toHaveAttribute("href", "/sales?customerId=c1");
    expect(within(second).getByRole("link", { name: "Second Farm" })).toHaveAttribute("href", "/sales?customerId=c2");
    expect(within(second).queryByText("First Farm")).not.toBeInTheDocument();
  });
  it("shows the translated unavailable label for a null customerName — never an id fragment", async () => {
    mockOrders.mockResolvedValue([order("o-gone", "SO-1", null)]);
    renderWithProviders(<Dashboard />, { token: { sub: "u1", role: "Sales" } });
    const row = await screen.findByRole("listitem", { name: /SO-1/ });
    expect(within(row).getByText(i18n.t("dashboard:rowCustomerUnavailable"))).toBeInTheDocument();
    expect(within(row).queryByText("c1")).not.toBeInTheDocument();
  });
});

// #883 round 2, finding 5 — DIRECTION.md line 9's row action: a draft order
// gets a row action; a non-draft row has none.
// Codex CLI review round 2 (finding 3): the label read "Confirm order" —
// the Sales page's OWN control for the real, in-place confirm — while this
// row's link only opens the customer's WHOLE filtered order list (there is
// no per-order deep link yet), which can hold several draft/confirmed
// orders for the same customer. That is a real behavior/label mismatch, not
// just an extra click: the Today row's "Record"/"Continue" precedent still
// lands on the ONE exact form for that flock+date, so the label there never
// overclaims what one more step gets you. Reworded to "Review to confirm"
// — honest about being a navigation, not a completed action.
describe("Dashboard recent sales row action (#883 round 2, finding 5)", () => {
  it("shows a Review to confirm action on a draft row, linked through the customer filter", async () => {
    mockOrders.mockResolvedValue([order("o-1", "SO-3", "Filtered Farm")]); // status: "Draft"
    renderWithProviders(<Dashboard />, { token: { sub: "u1", role: "Sales" } });
    const row = await screen.findByRole("listitem", { name: /SO-3/ });
    expect(within(row).getByRole("link", { name: "Review to confirm" })).toHaveAttribute("href", "/sales?customerId=c1");
  });

  it("shows no action on a non-draft row", async () => {
    mockOrders.mockResolvedValue([{ ...order("o-2", "SO-4", "Second Farm"), status: "Confirmed" }]);
    renderWithProviders(<Dashboard />, { token: { sub: "u1", role: "Sales" } });
    const row = await screen.findByRole("listitem", { name: /SO-4/ });
    expect(within(row).queryByRole("link", { name: "Review to confirm" })).not.toBeInTheDocument();
  });
});

// The farm's day and locale win over the browser's (#123, #650): with time
// frozen at 23:30Z, a +14 farm is already on the next calendar day while any
// browser between UTC−12 and UTC+0:30 is not; a de-DE farm groups with "." and
// uses "," for the decimal.
describe("Dashboard follows the farm's day and locale", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-07-21T23:30:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("asks for the farm's yesterday, links the tile to the farm's today, and formats in the farm locale", async () => {
    const farm = account({ locale: "de-DE", timeZoneId: "Pacific/Kiritimati" });
    const farmToday = "2026-07-22";
    expect(todayIso()).not.toBe(farmToday); // the browser is still on the 21st — the two days differ
    mockReport.mockImplementation(reportByWindow(farmToday));
    renderWithProviders(<Dashboard />, { farm });

    const f1 = await screen.findByRole("link", { name: "Flock f1: open today's entry" });
    expect(f1).toHaveAttribute("href", `/daily-entry?flockId=f1&date=${farmToday}`);
    // The tiles' own query must use the FARM's day too, not just the links and
    // the report windows: with the clock frozen at 23:30Z a +14 farm is already
    // on the 22nd while the browser is on the 21st, so a regression to
    // browser-local todayIso() shows yesterday's entries under today's date.
    expect(mockEntries).toHaveBeenCalledWith({ from: farmToday, to: farmToday, limit: 500, offset: 0 }, expect.any(AbortSignal));
    expect(mockReport).toHaveBeenCalledWith("2026-06-24", "2026-07-21", undefined, expect.any(AbortSignal));
    expect(screen.getByText("1.560")).toBeInTheDocument();
    expect(screen.getByText("87,4%")).toBeInTheDocument();
    expect(screen.getByText("+2,3 pts")).toBeInTheDocument();
  });
});

// i18n wiring: swap catalog values at runtime so each marker only renders if
// the screen reads the catalog rather than a literal that happens to match.
describe("Dashboard i18n wiring (#654)", () => {
  it("reads the heading, the trend title and the today total from the catalog", async () => {
    await withOverride("dashboard", "morningHeading", "TITLE-MARKER", async () => {
      renderWithProviders(<Dashboard />);
      await panel("Today");
      expect(screen.getByRole("heading", { name: "Dashboard" })).toHaveTextContent("TITLE-MARKER");
    });
    await withOverride("dashboard", "trendPanelTitle", "TREND-MARKER", async () => {
      renderWithProviders(<Dashboard />);
      expect(await screen.findByRole("heading", { name: "TREND-MARKER", level: 3 })).toBeInTheDocument();
    });
    await withOverride("dashboard", "todaySoFarLabel", "TOTAL-MARKER", async () => {
      renderWithProviders(<Dashboard />);
      expect(await screen.findByText("TOTAL-MARKER")).toBeInTheDocument();
    });
  });
});

// #883 round 4, finding C — DIRECTION.md's status vocabulary is a dot plus a
// word, never a filled badge. StatusBadge itself stays untouched (its
// conversion is #831); the Dashboard renders its own dot locally.
describe("Dashboard status rendering (#864, dot not badge)", () => {
  it("renders Today and Recent sales status as a colour dot beside the word, not a filled badge", async () => {
    mockOrders.mockResolvedValue([order("o1", "SO-1", "Ramos Grocery")]); // status: "Draft"
    renderWithProviders(<Dashboard />);
    await screen.findByText("Today so far");

    // No filled badge survives on this screen once the conversion lands.
    expect(document.querySelectorAll(".badge").length).toBe(0);

    const recordedDot = within(todayRow("Flock f1")).getByText("Submitted").previousElementSibling;
    expect(recordedDot).toHaveAttribute("aria-hidden", "true");
    expect(recordedDot?.className).not.toMatch(/badge/);

    // f3 has no entry in the default fixture — the missing-house state.
    const missingDot = within(todayRow("Flock f3")).getByText("Not recorded").previousElementSibling;
    expect(missingDot).toHaveAttribute("aria-hidden", "true");

    const salesStatus = await screen.findByText("Draft");
    expect(salesStatus.previousElementSibling).toHaveAttribute("aria-hidden", "true");
  });
});

describe("Operations desk", () => {
  it("puts collection, stock, orders and lay rate in reading order", async () => {
    renderWithProviders(<Dashboard />);
    await panel("Today");
    expect(screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent))
      .toEqual(["Morning brief", "Morning collection", "Available stock", "Recent orders", "Lay rate"]);
  });

  it("lets a keyboard user focus each whole stock row", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    const table = await screen.findByRole("table", { name: "Stock by grade" });
    // #557's lint counts the Dashboard as a paged screen now, so rows are
    // resolved from one cell rather than by accessible name.
    const row = getRowByCellText("1,240");
    expect(row).toHaveTextContent("Grade A1,24079.5%");
    row.focus();
    expect(row).toHaveFocus();
    await user.tab();
    expect(getRowByCellText("320")).toHaveFocus();
    expect(table).toContainElement(row);
  });

  it.each([
    ["Large", 1, "3,600 Large"],
    ["Large", 3, "3,600 Large +2"],
    ["", 1, "3,600"],
  ])("shows the first order quantity and grade (%s, %i lines)", async (eggGradeName, lines, expected) => {
    const sale = order("o1", "SO-GRADES", "Ramos Grocery");
    sale.items = Array.from({ length: lines }, (_, i) => ({
      id: `i${i}`, productId: `p${i}`, eggGradeId: `g${i}`, eggGradeName: i === 0 ? eggGradeName : ["Medium", "Small"][i - 1],
      unit: "Piece", baseUnitFactor: 1, quantity: i === 0 ? 3600 : i * 120, quantityBase: i === 0 ? 3600 : i * 120,
      unitPriceMinorUnits: 100, currencyCode: "USD", currencyMinorUnit: 2,
      listUnitPriceMinorUnits: null, listPriceBasis: "NoDefault",
    }));
    mockOrders.mockResolvedValue([sale]);
    renderWithProviders(<Dashboard />);
    const row = await screen.findByRole("listitem", { name: "SO-GRADES" });
    expect(within(row).getByText(expected)).toBeInTheDocument();
  });

  it("labels missing, partial and complete production days and navigates them with arrows", async () => {
    const user = userEvent.setup();
    // Inside the plotted window, so the card's own split keeps all three (the
    // days before it belong to the hen-day comparison and are never drawn).
    const [d3, d2, d1] = [3, 2, 1].map((n) => daysBefore(today, n));
    const label = (iso: string) => formatDate(iso, DEFAULT_LOCALE, null);
    mockReport.mockImplementation((from) => Promise.resolve(from === daysBefore(today, 28)
      ? report(80, [day(d3, 0, 0, 2), day(d2, 40, 1, 2), day(d1, 80, 2, 2)])
      : report(85, [])));
    renderWithProviders(<Dashboard />);
    const missing = await screen.findByRole("button", { name: `${label(d3)} – no entry` });
    missing.focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("button", { name: `${label(d2)} – 40 eggs, 1 of 2 flocks` })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("button", { name: `${label(d1)} – 80 eggs` })).toHaveFocus();
  });
});

// #914 — the card's window is chosen, remembered, and collapses to one bar a
// week once a day a bar cannot be read.
describe("Dashboard Lay rate range (#914)", () => {
  const nextDay = (iso: string) => daysBefore(iso, -1);
  // Every day complete and identical, so a bar's height says only which
  // period it belongs to.
  const spanReport = (from: string, to: string) => {
    const days = [];
    for (let d = from; d <= to; d = nextDay(d)) days.push(day(d, 100));
    return report(null, days);
  };
  const anyWindow = (from: string, to: string) => Promise.resolve(
    from === to ? report(null, [day(from, 321)]) : spanReport(from, to),
  );
  const label = (iso: string) => formatDate(iso, DEFAULT_LOCALE, null);
  const bars = () => within(screen.getByRole("group", { name: /^Eggs per day, / })).getAllByRole("button");

  beforeEach(() => { mockReport.mockImplementation(anyWindow); });
  afterEach(() => clearBoundAccount());

  it("starts on fourteen days, one bar a day, and asks for the fourteen before them too", async () => {
    renderWithProviders(<Dashboard />);
    await screen.findByRole("group", { name: /^Eggs per day, / });
    expect(bars()).toHaveLength(14);
    expect(screen.getByLabelText("Range")).toHaveValue("14");
    expect(mockReport).toHaveBeenCalledWith(daysBefore(today, 28), daysBefore(today, 1), undefined, expect.any(AbortSignal));
  });

  it("switches to seven days and refetches that window and the seven before it", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    await screen.findByRole("group", { name: /^Eggs per day, / });
    await user.selectOptions(screen.getByLabelText("Range"), "7");
    await waitFor(() => expect(bars()).toHaveLength(7));
    expect(mockReport).toHaveBeenCalledWith(daysBefore(today, 14), daysBefore(today, 1), undefined, expect.any(AbortSignal));
    expect(screen.getByText(`Hen-day, ${rangeSpan(7)} against the 7 days before`)).toBeInTheDocument();
  });

  it("remembers the chosen range on this device for the next visit", async () => {
    const user = userEvent.setup();
    bindAccount("11111111-1111-4111-8111-111111111111");
    const first = renderWithProviders(<Dashboard />);
    await screen.findByRole("group", { name: /^Eggs per day, / });
    await user.selectOptions(screen.getByLabelText("Range"), "7");
    await waitFor(() => expect(bars()).toHaveLength(7));
    first.unmount();

    renderWithProviders(<Dashboard />);
    await screen.findByRole("group", { name: /^Eggs per day, / });
    await waitFor(() => expect(bars()).toHaveLength(7));
    expect(screen.getByLabelText("Range")).toHaveValue("7");
  });

  it("plots a custom range the form accepts", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    await screen.findByRole("group", { name: /^Eggs per day, / });
    await user.selectOptions(screen.getByLabelText("Range"), "custom");
    const from = daysBefore(today, 10);
    const to = daysBefore(today, 1);
    await user.clear(screen.getByLabelText("From"));
    await user.type(screen.getByLabelText("From"), from);
    await user.clear(screen.getByLabelText("To"));
    await user.type(screen.getByLabelText("To"), to);
    await user.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(mockReport).toHaveBeenCalledWith(
      daysBefore(from, 10), to, undefined, expect.any(AbortSignal)));
    await waitFor(() => expect(bars()).toHaveLength(10)); // one bar a day, always
  });

  // Rejected in the form, never silently shortened: the plotted window is
  // still the fourteen days the reader was looking at.
  it("refuses a custom range past the fourteen days it can draw, and stays put", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    await screen.findByRole("group", { name: /^Eggs per day, / });
    const callsBefore = mockReport.mock.calls.length;
    await user.selectOptions(screen.getByLabelText("Range"), "custom");
    await user.clear(screen.getByLabelText("From"));
    await user.type(screen.getByLabelText("From"), daysBefore(today, 20));
    await user.click(screen.getByRole("button", { name: "Apply" }));

    expect(await screen.findByText("Choose a range of at most 14 days.")).toBeInTheDocument();
    expect(mockReport.mock.calls).toHaveLength(callsBefore);
    expect(bars()).toHaveLength(14);
  });

  it("refuses a range that ends after the newest day it plots", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    await screen.findByRole("group", { name: /^Eggs per day, / });
    await user.selectOptions(screen.getByLabelText("Range"), "custom");
    await user.clear(screen.getByLabelText("To"));
    await user.type(screen.getByLabelText("To"), today);
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText(`The range must end on or before ${label(daysBefore(today, 1))}.`))
      .toBeInTheDocument();
  });
});

// #915 — Recent orders pages through the list the Sales screen already pages,
// one server page at a time.
describe("Dashboard Recent orders paging (#915)", () => {
  const catalogue = Array.from({ length: 12 }, (_, i) => order(`o${i}`, `SO-${i}`, "Ramos Grocery"));

  beforeEach(() => {
    mockOrders.mockImplementation((params) =>
      Promise.resolve(catalogue.slice(params?.offset ?? 0, (params?.offset ?? 0) + (params?.limit ?? 5))));
  });

  it("shows five orders, then fetches the next five on demand", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("Orders 1 to 5")).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "SO-0" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next page of Recent orders" }));
    expect(await screen.findByText("Orders 6 to 10")).toBeInTheDocument();
    expect(mockOrders).toHaveBeenCalledWith({ limit: 5, offset: 5 });
    expect(screen.getByRole("listitem", { name: "SO-5" })).toBeInTheDocument();
    expect(screen.queryByRole("listitem", { name: "SO-0" })).not.toBeInTheDocument();
  });

  // The total is unknown until the server hands over a short page, so the
  // label claims one only once that page has arrived — and from then on it
  // states it on every page, including the ones already visited.
  it("names the total once the last page arrives, and stops offering a next page", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Dashboard />);
    await screen.findByText("Orders 1 to 5");
    await user.click(screen.getByRole("button", { name: "Next page of Recent orders" }));
    await screen.findByText("Orders 6 to 10");
    await user.click(screen.getByRole("button", { name: "Next page of Recent orders" }));

    expect(await screen.findByText("Orders 11 to 12 of 12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next page of Recent orders" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous page of Recent orders" }));
    expect(await screen.findByText("Orders 6 to 10 of 12")).toBeInTheDocument();
  });

  // `loadMore` reported the rows the SERVER
  // sent, not the rows the list gained: newer orders arriving after page 1
  // shift every offset, so an offset-5 request can return the same five rows
  // the reader already has. Advancing on that put the label on "Orders 6 to 5"
  // over an empty panel.
  it("keeps paging through a page of rows it already has, and never lands on an empty one", async () => {
    const user = userEvent.setup();
    const asked: number[] = [];
    mockOrders.mockImplementation((params) => {
      const offset = params?.offset ?? 0;
      asked.push(offset);
      if (offset === 0) return Promise.resolve(catalogue.slice(0, 5));
      // Five newer orders landed, so this offset serves page one again.
      if (offset === 5) return Promise.resolve(catalogue.slice(0, 5));
      return Promise.resolve(catalogue.slice(5, 10));
    });
    renderWithProviders(<Dashboard />);
    await screen.findByText("Orders 1 to 5");

    await user.click(screen.getByRole("button", { name: "Next page of Recent orders" }));

    // The duplicate page is consumed inside the same request, so the reader
    // reaches real rows rather than an empty page six.
    expect(await screen.findByText("Orders 6 to 10")).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "SO-5" })).toBeInTheDocument();
    expect(screen.queryByText("Orders 6 to 5")).not.toBeInTheDocument();
    expect(asked).toEqual([0, 5, 10]);
  });

  // A page that arrives PARTLY new leaves the page in view short. Advancing
  // from it skipped the rows that the next fetch put on it: page 2 held only
  // order 6, the following tap filled it with 7-10 and moved to page 3, and
  // nobody ever saw them.
  it("shows a page that filled up rather than stepping over it", async () => {
    const user = userEvent.setup();
    mockOrders.mockImplementation((params) => {
      const offset = params?.offset ?? 0;
      if (offset === 0) return Promise.resolve(catalogue.slice(0, 5));
      // Four the reader already has, and one new one.
      if (offset === 5) return Promise.resolve([...catalogue.slice(1, 5), catalogue[5]!]);
      return Promise.resolve(catalogue.slice(6, 11));
    });
    renderWithProviders(<Dashboard />);
    await screen.findByText("Orders 1 to 5");

    await user.click(screen.getByRole("button", { name: "Next page of Recent orders" }));
    expect(await screen.findByText("Orders 6 to 6")).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "SO-5" })).toBeInTheDocument();

    // The second tap fills the page in view. The reader stays on it and sees
    // orders 7 to 10 instead of them scrolling past behind page 3.
    await user.click(screen.getByRole("button", { name: "Next page of Recent orders" }));
    expect(await screen.findByText("Orders 6 to 10")).toBeInTheDocument();
    for (const ref of ["SO-5", "SO-6", "SO-7", "SO-8", "SO-9"]) {
      expect(screen.getByRole("listitem", { name: ref })).toBeInTheDocument();
    }
  });

  // Rows appearing ABOVE the pager is invisible to a screen reader standing on
  // the pager: the page number does not change, the button keeps its name, and
  // the only thing that moves is a range nobody is told about. The range is a
  // live region so the fill is announced, and it is mounted with the OLD text
  // first — a region that appears together with its text is unreliably
  // announced.
  it("announces the new range when rows fill the page in view", async () => {
    const user = userEvent.setup();
    mockOrders.mockImplementation((params) => {
      const offset = params?.offset ?? 0;
      if (offset === 0) return Promise.resolve(catalogue.slice(0, 5));
      if (offset === 5) return Promise.resolve([...catalogue.slice(1, 5), catalogue[5]!]);
      return Promise.resolve(catalogue.slice(6, 11));
    });
    renderWithProviders(<Dashboard />);
    await screen.findByText("Orders 1 to 5");

    await user.click(screen.getByRole("button", { name: "Next page of Recent orders" }));
    const announced = await screen.findByText("Orders 6 to 6");
    expect(announced).toHaveAttribute("aria-live", "polite");
    expect(announced).toHaveAttribute("aria-atomic", "true");

    await user.click(screen.getByRole("button", { name: "Next page of Recent orders" }));
    // The SAME node carries the new range, so the change is what is announced.
    await waitFor(() => expect(announced).toHaveTextContent("Orders 6 to 10"));
  });

  it("offers no pager when the first page is the whole list", async () => {
    mockOrders.mockResolvedValue(catalogue.slice(0, 2));
    renderWithProviders(<Dashboard />);
    await screen.findByRole("listitem", { name: "SO-0" });
    expect(screen.queryByRole("button", { name: /page of Recent orders/ })).not.toBeInTheDocument();
  });

  // A failed next-page request left
  // `hasMore` true, so the reconciling effect re-issued it every time `loading`
  // settled — an unasked-for retry loop — and the panel showed an error over a
  // page of rows that had loaded perfectly well.
  it("asks once when a next page fails, keeps the loaded page, and retries only when asked", async () => {
    const user = userEvent.setup();
    mockOrders.mockImplementation((params) => {
      const offset = params?.offset ?? 0;
      if (offset === 0) return Promise.resolve(catalogue.slice(0, 5));
      return Promise.reject(new Error("page two is down"));
    });
    renderWithProviders(<Dashboard />);
    await screen.findByText("Orders 1 to 5");

    await user.click(screen.getByRole("button", { name: "Next page of Recent orders" }));
    await screen.findByRole("button", { name: "Retry the next page of Recent orders" });

    // One request for the page that failed, and it stays one.
    const asked = () => mockOrders.mock.calls.filter(([p]) => (p?.offset ?? 0) === 5).length;
    expect(asked()).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(asked()).toBe(1);

    // The page the reader is on is still on screen, not replaced by an error.
    expect(screen.getByRole("listitem", { name: "SO-0" })).toBeInTheDocument();
    expect(screen.getByText("Orders 1 to 5")).toBeInTheDocument();

    mockOrders.mockImplementation((params) =>
      Promise.resolve(catalogue.slice(params?.offset ?? 0, (params?.offset ?? 0) + (params?.limit ?? 5))));
    await user.click(screen.getByRole("button", { name: "Retry the next page of Recent orders" }));
    expect(await screen.findByText("Orders 6 to 10")).toBeInTheDocument();
    expect(asked()).toBe(2);
  });

  // The page number moved before the
  // rows existed, so a full last page followed by an empty one read
  // "Orders 6 to 5".
  it("stays on the last page with rows when the next one comes back empty", async () => {
    const user = userEvent.setup();
    mockOrders.mockImplementation((params) => {
      const offset = params?.offset ?? 0;
      return Promise.resolve(catalogue.slice(0, 5).slice(offset, offset + 5));
    });
    renderWithProviders(<Dashboard />);
    await screen.findByText("Orders 1 to 5");

    await user.click(screen.getByRole("button", { name: "Next page of Recent orders" }));
    // The total settles at what the server actually has; no page beyond it.
    expect(await screen.findByText("Orders 1 to 5 of 5")).toBeInTheDocument();
    expect(screen.queryByText("Orders 6 to 5")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next page of Recent orders" })).toBeDisabled();
    expect(screen.getByRole("listitem", { name: "SO-0" })).toBeInTheDocument();
  });

  it("settles the total on the last full page when the one after it is empty", async () => {
    const user = userEvent.setup();
    mockOrders.mockImplementation((params) => {
      const offset = params?.offset ?? 0;
      return Promise.resolve(catalogue.slice(0, 10).slice(offset, offset + 5));
    });
    renderWithProviders(<Dashboard />);
    await screen.findByText("Orders 1 to 5");

    await user.click(screen.getByRole("button", { name: "Next page of Recent orders" }));
    expect(await screen.findByText("Orders 6 to 10")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next page of Recent orders" }));
    expect(await screen.findByText("Orders 6 to 10 of 10")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next page of Recent orders" })).toBeDisabled();
  });

  it("answers one tap while a page is in flight, never two", async () => {
    let release: () => void = () => {};
    mockOrders.mockImplementation((params) => {
      const offset = params?.offset ?? 0;
      if (offset === 0) return Promise.resolve(catalogue.slice(0, 5));
      return new Promise<SalesOrder[]>((resolve) => {
        release = () => resolve(catalogue.slice(offset, offset + 5));
      });
    });
    renderWithProviders(<Dashboard />);
    await screen.findByText("Orders 1 to 5");

    // Two taps before React can re-render the disabled state — the race a
    // state flag alone does not win.
    const next = screen.getByRole("button", { name: "Next page of Recent orders" });
    fireEvent.click(next);
    fireEvent.click(next);

    // The tap is answered by disabling the control, not by moving the label
    // onto a page whose rows have not arrived.
    await waitFor(() => expect(screen.getByRole("button", { name: "Next page of Recent orders" })).toBeDisabled());
    expect(screen.getByText("Orders 1 to 5")).toBeInTheDocument();
    // The second tap is DROPPED, never reported as a failure. `usePagedList`
    // refuses a concurrent page with the same `null` it uses for a refused
    // one, so a caller that cannot tell those apart shows the reader an error
    // for having tapped twice.
    expect(screen.queryByText("Could not load the next page.")).not.toBeInTheDocument();

    release?.();
    expect(await screen.findByText("Orders 6 to 10")).toBeInTheDocument();
    expect(screen.queryByText("Could not load the next page.")).not.toBeInTheDocument();
    expect(mockOrders.mock.calls.filter(([p]) => (p?.offset ?? 0) === 5)).toHaveLength(1);
  });
});

// #941 — the expanded chart. The card keeps #940's fourteen-day ceiling; the
// month and the quarter live behind the Expand control, on a surface wide
// enough to keep every bar 22px.
describe("Dashboard expanded Lay rate chart (#941)", () => {
  const nextDay = (iso: string) => daysBefore(iso, -1);
  const spanReport = (from: string, to: string) => {
    const days = [];
    for (let d = from; d <= to; d = nextDay(d)) days.push(day(d, 100));
    return report(null, days);
  };
  const anyWindow = (from: string, to: string) => Promise.resolve(
    from === to ? report(null, [day(from, 321)]) : spanReport(from, to),
  );
  const cardBars = async () =>
    within((await panel("Lay rate trend")).querySelector(".daystrip") as HTMLElement).getAllByRole("button");
  const expandedBars = () =>
    within(within(screen.getByRole("dialog")).getByRole("group", { name: /^Eggs per day, / })).getAllByRole("button");
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    const rendered = renderWithProviders(<Dashboard />);
    await screen.findByRole("group", { name: /^Eggs per day, / });
    await user.click(screen.getByRole("button", { name: "Expand the lay rate chart" }));
    await screen.findByRole("dialog");
    return rendered;
  };

  beforeEach(() => {
    stubMatchMedia(true);
    mockReport.mockImplementation(anyWindow);
  });
  afterEach(() => clearBoundAccount());

  it("costs a reader who never expands nothing at all", async () => {
    renderWithProviders(<Dashboard />);
    await screen.findByRole("group", { name: /^Eggs per day, / });
    expect(mockReport.mock.calls.some(([from]) => from === daysBefore(today, 30))).toBe(false);
  });

  it("opens on its own thirty-day window and leaves the card's fortnight alone", async () => {
    const user = userEvent.setup();
    await open(user);
    await waitFor(() => expect(expandedBars()).toHaveLength(30));
    expect(mockReport).toHaveBeenCalledWith(
      daysBefore(today, 30), daysBefore(today, 1), undefined, expect.any(AbortSignal));
    // Checked after closing, not through the open chart: while it is up the
    // page behind is `aria-hidden`, so a role query cannot see the card at all
    // — which is the modality this view now actually enforces.
    await user.click(screen.getByRole("button", { name: "Back to dashboard" }));
    expect(await cardBars()).toHaveLength(14);
  });

  it("hands focus back to the control that opened it", async () => {
    const user = userEvent.setup();
    await open(user);
    await user.click(screen.getByRole("button", { name: "Back to dashboard" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Expand the lay rate chart" }));
  });

  // #958 review round 1, P2: Escape is the frame's other way out, and it has to
  // land the reader back where they left, not on the body.
  it("closes on Escape and hands focus back to the control that opened it", async () => {
    const user = userEvent.setup();
    await open(user);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Expand the lay rate chart" }));
  });

  it("takes a year where the card stops at a fortnight (#1161)", async () => {
    const user = userEvent.setup();
    await open(user);
    const dialog = screen.getByRole("dialog");
    await user.selectOptions(within(dialog).getByLabelText("Range"), "custom");
    fireEvent.change(within(dialog).getByLabelText("From"), { target: { value: daysBefore(today, 365) } });
    fireEvent.change(within(dialog).getByLabelText("To"), { target: { value: daysBefore(today, 1) } });
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(expandedBars()).toHaveLength(365));
    expect(mockReport).toHaveBeenCalledWith(
      daysBefore(today, 365), daysBefore(today, 1), undefined, expect.any(AbortSignal));
  });

  it("refuses the day past the year, naming its own ceiling rather than the card's", async () => {
    const user = userEvent.setup();
    await open(user);
    const dialog = screen.getByRole("dialog");
    await user.selectOptions(within(dialog).getByLabelText("Range"), "custom");
    fireEvent.change(within(dialog).getByLabelText("From"), { target: { value: daysBefore(today, 366) } });
    fireEvent.change(within(dialog).getByLabelText("To"), { target: { value: daysBefore(today, 1) } });
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));
    expect(await within(dialog).findByText("Choose a range of at most 365 days.")).toBeInTheDocument();
  });

  it("remembers its own window on this device, without touching the card's", async () => {
    const user = userEvent.setup();
    bindAccount("11111111-1111-4111-8111-111111111111");
    const first = await open(user);
    const dialog = screen.getByRole("dialog");
    await user.selectOptions(within(dialog).getByLabelText("Range"), "custom");
    fireEvent.change(within(dialog).getByLabelText("From"), { target: { value: daysBefore(today, 60) } });
    fireEvent.change(within(dialog).getByLabelText("To"), { target: { value: daysBefore(today, 1) } });
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(expandedBars()).toHaveLength(60));
    first.unmount();

    // A fresh mount, so the answer comes out of storage rather than out of
    // React state — which is what makes writing to the card's key visible.
    await open(user);
    await waitFor(() => expect(expandedBars()).toHaveLength(60));
    await user.click(screen.getByRole("button", { name: "Back to dashboard" }));
    expect(within(await panel("Lay rate trend")).getByLabelText("Range")).toHaveValue("14");
  });

  it("shows the chart loading, not the window being left, while a newer window is read", async () => {
    const user = userEvent.setup();
    await open(user);
    await waitFor(() => expect(expandedBars()).toHaveLength(30));
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    mockReport.mockImplementation(async (from: string, to: string) => {
      if (from === daysBefore(today, 60)) await held;
      return anyWindow(from, to);
    });

    const dialog = screen.getByRole("dialog");
    await user.selectOptions(within(dialog).getByLabelText("Range"), "custom");
    fireEvent.change(within(dialog).getByLabelText("From"), { target: { value: daysBefore(today, 60) } });
    fireEvent.change(within(dialog).getByLabelText("To"), { target: { value: daysBefore(today, 1) } });
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));

    expect(await within(dialog).findByRole("progressbar", { name: "Lay rate trend" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("group", { name: /^Eggs per day, / })).not.toBeInTheDocument();

    release();
    await waitFor(() => expect(expandedBars()).toHaveLength(60));
  });
});
