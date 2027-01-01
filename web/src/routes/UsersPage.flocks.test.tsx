import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, fireEvent, act, waitFor } from "@testing-library/react";
import { UsersPage } from "./UsersPage";
import { renderWithProviders } from "../test/renderWithProviders";
import type { FlockAssignment, User } from "../api/cluckwork";
import { ApiError } from "../api/client";
import i18n from "../i18n";
import {
  ADMIN,
  ADMIN_USER,
  ASSIGN_1,
  FLOCK_A,
  FLOCK_ARCHIVED,
  FLOCK_B,
  OWNER_STEP_UP_PASSWORD,
  WORKER_USER,
  assignTrigger,
  fillFlockPassword,
  flockPasswordInput,
  mockAssignFlock,
  mockListAssignments,
  mockListFlocks,
  mockListUsers,
  mockStepUp,
  mockUnassignFlock,
  pickFlock,
  renderReady,
  resetUsersMocks,
  setAssignmentsFor,
  userActions,
} from "../test/usersPageHarness";

vi.mock("../api/cluckwork", () => ({
  listUsers: vi.fn(),
  createUser: vi.fn(),
  updateUser: vi.fn(),
  setUserPassword: vi.fn(),
  changeUserRole: vi.fn(),
  changeUserEmail: vi.fn(),
  disableUser: vi.fn(),
  enableUser: vi.fn(),
  resetUserTwoFactor: vi.fn(),
  removeUserPasskeys: vi.fn(),
  listFlockAssignments: vi.fn(),
  assignFlock: vi.fn(),
  unassignFlock: vi.fn(),
  listFlocks: vi.fn(),
  getFlock: vi.fn(),
  getCustomer: vi.fn(),
}));

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return { ...actual, stepUp: vi.fn() };
});

beforeEach(resetUsersMocks);

