import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, fireEvent, act, waitFor } from "@testing-library/react";
import { HistoryPage } from "./HistoryPage";
import { getRowByCellText } from "../test/rows";
import { renderWithProviders } from "../test/renderWithProviders";
import { stubMatchMedia } from "../test/matchMedia";
import { account, NO_RECORD_HISTORY, RECORD_HISTORY } from "../test/fixtures";
import {
  adjustDailyEntry, getDailyEntry, listDailyEntries, listEggGrades, listEggUnitConversions,
  listFlocks, voidDailyEntry,
} from "../api/cluckwork";
import type { DailyEntry, EggGrade, Flock } from "../api/cluckwork";
import { ApiError } from "../api/client";
import i18n from "../i18n";
import { cssVar } from "../test/cssVar";

// HistoryPage's only runtime dep on the API module is the network seam; mock all
// of it. ApiError comes from ../api/client (unmocked, real) so errText's
// instanceof checks still hold. useAuth + <Link> ride on renderWithProviders.
vi.mock("../api/cluckwork", () => ({
  listFlocks: vi.fn(),
  listEggGrades: vi.fn(),
  listEggUnitConversions: vi.fn(),
  listDailyEntries: vi.fn(),
  getDailyEntry: vi.fn(),
  adjustDailyEntry: vi.fn(),
  voidDailyEntry: vi.fn(),
  getFlock: vi.fn(),
  getCustomer: vi.fn(),
}));

const mockListFlocks = vi.mocked(listFlocks);
const mockListEggGrades = vi.mocked(listEggGrades);
const mockListEggUnitConversions = vi.mocked(listEggUnitConversions);
const mockListDailyEntries = vi.mocked(listDailyEntries);
const mockAdjustDailyEntry = vi.mocked(adjustDailyEntry);
const mockGetDailyEntry = vi.mocked(getDailyEntry);

const FLOCK: Flock = {
  ...NO_RECORD_HISTORY,
  id: "f1", farmId: "farm1", houseId: "h1", name: "Hen House 1", breed: "ISA",
  placementDate: "2026-01-01", initialCount: 100, currentBirds: 98, status: "Active", version: 0,
};
const ARCHIVED_FLOCK: Flock = { ...FLOCK, id: "f2", name: "Old Coop", status: "Archived" };
const GRADE_A: EggGrade = { ...NO_RECORD_HISTORY, id: "gr1", farmId: "farm1", name: "Grade A", gradeType: "Size", sortOrder: 1, isSaleable: true, dailyEntryKind: "Manual", active: true, lowStockFloor: null };
const GRADE_B: EggGrade = { ...NO_RECORD_HISTORY, id: "gr2", farmId: "farm1", name: "Grade B", gradeType: "Size", sortOrder: 2, isSaleable: true, dailyEntryKind: "Manual", active: true, lowStockFloor: null };

// sellable = 100 − 2 − 3 − 5 = 90; two graded lines summing to 60 (within).
const SUBMITTED: DailyEntry = {
  ...NO_RECORD_HISTORY,
  id: "de1", farmId: "farm1", houseId: "h1", flockId: "f1", date: "2026-07-19", status: "Submitted",
  totalEggs: 100, crackedEggs: 2, dirtyEggs: 3, discardedEggs: 5, mortalityCount: 1, crackedGradeId: null, dirtyGradeId: null,
  grades: [{ eggGradeId: "gr1", quantity: 40 }, { eggGradeId: "gr2", quantity: 20 }],
  version: 1, adjustReason: null, voidReason: null, lockedAtUtc: null, adjustedFrom: null,
  // #512 US4 (T045) — the row-owned identity the endpoint's scoped bulk read
  // resolves; rows render this, never the picker's capped `flocks` list.
  flockName: "Hen House 1", flockStatus: "Active",
};
const DRAFT: DailyEntry = { ...SUBMITTED, id: "de2", date: "2026-07-18", status: "Draft", grades: [] };
const DRAFT_ARCHIVED: DailyEntry = {
  ...DRAFT, id: "de3", flockId: "f2", flockName: "Old Coop", flockStatus: "Archived",
};
// The three statusCell states that carry their own bespoke badge + tooltip
// (#182, Task 27) — a DISTINCT vocabulary from the shared enums:status family.
const VOIDED: DailyEntry = { ...SUBMITTED, id: "de4", status: "Voided", voidReason: "spoiled" };
const MANAGER_ADJUSTED: DailyEntry = { ...SUBMITTED, id: "de5", status: "ManagerAdjusted", adjustReason: "recount" };
const LOCKED: DailyEntry = { ...SUBMITTED, id: "de6", status: "Locked", lockedAtUtc: "2026-07-19T08:00:00Z" };

const ADMIN = { sub: "u1", role: "Admin" };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  // #980 — every case in THIS file is about the desktop ledger (the ten-column
  // table, its Actions cell and the adjust dialog reached from it). Left
  // unstubbed, `useMediaQuery` answers "below 900px" and the page renders the
  // phone list instead, so the rows these tests query stop existing. The phone
  // surface has its own file, HistoryPage.phone.test.tsx.
  stubMatchMedia(true);
  // jsdom has no layout engine; keep the stub so any scroll a control triggers
  // (e.g. a browser autoscroll on focus) can't throw mid-test.
  Element.prototype.scrollIntoView = vi.fn();
  mockListFlocks.mockResolvedValue([FLOCK]);
  mockListEggGrades.mockResolvedValue([GRADE_A, GRADE_B]);
  // #444 — Individual keeps every pre-existing test's +1/-1 arithmetic unchanged.
  mockListEggUnitConversions.mockResolvedValue([
    { id: "c1", unitCode: "Individual", eggsPerUnit: 1, active: true, version: 0 },
    { id: "c3", unitCode: "Tray", eggsPerUnit: 30, active: true, version: 0 },
  ]);
  mockListDailyEntries.mockResolvedValue([]);
});

async function openAdjustPanel() {
  renderWithProviders(<HistoryPage />, { token: ADMIN });
  fireEvent.click(await screen.findByRole("button", { name: "adjust" }));
}

it("updates the reconciliation equation when grading reaches sellable eggs", async () => {
  mockListDailyEntries.mockResolvedValue([SUBMITTED]);
  await openAdjustPanel();
  const equation = screen.getByRole("group", { name: "Reconciliation" });
  expect(equation).toHaveTextContent("100 collected − 2 cracked − 3 dirty − 5 discarded = 90 sellable ≠ 60 graded");
  fireEvent.change(screen.getByRole("spinbutton", { name: "Grade B" }), { target: { value: "50" } });
  expect(equation).toHaveTextContent("100 collected − 2 cracked − 3 dirty − 5 discarded = 90 sellable = 90 graded");
  expect(mockAdjustDailyEntry).not.toHaveBeenCalled();
});

// #396 — the Condition column answers "how many of this day's cracked/dirty
// eggs became stock", read from the ENTRY's own snapshot. It must never be
// re-derived from the current grade catalog: a farm that switches Cracked off
// today would otherwise see past days lose stock they already sold.
// Columns: date, flock, status, total, losses, CONDITION, mortality, graded,
// actions. Indexed rather than matched by text because "0" and the em dash both
// occur in sibling cells, so a text query can pass against the wrong column.
const conditionCell = (row: HTMLElement) => within(row).getAllByRole("cell")[5];

// #494 — the record-history column is a shared component, well tested on its
// own; what is NOT tested by that unit suite is the per-page WIRING that hands
// it the CORRECT row's history object. A page passing the wrong variable (a
// different row, or a stray constant) would go uncaught otherwise.
describe("HistoryPage record history column (#494)", () => {
  it("shows the record history column for the row that has one", async () => {
    const HISTORY_ENTRY: DailyEntry = { ...SUBMITTED, ...RECORD_HISTORY, id: "de-hist", date: "2026-07-20" };
    mockListDailyEntries.mockResolvedValue([SUBMITTED, HISTORY_ENTRY]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    const historyRow = await screen.findByRole("row", { name: /07\/20\/2026/ });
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
    const otherRow = screen.getByRole("row", { name: /07\/19\/2026/ });
    expect(within(otherRow).queryByTitle(/./)).not.toBeInTheDocument();
  });
});

// #493 — full audit trail, distinct from the two-point summary above.
describe("HistoryPage audit history link (#493)", () => {
  it("links each row to its own entity-scoped audit history", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });
    const row = await screen.findByRole("row", { name: /07\/19\/2026/ });
    expect(within(row).getByRole("link", { name: "Audit history" }))
      .toHaveAttribute("href", "/audit?entityId=de1");
  });

  // codex review of #516 — /api/v1/audit is AdminOnly; this screen is open
  // to workers too, who would otherwise hit a 403.
  it("hides the link from a non-admin", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    renderWithProviders(<HistoryPage />, { token: { sub: "u1" } });
    await screen.findByRole("row", { name: /07\/19\/2026/ });
    expect(screen.queryByRole("link", { name: "Audit history" })).not.toBeInTheDocument();
  });
});

