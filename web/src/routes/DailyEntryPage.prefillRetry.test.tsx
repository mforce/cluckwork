import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent, waitFor, act } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { DailyEntryPage } from "./DailyEntryPage";
import {
  listFlocks, listEggGrades, listEggUnitConversions, listDailyEntries, createFlock,
  listFeedUsage, listWaterUsage, recordDailyEntry, getFlock,
} from "../api/cluckwork";
import type { Flock, EggGrade, DailyEntry } from "../api/cluckwork";
import { todayIso } from "../lib/dates";
import { NO_RECORD_HISTORY, RECORD_HISTORY } from "../test/fixtures";
import { clearBoundAccount } from "../auth/tokenStore";
import i18n from "../i18n";

vi.mock("../auth/useAuth", () => ({
  useAuth: () => ({ isAdmin: true }),
}));

vi.mock("../api/cluckwork", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/cluckwork")>();
  return {
    ...actual,
    listFlocks: vi.fn(),
    listFeedUsage: vi.fn(),
    listWaterUsage: vi.fn(),
    listEggGrades: vi.fn(),
    listEggUnitConversions: vi.fn(),
    listDailyEntries: vi.fn(),
    recordDailyEntry: vi.fn(),
    submitDailyEntry: vi.fn(),
    createFlock: vi.fn(),
    getFlock: vi.fn(),
  };
});

const mockListFlocks = vi.mocked(listFlocks);
const mockListEggGrades = vi.mocked(listEggGrades);
const mockListEggUnitConversions = vi.mocked(listEggUnitConversions);
const mockListDailyEntries = vi.mocked(listDailyEntries);
const mockListFeedUsage = vi.mocked(listFeedUsage);
const mockListWaterUsage = vi.mocked(listWaterUsage);
const mockRecordDailyEntry = vi.mocked(recordDailyEntry);
const mockCreateFlock = vi.mocked(createFlock);

const FLOCK: Flock = {
  ...NO_RECORD_HISTORY,
  id: "f1", farmId: "farm1", houseId: "h1", name: "Hen House 1", breed: "ISA",
  placementDate: "2026-01-01", initialCount: 100, currentBirds: 98, status: "Active", version: 0,
};

const FLOCK_2: Flock = {
  ...FLOCK,
  id: "f2", name: "Coop 2", breed: "Lohmann",
};

const GRADES: EggGrade[] = [
  { ...NO_RECORD_HISTORY, id: "gr1", farmId: "farm1", name: "Grade A", gradeType: "Size", sortOrder: 1, isSaleable: true, dailyEntryKind: "Manual", active: true, lowStockFloor: null },
  { ...NO_RECORD_HISTORY, id: "gr2", farmId: "farm1", name: "Grade B", gradeType: "Size", sortOrder: 2, isSaleable: true, dailyEntryKind: "Manual", active: true, lowStockFloor: null },
];

const entryFor = (date: string, status: DailyEntry["status"]): DailyEntry => ({
  ...RECORD_HISTORY,
  id: "de1", farmId: "farm1", houseId: "h1", flockId: "f1", date, status,
  totalEggs: 100, crackedEggs: 2, dirtyEggs: 3, discardedEggs: 5, mortalityCount: 1,
  crackedGradeId: null, dirtyGradeId: null,
  grades: [{ eggGradeId: "gr1", quantity: 60 }, { eggGradeId: "gr2", quantity: 25 }],
  version: 1, adjustReason: null, voidReason: null,
  lockedAtUtc: status === "Draft" ? null : "2026-07-20T10:00:00Z", adjustedFrom: null,
});

function saveDraftBtn() {
  return screen.getByRole("button", { name: /Save draft/ });
}