describe("UsersPage flock scoping", () => {
  it("drills into a worker's assignments on 'flocks', scoped to that user", async () => {
    mockListAssignments.mockResolvedValue([ASSIGN_1]);
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });

    expect(mockListAssignments).toHaveBeenCalledWith("u-w");
    // F133: the per-worker panel now opens in the shared dialog, titled with the
    // worker's email (its accessible name).
    const panel = await screen.findByRole("dialog", { name: /Flock access — worker@farm.test/ });
    // The assignment's flock id resolves to a name via the loaded flocks list.
    // Scope to the <li> so it doesn't collide with the picker's "Coop A".
    const item = within(panel).getByRole("listitem");
    expect(within(item).getByText("Coop A")).toBeInTheDocument();
    expect(within(item).getByRole("button", { name: "remove" })).toBeInTheDocument();
  });

  // #612 — a promoted user keeps their retained rows, inert but still
  // visible/removable; adding a NEW one is refused server-side, so the add
  // control is disabled here rather than letting the admin discover that as
  // a 422.
  it("shows a promoted user's retained assignment as inactive/removable, with add disabled", async () => {
    mockListAssignments.mockResolvedValue([ASSIGN_1]);
    await renderReady(ADMIN);

    const adminRow = screen.getByRole("row", { name: /boss@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(adminRow).getByRole("button", { name: "flocks" }));
    });

    const panel = await screen.findByRole("dialog", { name: /Flock access — boss@farm.test/ });
    expect(within(panel).getByText(
      /no longer a plain Worker.*have no effect on their access/,
    )).toBeInTheDocument();

    const item = within(panel).getByRole("listitem");
    expect(within(item).getByText("Coop A")).toBeInTheDocument();
    expect(within(item).getByText("(inactive)")).toBeInTheDocument();
    // Removal stays available regardless of role — same step-up gate as any
    // other worker's row, not disabled BECAUSE this target is elevated.
    fillFlockPassword();
    expect(within(item).getByRole("button", { name: "remove" })).toBeEnabled();

    // Adding a NEW assignment is refused for a non-Worker target — no picker,
    // no "Assign flock" button, just the explanatory hint.
    expect(within(panel).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Assign flock" })).not.toBeInTheDocument();
    expect(within(panel).getByText("Flock assignments only apply to a plain Worker.")).toBeInTheDocument();
  });

  // #1398 review r1 — with nothing to assign or remove, nothing is confirmed,
  // so the dialog asks for no proof.
  it("asks no proof of a promoted user's dialog with nothing to remove", async () => {
    mockListAssignments.mockResolvedValue([]);
    await renderReady(ADMIN);

    await act(async () => {
      fireEvent.click(userActions(screen.getByRole("row", { name: /boss@farm.test/ })).getByRole("button", { name: "flocks" }));
    });

    const panel = await screen.findByRole("dialog", { name: /Flock access — boss@farm.test/ });
    expect(within(panel).getByText("Flock assignments only apply to a plain Worker.")).toBeInTheDocument();
    expect(within(panel).queryByRole("heading", { name: i18n.t("users:confirmItsYouHeading") })).not.toBeInTheDocument();
    expect(within(panel).queryByLabelText(/Your current password/)).not.toBeInTheDocument();
  });

  it("shows the empty-assignments hint (account-wide access) and lists only ACTIVE flocks to assign", async () => {
    setAssignmentsFor("u-w", []);
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });

    expect(await screen.findByText(/No assignments — account-wide access/)).toBeInTheDocument();
    // #512 — the picker's discovery is eligibility-scoped to ACTIVE flocks:
    // archived ones are never offered as a new assignment.
    fireEvent.click(assignTrigger());
    expect(await screen.findByRole("option", { name: "Coop A" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Coop B" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Old Coop" })).toBeNull();
  });

  it("assigns the SELECTED flock (off the default first) to the open worker with userId, flockId, and a key", async () => {
    setAssignmentsFor("u-w", []);
    mockAssignFlock.mockResolvedValue({ id: "as-new" });
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });
    await screen.findByText(/account-wide access/);

    // Default assign selection is the first active flock (fl1); choose fl2.
    await pickFlock("Coop B");
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assign flock" }));
    });

    // #606 — the typed proof goes to stepUp(), and the returned grant rides
    // the write as its fourth argument.
    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(mockAssignFlock).toHaveBeenCalledWith("u-w", "fl2", expect.any(String), "grant-default");
    // Refreshes the assignment list for the same worker afterwards.
    expect(mockListAssignments).toHaveBeenLastCalledWith("u-w");
    // Cleared synchronously, so re-entry is required for the next action.
    expect(flockPasswordInput()).toHaveValue("");
  });

  it("requests a fresh step-up token for a second assign, never reusing the first grant", async () => {
    setAssignmentsFor("u-w", []);
    mockAssignFlock.mockResolvedValue({ id: "as-new" });
    mockStepUp
      .mockResolvedValueOnce({ token: "grant-1", expiresAt: "2026-01-01T00:05:00Z" })
      .mockResolvedValueOnce({ token: "grant-2", expiresAt: "2026-01-01T00:05:00Z" });
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });
    await screen.findByText(/account-wide access/);

    // #646 — no preselected flock, so BOTH assigns name their own.
    await pickFlock("Coop A");
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assign flock" }));
    });
    expect(mockAssignFlock).toHaveBeenNthCalledWith(1, "u-w", "fl1", expect.any(String), "grant-1");

    await pickFlock("Coop B");
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assign flock" }));
    });

    expect(mockStepUp).toHaveBeenCalledTimes(2);
    expect(mockAssignFlock).toHaveBeenNthCalledWith(2, "u-w", "fl2", expect.any(String), "grant-2");
  });

  it("replays the SAME assign key after a failure, and rotates it after success", async () => {
    setAssignmentsFor("u-w", []);
    mockAssignFlock.mockRejectedValueOnce(new ApiError(500, "Server error", "boom"));
    mockAssignFlock.mockResolvedValue({ id: "as-new" });
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });
    await screen.findByText(/account-wide access/);

    // The assign scope keys off (openUser, selected flock); the default selection
    // (first active flock, fl1) is unchanged across all three clicks → same scope.
    const assign = () => screen.getByRole("button", { name: "Assign flock" });

    // Attempt 1 — fails, so the key is kept.
    // #646 — the dialog no longer preselects a flock (a role grant must not
    // carry one the admin never chose), so this test picks the flock it used
    // to inherit. What it asserts is unchanged.
    await pickFlock("Coop A");
    fillFlockPassword();
    await act(async () => { fireEvent.click(assign()); });
    expect(await screen.findByText(/Server error|boom/)).toBeInTheDocument();

    // Attempt 2 — resubmit the same selection → replay of the kept key.
    // Fresh re-entry is required for every action, success or failure alike.
    fillFlockPassword();
    await act(async () => { fireEvent.click(assign()); });

    // Attempt 3 — the prior success cleared the key → a fresh one on the next write.
    fillFlockPassword();
    await act(async () => { fireEvent.click(assign()); });

    const k1 = mockAssignFlock.mock.calls[0][2];
    const k2 = mockAssignFlock.mock.calls[1][2];
    const k3 = mockAssignFlock.mock.calls[2][2];
    expect(k2).toBe(k1); // failure kept the key → exact replay
    expect(k3).not.toBe(k2); // success rotated it → next write is fresh
  });

  it("removes an assignment with the userId, the assignment id, and a key, then refreshes to empty", async () => {
    mockListAssignments.mockResolvedValueOnce([ASSIGN_1]).mockResolvedValueOnce([]);
    mockUnassignFlock.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });
    const item = await screen.findByRole("listitem");
    // #646 — the dialog no longer preselects a flock (a role grant must not
    // carry one the admin never chose), so this test picks the flock it used
    // to inherit. What it asserts is unchanged.
    await pickFlock("Coop A");
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(within(item).getByRole("button", { name: "remove" }));
    });

    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(mockUnassignFlock).toHaveBeenCalledWith("u-w", "as1", expect.any(String), "grant-default");
    expect(await screen.findByText(/No assignments — account-wide access/)).toBeInTheDocument();
  });

  // #646 — this used to assert the dialog opened on the first active flock.
  // The default is now BLANK by owner decision: this dialog grants scope, and
  // an arbitrary alphabetically-first house is not a grant anyone chose. What
  // the test still guards is the part that mattered — a previous open's pick
  // must never survive into the next one.
  it("resets the assign picker to blank each time the dialog opens", async () => {
    setAssignmentsFor("u-w", []);
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    // Open, switch the pick off the default (fl1 -> fl2), then close.
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });
    await screen.findByRole("dialog", { name: /Flock access/ });
    await pickFlock("Coop B");
    expect(assignTrigger()).toHaveAccessibleName("Flock");
    expect(assignTrigger()).toHaveValue("Coop B");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    // Reopen — the picker is back to BLANK, not the stale fl2, so a
    // distracted admin cannot assign the previous worker's pick by accident.
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks", hidden: true }));
    });
    await screen.findByRole("dialog", { name: /Flock access/ });
    expect(assignTrigger()).toHaveAccessibleName("Flock");
    expect(assignTrigger()).toHaveValue("Select a flock");
  });

  it("closes the flock dialog on Done", async () => {
    mockListAssignments.mockResolvedValue([ASSIGN_1]);
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });
    const panel = await screen.findByRole("dialog", { name: /Flock access/ });

    fireEvent.click(within(panel).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("discards a stale refresh from a worker whose dialog was closed and reopened for another", async () => {
    const WORKER_2: User = {
      id: "u-w2", email: "worker2@farm.test", displayName: "Walt", role: "Worker", disabledAt: null, twoFactorEnabled: false, passkeyCount: 0,
    };
    mockListUsers.mockResolvedValue([WORKER_USER, WORKER_2, ADMIN_USER]);
    // Call 1: open A (has Coop A). Call 2: A's post-remove refresh — hung.
    // Call 3: open B (empty). If the guard fails, A's refresh overwrites B.
    let resolveStale!: (v: FlockAssignment[]) => void;
    mockListAssignments
      .mockResolvedValueOnce([ASSIGN_1])
      .mockImplementationOnce(() => new Promise<FlockAssignment[]>((r) => { resolveStale = r; }))
      .mockResolvedValueOnce([]);
    mockUnassignFlock.mockResolvedValue(undefined);

    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText("worker@farm.test");

    // Open worker A, remove its assignment — the refresh now hangs (busy).
    const rowA = screen.getByRole("row", { name: /worker@farm\.test/ });
    await act(async () => {
      fireEvent.click(userActions(rowA).getByRole("button", { name: "flocks" }));
    });
    const panelA = await screen.findByRole("dialog", { name: /Flock access — worker@farm\.test/ });
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(within(panelA).getByRole("button", { name: "remove" }));
    });

    // Close A and open worker B while A's refresh is still in flight.
    fireEvent.click(within(panelA).getByRole("button", { name: "Done" }));
    const rowB = screen.getByRole("row", { name: /worker2@farm\.test/, hidden: true });
    await act(async () => {
      fireEvent.click(userActions(rowB).getByRole("button", { name: "flocks", hidden: true }));
    });
    const panelB = await screen.findByRole("dialog", { name: /Flock access — worker2@farm\.test/ });
    expect(within(panelB).getByText(/No assignments — account-wide access/)).toBeInTheDocument();

    // A's refresh finally resolves — it must NOT splice A's list into B's dialog.
    await act(async () => { resolveStale([ASSIGN_1]); });
    expect(within(panelB).queryByRole("listitem")).toBeNull();
    expect(within(panelB).getByText(/No assignments — account-wide access/)).toBeInTheDocument();
  });

  it("surfaces an error when an assign fails, keeping the panel open", async () => {
    setAssignmentsFor("u-w", []);
    mockAssignFlock.mockRejectedValue(new ApiError(409, "Conflict", "already assigned"));
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });
    await screen.findByText(/account-wide access/);
    // #646 — the dialog no longer preselects a flock (a role grant must not
    // carry one the admin never chose), so this test picks the flock it used
    // to inherit. What it asserts is unchanged.
    await pickFlock("Coop A");
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assign flock" }));
    });

    expect(await screen.findByText(/already assigned|Conflict/)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument(); // dialog stayed open
  });

  // #606 — step-up for flock scoping. Same read-then-clear-before-issuance
  // and stale-continuation contract as every other step-up site on this page.
  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
    return { promise, resolve, reject };
  }

  it("clears the password before awaiting step-up issuance (assign)", async () => {
    const grant = deferred<{ token: string; expiresAt: string }>();
    mockStepUp.mockReturnValue(grant.promise);
    mockAssignFlock.mockResolvedValue({ id: "as-new" });
    setAssignmentsFor("u-w", []);
    await renderReady(ADMIN);
    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });
    await screen.findByText(/account-wide access/);
    // #646 — the dialog no longer preselects a flock (a role grant must not
    // carry one the admin never chose), so this test picks the flock it used
    // to inherit. What it asserts is unchanged.
    await pickFlock("Coop A");
    fillFlockPassword();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assign flock" }));
    });
    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    // Erased synchronously — before the deferred grant even resolves.
    expect(flockPasswordInput()).toHaveValue("");
    expect(mockAssignFlock).not.toHaveBeenCalled();

    await act(async () => grant.resolve({ token: "assign-grant", expiresAt: "2026-01-01T00:05:00Z" }));
    expect(mockAssignFlock).toHaveBeenCalledWith("u-w", "fl1", expect.any(String), "assign-grant");
  });

  it("clears the password before awaiting step-up issuance (remove)", async () => {
    const grant = deferred<{ token: string; expiresAt: string }>();
    mockStepUp.mockReturnValue(grant.promise);
    mockListAssignments.mockResolvedValue([ASSIGN_1]);
    mockUnassignFlock.mockResolvedValue(undefined);
    await renderReady(ADMIN);
    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });
    const item = await screen.findByRole("listitem");
    fillFlockPassword();

    await act(async () => {
      fireEvent.click(within(item).getByRole("button", { name: "remove" }));
    });
    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(flockPasswordInput()).toHaveValue("");
    expect(mockUnassignFlock).not.toHaveBeenCalled();

    await act(async () => grant.resolve({ token: "unassign-grant", expiresAt: "2026-01-01T00:05:00Z" }));
    expect(mockUnassignFlock).toHaveBeenCalledWith("u-w", "as1", expect.any(String), "unassign-grant");
  });

  it("does not let a stale assign continuation write, refresh, or report into a reopened SAME worker's dialog", async () => {
    const grant = deferred<{ token: string; expiresAt: string }>();
    mockStepUp.mockReturnValue(grant.promise);
    mockAssignFlock.mockResolvedValue({ id: "as-new" });
    setAssignmentsFor("u-w", []);
    await renderReady(ADMIN);
    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    const open = () => fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks", hidden: true }));

    await act(async () => { open(); });
    await screen.findByText(/account-wide access/);
    // #703 PR 4 — since #646 the dialog no longer preselects a flock, so
    // without this pick Assign is disabled and the submit below never ran:
    // the test passed with the guard deleted (mutation row F5).
    await pickFlock("Coop A");
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assign flock" }));
    });

    // Close and reopen the SAME worker — a target-ID-only guard would treat
    // this as still-current, since the target never changed.
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await act(async () => { open(); });
    await screen.findByText(/account-wide access/);
    const listCallsBeforeLateGrant = mockListAssignments.mock.calls.length;

    await act(async () => grant.resolve({ token: "stale-grant", expiresAt: "2026-01-01T00:05:00Z" }));

    expect(mockAssignFlock).not.toHaveBeenCalled();
    // No extra refresh triggered by the stale continuation.
    expect(mockListAssignments.mock.calls.length).toBe(listCallsBeforeLateGrant);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).queryByText(/Server error|Conflict/)).not.toBeInTheDocument();
  });

  it("does not let a stale remove continuation write, refresh, or report into a reopened SAME worker's dialog", async () => {
    const grant = deferred<{ token: string; expiresAt: string }>();
    mockStepUp.mockReturnValue(grant.promise);
    mockListAssignments.mockResolvedValue([ASSIGN_1]);
    mockUnassignFlock.mockResolvedValue(undefined);
    await renderReady(ADMIN);
    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    const open = () => fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks", hidden: true }));

    await act(async () => { open(); });
    const item = await screen.findByRole("listitem");
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(within(item).getByRole("button", { name: "remove" }));
    });

    // Close and reopen the SAME worker — a target-ID-only guard would treat
    // this as still-current, since the target never changed.
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await act(async () => { open(); });
    await screen.findByRole("listitem");
    const listCallsBeforeLateGrant = mockListAssignments.mock.calls.length;

    await act(async () => grant.resolve({ token: "stale-grant", expiresAt: "2026-01-01T00:05:00Z" }));

    expect(mockUnassignFlock).not.toHaveBeenCalled();
    expect(mockListAssignments.mock.calls.length).toBe(listCallsBeforeLateGrant);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  // #609 review — the stale-continuation tests above close+reopen mid
  // STEP-UP-ISSUANCE (safe: nothing has been written yet). This is the
  // window they deliberately don't cover: once the actual assign/unassign
  // request has started, closing and reopening the SAME worker loads data
  // that predates the write, and the write's own eventual completion is
  // correctly discarded by the bumped generation — leaving the reopened
  // dialog stale until closed and reopened again post-settle. Every
  // dismissal path (Done, the close button, Escape, a backdrop click) must
  // be blocked for that window, proving no such close+reopen is reachable.
  it("blocks every dismissal path while an assign write is in flight, and allows closing once it settles", async () => {
    const write = deferred<{ id: string }>();
    setAssignmentsFor("u-w", []);
    mockAssignFlock.mockReturnValue(write.promise);
    await renderReady(ADMIN);
    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });
    await screen.findByText(/account-wide access/);
    // #646 — the dialog no longer preselects a flock (a role grant must not
    // carry one the admin never chose), so this test picks the flock it used
    // to inherit. What it asserts is unchanged.
    await pickFlock("Coop A");
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assign flock" }));
    });

    // Step-up already resolved (the default mock is immediate); assignFlock
    // itself is the one still pending.
    expect(mockAssignFlock).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();

    fireEvent.click(document.querySelector(".dialog-backdrop")!);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Dispatched on the dialog itself so it bubbles through MUI's Modal root,
    // the same adjustment Dialog.test.tsx's closeDisabled test needed —
    // `document` is not an ancestor of the dialog subtree.
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await act(async () => { write.resolve({ id: "as-new" }); });

    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("blocks every dismissal path while an unassign write is in flight, and allows closing once it settles", async () => {
    const write = deferred<void>();
    mockListAssignments.mockResolvedValue([ASSIGN_1]);
    mockUnassignFlock.mockReturnValue(write.promise);
    await renderReady(ADMIN);
    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });
    const item = await screen.findByRole("listitem");
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(within(item).getByRole("button", { name: "remove" }));
    });

    expect(mockUnassignFlock).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();

    fireEvent.click(document.querySelector(".dialog-backdrop")!);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Dispatched on the dialog itself so it bubbles through MUI's Modal root,
    // the same adjustment Dialog.test.tsx's closeDisabled test needed —
    // `document` is not an ancestor of the dialog subtree.
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await act(async () => { write.resolve(); });

    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("does not let a stale open-load failure surface a page error into a reopened SAME worker's dialog", async () => {
    const staleLoad = deferred<FlockAssignment[]>();
    mockListAssignments
      .mockImplementationOnce(() => staleLoad.promise)
      .mockResolvedValueOnce([]);
    await renderReady(ADMIN);
    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    const open = () => fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks", hidden: true }));

    // First open's load hangs — no dialog yet, so there's nothing to close;
    // a second click on the SAME row's button re-invokes openAssignments and
    // bumps the generation while the first load is still in flight.
    await act(async () => { open(); });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await act(async () => { open(); });
    await screen.findByText(/account-wide access/);

    // The stale first load now fails — it must not blow away the fresh
    // dialog with a page-level error.
    await act(async () => { staleLoad.promise.catch(() => {}); staleLoad.reject(new Error("boom")); });

    expect(screen.queryByText(/boom/)).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: /Flock access — worker@farm.test/ })).toBeInTheDocument();
  });
});