describe("HistoryPage condition column", () => {
  it("counts only the conditions this entry resolved to a grade", async () => {
    // cracked 2 resolved (a grade id), dirty 3 did NOT (null) — so 2, not 5.
    // Every number here is distinct, so a column wired to the wrong field, or
    // one that sums the raw counters, produces a different value.
    mockListDailyEntries.mockResolvedValue([
      { ...SUBMITTED, crackedGradeId: "gr1", dirtyGradeId: null },
    ]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    const row = await screen.findByRole("row", { name: /07\/19\/2026/ });
    within(row).getByText("2/3/5"); // Losses still shows all three counters
    // By CELL, not by text: "2" also appears inside the losses cell, so a text
    // match would pass against a column that renders the wrong number.
    expect(conditionCell(row)).toHaveTextContent("2");
  });

  it("shows an em dash for a draft rather than 0", async () => {
    // A draft has resolved nothing yet. 0 would state "these were a loss",
    // which is a different fact and not yet true.
    mockListDailyEntries.mockResolvedValue([DRAFT]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    const row = await screen.findByRole("row", { name: /07\/18\/2026/ });
    expect(conditionCell(row)).toHaveTextContent("—");
  });

  it("shows 0 for an official entry whose conditions were losses", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]); // both snapshots null
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    const row = await screen.findByRole("row", { name: /07\/19\/2026/ });
    expect(conditionCell(row)).toHaveTextContent("0");
  });
});

// #396 — the adjust dialog is the Daily entry form, so the same rule holds:
// a counter-fed grade is never offered for adding. Excluded from the CATALOG
// half only — an existing line stays correctable whatever it names.
describe("HistoryPage adjust panel excludes counter-fed grades", () => {
  const CRACKED: EggGrade = {
    ...NO_RECORD_HISTORY,
    id: "gr-cracked", farmId: "farm1", name: "Cracked", gradeType: "Quality",
    sortOrder: 3, isSaleable: true, dailyEntryKind: "Cracked", active: true, lowStockFloor: null,
  };

  it("offers no grade field for a saleable, active condition grade", async () => {
    mockListEggGrades.mockResolvedValue([GRADE_A, GRADE_B, CRACKED]);
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Grade A")).toBeInTheDocument();
    // Scoped to the dialog: the row behind it also renders the word, and the
    // dialog's own Egg-counts half has a Cracked COUNTER that must stay.
    expect(within(dialog).queryByLabelText("Cracked")).toBeInTheDocument();
    // ...so assert on the grade field specifically: the counter is the only
    // "Cracked" control the dialog may show, and it is a count input, not a
    // grade line. A grade field would make TWO.
    expect(within(dialog).getAllByLabelText("Cracked")).toHaveLength(1);
  });
});

describe("HistoryPage dialog dismissal", () => {
  it("closes the adjust dialog on Cancel without writing", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "typed then abandoned" } });

    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockAdjustDailyEntry).not.toHaveBeenCalled();
  });
});

// #394 — an adjustment has no draft state of its own: Save stays disabled
// until grading reconciles EXACTLY to sellable, the same rule Daily Entry's
// submit uses. Renamed from "sellable guard" — the old guard only blocked
// going OVER; this one blocks under, over, and — the interesting new case —
// the entry's OWN stored grades not reconciling the moment the dialog opens.
describe("HistoryPage adjust — reconciliation guard", () => {
  // SUBMITTED's own fixture grades (40 + 20 = 60) are short of its sellable
  // (90) — a state #394 makes legal to have STORED (a pre-existing entry
  // submitted before this rule, or one an earlier codex-flagged guard already
  // let through) but not to SAVE without fixing. This is the base state every
  // other test below edits away from.
  it("opens already disabled when the entry's own stored grades don't reconcile", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();
    // Filled so this isolates the GRADES gate — otherwise the still-empty
    // reason field alone would explain the disabled state just as well.
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });

    expect(screen.getByRole("button", { name: "Save adjustment" })).toBeDisabled();
  });

  it("stays disabled when the graded lines are short of sellable", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();

    // 46 + 40 = 86, short of sellable 90.
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "46" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade B" }), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });

    expect(screen.getByRole("button", { name: "Save adjustment" })).toBeDisabled();
  });

  it("stays disabled when the graded lines SUM past sellable (neither line alone over)", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();

    // 46 + 45 = 91 > sellable 90, yet neither line individually exceeds 90 —
    // so this only fails if the guard actually SUMS the lines. #443 made
    // typing an overshoot auto-raise the total to absorb it (91 + 10 losses
    // = 101), so pin the total back to its original 100 afterward to force
    // the genuinely-over state this test is about.
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "46" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade B" }), { target: { value: "45" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Total eggs" }), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });

    expect(screen.getByRole("button", { name: "Save adjustment" })).toBeDisabled();
    expect(mockAdjustDailyEntry).not.toHaveBeenCalled();
  });

  // The button being disabled is the primary gate; onAdjustSubmit's own check
  // is defense in depth and would otherwise be dead code — bypass the
  // disabled button by dispatching submit on the form directly (same idiom
  // DailyEntryPage.test.tsx uses for its own-submit-guard coverage) to prove
  // that check still refuses on its own.
  it("refuses via the handler's own guard even if the disabled button is bypassed", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "46" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade B" }), { target: { value: "45" } });
    // #443 — pin the total back down; see the sibling test above for why.
    fireEvent.change(screen.getByRole("spinbutton", { name: "Total eggs" }), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    const saveButton = screen.getByRole("button", { name: "Save adjustment" });
    expect(saveButton).toBeDisabled();

    await act(async () => {
      fireEvent.submit(saveButton.closest("form")!);
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(/must equal total eggs/);
    expect(mockAdjustDailyEntry).not.toHaveBeenCalled();
  });

  it("enables Save and submits the corrected lines at the exact boundary sum === sellable", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    mockAdjustDailyEntry.mockResolvedValue({ id: "de1", status: "ManagerAdjusted", version: 2 });
    await openAdjustPanel();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "45" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade B" }), { target: { value: "45" } }); // 90 === sellable
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    expect(screen.getByRole("button", { name: "Save adjustment" })).toBeEnabled();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save adjustment" }));
    });

    // By text, then role-checked: BusyButton (#236) mounts an always-present
    // status live region per row button, so role alone is ambiguous now.
    const done = await screen.findByText(/Entry adjusted/);
    expect(done).toHaveAttribute("role", "status");
    const [id, body] = mockAdjustDailyEntry.mock.calls[0];
    expect(id).toBe("de1");
    expect(body).toMatchObject({
      // No crackedGradeId/dirtyGradeId here on purpose: an adjustment never
      // re-resolves the condition grades, so the request does not carry them
      // (#396). They live on the RESPONSE only.
      version: 1, totalEggs: 100, crackedEggs: 2, dirtyEggs: 3, discardedEggs: 5, mortalityCount: 1,
      reason: "recount", grades: [{ eggGradeId: "gr1", quantity: 45 }, { eggGradeId: "gr2", quantity: 45 }],
    });
  });
});

