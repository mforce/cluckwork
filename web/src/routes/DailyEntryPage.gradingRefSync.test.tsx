import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { DailyEntryPage } from "./DailyEntryPage";
import {
  listFlocks, listEggGrades, listEggUnitConversions, listDailyEntries,
  listFeedUsage, listWaterUsage, getFlock,
} from "../api/cluckwork";
import type { Flock, EggGrade, DailyEntry } from "../api/cluckwork";
import { todayIso } from "../lib/dates";
import { NO_RECORD_HISTORY, RECORD_HISTORY } from "../test/fixtures";
import { clearBoundAccount } from "../auth/tokenStore";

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
    getFlock: vi.fn(),
  };
});

const FLOCK: Flock = {
  ...NO_RECORD_HISTORY,
  id: "f1", farmId: "farm1", houseId: "h1", name: "Hen House 1", breed: "ISA",
  placementDate: "2026-01-01", initialCount: 100, currentBirds: 98, status: "Active", version: 0,
};

const GRADES: EggGrade[] = [
  { ...NO_RECORD_HISTORY, id: "gr1", farmId: "farm1", name: "Grade A", gradeType: "Size", sortOrder: 1, isSaleable: true, dailyEntryKind: "Manual", active: true, lowStockFloor: null },
  { ...NO_RECORD_HISTORY, id: "gr2", farmId: "farm1", name: "Grade B", gradeType: "Size", sortOrder: 2, isSaleable: true, dailyEntryKind: "Manual", active: true, lowStockFloor: null },
];

const DRAFT: DailyEntry = {
  ...RECORD_HISTORY,
  id: "de1", farmId: "farm1", houseId: "h1", flockId: "f1", date: todayIso(), status: "Draft",
  totalEggs: 30, crackedEggs: 0, dirtyEggs: 0, discardedEggs: 0, mortalityCount: 0,
  crackedGradeId: null, dirtyGradeId: null,
  grades: [{ eggGradeId: "gr1", quantity: 10 }, { eggGradeId: "gr2", quantity: 20 }],
  version: 1, adjustReason: null, voidReason: null,
  lockedAtUtc: null, adjustedFrom: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  clearBoundAccount();
  localStorage.clear();
  vi.mocked(listFlocks).mockResolvedValue([FLOCK]);
  vi.mocked(getFlock).mockResolvedValue(FLOCK);
  vi.mocked(listEggGrades).mockResolvedValue(GRADES);
  vi.mocked(listEggUnitConversions).mockResolvedValue([
    { id: "c1", unitCode: "Individual", eggsPerUnit: 1, active: true, version: 0 },
  ]);
  vi.mocked(listDailyEntries).mockResolvedValue([DRAFT]);
  vi.mocked(listFeedUsage).mockResolvedValue([]);
  vi.mocked(listWaterUsage).mockResolvedValue([]);
});

describe("DailyEntryPage GradingPanel gradeQtyRef prefill sync (#1607)", () => {
  it("increments a prefilled grade from its loaded quantity without wiping sibling grades", async () => {
    render(<MemoryRouter><DailyEntryPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByLabelText("Grade A")).toHaveValue(10));
    expect(screen.getByLabelText("Grade B")).toHaveValue(20);

    fireEvent.click(screen.getByRole("button", { name: "Increase grade a" }));

    expect(screen.getByLabelText("Grade A")).toHaveValue(11);
    expect(screen.getByLabelText("Grade B")).toHaveValue(20);
  });
});