beforeEach(() => {
  vi.resetAllMocks();
  clearBoundAccount();
  localStorage.clear();
  mockListFlocks.mockResolvedValue([FLOCK]);
  vi.mocked(getFlock).mockResolvedValue(FLOCK);
  mockListEggGrades.mockResolvedValue(GRADES);
  mockListEggUnitConversions.mockResolvedValue([
    { id: "c1", unitCode: "Individual", eggsPerUnit: 1, active: true, version: 0 },
  ]);
  mockListDailyEntries.mockResolvedValue([]);
  mockListFeedUsage.mockResolvedValue([]);
  mockListWaterUsage.mockResolvedValue([]);
  mockRecordDailyEntry.mockResolvedValue({ id: "saved-1" } as never);
});

describe("DailyEntryPage prefill retry after switching days (#1605)", () => {
  it("clears Day A draft counts and status when switching to Day B, failing prefill, and retrying into an empty day", async () => {
    mockListDailyEntries.mockResolvedValueOnce([entryFor(todayIso(), "Draft")]);
    render(<MemoryRouter><DailyEntryPage /></MemoryRouter>);
    await screen.findByLabelText("Grade A");
    await waitFor(() => expect(screen.getByLabelText("Total eggs")).toHaveValue(100));
    expect(screen.getByLabelText("Grade A")).toHaveValue(60);

    mockListDailyEntries.mockRejectedValueOnce(new Error("offline"));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-07-01" } });
    expect(await screen.findByText(/Could not check whether this day/)).toBeInTheDocument();
    expect(saveDraftBtn()).toBeDisabled();

    mockListDailyEntries.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("common:retry") }));
    await waitFor(() => expect(saveDraftBtn()).toBeEnabled());

    expect(screen.getByLabelText("Total eggs")).toHaveValue(0);
    expect(screen.getByLabelText("Cracked")).toHaveValue(0);
    expect(screen.getByLabelText("Dirty")).toHaveValue(0);
    expect(screen.getByLabelText("Discarded")).toHaveValue(0);
    expect(screen.getByLabelText("Mortality")).toHaveValue(0);
    expect(screen.getByLabelText("Grade A")).toHaveValue(0);
    expect(screen.getByLabelText("Grade B")).toHaveValue(0);
    expect(screen.queryByText(/Draft, saved|Editing draft/)).toBeNull();

    await act(async () => { fireEvent.click(saveDraftBtn()); });
    expect(mockRecordDailyEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-07-01",
        totalEggs: 0,
        crackedEggs: 0,
        dirtyEggs: 0,
        discardedEggs: 0,
        mortalityCount: 0,
        grades: undefined,
      }),
      expect.any(String),
    );
  });

  it("unlocks Day B from a submitted Day A, preserves Day B edits typed during retry banner, and drops untouched Day A fields", async () => {
    mockListDailyEntries.mockResolvedValueOnce([entryFor(todayIso(), "Submitted")]);
    render(<MemoryRouter><DailyEntryPage /></MemoryRouter>);
    expect(await screen.findByText(/already submitted/)).toBeInTheDocument();
    expect(screen.getByLabelText("Total eggs")).toBeDisabled();

    mockListDailyEntries.mockRejectedValueOnce(new Error("offline"));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-07-01" } });
    expect(await screen.findByText(/Could not check whether this day/)).toBeInTheDocument();
    expect(screen.queryByText(/already submitted/)).toBeNull();
    expect(screen.getByLabelText("Total eggs")).toBeEnabled();
    expect(saveDraftBtn()).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Total eggs"), { target: { value: "17" } });

    mockListDailyEntries.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("common:retry") }));
    await waitFor(() => expect(saveDraftBtn()).toBeEnabled());

    expect(screen.getByLabelText("Total eggs")).toHaveValue(17);
    expect(screen.getByLabelText("Cracked")).toHaveValue(0);
    expect(screen.getByLabelText("Mortality")).toHaveValue(0);
    expect(screen.getByLabelText("Grade A")).toHaveValue(0);
    expect(screen.queryByText(/already submitted/)).toBeNull();

    await act(async () => { fireEvent.click(saveDraftBtn()); });
    expect(mockRecordDailyEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-07-01",
        totalEggs: 17,
        crackedEggs: 0,
        mortalityCount: 0,
        grades: undefined,
      }),
      expect.any(String),
    );
  });

  it("clears the prior flock's counts when switching flocks on the same date, failing prefill, and retrying into an empty day", async () => {
    mockListFlocks.mockResolvedValue([FLOCK, FLOCK_2]);
    mockListDailyEntries.mockResolvedValueOnce([entryFor(todayIso(), "Draft")]);
    render(<MemoryRouter><DailyEntryPage /></MemoryRouter>);
    await screen.findByLabelText("Grade A");
    await waitFor(() => expect(screen.getByLabelText("Total eggs")).toHaveValue(100));

    mockListDailyEntries.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(screen.getByRole("textbox", { name: "Flock" }));
    fireEvent.click(await screen.findByRole("option", { name: /Coop 2/ }));
    expect(await screen.findByText(/Could not check whether this day/)).toBeInTheDocument();
    expect(saveDraftBtn()).toBeDisabled();

    mockListDailyEntries.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("common:retry") }));
    await waitFor(() => expect(saveDraftBtn()).toBeEnabled());

    expect(screen.getByLabelText("Total eggs")).toHaveValue(0);
    expect(screen.getByLabelText("Grade A")).toHaveValue(0);
    expect(screen.queryByText(/Draft, saved|Editing draft/)).toBeNull();

    await act(async () => { fireEvent.click(saveDraftBtn()); });
    expect(mockRecordDailyEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        flockId: "f2",
        date: todayIso(),
        totalEggs: 0,
        grades: undefined,
      }),
      expect.any(String),
    );
  });

  it("hides the previous day's failure banner before the new target's prefill settles", async () => {
    mockListDailyEntries.mockRejectedValueOnce(new Error("offline"));
    render(<MemoryRouter><DailyEntryPage /></MemoryRouter>);
    expect(await screen.findByText(/Could not check whether this day/)).toBeInTheDocument();

    let settleNext!: (entries: DailyEntry[]) => void;
    mockListDailyEntries.mockReturnValueOnce(new Promise((r) => { settleNext = r; }));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-07-01" } });

    await waitFor(() =>
      expect(mockListDailyEntries).toHaveBeenCalledWith(expect.objectContaining({ from: "2026-07-01" })),
    );
    expect(screen.queryByText(/Could not check whether this day/)).toBeNull();
    expect(saveDraftBtn()).toBeDisabled();

    await act(async () => { settleNext([]); });
    await waitFor(() => expect(saveDraftBtn()).toBeEnabled());
  });
});