// The dialog mirrors the Daily entry screen's two-step layout: the counts pane
// produces the sellable figure, the grading pane has to hit it, and the chip
// between them says how far off it is. Everything below asserts the DIALOG's
// own readouts — the same numbers Save is gated on, so a drift between what it
// shows and what it allows would fail here.
describe("HistoryPage adjust — mirrored daily-entry layout", () => {
  const dialog = () => screen.getByRole("dialog");
  // BusyButton also renders a status region, so select the grading chip by its own class.
  const chip = () => dialog().querySelector(".entry-chip") as HTMLElement;
  const countsSection = () =>
    within(dialog()).getByRole("heading", { name: /Egg counts/ }).closest("section") as HTMLElement;
  const sellableReadout = () => {
    const section = countsSection();
    return within(section).queryByRole("alert") ?? within(section).getByRole("status");
  };

  it("shows both steps and the sellable figure the grading pane has to hit", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();

    const headings = within(dialog()).getAllByRole("heading", { level: 3 });
    expect(headings.map((h) => h.textContent)).toEqual([
      expect.stringContaining("Egg counts"),
      expect.stringContaining("Grading"),
    ]);

    // 100 − 2 − 3 − 5 = 90, shown as a value beside its own formula.
    expect(sellableReadout()).toHaveTextContent("Sellable");
    expect(sellableReadout()).toHaveTextContent("100 − 2 − 3 − 5");
    expect(within(sellableReadout()).getByText("90")).toBeInTheDocument();
  });

  it("counts the remainder down as grades are typed, then confirms the day adds up", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();

    // Fixture grades are 40 + 20 = 60 against sellable 90.
    expect(chip()).toHaveTextContent("30");
    expect(chip()).toHaveTextContent("left to grade");

    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "60" } });
    expect(chip()).toHaveTextContent("10"); // 60 + 20 against sellable 90

    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade B" }), { target: { value: "30" } });
    expect(chip()).toHaveTextContent("the day adds up");
    // The chip and the button are the same rule (#394) — proven together, since
    // the whole point of sharing lib/grading is that they cannot disagree.
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    expect(screen.getByRole("button", { name: "Save adjustment" })).toBeEnabled();
  });

  it("reports the overshoot rather than a negative remainder", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "95" } });
    // #443 — typing now auto-raises the total to absorb the overshoot (95 +
    // 20 would otherwise reconcile once the total catches up), so pin the
    // total back to its original 100 to force the over state this test
    // asserts on.
    fireEvent.change(screen.getByRole("spinbutton", { name: "Total eggs" }), { target: { value: "100" } });
    // 95 + 20 − 90, as a POSITIVE figure — asserted whole, since a substring
    // match on "25" reads a rendered "-25" as a pass.
    expect(chip()).toHaveTextContent(/^25 over the sellable count$/);
  });

  // A negative sellable makes every derived reading meaningless, so the counts
  // pane says so instead of printing one.
  it("replaces the sellable readout when the losses pass the total", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Cracked" }), { target: { value: "99" } });

    expect(within(dialog()).getByText(/exceed total eggs/)).toBeInTheDocument();
    expect(within(dialog()).queryByText("Sellable", { exact: false })).not.toBeInTheDocument();
    expect(chip()).toHaveTextContent("Fix the counts first");
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    expect(screen.getByRole("button", { name: "Save adjustment" })).toBeDisabled();
  });

  // F134's remainder gesture, mirrored here: dragging is unavailable on the
  // phone this is used on and by keyboard, so arming turns each grade row into
  // a plain button. Asserted through the DOM the user gets, not the handler.
  it("hands the whole remainder to one grade line", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();

    fireEvent.click(within(dialog()).getByRole("button", { name: /remaining 30/ }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Put all 30 remaining in Grade B" }));

    // 20 + 30 = 50, and 40 + 50 now equals sellable — so the offer is gone.
    expect(screen.getByRole("spinbutton", { name: "Grade B" })).toHaveValue(50);
    expect(within(dialog()).queryByRole("button", { name: /remaining/ })).not.toBeInTheDocument();
    expect(chip()).toHaveTextContent("the day adds up");
  });

  // The chip's drag payload and the row's drop handler are one contract: the
  // row accepts a drop ONLY for our private type, so a file or a bit of text
  // dragged in from elsewhere can never assign the day.
  it("assigns the remainder on a drop carrying our own payload, and ignores any other", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();

    fireEvent.click(within(dialog()).getByRole("button", { name: /remaining 30/ }));
    const gradeBRow = within(dialog()).getByRole("group", { name: "Grade B row" });

    // A foreign drag (plain text — what dropping a link or a selection looks
    // like) must leave the line untouched.
    fireEvent.drop(gradeBRow, { dataTransfer: { types: ["text/plain"] } });
    expect(screen.getByRole("spinbutton", { name: "Grade B" })).toHaveValue(20);

    fireEvent.drop(gradeBRow, {
      dataTransfer: { types: ["application/x-cluckwork-remainder", "text/plain"] },
    });
    expect(screen.getByRole("spinbutton", { name: "Grade B" })).toHaveValue(50);
  });

  // Armed and saveable are mutually exclusive — arming needs a remainder, Save
  // needs none — asserted for both routes to zero: the gesture, which disarms
  // itself, and typing, which does not.
  //
  // Scope, stated because it is easy to over-read: this pins the SETTLED state
  // only, and passes whether the render derives `armed` or reads the raw flag
  // (measured). What the derivation buys is the frame before the effect runs,
  // and that needs the raw-dispatch test below; the truth table itself is in
  // lib/grading.test.ts.
  it.each([
    ["the take-remainder control", () =>
      fireEvent.click(within(dialog()).getByRole("button", { name: /Put all 30 remaining in Grade A/ }))],
    ["typing the last grade", () =>
      fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "70" } })],
  ])("is never armed and saveable at once — reconciled via %s", async (_label, reconcile) => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });

    // Armed: there is a remainder, so Save is necessarily refused.
    fireEvent.click(within(dialog()).getByRole("button", { name: /remaining 30/ }));
    expect(screen.getByRole("button", { name: "Save adjustment" })).toBeDisabled();

    reconcile();

    expect(screen.getByRole("button", { name: "Save adjustment" })).toBeEnabled();
    expect(within(dialog()).queryByRole("button", { name: /Put all/ })).not.toBeInTheDocument();
    expect(within(dialog()).queryByRole("button", { name: /remaining/ })).not.toBeInTheDocument();
    // The rows stop being drop targets in the same breath, not a frame later.
    expect(dialog().querySelector(".entry-row.taking")).toBeNull();
  });

  // The frame the two tests above CANNOT see, and the one the bug lived in.
  // `fireEvent` wraps every dispatch in act(), which flushes passive effects
  // before the assertions run — so with the disarm effect doing the work, both
  // spellings look identical from a normal test. Dispatching the input event
  // raw skips that flush: React still re-renders the discrete event
  // synchronously, but the effect has not run yet, which is exactly the state a
  // user's next click would land in. Derived `armed` is 0 take-buttons here;
  // reading `assigning` directly renders 2 (measured both ways).
  it("drops the row targets in the same render as the reconciliation, not on the effect", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    fireEvent.click(within(dialog()).getByRole("button", { name: /remaining 30/ }));

    const input = screen.getByRole("spinbutton", { name: "Grade A" }) as HTMLInputElement;
    // React tracks the input's value on the node, so setting `.value` directly
    // is ignored as a no-op change; go through the prototype setter it patched.
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setValue.call(input, "70"); // 70 + 20 === sellable 90
    input.dispatchEvent(new Event("input", { bubbles: true }));

    expect(screen.queryAllByRole("button", { name: /Put all/ })).toHaveLength(0);
    expect(dialog().querySelector(".entry-row.taking")).toBeNull();
    // …and Save is live in that same frame, which is what makes an armed save
    // reachable at all if the two states are allowed to overlap.
    expect(screen.getByRole("button", { name: "Save adjustment" })).toBeEnabled();
  });

  // The derived flag alone would let a typed correction RE-arm rows the user
  // never re-armed: `assigning` stays true in state, so dropping back below
  // sellable would light them up again. The effect is what clears it, and this
  // is the only test that fails if it is deleted.
  it("does not silently re-arm when a correction opens a remainder again", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();

    fireEvent.click(within(dialog()).getByRole("button", { name: /remaining 30/ }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "70" } });
    // Back under sellable — a remainder exists again, but the gesture was let
    // go, so the rows must stay quiet until it is armed deliberately.
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "50" } });

    expect(within(dialog()).getByRole("button", { name: /remaining 20/ })).toBeInTheDocument();
    expect(within(dialog()).queryByRole("button", { name: /Put all/ })).not.toBeInTheDocument();
  });

  // #443 — the ceiling the steppers used to carry (+ stops at what is
  // unaccounted for) is gone here too: a grade running the total's total
  // out raises the total to match instead of refusing the tap.
  it("no longer stops the + stepper at the unallocated remainder — raises the total to fit instead", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();

    // Fixture: sellable 90, graded 40 + 20, so 30 unallocated — the old
    // ceiling on Grade A was 40 + 30 = 70.
    const gradeA = screen.getByRole("spinbutton", { name: "Grade A" });
    fireEvent.change(gradeA, { target: { value: "70" } }); // exactly at the old ceiling
    expect(chip()).toHaveTextContent("the day adds up");

    const plusA = screen.getByRole("button", { name: "Increase grade a" });
    expect(plusA).toBeEnabled();
    fireEvent.pointerDown(plusA);
    fireEvent.pointerUp(plusA);

    expect(screen.getByRole("spinbutton", { name: "Grade A" })).toHaveValue(71);
    // 100 → 101: the total caught up rather than refusing the tap.
    expect(screen.getByRole("spinbutton", { name: "Total eggs" })).toHaveValue(101);
    expect(chip()).toHaveTextContent("the day adds up");
  });

  // #444 — mirrors DailyEntryPage.test.tsx's farm-default pack-unit test:
  // the adjust dialog's steppers count by the resolved unit too, and its
  // #443 auto-raise (setLine) must track a 30-egg tap exactly like a 1-egg
  // one (adversarial review of #451 — this screen had no step≠1 coverage).
  it("steps by the farm-default pack unit, and the total auto-raise tracks it", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    renderWithProviders(<HistoryPage />, {
      token: ADMIN, farm: account({ defaultStepperUnit: "Tray" }),
    });
    fireEvent.click(await screen.findByRole("button", { name: "adjust" }));

    // The dialog names the unit the taps count by, same as the capture screen.
    expect(screen.getByText(/Counting by Tray/)).toBeInTheDocument();

    // Fixture: total 100, graded 40 + 20, losses 10 — sellable 90, 30 left.
    const plusA = screen.getByRole("button", { name: "Increase grade a by 30" });
    fireEvent.pointerDown(plusA);
    fireEvent.pointerUp(plusA);
    // One tap = one tray. 40 + 30 = 70 exactly consumes the remainder, so
    // the total must NOT move (the #443 raise only fires past the total).
    expect(screen.getByRole("spinbutton", { name: "Grade A" })).toHaveValue(70);
    expect(screen.getByRole("spinbutton", { name: "Total eggs" })).toHaveValue(100);

    // A second tray overshoots — the total auto-raises by the same 30.
    fireEvent.pointerDown(plusA);
    fireEvent.pointerUp(plusA);
    expect(screen.getByRole("spinbutton", { name: "Grade A" })).toHaveValue(100);
    expect(screen.getByRole("spinbutton", { name: "Total eggs" })).toHaveValue(130);

    // Mortality counts BIRDS — step 1 whatever the egg unit (codex P1 of #451).
    // Fixture starts at 1 death.
    const plusDeaths = screen.getByRole("button", { name: "Increase mortality" });
    fireEvent.pointerDown(plusDeaths);
    fireEvent.pointerUp(plusDeaths);
    expect(screen.getByRole("spinbutton", { name: "Mortality" })).toHaveValue(2);
  });

  // Mirrors DailyEntryPage.test.tsx's identical test: a single tap cannot
  // distinguish setLine's gradeQtyRef-based sum from one naively read off
  // the `lineQty` closure, since NumberField's hold-to-repeat binds its
  // WHOLE burst to the one setLine closure captured at press time. Only a
  // genuine multi-tick hold exercises the reason the ref exists (codex
  // review of #449 / adversarial review).
  it("accumulates correctly across a genuine multi-tick hold, not just the press-time snapshot", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await openAdjustPanel();

      const plusA = screen.getByRole("button", { name: "Increase grade a" });
      await act(async () => { fireEvent.pointerDown(plusA); });
      // Same hold length and acceleration curve as NumberField.test.tsx's
      // "accelerates while held" case: press 1 + ticks 1-10 at +1 (10) +
      // ticks 11-16 at +5 (30) = 41 over 1300ms.
      await act(async () => { vi.advanceTimersByTime(1300); });
      await act(async () => { fireEvent.pointerUp(plusA); });

      // Fixture: Grade A starts at 40, Grade B at 20, losses 10.
      expect(screen.getByRole("spinbutton", { name: "Grade A" })).toHaveValue(40 + 41);
      // Every tick in the burst increased the sum, so the total tracked all
      // of them — the read-off-a-stale-closure regression would leave this
      // frozen near the press-time value instead of 40 + 41 + 20 + 10.
      expect(screen.getByRole("spinbutton", { name: "Total eggs" })).toHaveValue(40 + 41 + 20 + 10);
    } finally {
      vi.useRealTimers();
    }
  });

  // codex review of #449: gating only on "still over" (rather than on this
  // EDIT increasing the graded sum) meant correcting an over-graded day by
  // walking a grade back down with − ratcheted the total right back up on
  // every decrement, undoing the admin's own step-1 correction.
  it("does not ratchet the total back up when correcting an over-graded day with −", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    await openAdjustPanel();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "70" } }); // 70 + 20 === sellable 90
    expect(chip()).toHaveTextContent("the day adds up");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Total eggs" }), { target: { value: "50" } }); // trimmed directly — now over

    const minusA = screen.getByRole("button", { name: "Decrease grade a" });
    fireEvent.pointerDown(minusA);
    fireEvent.pointerUp(minusA);

    expect(screen.getByRole("spinbutton", { name: "Grade A" })).toHaveValue(69);
    expect(screen.getByRole("spinbutton", { name: "Total eggs" })).toHaveValue(50);
  });

  // A 409 replaces every number in the form with the winner's, because keeping
  // this admin's typed figures could silently clobber a grade line the other
  // one just added. The REASON is the one thing that survives — it is this
  // admin's own justification, and retyping it is pure friction. The behaviour
  // predates this PR; nothing asserted it (pi review of #403).
  it("keeps the typed reason, and only the reason, across a 409 rebind", async () => {
    const WINNER: DailyEntry = {
      ...SUBMITTED, version: 2, totalEggs: 120,
      grades: [{ eggGradeId: "gr1", quantity: 55 }, { eggGradeId: "gr2", quantity: 55 }],
    };
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    mockAdjustDailyEntry.mockRejectedValue(new ApiError(409, "Conflict", "conflict"));
    mockGetDailyEntry.mockResolvedValue(WINNER);
    await openAdjustPanel();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "45" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade B" }), { target: { value: "45" } });
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount after spillage" } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save adjustment" }));
    });

    expect(await screen.findByText(/re-apply your correction/)).toBeInTheDocument();
    // Mine, kept.
    expect(screen.getByLabelText(/Reason/)).toHaveValue("recount after spillage");
    // Theirs, everywhere else — not the 45/45 this admin typed.
    expect(screen.getByRole("spinbutton", { name: "Total eggs" })).toHaveValue(120);
    expect(screen.getByRole("spinbutton", { name: "Grade A" })).toHaveValue(55);
    expect(screen.getByRole("spinbutton", { name: "Grade B" })).toHaveValue(55);
  });

  it("offers nothing to hand out once the day already reconciles", async () => {
    mockListDailyEntries.mockResolvedValue([
      { ...SUBMITTED, grades: [{ eggGradeId: "gr1", quantity: 90 }] },
    ]);
    await openAdjustPanel();

    expect(within(dialog()).queryByRole("button", { name: /remaining/ })).not.toBeInTheDocument();
  });

  // Opening a different entry must not leave the previous one's armed state
  // pointing at rows the user never aimed it at.
  it("disarms the remainder gesture when another entry is opened", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED, LOCKED]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });
    const [firstAdjust, secondAdjust] = await screen.findAllByRole("button", { name: "adjust" });

    fireEvent.click(firstAdjust);
    fireEvent.click(within(dialog()).getByRole("button", { name: /remaining 30/ }));
    expect(within(dialog()).getAllByRole("button", { name: /Put all/ })).toHaveLength(2);

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    fireEvent.click(secondAdjust);

    expect(within(dialog()).queryByRole("button", { name: /Put all/ })).not.toBeInTheDocument();
  });
});

