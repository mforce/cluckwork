import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, fireEvent, act, waitFor } from "@testing-library/react";
import { FlocksPage } from "./FlocksPage";
import { renderWithProviders } from "../test/renderWithProviders";
import {
  archiveFlock, createFlock, depleteFlock, listBirdMovements, listFlocks,
  reactivateFlock, recordBirdMovement, updateFlock,
} from "../api/cluckwork";
import type { Flock } from "../api/cluckwork";
import { ApiError } from "../api/client";
import i18n from "../i18n";
import { NO_RECORD_HISTORY } from "../test/fixtures";

vi.mock("../api/cluckwork", () => ({
  listFlocks: vi.fn(),
  createFlock: vi.fn(),
  updateFlock: vi.fn(),
  recordBirdMovement: vi.fn(),
  depleteFlock: vi.fn(),
  archiveFlock: vi.fn(),
  reactivateFlock: vi.fn(),
  listBirdMovements: vi.fn(),
  getFlock: vi.fn(),
  getCustomer: vi.fn(),
}));

const mockListFlocks = vi.mocked(listFlocks);
const mockUpdate = vi.mocked(updateFlock);

const FLOCK_V2: Flock = {
  ...NO_RECORD_HISTORY,
  id: "f1", farmId: "farm1", houseId: "h1", name: "Hen House 1", breed: "Leghorn",
  placementDate: "2026-01-01", initialCount: 100, currentBirds: 98, status: "Active", version: 2,
};

const SECOND_FLOCK: Flock = {
  ...NO_RECORD_HISTORY,
  id: "f2", farmId: "farm1", houseId: "h1", name: "Barn B", breed: "Sussex",
  placementDate: "2026-01-15", initialCount: 80, currentBirds: 80, status: "Active", version: 4,
};

const ADMIN = { sub: "u1", role: "Admin" };
const dialog = () => screen.getByRole("dialog");

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockListFlocks.mockResolvedValue([FLOCK_V2, SECOND_FLOCK]);
  mockUpdate.mockResolvedValue(undefined);
  vi.mocked(createFlock).mockResolvedValue({ id: "new" });
  vi.mocked(recordBirdMovement).mockResolvedValue({ id: "mv" });
  vi.mocked(depleteFlock).mockResolvedValue(undefined);
  vi.mocked(archiveFlock).mockResolvedValue(undefined);
  vi.mocked(reactivateFlock).mockResolvedValue(undefined);
  vi.mocked(listBirdMovements).mockResolvedValue([]);
});

async function renderReady(flocks: Flock[] = [FLOCK_V2, SECOND_FLOCK]) {
  mockListFlocks.mockResolvedValue(flocks);
  renderWithProviders(<FlocksPage />, { token: ADMIN });
  await screen.findByRole("row", { name: new RegExp(flocks[0].name) });
}