describe("DailyEntryPage new-flock picker handoff (#1605)", () => {
  it("keeps Save draft enabled and submittable after creating a new flock via exact GET hydration", async () => {
    const CREATED: Flock = { ...FLOCK, id: "f2", name: "Rhode Reds", breed: "Rhode Island Red" };
    mockCreateFlock.mockResolvedValueOnce({ id: "f2" });
    vi.mocked(getFlock).mockImplementation(async (id: string) => (id === "f2" ? CREATED : FLOCK));

    render(<MemoryRouter><DailyEntryPage /></MemoryRouter>);
    await screen.findByLabelText("Grade A");
    await waitFor(() => expect(saveDraftBtn()).toBeEnabled());

    fireEvent.click(screen.getByRole("button", { name: "+ new flock" }));
    const dlg = screen.getByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText("Name"), { target: { value: "Rhode Reds" } });
    fireEvent.change(within(dlg).getByLabelText("Breed"), { target: { value: "Rhode Island Red" } });
    await act(async () => {
      fireEvent.click(within(dlg).getByRole("button", { name: "Create flock" }));
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Flock" })).toHaveValue("Rhode Reds (Rhode Island Red)"),
    );
    await act(async () => {});

    expect(saveDraftBtn()).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Total eggs"), { target: { value: "12" } });
    await act(async () => { fireEvent.click(saveDraftBtn()); });
    expect(mockRecordDailyEntry).toHaveBeenCalledWith(
      expect.objectContaining({ flockId: "f2", totalEggs: 12 }),
      expect.any(String),
    );
  });
});