describe("HistoryPage draft edit link", () => {
  it("falls back to the loaded catalog name when an older server omits flockName", async () => {
    mockListFlocks.mockResolvedValue([FLOCK]);
    mockListDailyEntries.mockResolvedValue([{ ...DRAFT, flockName: undefined }]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    const row = await screen.findByRole("row", { name: /07\/18\/2026/ });
    expect(within(row).getByText("Hen House 1")).toBeInTheDocument();
    expect(within(row).queryByText(i18n.t("history:rowFlockUnavailable"))).not.toBeInTheDocument();
  });

  it("links a draft row to the Daily entry screen with its flock and date in the query", async () => {
    mockListDailyEntries.mockResolvedValue([DRAFT]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    const link = await screen.findByRole("link", { name: "edit" });
    expect(link).toHaveAttribute("href", "/daily-entry?flockId=f1&date=2026-07-18");
  });

  it("omits the edit link when the draft's flock is archived", async () => {
    mockListFlocks.mockResolvedValue([ARCHIVED_FLOCK]);
    mockListDailyEntries.mockResolvedValue([DRAFT_ARCHIVED]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    // Wait for BOTH the row AND its flock metadata (the row's own name cell
    // resolves "Old Coop") so the missing link reflects the archived status
    // — not an unrendered row or an unresolved flock (codex review of
    // PR #122 / #86).
    // #512 — the filter is a FlockPicker, not a native select: the archived
    // flock is no longer a visible <option>; the row's own name cell proves
    // the metadata landed.
    await screen.findByText("07/18/2026");
    await waitFor(() =>
      expect(screen.getAllByText("Old Coop").length).toBeGreaterThan(0));
    expect(screen.queryByRole("link", { name: "edit" })).not.toBeInTheDocument();
  });

  // #512 US4 (T043/T051, page-adoption.md: "editability uses row
  // flockStatus") — the row's OWN flockStatus is authoritative, not the
  // page's capped `flocks` catalog. The catalog either doesn't carry this
  // id at all (a genuinely Active flock outside the 500-row window) or
  // could disagree with the row's live snapshot; either way the row wins.
  it("offers the edit link for a flock the capped catalog doesn't carry at all, when the ROW's own flockStatus says Active", async () => {
    // The catalog omits f1 entirely — under the OLD catalog-only check,
    // `flocks.find` would return undefined and silently hide a valid link.
    mockListFlocks.mockResolvedValue([]);
    mockListDailyEntries.mockResolvedValue([DRAFT]); // flockStatus: "Active" (inherited from SUBMITTED)
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    const link = await screen.findByRole("link", { name: "edit" });
    expect(link).toHaveAttribute("href", "/daily-entry?flockId=f1&date=2026-07-18");
  });

  it("omits the edit link when the ROW's own flockStatus says Archived, even though the catalog still shows it Active", async () => {
    // The catalog is STALE (still Active) — the row's own live snapshot
    // must win, never the catalog.
    mockListFlocks.mockResolvedValue([FLOCK]); // f1, status "Active"
    mockListDailyEntries.mockResolvedValue([{ ...DRAFT, flockStatus: "Archived" }]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    await screen.findByText("07/18/2026");
    expect(screen.queryByRole("link", { name: "edit" })).not.toBeInTheDocument();
  });
});

describe("HistoryPage role gating", () => {
  // adjust/void are gated on isAdmin = Admin || Manager (claims.ts); every other
  // role — including a plain Worker with no role claim — sees neither control.
  it.each([
    { label: "Admin", token: { sub: "u1", role: "Admin" }, allowed: true },
    { label: "Manager", token: { sub: "u1", role: "Manager" }, allowed: true },
    { label: "Sales", token: { sub: "u1", role: "Sales" }, allowed: false },
    { label: "ReadOnly", token: { sub: "u1", role: "ReadOnly" }, allowed: false },
    { label: "Worker (no role claim)", token: { sub: "u1" }, allowed: false },
  ])("$label sees the adjust/void controls: $allowed", async ({ token, allowed }) => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    renderWithProviders(<HistoryPage />, { token });

    await screen.findByText("07/19/2026"); // the submitted (correctable) row
    const adjust = screen.queryByRole("button", { name: "adjust" });
    const voidBtn = screen.queryByRole("button", { name: "void" });
    if (allowed) {
      expect(adjust).toBeInTheDocument();
      expect(voidBtn).toBeInTheDocument();
    } else {
      expect(adjust).not.toBeInTheDocument();
      expect(voidBtn).not.toBeInTheDocument();
    }
  });
});

// F135: voiding used to be a window.prompt whose "reason required" check ran
// only after the popup had closed — a blank answer cost the user everything
// they had typed. It is now a dialog that validates in place.
describe("HistoryPage void — reason dialog", () => {
  const voidDialog = () => screen.getByRole("dialog");

  async function openVoid() {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });
    fireEvent.click(await screen.findByRole("button", { name: "void" }));
  }

  it("asks before writing, naming the entry it is about to void", async () => {
    await openVoid();

    expect(voidDialog()).toHaveAccessibleName(
      "Void the 07/19/2026 entry for Hen House 1?"); // farm-formatted (#650)
    expect(vi.mocked(voidDailyEntry)).not.toHaveBeenCalled();
  });

  it("refuses a blank reason inline and keeps the dialog open", async () => {
    await openVoid();

    fireEvent.change(within(voidDialog()).getByRole("textbox", { name: "Reason *" }), { target: { value: "   " } });
    await act(async () => {
      fireEvent.click(within(voidDialog()).getByRole("button", { name: "Void entry" }));
    });

    expect(screen.getByText("A reason is required.")).toBeInTheDocument();
    expect(voidDialog()).toBeInTheDocument();
    expect(vi.mocked(voidDailyEntry)).not.toHaveBeenCalled();
  });

  it("sends the trimmed reason with the entry's loaded version", async () => {
    vi.mocked(voidDailyEntry).mockResolvedValue(undefined as never);
    await openVoid();

    fireEvent.change(within(voidDialog()).getByRole("textbox", { name: "Reason *" }),
      { target: { value: "  miscounted the trays  " } });
    await act(async () => {
      fireEvent.click(within(voidDialog()).getByRole("button", { name: "Void entry" }));
    });

    expect(vi.mocked(voidDailyEntry)).toHaveBeenCalledWith(
      "de1",
      { version: 1, reason: "miscounted the trays" },
      expect.any(String),
    );
  });

  it("spins the originating row's void button while the void is in flight; siblings disable without spinning (#236)", async () => {
    const SECOND: DailyEntry = { ...SUBMITTED, id: "de9", date: "2026-07-17" };
    mockListDailyEntries.mockResolvedValue([SUBMITTED, SECOND]);
    // Held promise: every assertion here lands INSIDE the pending window.
    let resolveVoid!: () => void;
    vi.mocked(voidDailyEntry).mockReturnValue(new Promise<void>((r) => (resolveVoid = r)) as never);
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    const row1 = await screen.findByRole("row", { name: /07\/19\/2026/ });
    fireEvent.click(within(row1).getByRole("button", { name: "void" }));
    fireEvent.change(within(voidDialog()).getByRole("textbox", { name: "Reason *" }), { target: { value: "dupe" } });
    await act(async () => {
      fireEvent.click(within(voidDialog()).getByRole("button", { name: "Void entry" }));
    });

    // The dialog settled BEFORE the request started (useConfirm contract), so
    // the originating row control is the pending indicator.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const voiding = within(row1).getByRole("button", { name: "void" });
    expect(voiding).toBeDisabled();
    expect(voiding).toHaveAttribute("aria-busy", "true");

    // Sibling controls go inert but must NOT spin — exactly one control claims
    // the flight (void:de1), the rest merely disable.
    const row2 = screen.getByRole("row", { name: /07\/17\/2026/ });
    expect(within(row2).getByRole("button", { name: "void" })).toBeDisabled();
    expect(within(row2).getByRole("button", { name: "void" })).not.toHaveAttribute("aria-busy");
    expect(within(row1).getByRole("button", { name: "adjust" })).toBeDisabled();
    expect(within(row1).getByRole("button", { name: "adjust" })).not.toHaveAttribute("aria-busy");

    await act(async () => resolveVoid());
    // Settled: no pending scope remains, the row control is live again.
    const settled = within(screen.getByRole("row", { name: /07\/19\/2026/ }))
      .getByRole("button", { name: "void" });
    expect(settled).toBeEnabled();
    expect(settled).not.toHaveAttribute("aria-busy");
  });

  it("writes nothing when the void is dismissed", async () => {
    await openVoid();

    await act(async () => {
      fireEvent.click(within(voidDialog()).getByRole("button", { name: "Cancel" }));
    });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(vi.mocked(voidDailyEntry)).not.toHaveBeenCalled();
  });
});

// #479 — one slot per PLACE a message can appear: the adjust dialog's own
// failures must render inside it and nowhere else, a background failure must
// never land in the dialog, and a page failure must survive both the dialog
// opening and a dialog write failing.
describe("HistoryPage error placement (#479)", () => {
  const dialog = () => screen.getByRole("dialog");
  // Already reconciled (grades sum 90 === sellable 90), so only the Reason
  // field stands between opening the dialog and a live Save button.
  const RECONCILED: DailyEntry = {
    ...SUBMITTED, grades: [{ eggGradeId: "gr1", quantity: 90 }],
  };

  it("shows a failed adjust save inside the dialog, not on the page", async () => {
    mockListDailyEntries.mockResolvedValue([RECONCILED]);
    mockAdjustDailyEntry.mockRejectedValue(new ApiError(500, "Server error", "boom"));
    await openAdjustPanel();
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save adjustment" }));
    });

    expect(within(dialog()).getByText("boom")).toBeInTheDocument();
    // Exactly one copy: the page must not render the dialog's message too.
    expect(screen.getAllByText("boom")).toHaveLength(1);
  });

  // Displacement: the adjust scope is fixed ("adjust"), and a second entry's
  // adjust can begin without the first being dismissed — the row buttons
  // behind the backdrop are reachable to a screen reader's virtual cursor
  // (#480). Without an abandon on the switch, day A's failed save renders
  // inside day B's dialog (pi review of #491).
  it("does not carry one entry's failed adjust into another entry's dialog", async () => {
    const RECONCILED_2: DailyEntry = { ...RECONCILED, id: "de7", date: "2026-07-18" };
    mockListDailyEntries.mockResolvedValue([RECONCILED, RECONCILED_2]);
    mockAdjustDailyEntry.mockRejectedValue(new ApiError(500, "Server error", "boom"));
    renderWithProviders(<HistoryPage />, { token: ADMIN });
    const [firstAdjust, secondAdjust] = await screen.findAllByRole("button", { name: "adjust" });

    fireEvent.click(firstAdjust);
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save adjustment" }));
    });
    expect(within(dialog()).getByText("boom")).toBeInTheDocument();

    fireEvent.click(secondAdjust);
    // The dialog really swapped entries (startAdjust reseeds Reason empty) —
    // otherwise the absence below could pass for the wrong reason.
    expect(screen.getByLabelText(/Reason/)).toHaveValue("");
    expect(screen.queryByText("boom")).not.toBeInTheDocument();
  });

  // The other half of the displacement rule: re-entering the SAME entry is
  // not a displacement. Clicking the row's adjust button again with that
  // entry's dialog already open reseeds the form, but the session is still
  // about this entry — its failed save's verdict must survive the re-entry,
  // not be abandoned as if the user had moved to a different day.
  it("keeps a save failure visible after re-entering the same entry's adjust", async () => {
    mockAdjustDailyEntry.mockRejectedValue(new ApiError(500, "Server error", "boom"));
    mockListDailyEntries.mockResolvedValue([RECONCILED]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });
    const adjustButton = await screen.findByRole("button", { name: "adjust" });

    fireEvent.click(adjustButton);
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save adjustment" }));
    });
    expect(within(dialog()).getByText("boom")).toBeInTheDocument();

    fireEvent.click(adjustButton); // same entry, dialog still open — reseed only
    expect(within(dialog()).getByText("boom")).toBeInTheDocument();
  });

  // #1168 — the setup read's own failure re-renders the page through
  // setPageError, an effect dependency: it must report once and not refetch.
  it("reports a failed flocks/grades setup read once, without reading again", async () => {
    mockListFlocks.mockRejectedValue(new Error("down"));
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    expect(await screen.findByText(i18n.t("history:loadFlocksGradesFailed"))).toBeInTheDocument();
    expect(mockListEggGrades).toHaveBeenCalledTimes(1);
  });

  it("keeps the flocks/grades setup failure out of the open adjust dialog", async () => {
    // Only the setup read fails — grades still load, so the dialog's own
    // fields render normally and the failure has nothing to do with them.
    mockListFlocks.mockRejectedValue(new Error("down"));
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });
    const message = i18n.t("history:loadFlocksGradesFailed");
    await screen.findByText(message);

    fireEvent.click(screen.getByRole("button", { name: "adjust" }));

    expect(within(dialog()).queryByText(message)).not.toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it("keeps a page failure while the adjust dialog opens and its own save fails", async () => {
    mockListFlocks.mockRejectedValue(new Error("down"));
    mockListDailyEntries.mockResolvedValue([RECONCILED]);
    mockAdjustDailyEntry.mockRejectedValue(new ApiError(500, "Server error", "boom"));
    renderWithProviders(<HistoryPage />, { token: ADMIN });
    const pageFailure = i18n.t("history:loadFlocksGradesFailed");
    await screen.findByText(pageFailure);

    fireEvent.click(screen.getByRole("button", { name: "adjust" }));
    expect(screen.getByText(pageFailure)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save adjustment" }));
    });

    expect(within(dialog()).getByText("boom")).toBeInTheDocument();
    expect(screen.getByText(pageFailure)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// i18n wiring (#182, Task 27, batch B5)
// ---------------------------------------------------------------------------

// `history` is English-only (not in TRANSLATED_NAMESPACES — see
// translations-status.ts), so under ANY UI language the rendered text falls
// back to this exact English string, same as a still-hardcoded literal would
// render — asserting plain English under default lng:"en" would prove nothing
// (CONTRIBUTING-i18n.md's fallback trap). Swap the catalog value at runtime
// instead, the same i18n.addResource technique the other batches use, so each
// marker only renders if the screen actually reads the catalog rather than a
// literal that happens to still match it.
describe("HistoryPage i18n wiring (#182, Task 27)", () => {
  function withOverride(ns: string, key: string, value: string, run: () => Promise<void> | void) {
    const original = i18n.getResource("en", ns, key) as string;
    i18n.addResource("en", ns, key, value);
    return Promise.resolve(run()).finally(() => {
      i18n.addResource("en", ns, key, original);
    });
  }

  it("reads the heading from the catalog, not a hardcoded literal", async () => {
    await withOverride("history", "title", "TITLE-MARKER", async () => {
      renderWithProviders(<HistoryPage />, { token: ADMIN });
      expect(await screen.findByRole("heading", { name: "TITLE-MARKER" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Daily entry history" })).not.toBeInTheDocument();
    });
  });

  it("reads a table column header from the catalog, not a hardcoded literal", async () => {
    await withOverride("history", "dateHeader", "DATE-HEADER-MARKER", async () => {
      mockListDailyEntries.mockResolvedValue([SUBMITTED]);
      renderWithProviders(<HistoryPage />, { token: ADMIN });
      expect(await screen.findByRole("columnheader", { name: "DATE-HEADER-MARKER" })).toBeInTheDocument();
      expect(screen.queryByRole("columnheader", { name: "Date" })).not.toBeInTheDocument();
    });
  });

  it("reads the flock filter label from the catalog, not a hardcoded literal", async () => {
    await withOverride("history", "flockLabel", "FLOCK-LABEL-MARKER", async () => {
      renderWithProviders(<HistoryPage />, { token: ADMIN });
      expect(await screen.findByLabelText("FLOCK-LABEL-MARKER")).toBeInTheDocument();
      expect(screen.queryByLabelText("Flock")).not.toBeInTheDocument();
    });
  });

  // Proves the adjust dialog's title reads the catalog template AND
  // interpolates the entry's free-form date + resolved flock name (DATA) —
  // a hardcoded template literal would never pick up the marker text even
  // though the date/flock would still look right.
  it("interpolates the date and flock into the adjust-dialog title from the catalog", async () => {
    await withOverride("history", "adjustDialogTitleWithEntry", "ADJUST-MARKER {{date}} / {{flock}} END", async () => {
      mockListDailyEntries.mockResolvedValue([SUBMITTED]);
      await openAdjustPanel();
      expect(screen.getByRole("dialog")).toHaveAccessibleName("ADJUST-MARKER 07/19/2026 / Hen House 1 END");
    });
  });

  // Proves the void confirm dialog's title is built with the IMPERATIVE
  // i18n.t() pattern (askReason runs in an event handler, not render) and
  // still reads the catalog template + interpolates date/flock (DATA).
  it("interpolates the date and flock into the void-confirm title from the catalog", async () => {
    await withOverride("history", "voidConfirmTitle", "VOID-MARKER {{date}} / {{flock}} END", async () => {
      mockListDailyEntries.mockResolvedValue([SUBMITTED]);
      renderWithProviders(<HistoryPage />, { token: ADMIN });
      fireEvent.click(await screen.findByRole("button", { name: "void" }));
      expect(screen.getByRole("dialog")).toHaveAccessibleName("VOID-MARKER 07/19/2026 / Hen House 1 END");
    });
  });

  // Proves the Voided pill's bespoke <span> reads the catalog, not the
  // hardcoded literal the pre-sweep component had — voidReason stays raw DATA
  // on the MUI Tooltip either way (#828 — the pill's native `title` moved to
  // a Tooltip, so hovering the pill is what surfaces it now).
  it("reads the Voided status pill from the catalog, not a hardcoded literal", async () => {
    await withOverride("history", "statusVoided", "VOIDED-BADGE-MARKER", async () => {
      mockListDailyEntries.mockResolvedValue([VOIDED]);
      renderWithProviders(<HistoryPage />, { token: ADMIN });
      const row = await screen.findByRole("row", { name: /Hen House 1/ });
      const pill = within(row).getByText("VOIDED-BADGE-MARKER");
      expect(pill).toBeInTheDocument();
      expect(within(row).queryByText("Voided")).not.toBeInTheDocument();
      fireEvent.mouseOver(pill);
      expect(await screen.findByRole("tooltip")).toHaveTextContent("spoiled"); // voidReason: raw DATA, untouched
    });
  });

  // Proves the default (Submitted/Draft) branch passes a translated `label`
  // into StatusBadge rather than relying on the raw `status` prop — StatusBadge
  // renders `label ?? status`, so a hardcoded/omitted label would still show
  // "Submitted" today (identity text) but would NOT pick up this override.
  it("reads the Submitted status label from the catalog via StatusBadge's label prop", async () => {
    await withOverride("history", "statusSubmitted", "SUBMITTED-MARKER", async () => {
      mockListDailyEntries.mockResolvedValue([SUBMITTED]);
      renderWithProviders(<HistoryPage />, { token: ADMIN });
      const row = await screen.findByRole("row", { name: /Hen House 1/ });
      expect(within(row).getByText("SUBMITTED-MARKER")).toBeInTheDocument();
      expect(within(row).queryByText("Submitted")).not.toBeInTheDocument();
    });
  });

  // Explicit requirement: the ManagerAdjusted pill is an intentional
  // harmonization, not a text-preserving retrofit — the raw wire status stays
  // "ManagerAdjusted", but the pill has always read "Adjusted" (matching the
  // shared enums:status.ManagerAdjusted label Dashboard's retrofit adopted;
  // see the `enums` namespace header comment in en.ts). This is a correctness
  // assertion under the real (default) catalog; the paired override test
  // below proves the text is catalog-sourced rather than still hardcoded.
  it("renders the ManagerAdjusted entry's status pill as 'Adjusted', not the raw status", async () => {
    mockListDailyEntries.mockResolvedValue([MANAGER_ADJUSTED]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });
    const row = await screen.findByRole("row", { name: /Hen House 1/ });
    expect(within(row).getByText("Adjusted")).toBeInTheDocument();
    expect(within(row).queryByText("ManagerAdjusted")).not.toBeInTheDocument();
  });

  it("reads the ManagerAdjusted ('Adjusted') status pill from the catalog, not a hardcoded literal", async () => {
    await withOverride("history", "statusAdjusted", "ADJUSTED-BADGE-MARKER", async () => {
      mockListDailyEntries.mockResolvedValue([MANAGER_ADJUSTED]);
      renderWithProviders(<HistoryPage />, { token: ADMIN });
      const row = await screen.findByRole("row", { name: /Hen House 1/ });
      const pill = within(row).getByText("ADJUSTED-BADGE-MARKER");
      expect(pill).toBeInTheDocument();
      expect(within(row).queryByText("Adjusted")).not.toBeInTheDocument();
      fireEvent.mouseOver(pill);
      expect(await screen.findByRole("tooltip")).toHaveTextContent("recount"); // adjustReason: raw DATA, untouched
    });
  });

  // Explicit requirement: the Locked pill's tooltip interpolates the raw
  // lockedAtUtc timestamp (DATA) into the catalog's "Locked {{time}}"
  // template (COPY) — a correctness assertion under the real (default)
  // catalog that the substitution actually happens, not just that the
  // template string exists.
  it("interpolates the locked timestamp into the Locked pill's tooltip", async () => {
    mockListDailyEntries.mockResolvedValue([LOCKED]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });
    const row = await screen.findByRole("row", { name: /Hen House 1/ });
    fireEvent.mouseOver(within(row).getByText("Locked"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Locked 2026-07-19T08:00:00Z");
  });

  // Paired wiring proof: overriding the TEMPLATE (not just the value the
  // {{time}} var carries) shows up verbatim around the interpolated
  // timestamp — a hardcoded `Locked ${e.lockedAtUtc}` template literal could
  // never pick up MARKER text on either side of the timestamp.
  it("reads the lockedAt tooltip template from the catalog, not a hardcoded literal", async () => {
    await withOverride("history", "lockedAt", "TIME-MARKER {{time}} MARKER-END", async () => {
      mockListDailyEntries.mockResolvedValue([LOCKED]);
      renderWithProviders(<HistoryPage />, { token: ADMIN });
      const row = await screen.findByRole("row", { name: /Hen House 1/ });
      fireEvent.mouseOver(within(row).getByText("Locked"));
      const tooltip = await screen.findByRole("tooltip");
      expect(tooltip).toHaveTextContent("TIME-MARKER 2026-07-19T08:00:00Z MARKER-END");
      expect(tooltip).not.toHaveTextContent(/^Locked /);
    });
  });

  // Imperative i18n.t() — the mount-effect .catch for the entries list (the
  // load() useCallback runs as a Promise callback, not render).
  it("reads the load-entries error from the catalog, not a hardcoded literal", async () => {
    mockListDailyEntries.mockRejectedValue(new Error("boom"));
    await withOverride("history", "loadEntriesFailed", "LOAD-ENTRIES-ERROR-MARKER", async () => {
      renderWithProviders(<HistoryPage />, { token: ADMIN });
      expect(await screen.findByText("LOAD-ENTRIES-ERROR-MARKER")).toBeInTheDocument();
      expect(screen.queryByText(/Could not load entries/)).not.toBeInTheDocument();
    });
  });

  // Imperative i18n.t() with interpolation — the "nothing left to adjust"
  // 409-rebind message, which interpolates the fresh entry's lowercased raw
  // status (see the locale-fragile note in en.ts and at the call site).
  it("interpolates the lowercased status into the nothing-to-adjust message from the catalog", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    mockAdjustDailyEntry.mockRejectedValue(new ApiError(409, "Conflict", "conflict"));
    mockGetDailyEntry.mockResolvedValue({ ...VOIDED, status: "Voided" });
    await withOverride("history", "nothingToAdjustMessage", "NOW-{{status}}-MARKER", async () => {
      await openAdjustPanel();
      // #394: Save stays disabled until grading reconciles — bring the
      // stored 40 + 20 up to the 90 sellable so the click actually reaches
      // the (mocked, 409-rejecting) API call this test is about.
      fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "45" } });
      fireEvent.change(screen.getByRole("spinbutton", { name: "Grade B" }), { target: { value: "45" } });
      fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Save adjustment" }));
      });
      expect(await screen.findByText("NOW-voided-MARKER")).toBeInTheDocument();
    });
  });
});

