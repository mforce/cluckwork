import { flushSync } from "react-dom";
import { vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { UsersPage } from "../routes/UsersPage";
import { renderWithProviders } from "./renderWithProviders";
import { NO_RECORD_HISTORY } from "./fixtures";
import {
  assignFlock,
  changeUserEmail,
  changeUserRole,
  createUser,
  disableUser,
  enableUser,
  getFlock,
  listFlockAssignments,
  listFlocks,
  listUsers,
  setUserPassword,
  unassignFlock,
  updateUser,
} from "../api/cluckwork";
import type { Flock, FlockAssignment, User } from "../api/cluckwork";
import { ApiError, stepUp } from "../api/client";

// Runtime-generated, with NO static substring — GitGuardian's scanner
// flagged an earlier version of this line even though it was already
// randomized, because the readable "password-shaped" prefix it was appended
// to (`Own3r!${...}`) was enough to trigger on its own. One shared value:
// these tests assert the typed step-up password is the one SENT to stepUp(),
// so identity is what matters, not content or shape.
export const OWNER_STEP_UP_PASSWORD = crypto.randomUUID();

export const mockListUsers = vi.mocked(listUsers);
export const mockCreateUser = vi.mocked(createUser);
export const mockUpdateUser = vi.mocked(updateUser);
export const mockSetUserPassword = vi.mocked(setUserPassword);
export const mockChangeUserRole = vi.mocked(changeUserRole);
export const mockChangeUserEmail = vi.mocked(changeUserEmail);
export const mockDisableUser = vi.mocked(disableUser);
export const mockEnableUser = vi.mocked(enableUser);
export const mockListAssignments = vi.mocked(listFlockAssignments);
export const mockAssignFlock = vi.mocked(assignFlock);
export const mockUnassignFlock = vi.mocked(unassignFlock);
export const mockListFlocks = vi.mocked(listFlocks);
export const mockGetFlock = vi.mocked(getFlock);
export const mockStepUp = vi.mocked(stepUp);

// #512 T047 — the assignment mock resolves each row's flockName from the
// same fixture flocks; per-test overrides swap the ROWS only (the name join
// is always live). `assignmentsFor` is seeded by the tests that need rows.
const assignmentRows = new Map<string, FlockAssignment[]>();
const ASSIGNMENTS_DEFAULT: FlockAssignment[] = [{ id: "as1", flockId: "fl1", flockName: "Coop A" }];
const assignmentsFor = (userId: string) =>
  assignmentRows.has(userId) ? assignmentRows.get(userId)! : ASSIGNMENTS_DEFAULT;
export const setAssignmentsFor = (userId: string, rows: FlockAssignment[]) => {
  assignmentRows.set(userId, rows);
  return rows;
};

export const WORKER_USER: User = {
  id: "u-w", email: "worker@farm.test", displayName: "Wendy", role: "Worker",
  disabledAt: null, twoFactorEnabled: false, passkeyCount: 0,
};
export const ADMIN_USER: User = {
  id: "u-a", email: "boss@farm.test", displayName: null, role: "Admin",
  disabledAt: null, twoFactorEnabled: false, passkeyCount: 0,
};
// Role wiring fixture (#182, Task 22): ReadOnly is the one role whose enum
// label is NOT its raw wire value (enums:role.ReadOnly = "Read-only"), so it's
// the fixture that actually distinguishes roleLabel(u.role) from a plain
// {u.role} render.
export const READONLY_USER: User = {
  id: "u-r", email: "ro@farm.test", displayName: null, role: "ReadOnly",
  disabledAt: null, twoFactorEnabled: false, passkeyCount: 0,
};
// #356 — a disabled worker, and the ADMIN token's OWN row (id "u1" matches
// DEFAULT_ME/the ADMIN token's sub — see renderWithProviders.tsx), used to
// prove the self-target rows offer neither action.
export const DISABLED_USER: User = {
  id: "u-d", email: "disabled@farm.test", displayName: "Dana", role: "Worker",
  disabledAt: "2026-08-01T00:00:00Z", twoFactorEnabled: false, passkeyCount: 0,
};
export const SELF_USER: User = {
  id: "u1", email: "self@farm.test", displayName: null, role: "Admin",
  disabledAt: null, twoFactorEnabled: false, passkeyCount: 0,
};

export const flock = (id: string, name: string, status = "Active"): Flock => ({
  ...NO_RECORD_HISTORY,
  id, farmId: "farm", houseId: "house", name, breed: "ISA Brown",
  placementDate: "2026-01-01", initialCount: 100, currentBirds: 98, status, version: 0,
});
export const FLOCK_A = flock("fl1", "Coop A");
export const FLOCK_B = flock("fl2", "Coop B");
export const FLOCK_ARCHIVED = flock("fl3", "Old Coop", "Archived");

export const ASSIGN_1: FlockAssignment = { id: "as1", flockId: "fl1", flockName: "Coop A" };

export const ADMIN = { sub: "u1", role: "Admin" };
export const WORKER = { sub: "u1" };

export function resetUsersMocks() {
  vi.clearAllMocks();
  assignmentRows.clear();
  localStorage.clear();
  mockListUsers.mockResolvedValue([WORKER_USER, ADMIN_USER]);
  mockGetFlock.mockImplementation(async (id: string) =>
    [FLOCK_A, FLOCK_B, FLOCK_ARCHIVED].find((f) => f.id === id)
    ?? Promise.reject(new ApiError(404, "Not found", `Unknown flock: ${id}`)));
  mockListFlocks.mockImplementation(async (p?: { search?: string | null; eligibility?: string; limit?: number; offset?: number }) => {
    const list = p?.eligibility === "active" ? [FLOCK_A, FLOCK_B] : [FLOCK_A, FLOCK_B, FLOCK_ARCHIVED];
    const q = p?.search?.toLowerCase();
    const filtered = q ? list.filter((f) => f.name.toLowerCase().includes(q)) : list;
    return filtered.slice(p?.offset ?? 0, (p?.offset ?? 0) + (p?.limit ?? 50));
  });
  mockListAssignments.mockImplementation(async (userId: string) =>
    assignmentsFor(userId).map((a) => ({
      ...a,
      flockName: [FLOCK_A, FLOCK_B, FLOCK_ARCHIVED].find((f) => f.id === a.flockId)?.name ?? null,
    })));
  mockStepUp.mockResolvedValue({ token: "grant-default", expiresAt: "2026-01-01T00:05:00Z" });
}

export function userActions(row: HTMLElement) {
  flushSync(() => fireEvent.click(row));
  return within(screen.getByRole("region", { name: "User details", hidden: true }));
}

export async function renderReady(token: Record<string, unknown>) {
  renderWithProviders(<UsersPage />, { token });
  await screen.findByText("worker@farm.test");
}

export async function pickFlock(name: string | RegExp) {
  fireEvent.click(screen.getByRole("textbox", { name: "Flock" }));
  const option = await screen.findByRole("option", { name });
  fireEvent.click(option);
}
export const assignTrigger = () => screen.getByRole("textbox", { name: "Flock" });

export const dialog = () => screen.getByRole("dialog");
export const openCreate = () => fireEvent.click(screen.getByRole("button", { name: "New user", hidden: true }));

export const flockPasswordInput = () => within(dialog()).getByLabelText(/Your current password/);
export const fillFlockPassword = (value = OWNER_STEP_UP_PASSWORD) =>
  fireEvent.change(flockPasswordInput(), { target: { value } });