describe("FlocksPage edit version guard (#1577)", () => {
  it("submits the row's observed version from both table and inspector edit entry points", async () => {
    await renderReady();

    // Table entry point
    const row = screen.getByRole("row", { name: /Hen House 1/ });
    fireEvent.click(within(row).getByRole("button", { name: "edit" }));
    fireEvent.change(within(dialog()).getByLabelText("Edit breed"), { target: { value: "Rhode Island Red" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });
    expect(mockUpdate.mock.calls[0][1]).toEqual({
      version: 2, name: "Hen House 1", breed: "Rhode Island Red", placementDate: "2026-01-01", initialCount: 100,
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // Inspector entry point
    const secondRow = screen.getByRole("row", { name: /Barn B/ });
    fireEvent.click(within(secondRow).getByRole("cell", { name: "Barn B" }));
    const inspector = screen.getByRole("region", { name: "Flock details" });
    fireEvent.click(within(inspector).getByRole("button", { name: "edit" }));
    fireEvent.change(within(dialog()).getByRole("spinbutton", { name: "Edit bird count" }), { target: { value: "85" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });
    expect(mockUpdate.mock.calls[1][0]).toBe("f2");
    expect(mockUpdate.mock.calls[1][1]).toEqual({
      version: 4, name: "Barn B", breed: "Sussex", placementDate: "2026-01-15", initialCount: 85,
    });
  });

  it("keeps focus while editing fields and preserves captured version across stepper updates", async () => {
    await renderReady();
    fireEvent.click(within(screen.getByRole("row", { name: /Hen House 1/ })).getByRole("button", { name: "edit" }));
    const breedInput = within(dialog()).getByLabelText("Edit breed");
    breedInput.focus();
    fireEvent.change(breedInput, { target: { value: "Orpington" } });
    expect(breedInput).toHaveFocus();

    fireEvent.click(within(dialog()).getByRole("button", { name: "Increase edit bird count" }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });
    expect(mockUpdate.mock.calls[0][1]).toEqual({
      version: 2, name: "Hen House 1", breed: "Orpington", placementDate: "2026-01-01", initialCount: 101,
    });
  });

  it.each([
    ["Flock.VersionMismatch"],
    ["Concurrency conflict"],
  ])("on %s 409 reloads, rebinds to the winner's values and version, moves focus, never auto-retries, and lets a manual save or fresh reopen succeed", async (title) => {
    const winner: Flock = { ...FLOCK_V2, breed: "Rhode Island Red", version: 3 };
    mockUpdate.mockRejectedValueOnce(new ApiError(409, title, "stale"));
    await renderReady();
    mockListFlocks.mockResolvedValue([winner, SECOND_FLOCK]);

    fireEvent.click(within(screen.getByRole("row", { name: /Hen House 1/ })).getByRole("button", { name: "edit" }));
    fireEvent.change(within(dialog()).getByRole("spinbutton", { name: "Edit bird count" }), { target: { value: "101" } });

    const saveButton = within(dialog()).getByRole("button", { name: "Save" });
    saveButton.focus();
    await act(async () => { fireEvent.click(saveButton); });

    // No automatic retry of the stale write.
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(within(dialog()).queryByRole("alert")?.textContent).toBe(i18n.t("flocks:conflictRebindMessage"));
    expect(within(dialog()).getByLabelText("Edit breed")).toHaveValue("Rhode Island Red");
    expect(within(dialog()).getByRole("spinbutton", { name: "Edit bird count" })).toHaveValue(100);
    // Dialog.focusKey pulls focus back to the first field after rebind.
    await waitFor(() => expect(within(dialog()).getByLabelText("Edit name")).toHaveFocus());

    // Manual re-apply against the rebound version uses a fresh idempotency key.
    fireEvent.change(within(dialog()).getByRole("spinbutton", { name: "Edit bird count" }), { target: { value: "101" } });
    mockUpdate.mockResolvedValueOnce(undefined);
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });
    expect(mockUpdate).toHaveBeenCalledTimes(2);
    expect(mockUpdate.mock.calls[0][1]).toMatchObject({ version: 2, breed: "Leghorn", initialCount: 101 });
    expect(mockUpdate.mock.calls[1][1]).toMatchObject({ version: 3, breed: "Rhode Island Red", initialCount: 101 });
    expect(mockUpdate.mock.calls[1][2]).not.toBe(mockUpdate.mock.calls[0][2]);
  });

  it("refreshes the table on 409 so closing and freshly reopening from the inspector sends the new version", async () => {
    const winner: Flock = { ...FLOCK_V2, breed: "Rhode Island Red", version: 3 };
    mockUpdate.mockRejectedValueOnce(new ApiError(409, "Flock.VersionMismatch", "stale"));
    await renderReady();
    mockListFlocks.mockResolvedValue([winner, SECOND_FLOCK]);

    fireEvent.click(within(screen.getByRole("row", { name: /Hen House 1/ })).getByRole("cell", { name: "Hen House 1" }));
    const inspector = screen.getByRole("region", { name: "Flock details" });
    fireEvent.click(within(inspector).getByRole("button", { name: "edit" }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(within(inspector).getByRole("button", { name: "edit" }));
    expect(within(dialog()).getByLabelText("Edit breed")).toHaveValue("Rhode Island Red");
    mockUpdate.mockResolvedValueOnce(undefined);
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });
    expect(mockUpdate.mock.calls[1][1]).toMatchObject({ version: 3, breed: "Rhode Island Red" });
    expect(mockUpdate.mock.calls[1][2]).not.toBe(mockUpdate.mock.calls[0][2]);
  });

  it("shows conflictRebindFailedMessage and stays open when the 409 reload fails", async () => {
    mockUpdate.mockRejectedValueOnce(new ApiError(409, "Flock.VersionMismatch", "stale"));
    await renderReady();
    mockListFlocks.mockRejectedValueOnce(new ApiError(500, "Server error", "offline"));

    fireEvent.click(within(screen.getByRole("row", { name: /Hen House 1/ })).getByRole("button", { name: "edit" }));
    fireEvent.change(within(dialog()).getByLabelText("Edit breed"), { target: { value: "My Draft" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });

    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(within(dialog()).queryByRole("alert")?.textContent).toBe(i18n.t("flocks:conflictRebindFailedMessage"));
    expect(within(dialog()).getByLabelText("Edit breed")).toHaveValue("My Draft");
  });

  it("moves focus back to the name field when a delayed 409 reload rebinds the dialog", async () => {
    const winner: Flock = { ...FLOCK_V2, breed: "Rhode Island Red", version: 3 };
    const reload = deferred<Flock[]>();
    mockUpdate.mockRejectedValueOnce(new ApiError(409, "Flock.VersionMismatch", "stale"));
    await renderReady();
    mockListFlocks.mockReturnValueOnce(reload.promise);

    fireEvent.click(within(screen.getByRole("row", { name: /Hen House 1/ })).getByRole("button", { name: "edit" }));
    const nameInput = within(dialog()).getByLabelText("Edit name");
    await waitFor(() => expect(nameInput).toHaveFocus());

    const countInput = within(dialog()).getByRole("spinbutton", { name: "Edit bird count" });
    countInput.focus();
    expect(countInput).toHaveFocus();

    fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockListFlocks).toHaveBeenCalledTimes(2));
    expect(nameInput).not.toHaveFocus();

    await act(async () => {
      reload.resolve([winner, SECOND_FLOCK]);
      await reload.promise;
    });

    await waitFor(() => expect(within(dialog()).getByLabelText("Edit name")).toHaveFocus());
  });

  it("stays closed with no stale error when dismissed before a delayed 409 reload resolves", async () => {
    const winner: Flock = { ...FLOCK_V2, breed: "Rhode Island Red", version: 3 };
    const reload = deferred<Flock[]>();
    mockUpdate.mockRejectedValueOnce(new ApiError(409, "Flock.VersionMismatch", "stale"));
    await renderReady();
    mockListFlocks.mockReturnValueOnce(reload.promise);

    fireEvent.click(within(screen.getByRole("row", { name: /Hen House 1/ })).getByRole("button", { name: "edit" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockListFlocks).toHaveBeenCalledTimes(2));

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await act(async () => {
      reload.resolve([winner, SECOND_FLOCK]);
      await reload.promise;
    });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(i18n.t("flocks:conflictRebindMessage"))).toBeNull();
  });

  it.each([
    ["resolves", "resolve"],
    ["rejects", "reject"],
  ] as const)("keeps New flock open with no stale error when a dismissed edit's 409 reload %s", async (_label, outcome) => {
    const winner: Flock = { ...FLOCK_V2, breed: "Rhode Island Red", version: 3 };
    const reload = deferred<Flock[]>();
    mockUpdate.mockRejectedValueOnce(new ApiError(409, "Flock.VersionMismatch", "stale"));
    await renderReady();
    mockListFlocks.mockReturnValueOnce(reload.promise);

    fireEvent.click(within(screen.getByRole("row", { name: /Hen House 1/ })).getByRole("button", { name: "edit" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockListFlocks).toHaveBeenCalledTimes(2));

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /New flock/i }));
    expect(screen.getByRole("dialog", { name: i18n.t("flocks:newFlockDialogTitle") })).toBeInTheDocument();

    await act(async () => {
      if (outcome === "resolve") {
        reload.resolve([winner, SECOND_FLOCK]);
        await reload.promise;
      } else {
        reload.reject(new ApiError(500, "Server error", "offline"));
        await reload.promise.catch(() => undefined);
      }
    });

    expect(screen.queryByRole("heading", { name: i18n.t("flocks:editFlockDialogTitle") })).toBeNull();
    expect(screen.getByRole("dialog", { name: i18n.t("flocks:newFlockDialogTitle") })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps non-version 409 as a plain error with form inputs and idempotency key intact", async () => {
    mockUpdate.mockRejectedValueOnce(
      new ApiError(409, "A request with this Idempotency-Key is still being processed. Retry shortly.", "In progress."),
    );
    await renderReady();

    fireEvent.click(within(screen.getByRole("row", { name: /Hen House 1/ })).getByRole("button", { name: "edit" }));
    fireEvent.change(within(dialog()).getByLabelText("Edit breed"), { target: { value: "Kept Breed" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });

    expect(within(dialog()).getByText("In progress.")).toBeInTheDocument();
    expect(within(dialog()).getByLabelText("Edit breed")).toHaveValue("Kept Breed");
    expect(mockListFlocks).toHaveBeenCalledTimes(1); // no conflict reload

    mockUpdate.mockResolvedValueOnce(undefined);
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });
    expect(mockUpdate.mock.calls[1][1]).toMatchObject({ version: 2, breed: "Kept Breed" });
    expect(mockUpdate.mock.calls[1][2]).toBe(mockUpdate.mock.calls[0][2]);
  });

  it("disables edit inputs while a follow-up refresh is pending and preserves exact body and key on unchanged retry", async () => {
    const refresh = deferred<Flock[]>();
    await renderReady([FLOCK_V2, SECOND_FLOCK]);
    mockUpdate.mockResolvedValueOnce(undefined); // write commits
    mockListFlocks.mockReturnValueOnce(refresh.promise);

    fireEvent.click(within(screen.getByRole("row", { name: /Hen House 1/ })).getByRole("button", { name: "edit" }));
    fireEvent.change(within(dialog()).getByLabelText("Edit breed"), { target: { value: "Committed Breed" } });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockListFlocks).toHaveBeenCalledTimes(2));

    expect(within(dialog()).getByLabelText("Edit name")).toBeDisabled();
    expect(within(dialog()).getByLabelText("Edit breed")).toBeDisabled();
    expect(within(dialog()).getByLabelText("Edit placement date")).toBeDisabled();
    expect(within(dialog()).getByRole("spinbutton", { name: "Edit bird count" })).toBeDisabled();

    await act(async () => {
      refresh.reject(new ApiError(500, "Server error", "refresh boom"));
      await refresh.promise.catch(() => undefined);
    });

    expect(within(dialog()).queryByRole("alert")?.textContent).toContain("refresh boom");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(within(dialog()).getByLabelText("Edit breed")).toBeEnabled();

    // Unchanged retry replays the identical body (same version: 2) and identical key.
    mockUpdate.mockResolvedValueOnce(undefined);
    mockListFlocks.mockResolvedValueOnce([{ ...FLOCK_V2, breed: "Committed Breed", version: 3 }, SECOND_FLOCK]);
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });

    expect(mockUpdate).toHaveBeenCalledTimes(2);
    expect(mockUpdate.mock.calls[1][1]).toEqual(mockUpdate.mock.calls[0][1]);
    expect(mockUpdate.mock.calls[1][1]).toMatchObject({ version: 2, breed: "Committed Breed" });
    expect(mockUpdate.mock.calls[1][2]).toBe(mockUpdate.mock.calls[0][2]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("rotates the idempotency key when the user changes a field after a failed refresh so 409 rebind recovers cleanly", async () => {
    const committed: Flock = { ...FLOCK_V2, breed: "Committed Breed", version: 3 };
    await renderReady([FLOCK_V2, SECOND_FLOCK]);
    mockUpdate.mockResolvedValueOnce(undefined); // first save commits
    mockListFlocks.mockRejectedValueOnce(new ApiError(500, "Server error", "refresh boom"));

    fireEvent.click(within(screen.getByRole("row", { name: /Hen House 1/ })).getByRole("button", { name: "edit" }));
    fireEvent.change(within(dialog()).getByLabelText("Edit breed"), { target: { value: "Committed Breed" } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });
    expect(within(dialog()).queryByRole("alert")?.textContent).toContain("refresh boom");

    // Changing the draft mints a fresh key instead of reusing the committed request's key.
    fireEvent.change(within(dialog()).getByLabelText("Edit breed"), { target: { value: "Amended Breed" } });
    mockUpdate.mockRejectedValueOnce(new ApiError(409, "Flock.VersionMismatch", "stale"));
    mockListFlocks.mockResolvedValueOnce([committed, SECOND_FLOCK]);
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });

    expect(mockUpdate).toHaveBeenCalledTimes(2);
    expect(mockUpdate.mock.calls[1][1]).toMatchObject({ version: 2, breed: "Amended Breed" });
    expect(mockUpdate.mock.calls[1][2]).not.toBe(mockUpdate.mock.calls[0][2]);
    expect(within(dialog()).queryByRole("alert")?.textContent).toBe(i18n.t("flocks:conflictRebindMessage"));
    expect(within(dialog()).getByLabelText("Edit breed")).toHaveValue("Committed Breed");
  });
});