describe("HistoryPage list races (#469)", () => {
  // Six call sites shared one unticketed load: the filter effect, load-more,
  // the adjust and void refreshes, the 409 refresh, and the conflict rebind.
  // Whichever response landed last won, regardless of what the user had asked
  // for most recently.
  it("ignores a stale filter response that lands after a newer one", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    renderWithProviders(<HistoryPage />, { token: ADMIN });
    await screen.findByRole("row", { name: /07\/19\/2026/ });

    let releaseStale!: (rows: DailyEntry[]) => void;
    mockListDailyEntries.mockReturnValueOnce(new Promise((r) => { releaseStale = r; }));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-07-01" } });
    mockListDailyEntries.mockResolvedValueOnce([{ ...SUBMITTED, id: "fresh", date: "2026-07-20" }]);
    await act(async () => {
      fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-07-31" } });
    });
    expect(screen.getByRole("row", { name: /07\/20\/2026/ })).toBeInTheDocument();

    await act(async () => {
      releaseStale([{ ...SUBMITTED, id: "stale", date: "2026-07-02" }]);
    });
    expect(screen.getByRole("row", { name: /07\/20\/2026/ })).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /07\/02\/2026/ })).not.toBeInTheDocument();
  });

  it("withdraws load-more while a filter reload is in flight", async () => {
    // With the old windows' hasMore still true, a click mid-reload appended
    // the NEW filter's page onto the OLD filter's rows.
    const full = Array.from({ length: 50 }, (_, i) => ({
      ...SUBMITTED, id: `e${i}`, date: "2026-07-19",
    }));
    mockListDailyEntries.mockResolvedValueOnce(full);
    renderWithProviders(<HistoryPage />, { token: ADMIN });
    expect(await screen.findByRole("button", { name: "load more" })).toBeInTheDocument();

    let release!: (rows: DailyEntry[]) => void;
    mockListDailyEntries.mockReturnValueOnce(new Promise((r) => { release = r; }));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-07-01" } });
    expect(screen.queryByRole("button", { name: "load more" })).not.toBeInTheDocument();

    await act(async () => { release([SUBMITTED]); });
    expect(getRowByCellText("07/19/2026")).toBeInTheDocument();
  });
});