// #512 (T037/T028) — the assignment picker's dialog lifecycle: every open
// issues a FRESH controlled generation (the active default, or a fresh blank
// before the flock list resolves), and a reopen never retains the previous
// open's exploration or selection. The US2 write guard (canSubmit on both
// the button and the handler) and the archived/retained identity's exact
// resolution ride on the same controlled transitions.
describe("UsersPage assignment picker lifecycle (#512)", () => {
  it("opens with a fresh BLANK default when no active flock has loaded, and stays unarmed", async () => {
    // The account's flock list carries NO active flock (all archived): the
    // page's display list is empty, so openAssignments' fresh controlled
    // generation commits the BLANK (account-wide) — never a stale selection,
    // never an archived identity. The trigger shows the uncommitted label
    // and the Assign write is suppressed, whatever the step-up state.
    mockListFlocks.mockImplementation(async () => [FLOCK_ARCHIVED]);
    setAssignmentsFor("u-w", []);
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });
    const panel = await screen.findByRole("dialog", { name: /Flock access — worker@farm.test/ });
    // Fresh blank generation: the trigger shows the uncommitted label…
    const trigger = within(panel).getByRole("textbox", { name: "Flock" });
    expect(trigger).toBeInTheDocument();
    expect(trigger).toHaveValue("Select a flock");
    // …and no write is armed, whatever the step-up state.
    fillFlockPassword();
    expect(screen.getByRole("button", { name: "Assign flock" })).toBeDisabled();
  });

  it("reopening a DIFFERENT worker resets the picker to the default and never retains the prior selection", async () => {
    const WORKER_2: User = { id: "u-w2", email: "worker2@farm.test", displayName: "Walt", role: "Worker", disabledAt: null, twoFactorEnabled: false, passkeyCount: 0 };
    mockListUsers.mockResolvedValue([WORKER_USER, WORKER_2, ADMIN_USER]);
    setAssignmentsFor("u-w", []);
    await renderReady(ADMIN);

    const rowA = screen.getByRole("row", { name: /worker@farm\.test/ });
    await act(async () => { fireEvent.click(userActions(rowA).getByRole("button", { name: "flocks" })); });
    await screen.findByRole("dialog", { name: /Flock access — worker@farm.test/ });
    // Worker A commits fl2 off the fl1 default…
    await pickFlock("Coop B");
    expect(assignTrigger()).toHaveAccessibleName("Flock");
    expect(assignTrigger()).toHaveValue("Coop B");
    // …and the dialog is closed and reopened for worker B.
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    const rowB = screen.getByRole("row", { name: /worker2@farm\.test/, hidden: true });
    await act(async () => { fireEvent.click(userActions(rowB).getByRole("button", { name: "flocks", hidden: true })); });
    const panelB = await screen.findByRole("dialog", { name: /Flock access — worker2@farm.test/ });
    // #646 — B's fresh generation is back on the BLANK default; A's pick
    // never leaks into B's dialog. The leak is what this test guards, and it
    // is now guarded against a blank rather than against fl1.
    const triggerB = within(panelB).getByRole("textbox", { name: "Flock" });
    expect(triggerB).toBeInTheDocument();
    expect(triggerB).toHaveValue("Select a flock");
  });

  it("reopening the SAME worker does not retain prior EXPLORATION (typed query) either", async () => {
    setAssignmentsFor("u-w", []);
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => { fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" })); });
    await screen.findByRole("dialog", { name: /Flock access/ });
    // Explore (type) without committing, then close.
    fireEvent.click(assignTrigger());
    const combobox = await screen.findByRole("combobox");
    fireEvent.change(combobox, { target: { value: "Coop B" } });
    expect(await screen.findByRole("option", { name: "Coop B" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    // Reopen: the fresh generation restores the committed default's label —
    // the abandoned query text is gone, not retained.
    await act(async () => { fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks", hidden: true })); });
    await screen.findByRole("dialog", { name: /Flock access/ });
    expect(assignTrigger()).toHaveAccessibleName("Flock");
    expect(assignTrigger()).toHaveValue("Select a flock");
    fireEvent.click(assignTrigger());
    const reopened = await screen.findByRole("combobox");
    expect(reopened).toHaveValue("");
  });

  it("retains a RETAINED archived identity exactly — the row-owned name resolves it, never a first-result substitution", async () => {
    // The retained row's identity is fl3 (Archived) — outside the picker's
    // ACTIVE discovery AND outside the page's capped display list (the mock
    // below strips it). The row's OWN flockName (the T047 scoped left join)
    // must render the exact archived name; nothing on this screen may
    // substitute a first discovery result for it.
    mockListFlocks.mockImplementation(async () => [FLOCK_A, FLOCK_B]); // fl3 not in the display list
    setAssignmentsFor("u-w", [{ id: "as1", flockId: "fl3", flockName: "Old Coop" }]);
    mockAssignFlock.mockResolvedValue({ id: "as-new" });
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => { fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" })); });
    const panel = await screen.findByRole("dialog", { name: /Flock access — worker@farm.test/ });
    // The retained row renders the EXACT archived name from its OWN row data
    // (the display list does not even carry fl3 — a list lookup would have
    // fallen back to the raw id slice).
    const item = await within(panel).findByRole("listitem");
    expect(within(item).getByText("Old Coop")).toBeInTheDocument();

    // #646 — the picker opens BLANK: the retained archived identity must
    // never leak into it, and the picker's discovery must not substitute a
    // first result for it either. Assigning still names a flock the admin
    // picked, which is the point of the blank.
    expect(assignTrigger()).toHaveAccessibleName("Flock");
    expect(assignTrigger()).toHaveValue("Select a flock");
    await pickFlock("Coop A");
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assign flock" }));
    });
    expect(mockAssignFlock).toHaveBeenCalledWith("u-w", "fl1", expect.any(String), "grant-default");
  });

  // #512 US4 (T043/T051) — a retained assignment's own flockName is null
  // (the flock left the caller's tenant/flock scope between reads), even
  // though the SAME id is present in the page's own display list under a
  // DIFFERENT-looking name. The row must show the translated unavailable
  // label, never that catalog substitution and never a raw id fragment.
  it("a retained assignment whose own flockName is null shows the translated unavailable label — never the catalog's name for that id, never an id fragment", async () => {
    mockListFlocks.mockImplementation(async () => [FLOCK_A, FLOCK_B]); // fl1 IS in the display list
    // Bypass the beforeEach's own catalog-derived mock (it recomputes
    // flockName from the SAME fixture flocks, which can never produce a
    // genuinely out-of-scope null) — supply the exact server response.
    mockListAssignments.mockResolvedValueOnce([{ id: "as1", flockId: "fl1", flockName: null }]);
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => { fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" })); });
    const panel = await screen.findByRole("dialog", { name: /Flock access — worker@farm.test/ });
    const item = await within(panel).findByRole("listitem");
    expect(within(item).getByText(i18n.t("users:assignmentFlockUnavailable"))).toBeInTheDocument();
    expect(within(item).queryByText("Coop A")).not.toBeInTheDocument();
    expect(within(item).queryByText("fl1")).not.toBeInTheDocument();
  });

  it("a retained farm-wide assignment (flockId null) shows the translated farm-wide label, never a raw id", async () => {
    setAssignmentsFor("u-w", [{ id: "as1", flockId: null, flockName: null }]);
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => { fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" })); });
    const panel = await screen.findByRole("dialog", { name: /Flock access — worker@farm.test/ });
    const item = await within(panel).findByRole("listitem");
    expect(within(item).getByText(i18n.t("users:farmWideAssignmentLabel"))).toBeInTheDocument();
  });

  it("never submits while exploring: the button disables and the HANDLER guard refuses a direct call", async () => {
    setAssignmentsFor("u-w", []);
    mockAssignFlock.mockResolvedValue({ id: "as-new" });
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => { fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" })); });
    await screen.findByRole("dialog", { name: /Flock access/ });

    // Open the picker and TYPE (exploration) — the committed fl1 default is
    // not what the admin is about to pick, so the write must be suppressed
    // even though a committed entity exists.
    fireEvent.click(assignTrigger());
    const combobox = await screen.findByRole("combobox");
    fireEvent.change(combobox, { target: { value: "Coop B" } });
    await screen.findByRole("option", { name: "Coop B" });
    fillFlockPassword();
    expect(screen.getByRole("button", { name: "Assign flock" })).toBeDisabled();

    // Bypass the disabled button and fire the handler directly: the
    // canSubmit guard inside onAssign is the real write-safety boundary —
    // a disabled button alone is not.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assign flock" }));
    });
    expect(mockAssignFlock).not.toHaveBeenCalled();
    expect(mockStepUp).not.toHaveBeenCalled();
  });
});