describe("HistoryPage setup failure (#469)", () => {
  // Without flocks and grades every row renders unresolvable ids, so that
  // read failing with nothing on screen is the one fatal case. The migration
  // to usePagedList briefly made this branch unreachable (the test is what
  // keeps it honest: `entries` is the hook handle, not the rows).
  it("shows the full-page error when the setup read fails and no entries loaded", async () => {
    mockListFlocks.mockRejectedValue(new Error("down"));
    mockListDailyEntries.mockReturnValue(new Promise(() => {}));
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    // The fatal branch is identified by its OWN heading ("History", the short
    // early-return title) and by the absence of the filter bar — the message
    // alone also renders in the ordinary banner, so asserting on it would
    // pass with the branch deleted (this test was vacuous until it did not
    // assert these two).
    expect(await screen.findByRole("heading", { name: "History" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Daily entry history" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("From")).not.toBeInTheDocument();
    expect(screen.getByText("Could not load flocks/grades.")).toBeInTheDocument();
  });
});

describe("HistoryPage void conflict messaging (#469)", () => {
  // The conflict message states the CONFLICT and makes no claim about the
  // list — three review rounds came from the old wording promising "the list
  // has been reloaded", which the screen cannot reliably know. When the
  // refresh does fail, the list says so itself through its own banner.
  it("does not claim a reload, and lets the list report its own failure", async () => {
    mockListDailyEntries
      .mockResolvedValueOnce([SUBMITTED])
      .mockRejectedValue(new Error("boom"));
    vi.mocked(voidDailyEntry).mockRejectedValue(new ApiError(409, "Conflict", "conflict"));
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    fireEvent.click(await screen.findByRole("button", { name: "void" }));
    fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox", { name: "Reason *" }),
      { target: { value: "miscounted" } });
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Void entry" }));
    });

    expect(screen.getByText(/check the list and retry/i)).toBeInTheDocument();
    expect(screen.queryByText(/has been reloaded/i)).not.toBeInTheDocument();
    // The failed refresh is reported by the list, not by the conflict copy.
    expect(screen.getByText("Could not load entries.")).toBeInTheDocument();
  });
});

describe("HistoryPage conflict reload is issued once (#469)", () => {
  // runWrite already re-reads in its rejection path, so a second reload here
  // is not just wasted: if the first succeeds and the duplicate transiently
  // fails, the hook clears the freshly loaded rows and reports failure —
  // strictly worse than either read alone.
  it("does not issue a second replacement read after a 409", async () => {
    mockListDailyEntries
      .mockResolvedValueOnce([SUBMITTED])   // initial
      .mockResolvedValueOnce([SUBMITTED])   // runWrite's own re-read: succeeds
      .mockRejectedValue(new Error("boom")); // any further read would fail
    vi.mocked(voidDailyEntry).mockRejectedValue(new ApiError(409, "Conflict", "conflict"));
    renderWithProviders(<HistoryPage />, { token: ADMIN });

    fireEvent.click(await screen.findByRole("button", { name: "void" }));
    fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox", { name: "Reason *" }),
      { target: { value: "miscounted" } });
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Void entry" }));
    });

    expect(mockListDailyEntries).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/check the list and retry/i)).toBeInTheDocument();
    // The refresh runWrite performed DID land, so its rows are on screen.
    await waitFor(() => expect(screen.getByRole("row", { name: /07\/19\/2026/ })).toBeInTheDocument());
  });
});

describe("HistoryPage adjust conflict — the rebind's own failure (#469)", () => {
  // rebindAfterConflict no longer reads the list, so the only thing that can
  // fail in it is the form's fetch of the winning entry. The message has to
  // say THAT, not "the list could not be reloaded" — the list is refreshed by
  // the write path and reports its own health separately.
  it("names the form's failed value load, not a list reload", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    mockAdjustDailyEntry.mockRejectedValue(new ApiError(409, "Conflict", "stale"));
    mockGetDailyEntry.mockRejectedValue(new Error("boom"));
    await openAdjustPanel();

    // Grading must reconcile or the submit never reaches the API (#394).
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "45" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade B" }), { target: { value: "45" } });
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save adjustment" }));
    });

    expect(screen.getByText(/latest values could not be loaded/i)).toBeInTheDocument();
    expect(screen.queryByText(/list could not be reloaded/i)).not.toBeInTheDocument();
  });
});

// #491 review — the 409 rebind reopens a panel the user may have dismissed
// while the re-read was still out. Found independently by two reviewers.
describe("HistoryPage rebind after a dismissed conflict (#491)", () => {
  it("explains the reopened panel even when the adjust was dismissed mid-flight", async () => {
    const WINNER: DailyEntry = {
      ...SUBMITTED, version: 2, totalEggs: 120,
      grades: [{ eggGradeId: "gr1", quantity: 60 }, { eggGradeId: "gr2", quantity: 60 }],
    };
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    mockAdjustDailyEntry.mockRejectedValue(new ApiError(409, "Conflict", "conflict"));
    // Hold the re-read open so the dismissal lands between the 409 and the rebind.
    let resolveReread!: (e: DailyEntry) => void;
    mockGetDailyEntry.mockReturnValueOnce(
      new Promise((resolve) => { resolveReread = resolve; }) as never);
    await openAdjustPanel();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "45" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade B" }), { target: { value: "45" } });
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save adjustment" }));
    });

    // Cancel is not gated on busy, so the user can walk away mid-rebind.
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await act(async () => {
      resolveReread(WINNER);
    });

    // The panel comes back on its own carrying the winner's numbers. Without
    // the rebind message that is a form reappearing for no stated reason.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Total eggs" })).toHaveValue(120);
    expect(await screen.findByText(/re-apply your correction/)).toBeInTheDocument();
  });

  // The catch is different: a FAILED re-read does not reopen the panel, so
  // when the user dismissed mid-flight there is no session for the failure
  // to belong to. Un-muting there anyway parks the message in the closed
  // "adjust" slot, where the next adjust dialog — any entry's — would replay
  // it (pi review of #491). The dismissal's mute is the mechanism that drops
  // it; the catch must not override it.
  it("drops the rebind-failed message after a dismissal, instead of parking it for the next dialog", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    mockAdjustDailyEntry.mockRejectedValue(new ApiError(409, "Conflict", "conflict"));
    let rejectReread!: (err: unknown) => void;
    mockGetDailyEntry.mockReturnValueOnce(
      new Promise((_resolve, reject) => { rejectReread = reject; }) as never);
    await openAdjustPanel();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "45" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade B" }), { target: { value: "45" } });
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save adjustment" }));
    });

    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await act(async () => {
      rejectReread(new ApiError(500, "Server error", "boom"));
    });

    // Dismissed session's failure lands nowhere (#474)...
    const failed = i18n.t("history:conflictRebindFailedMessage");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByText(failed)).not.toBeInTheDocument();

    // ...and is not replayed into the next session either.
    fireEvent.click(screen.getByRole("button", { name: "adjust" }));
    expect(screen.queryByText(failed)).not.toBeInTheDocument();
  });

  // And when the user did NOT dismiss, the failed re-read's message must
  // still land in the open panel — it sits on stale numbers, which is the
  // worst thing to leave unexplained.
  it("explains a failed re-read inside the panel the user kept open", async () => {
    mockListDailyEntries.mockResolvedValue([SUBMITTED]);
    mockAdjustDailyEntry.mockRejectedValue(new ApiError(409, "Conflict", "conflict"));
    mockGetDailyEntry.mockRejectedValueOnce(new ApiError(500, "Server error", "boom"));
    await openAdjustPanel();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade A" }), { target: { value: "45" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Grade B" }), { target: { value: "45" } });
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save adjustment" }));
    });

    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getByText(i18n.t("history:conflictRebindFailedMessage"))).toBeInTheDocument();
  });
});

// #703 PR 3 — the adjust dialog under the shared dialog session. Its
// superseded-success case is UNREACHABLE through the UI: the row's adjust
// button is `disabled={busy}` while the save is in flight, so submit ->
// dismiss -> reopen cannot complete (same as the four edits in #703 PR 2). So
// it is pinned by this wiring test plus its close mutation, not by an
// abandoned-success behaviour test; the `if (!current())` gate stays in
// onAdjustSubmit for INV-1, defensive and unpinnable. The two session edges,
// the same-id spare and the 409 rebind's own un-mute are pinned by the
// pre-existing tests the runbook's mutation rows name.
describe("HistoryPage adjust wiring under the shared dialog session (#703)", () => {
  // Already reconciled (grades sum 90 === sellable 90), so only the Reason
  // field stands between opening the dialog and a live Save button.
  const RECONCILED: DailyEntry = { ...SUBMITTED, grades: [{ eggGradeId: "gr1", quantity: 90 }] };

  it("a successful adjust closes its dialog and refreshes the list (adjust's superseded case is unreachable — see comment)", async () => {
    mockListDailyEntries.mockResolvedValue([RECONCILED]);
    mockAdjustDailyEntry.mockResolvedValue({ id: "de1", status: "ManagerAdjusted", version: 2 });
    await openAdjustPanel();
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save adjustment" }));
    });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText(i18n.t("history:entryAdjustedMessage"))).toBeInTheDocument();
    expect(mockListDailyEntries).toHaveBeenCalledTimes(2); // mount + the post-write refresh
  });

  // The dismiss edge, in isolation: Cancel is not busy-gated (#630), so an
  // adjust dismissed mid-flight has no session left to claim a message for;
  // the write still landed and the list still re-read.
  it("supersedes the adjust on dismissal alone: a late success refreshes the list but claims no message", async () => {
    mockListDailyEntries.mockResolvedValue([RECONCILED]);
    let resolveSave!: (v: { id: string; status: string; version: number }) => void;
    mockAdjustDailyEntry.mockReturnValueOnce(new Promise((resolve) => { resolveSave = resolve; }) as never);
    await openAdjustPanel();
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "recount" } });
    fireEvent.click(screen.getByRole("button", { name: "Save adjustment" })); // left pending
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await act(async () => { resolveSave({ id: "de1", status: "ManagerAdjusted", version: 2 }); });

    expect(mockListDailyEntries).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(i18n.t("history:entryAdjustedMessage"))).not.toBeInTheDocument();
  });

  // #709 — voiding an entry from its row while that same entry's adjust dialog
  // is open must force the adjust dialog closed on the void's SUCCESS path: a
  // stale adjust panel for a now-voided entry would only 409 on save. The 409
  // twin of this close is pinned by the #491 conflict tests; the success twin
  // was unpinned (dropping the whole line kept the suite green). The row void
  // button is reachable behind the adjust backdrop (#480), the shape the
  // conflict tests use.
  it("closes an open adjust dialog for the same entry when that entry is voided (#709)", async () => {
    mockListDailyEntries.mockResolvedValue([RECONCILED]);
    vi.mocked(voidDailyEntry).mockResolvedValue(undefined as never);
    await openAdjustPanel(); // adjust dialog open for de1

    // Reachable behind the backdrop (#480): void the same entry from its row.
    fireEvent.click(screen.getByRole("button", { name: "void", hidden: true }));
    const voidDlg = screen.getByRole("dialog", { name: /Void the/ });
    fireEvent.change(within(voidDlg).getByRole("textbox", { name: "Reason *" }), { target: { value: "spoiled" } });
    await act(async () => {
      fireEvent.click(within(voidDlg).getByRole("button", { name: "Void entry" }));
    });

    // The void landed and force-closed the same entry's adjust dialog.
    expect(vi.mocked(voidDailyEntry)).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText(i18n.t("history:entryVoidedMessage"))).toBeInTheDocument();
  });
});


it("labels status counts as loaded records in the history window", async () => {
  mockListDailyEntries.mockResolvedValue([SUBMITTED, DRAFT, LOCKED]);
  renderWithProviders(<HistoryPage />, { token: ADMIN });
  const summary = await screen.findByLabelText("Loaded history context");
  await waitFor(() => expect(summary).toHaveTextContent("Loaded records3"));
  expect(summary).toHaveTextContent("Submitted1");
  expect(summary).toHaveTextContent("Draft1");
  expect(summary).toHaveTextContent("Locked1");
});

it("uses an unfilled status dot, preserving the reason, and always offers filter reset", async () => {
  mockListDailyEntries.mockResolvedValue([VOIDED]);
  renderWithProviders(<HistoryPage />, { token: ADMIN });
  const row = await screen.findByRole("row", { name: /Voided/ });
  const status = within(row).getByText("Voided");
  expect(status).not.toHaveClass("badge");
  expect(status).toHaveAttribute("title", VOIDED.voidReason);
  expect(status).toHaveTextContent(/^Voided$/);
  expect(status.querySelector('[aria-hidden="true"]')).toHaveStyle({
    width: "6px", height: "6px", borderRadius: "50%", backgroundColor: cssVar("--error", "background-color"),
  });
  expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument();
});


it("mutes voided cells without muting submitted cells", async () => {
  mockListDailyEntries.mockResolvedValue([VOIDED, SUBMITTED]);
  renderWithProviders(<HistoryPage />, { token: ADMIN });
  const voided = await screen.findByRole("row", { name: /Voided/ });
  const submitted = screen.getByRole("row", { name: /Submitted/ });
  for (const cell of within(voided).getAllByRole("cell")) {
    expect(cell).toHaveStyle({ color: cssVar("--muted") });
  }
  for (const cell of within(submitted).getAllByRole("cell")) {
    expect(cell).not.toHaveStyle({ color: cssVar("--muted") });
  }
});


it("keeps the history summary mounted with unknown counts during filter reload", async () => {
  mockListDailyEntries.mockResolvedValueOnce([SUBMITTED]);
  renderWithProviders(<HistoryPage />, { token: ADMIN });
  const summary = await screen.findByLabelText("Loaded history context");
  expect(summary).toHaveTextContent("Loaded records1");
  const pending = Promise.withResolvers<DailyEntry[]>();
  mockListDailyEntries.mockReturnValueOnce(pending.promise);
  fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-07-01" } });
  expect(screen.getByLabelText("Loaded history context")).toBe(summary);
  expect(summary).toHaveTextContent("Loaded records—");
  expect(summary).toHaveTextContent("Submitted—");
  await act(async () => { pending.resolve([DRAFT]); });
  expect(summary).toHaveTextContent("Draft1");
  expect(summary).toHaveTextContent("Submitted0");
});

it("distinguishes neutral Draft from warning Adjusted status dots", async () => {
  mockListDailyEntries.mockResolvedValue([DRAFT, MANAGER_ADJUSTED]);
  renderWithProviders(<HistoryPage />, { token: ADMIN });
  const draft = await screen.findByRole("row", { name: /Draft/ });
  const adjusted = screen.getByRole("row", { name: /Adjusted/ });
  expect(within(draft).getByText("Draft").querySelector('[aria-hidden="true"]'))
    .toHaveStyle({ backgroundColor: cssVar("--muted", "background-color") });
  expect(within(adjusted).getByText("Adjusted").querySelector('[aria-hidden="true"]'))
    .toHaveStyle({ backgroundColor: cssVar("--warn", "background-color") });
});
