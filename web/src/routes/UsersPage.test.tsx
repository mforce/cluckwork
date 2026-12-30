import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, fireEvent, act, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { UsersPage } from "./UsersPage";
import { Login } from "./Login";
import { ProtectedRoute } from "./ProtectedRoute";
import { renderWithProviders } from "../test/renderWithProviders";
import type { User } from "../api/cluckwork";
import { apiGet, ApiError } from "../api/client";
import { getAccessToken } from "../auth/tokenStore";
import i18n from "../i18n";
import { freshPassword } from "../test/passwords";
import { cssVar } from "../test/cssVar";
import {
  ADMIN,
  ADMIN_USER,
  DISABLED_USER,
  OWNER_STEP_UP_PASSWORD,
  READONLY_USER,
  SELF_USER,
  WORKER,
  WORKER_USER,
  dialog,
  mockChangeUserEmail,
  mockChangeUserRole,
  mockCreateUser,
  mockListUsers,
  mockSetUserPassword,
  mockStepUp,
  mockUpdateUser,
  openCreate,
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

describe("UsersPage load", () => {
  it("shows a loading state, then the user list once the load resolves", async () => {
    let resolveUsers!: (u: User[]) => void;
    mockListUsers.mockReturnValue(new Promise<User[]>((r) => { resolveUsers = r; }));
    renderWithProviders(<UsersPage />, { token: ADMIN });

    expect(screen.getByText(/Loading/)).toBeInTheDocument();
    resolveUsers([WORKER_USER, ADMIN_USER]);
    expect(await screen.findByText("worker@farm.test")).toBeInTheDocument();
  });

  // The mount-effect error branch (Promise.all rejects → "…error…") is NOT
  // asserted: in this Vitest 3 + React 19 stack a rejection the component does
  // handle is still surfaced as unhandled through an internal promise the test
  // can't reach (a documented false positive). Event-handler error paths, which
  // this file DOES cover, are unaffected.

  it("renders each user's role, a display-name fallback, and the flocks toggle for every role", async () => {
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    expect(within(workerRow).getByText("Worker")).toBeInTheDocument();
    expect(within(workerRow).getByText("Wendy")).toBeInTheDocument();
    expect(userActions(workerRow).getByRole("button", { name: "flocks" })).toBeInTheDocument();

    const adminRow = screen.getByRole("row", { name: /boss@farm.test/ });
    expect(within(adminRow).getByText("Admin")).toBeInTheDocument();
    expect(within(adminRow).getByText("—")).toBeInTheDocument(); // null displayName
    // #612 — shown for every role now, not just Worker: a promoted user's
    // RETAINED assignment rows must stay visible/removable even though a
    // new assignment onto them is refused.
    expect(userActions(adminRow).getByRole("button", { name: "flocks" })).toBeInTheDocument();
  });

  // #182, Task 22 — the table's Role cell renders roleLabel(u.role), not the
  // raw wire value. Worker/Admin (above) are IDENTITY labels, so they'd pass
  // even against a raw {u.role} render; ReadOnly is the one value the enum
  // catalog renders differently ("Read-only") from its wire form ("ReadOnly"),
  // so only this fixture actually proves the helper is wired in.
  it("renders a ReadOnly user's role cell via roleLabel as 'Read-only', not the raw 'ReadOnly' wire value", async () => {
    mockListUsers.mockResolvedValue([WORKER_USER, ADMIN_USER, READONLY_USER]);
    await renderReady(ADMIN);

    const roRow = screen.getByRole("row", { name: /ro@farm.test/ });
    expect(within(roRow).getByText("Read-only")).toBeInTheDocument();
    expect(within(roRow).queryByText("ReadOnly")).not.toBeInTheDocument();
  });
});

// #908 — the table-plus-bottom-inspector redesign (Concept B).
describe("UsersPage selected-record inspector (#908)", () => {
  it.each(["{Enter}", " "])("focuses the inspector on %s with close one Tab away", async (key) => {
    const user = userEvent.setup();
    await renderReady(ADMIN);
    const row = screen.getByRole("row", { name: /worker@farm.test/ });
    row.focus();
    await user.keyboard(key);
    const inspector = screen.getByRole("region", { name: "User details" });
    expect(within(inspector).getByRole("heading", { name: "worker@farm.test" })).toHaveFocus();
    await user.tab();
    expect(within(inspector).getByRole("button", { name: "Close inspector" })).toHaveFocus();
    await user.tab();
    expect(within(inspector).getByRole("button", { name: "edit" })).toHaveFocus();
    await user.tab();
    expect(within(inspector).getByRole("button", { name: "role" })).toHaveFocus();
    await user.tab();
    expect(within(inspector).getByRole("button", { name: "password" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(row).toHaveFocus();
    await user.keyboard(key);
    expect(within(inspector).getByRole("heading", { name: "worker@farm.test" })).toHaveFocus();
  });

  it("keeps edit and role in the row and every action in the selected user's inspector", async () => {
    await renderReady(ADMIN);
    const row = screen.getByRole("row", { name: /worker@farm.test/ });
    expect(within(row).getAllByRole("button").map((button) => button.textContent?.trim()))
      .toEqual(["edit", "role"]);
    fireEvent.click(row);
    const inspector = screen.getByRole("region", { name: "User details" });
    expect(within(inspector).getAllByRole("button")
      .filter((button) => button.getAttribute("aria-label") !== "Close inspector")
      .map((button) => button.textContent?.trim()))
      .toEqual(["edit", "role", "password", "change email", "flocks", "disable"]);
  });

  it("shows a prompt before any row is selected, then fills in on click", async () => {
    await renderReady(ADMIN);
    const inspector = screen.getByRole("region", { name: "User details" });
    expect(within(inspector).getByText("Select a row to see its details")).toBeInTheDocument();

    const row = screen.getByRole("row", { name: /worker@farm.test/ });
    fireEvent.click(row);

    expect(row).toHaveAttribute("aria-selected", "true");
    expect(within(inspector).getByRole("heading", { name: "worker@farm.test" })).toBeInTheDocument();
    expect(within(inspector).getByText("Wendy")).toBeInTheDocument();
    const roleField = within(inspector).getByText("Role", { selector: "dt" }).parentElement!;
    expect(within(roleField).getByText("Worker", { selector: "dd" })).toBeInTheDocument();
  });

  it("opens the same edit dialog from the inspector's own edit action", async () => {
    await renderReady(ADMIN);
    fireEvent.click(screen.getByRole("row", { name: /worker@farm.test/ }));
    const inspector = screen.getByRole("region", { name: "User details" });
    fireEvent.click(within(inspector).getByRole("button", { name: "edit" }));
    // Identifies THE EDIT dialog by name and checks the seeded user's own
    // data, not just "some dialog exists": a miswiring to e.g. openPassword
    // would satisfy a bare findByRole("dialog").
    const dialog = await screen.findByRole("dialog", { name: "Edit user — worker@farm.test" });
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Wendy");
  });

  it("does not select the row when clicking one of its own row actions", async () => {
    await renderReady(ADMIN);
    const row = screen.getByRole("row", { name: /worker@farm.test/ });
    fireEvent.click(within(row).getByRole("button", { name: "edit" }));
    expect(row).toHaveAttribute("aria-selected", "false");
  });

  it("withholds disable/enable from the inspector on the caller's own row", async () => {
    mockListUsers.mockResolvedValue([SELF_USER, WORKER_USER]);
    await renderReady(ADMIN);
    fireEvent.click(screen.getByRole("row", { name: /self@farm.test/ }));
    const inspector = screen.getByRole("region", { name: "User details" });
    expect(within(inspector).queryByRole("button", { name: "disable" })).not.toBeInTheDocument();
  });

  it("shows an explicit status in the inspector for both an active and a disabled user", async () => {
    mockListUsers.mockResolvedValue([WORKER_USER, DISABLED_USER]);
    await renderReady(ADMIN);
    const inspector = screen.getByRole("region", { name: "User details" });

    fireEvent.click(screen.getByRole("row", { name: /worker@farm.test/ }));
    expect(within(inspector).getByText("Active")).toHaveClass("badge", "badge-ok");
    const disable = within(inspector).getByRole("button", { name: "disable" });
    expect(disable).toHaveStyle({ color: cssVar("--error") });
    expect(disable.querySelector(".lucide-ban")).toBeInTheDocument();
    const edit = within(inspector).getByRole("button", { name: "edit" });
    expect(edit).not.toHaveStyle({ color: cssVar("--error") });
    expect(edit.querySelector(".lucide-ban")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("row", { name: /disabled@farm.test/ }));
    expect(within(inspector).getByText("Disabled")).toHaveClass("badge", "badge-danger");
  });
});

describe("UsersPage create", () => {
  it("creates a user with the entered email + role (off default) and a present password + idempotency key", async () => {
    mockCreateUser.mockResolvedValue({ id: "u-new" });
    await renderReady(ADMIN);
    openCreate();

    // Runtime-generated credential — no literal secret in source (GitGuardian).
    const password = freshPassword();
    fireEvent.change(within(dialog()).getByLabelText("Email *"), { target: { value: "  New@Farm.test  " } });
    // #360 — two password fields now coexist (the new user's and the
    // caller's current one); the first is the new account's.
    fireEvent.change(within(dialog()).getAllByLabelText(/Password/)[0], { target: { value: password } });
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "Manager" } }); // off the "Worker" default
    // #360 — every creation re-confirms the caller's current password, even
    // for a Manager.
    expect(within(dialog()).getByLabelText(/Your current password/)).toBeRequired();
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" }));
    });

    const body = mockCreateUser.mock.calls[0][0];
    expect(body).toMatchObject({ email: "New@Farm.test", role: "Manager" }); // email trimmed, role chosen
    // Pin that the exact typed password reaches the request body (not a shape check).
    expect(body.password).toBe(password);
    expect(mockCreateUser.mock.calls[0][1]).toEqual(expect.any(String)); // idempotency key
    // #360 — the typed proof goes to stepUp(), and the returned grant rides the
    // write once.
    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(mockCreateUser).toHaveBeenCalledWith(
      expect.objectContaining({ role: "Manager" }), expect.any(String), "grant-default");

    // Success surfaces a confirmation on the page, dismisses the dialog, and
    // resets the form behind it.
    expect(await screen.findByText(/Manager account created for New@Farm\.test/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    openCreate();
    expect(within(dialog()).getByLabelText("Email *")).toHaveValue("");
  });

  it("sends the trimmed Name when one is entered, and omits it when left blank (#163)", async () => {
    mockCreateUser.mockResolvedValue({ id: "u-new" });
    await renderReady(ADMIN);

    // With a name.
    openCreate();
    fireEvent.change(within(dialog()).getByLabelText("Email *"), { target: { value: "named@farm.test" } });
    fireEvent.change(within(dialog()).getAllByLabelText(/Password/)[0], { target: { value: freshPassword() } });
    fireEvent.change(within(dialog()).getByLabelText("Name"), { target: { value: "  Ada Lovelace  " } });
    // #360 — the proof field is present for every creation; a grant is spent
    // on the write.
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" })); });
    expect(mockCreateUser.mock.calls[0][0]).toMatchObject({ email: "named@farm.test", name: "Ada Lovelace" });
    expect(mockCreateUser.mock.calls[0][2]).toBe("grant-default");

    // Without a name → the field is omitted (undefined), not sent blank. #360
    // — a fresh grant per attempt: the previous one was spent (and the typed
    // proof cleared before awaiting), so retype it.
    openCreate();
    fireEvent.change(within(dialog()).getByLabelText("Email *"), { target: { value: "anon@farm.test" } });
    fireEvent.change(within(dialog()).getAllByLabelText(/Password/)[0], { target: { value: freshPassword() } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" })); });
    expect(mockCreateUser.mock.calls[1][0].name).toBeUndefined();
    expect(mockCreateUser.mock.calls[1][2]).toBe("grant-default");
  });

  it("replays the SAME create key after a failure, and rotates it after success", async () => {
    mockCreateUser.mockRejectedValueOnce(new ApiError(500, "Server error", "boom"));
    mockCreateUser.mockResolvedValue({ id: "u-new" });
    await renderReady(ADMIN);

    openCreate();
    const emailInput = () => within(dialog()).getByLabelText("Email *");
    // #360 — the /Password/ label matches two inputs (the new user's and the
    // caller's current one); the new user's is the first.
    const pwInput = () => within(dialog()).getAllByLabelText(/Password/)[0];
    const proofInput = () => within(dialog()).getByLabelText(/Your current password/);
    const submit = () => within(dialog()).getByRole("button", { name: "Create user" });

    // Attempt 1 — same email → same scope; fails, so the key is kept. #360 —
    // the proof field is required on every attempt; production clears the
    // typed proof before awaiting, so it must be retyped per attempt.
    fireEvent.change(emailInput(), { target: { value: "one@farm.test" } });
    fireEvent.change(pwInput(), { target: { value: freshPassword() } });
    fireEvent.change(proofInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => { fireEvent.click(submit()); });
    // A failure keeps the dialog up with the error inside it.
    expect(within(dialog()).getByText(/Server error|boom/)).toBeInTheDocument();

    // Attempt 2 — email/password survive a failure; resubmit as-is → replay.
    // The step-up proof does NOT survive: retype it (a new grant is spent).
    fireEvent.change(proofInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => { fireEvent.click(submit()); });

    // Attempt 3 — success closed the dialog and reset the form, so reopen and
    // refill the same email → fresh key. Proof retyped again.
    openCreate();
    fireEvent.change(emailInput(), { target: { value: "one@farm.test" } });
    fireEvent.change(pwInput(), { target: { value: freshPassword() } });
    fireEvent.change(proofInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => { fireEvent.click(submit()); });

    const k1 = mockCreateUser.mock.calls[0][1];
    const k2 = mockCreateUser.mock.calls[1][1];
    const k3 = mockCreateUser.mock.calls[2][1];
    expect(k2).toBe(k1); // failure kept the key → exact replay
    expect(k3).not.toBe(k2); // success rotated it → next write is fresh
    // #360 — a grant was minted for every attempt and attached to each write.
    expect(mockStepUp).toHaveBeenCalledTimes(3);
    expect(k1).toBeDefined();
    expect(mockCreateUser.mock.calls[0][2]).toBe("grant-default");
    expect(mockCreateUser.mock.calls[1][2]).toBe("grant-default");
    expect(mockCreateUser.mock.calls[2][2]).toBe("grant-default");
  });
});

describe("UsersPage edit name (#163)", () => {
  const editRow = (rowName: RegExp) =>
    fireEvent.click(within(screen.getByRole("row", { name: rowName, hidden: true })).getByRole("button", { name: "edit", hidden: true }));

  it("edits a user's name via the row 'edit' action, sending id + name + a key, then refreshes", async () => {
    mockUpdateUser.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    // The admin row starts nameless (—); open its edit dialog seeded with "".
    editRow(/boss@farm.test/);
    const box = within(dialog()).getByLabelText("Name");
    expect(box).toHaveValue("");
    fireEvent.change(box, { target: { value: "  Grace Hopper  " } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Save" })); });

    expect(mockUpdateUser).toHaveBeenCalledWith("u-a", { name: "Grace Hopper" }, expect.any(String));
    expect(mockListUsers).toHaveBeenCalledTimes(2); // initial load + post-update refresh
    expect(await screen.findByText(/Updated boss@farm\.test/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("clears a name by saving the edit dialog blank (sends name: null)", async () => {
    mockUpdateUser.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    // The worker row is prefilled with its current name; blank it out.
    editRow(/worker@farm.test/);
    expect(within(dialog()).getByLabelText("Name")).toHaveValue("Wendy"); // seeded from displayName
    fireEvent.change(within(dialog()).getByLabelText("Name"), { target: { value: "   " } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Save" })); });

    expect(mockUpdateUser).toHaveBeenCalledWith("u-w", { name: null }, expect.any(String));
  });

  it("rotates the update key once the write is confirmed, so a changed retry after a failed refresh isn't replayed (#163)", async () => {
    mockUpdateUser.mockResolvedValue(undefined);
    // Mount load ok; the refresh AFTER the first save fails; later loads ok.
    mockListUsers
      .mockResolvedValueOnce([WORKER_USER, ADMIN_USER])
      .mockRejectedValueOnce(new ApiError(500, "Server error", "boom"))
      .mockResolvedValue([WORKER_USER, ADMIN_USER]);
    await renderReady(ADMIN);

    editRow(/boss@farm.test/);
    fireEvent.change(within(dialog()).getByLabelText("Name"), { target: { value: "Alice" } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Save" })); });
    // The write succeeded but the refresh failed → dialog stays open with the error.
    expect(within(dialog()).getByText(/Server error|boom/)).toBeInTheDocument();

    // Change the value and save again — a DIFFERENT key (the confirmed write cleared it),
    // so the server can't replay the cached "Alice" response for the "Bob" edit.
    fireEvent.change(within(dialog()).getByLabelText("Name"), { target: { value: "Bob" } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Save" })); });

    expect(mockUpdateUser.mock.calls[1][2]).not.toBe(mockUpdateUser.mock.calls[0][2]); // key rotated
    expect(mockUpdateUser.mock.calls[1][1]).toEqual({ name: "Bob" });
  });

  it("keeps the edit dialog open and shows the error when the update fails", async () => {
    mockUpdateUser.mockRejectedValue(new ApiError(500, "Server error", "boom"));
    await renderReady(ADMIN);

    editRow(/worker@farm.test/);
    fireEvent.change(within(dialog()).getByLabelText("Name"), { target: { value: "New Name" } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Save" })); });

    expect(within(dialog()).getByText(/Server error|boom/)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("UsersPage set password (#165)", () => {
  const openPw = (rowName: RegExp) =>
    fireEvent.click(userActions(screen.getByRole("row", { name: rowName, hidden: true })).getByRole("button", { name: "password", hidden: true }));

  it("sets a user's password from the inspector action, sending id + password + a key", async () => {
    mockSetUserPassword.mockResolvedValue(undefined);
    await renderReady(ADMIN);
    const password = freshPassword();

    openPw(/worker@farm.test/);
    fireEvent.change(within(dialog()).getByLabelText(/New password/), { target: { value: password } });
    fireEvent.change(within(dialog()).getByLabelText(/Confirm new password/), { target: { value: password } });
    // #360 — the proof field is present for every reset, including a Worker's,
    // and the returned grant rides the write.
    expect(within(dialog()).getByLabelText(/Your current password/)).toBeRequired();
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Set password" })); });

    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(mockSetUserPassword).toHaveBeenCalledWith(
      "u-w", { newPassword: password }, expect.any(String), "grant-default");
    // Success closes the dialog and says the target was signed out.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText(/signed out everywhere/i)).toBeInTheDocument();
  });

  it("refuses a mismatched confirmation without calling the server", async () => {
    await renderReady(ADMIN);

    openPw(/worker@farm.test/);
    fireEvent.change(within(dialog()).getByLabelText(/New password/), { target: { value: freshPassword() } });
    fireEvent.change(within(dialog()).getByLabelText(/Confirm new password/), { target: { value: freshPassword() } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Set password" })); });

    // The mismatch is rejected before any proof is minted or spent.
    expect(mockSetUserPassword).not.toHaveBeenCalled();
    expect(mockStepUp).not.toHaveBeenCalled();
    expect(within(dialog()).getByText(/don't match/i)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument(); // stays open to fix it
  });

  it("keeps the dialog open and shows the error when the server rejects it", async () => {
    mockSetUserPassword.mockRejectedValue(new ApiError(400, "Bad request", "too weak"));
    await renderReady(ADMIN);
    const password = freshPassword();

    openPw(/worker@farm.test/);
    fireEvent.change(within(dialog()).getByLabelText(/New password/), { target: { value: password } });
    fireEvent.change(within(dialog()).getByLabelText(/Confirm new password/), { target: { value: password } });
    // #360 — proof is retyped per attempt (it was cleared before the first
    // await, and the first grant was spent even though the write was rejected).
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Set password" })); });

    expect(within(dialog()).getByText(/too weak|Bad request/)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("UsersPage change role (#355)", () => {
  const openRole = (rowName: RegExp) =>
    fireEvent.click(within(screen.getByRole("row", { name: rowName, hidden: true })).getByRole("button", { name: "role", hidden: true }));

  it("opens the dialog seeded with the target's current role", async () => {
    await renderReady(ADMIN);
    openRole(/worker@farm.test/);
    expect(within(dialog()).getByLabelText("Role")).toHaveValue("Worker");
  });

  it("changes a user's role from the row 'role' action, sending id + role + a key", async () => {
    mockChangeUserRole.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    openRole(/worker@farm.test/);
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "Manager" } });
    // #360 — every role change, including a Manager promotion, re-confirms the
    // caller's current password and spends the returned grant.
    expect(within(dialog()).getByLabelText(/Your current password/)).toBeRequired();
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Change role" }));
    });

    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(mockChangeUserRole).toHaveBeenCalledWith(
      "u-w", { role: "Manager" }, expect.any(String), "grant-default");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText(/worker@farm\.test is now Manager/)).toBeInTheDocument();
    expect(mockListUsers).toHaveBeenCalledTimes(2); // initial load + post-change refresh
  });

  it("keeps the dialog open and shows the error when the server rejects it", async () => {
    mockChangeUserRole.mockRejectedValue(new ApiError(422, "Users.LastOwner", "cannot demote the sole remaining owner"));
    await renderReady(ADMIN);

    openRole(/boss@farm.test/);
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "Manager" } });
    // #360 — proof is retyped per attempt.
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Change role" }));
    });

    expect(within(dialog()).getByText(/sole remaining owner/)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("closes the dialog on Cancel without writing, and clears any typed step-up password on reopen", async () => {
    await renderReady(ADMIN);
    openRole(/boss@farm.test/);
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "Admin" } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: "typed" } });

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockChangeUserRole).not.toHaveBeenCalled();

    openRole(/boss@farm.test/);
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "Admin" } });
    expect(within(dialog()).getByLabelText(/Your current password/)).toHaveValue("");
  });
});

describe("UsersPage change email (#357)", () => {
  const openEmail = (rowName: RegExp) =>
    fireEvent.click(userActions(screen.getByRole("row", { name: rowName, hidden: true }))
      .getByRole("button", { name: /change email/i, hidden: true }));
  const emailInput = () => within(dialog()).getByLabelText("Login email");
  const passwordInput = () => within(dialog()).getByLabelText(/Your current password/);
  const submit = () => within(dialog()).getByRole("button", { name: "Change email" });

  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
    return { promise, resolve, reject };
  }

  it("opens a dedicated Change email dialog for the selected row", async () => {
    await renderReady(ADMIN);

    openEmail(/worker@farm.test/);

    expect(screen.getByRole("dialog", { name: /Change email — worker@farm\.test/ })).toBeInTheDocument();
    expect(emailInput()).toHaveValue("worker@farm.test");
    expect(passwordInput()).toHaveAttribute("autocomplete", "current-password");
  });

  it("requires step-up, clears the password, and sends trimmed email with one idempotency key", async () => {
    const grant = deferred<{ token: string; expiresAt: string }>();
    mockStepUp.mockReturnValue(grant.promise);
    mockChangeUserEmail.mockResolvedValue(undefined);
    await renderReady(ADMIN);
    openEmail(/worker@farm.test/);
    fireEvent.change(emailInput(), { target: { value: "  corrected@farm.test  " } });
    fireEvent.change(passwordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });

    await act(async () => { fireEvent.click(submit()); });
    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(passwordInput()).toHaveValue("");

    await act(async () => grant.resolve({ token: "email-grant", expiresAt: "2026-01-01T00:05:00Z" }));
    expect(mockChangeUserEmail).toHaveBeenCalledWith(
      "u-w", { email: "corrected@farm.test" }, expect.any(String), "email-grant");
    expect(mockChangeUserEmail).toHaveBeenCalledTimes(1);
  });

  it("renders Users.DuplicateEmail beside the email input with aria-invalid", async () => {
    mockStepUp.mockResolvedValue({ token: "email-grant", expiresAt: "2026-01-01T00:05:00Z" });
    mockChangeUserEmail.mockRejectedValue(
      new ApiError(409, "Users.DuplicateEmail", "A user with this email already exists."));
    await renderReady(ADMIN);
    openEmail(/worker@farm.test/);
    fireEvent.change(emailInput(), { target: { value: "taken@farm.test" } });
    fireEvent.change(passwordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });

    await act(async () => { fireEvent.click(submit()); });

    const fieldError = within(dialog()).getByText("A user with this email already exists.");
    expect(fieldError).toHaveAttribute("role", "alert");
    expect(emailInput()).toHaveAttribute("aria-invalid", "true");
    expect(emailInput()).toHaveAttribute("aria-describedby", fieldError.id);
    expect(within(dialog()).getAllByRole("alert")).toEqual([fieldError]);
  });

  it("clears the field error on edit, close, and target change", async () => {
    mockStepUp.mockResolvedValue({ token: "email-grant", expiresAt: "2026-01-01T00:05:00Z" });
    mockChangeUserEmail.mockRejectedValue(
      new ApiError(409, "Users.DuplicateEmail", "A user with this email already exists."));
    await renderReady(ADMIN);
    openEmail(/worker@farm.test/);
    fireEvent.change(emailInput(), { target: { value: "taken@farm.test" } });
    fireEvent.change(passwordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => { fireEvent.click(submit()); });
    expect(emailInput()).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(emailInput(), { target: { value: "fixed@farm.test" } });
    expect(emailInput()).toHaveAttribute("aria-invalid", "false");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    openEmail(/worker@farm.test/);
    expect(emailInput()).toHaveAttribute("aria-invalid", "false");
    openEmail(/boss@farm.test/);
    expect(emailInput()).toHaveValue("boss@farm.test");
    expect(emailInput()).toHaveAttribute("aria-invalid", "false");
  });

  it.each([
    ["same", /worker@farm\.test/, "worker@farm.test"],
    ["different", /boss@farm\.test/, "boss@farm.test"],
  ])("cancel/reopen for the %s target invalidates a step-up continuation that later succeeds",
    async (_, reopenedRow, reopenedEmail) => {
      const late = deferred<{ token: string; expiresAt: string }>();
      mockStepUp.mockReturnValue(late.promise);
      mockChangeUserEmail.mockResolvedValue(undefined);
      await renderReady(ADMIN);
      openEmail(/worker@farm.test/);
      fireEvent.change(emailInput(), { target: { value: "abandoned@farm.test" } });
      fireEvent.change(passwordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
      await act(async () => { fireEvent.click(submit()); });
      fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
      openEmail(reopenedRow);

      await act(async () => late.resolve({ token: "abandoned-grant", expiresAt: "2026-01-01T00:05:00Z" }));

      expect(mockChangeUserEmail).not.toHaveBeenCalled();
      expect(emailInput()).toHaveValue(reopenedEmail);
    });

  it.each([
    ["same", /worker@farm\.test/, "worker@farm.test"],
    ["different", /boss@farm\.test/, "boss@farm.test"],
  ])("cancel/reopen for the %s target ignores a step-up continuation that later fails",
    async (_, reopenedRow, reopenedEmail) => {
      const late = deferred<{ token: string; expiresAt: string }>();
      mockStepUp.mockReturnValue(late.promise);
      await renderReady(ADMIN);
      openEmail(/worker@farm.test/);
      fireEvent.change(emailInput(), { target: { value: "abandoned@farm.test" } });
      fireEvent.change(passwordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
      await act(async () => { fireEvent.click(submit()); });
      fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
      openEmail(reopenedRow);

      await act(async () => late.reject(
        new ApiError(403, "StepUp.Invalid", "The abandoned password proof failed.")));

      expect(emailInput()).toHaveValue(reopenedEmail);
      expect(within(dialog()).queryByRole("alert")).not.toBeInTheDocument();
    });

  it.each([
    ["same", /worker@farm\.test/, "worker@farm.test"],
    ["different", /boss@farm\.test/, "boss@farm.test"],
  ])("after a PUT is sent, cancel/reopen for the %s target ignores its late success in the reopened dialog",
    async (_, reopenedRow, reopenedEmail) => {
      const late = deferred<void>();
      mockStepUp.mockResolvedValue({ token: "email-grant", expiresAt: "2026-01-01T00:05:00Z" });
      mockChangeUserEmail.mockReturnValue(late.promise);
      await renderReady(ADMIN);
      openEmail(/worker@farm.test/);
      fireEvent.change(emailInput(), { target: { value: "abandoned@farm.test" } });
      fireEvent.change(passwordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
      await act(async () => { fireEvent.click(submit()); });
      // Cancel abandons this dialog instance's UI ownership; it cannot abort
      // the PUT that changeUserEmail has already sent to the server.
      fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
      openEmail(reopenedRow);

      await act(async () => late.resolve(undefined));

      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(emailInput()).toHaveValue(reopenedEmail);
      expect(screen.queryByText(/Login email changed to abandoned@farm\.test/)).not.toBeInTheDocument();
    });

  it.each([
    ["same", /worker@farm\.test/, "worker@farm.test"],
    ["different", /boss@farm\.test/, "boss@farm.test"],
  ])("after a PUT is sent, cancel/reopen for the %s target ignores its late failure in the reopened dialog",
    async (_, reopenedRow, reopenedEmail) => {
    const late = deferred<void>();
    mockStepUp.mockResolvedValue({ token: "email-grant", expiresAt: "2026-01-01T00:05:00Z" });
    mockChangeUserEmail.mockReturnValue(late.promise);
    await renderReady(ADMIN);
    openEmail(/worker@farm.test/);
    fireEvent.change(emailInput(), { target: { value: "taken@farm.test" } });
    fireEvent.change(passwordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => { fireEvent.click(submit()); });
    // Cancel abandons this dialog instance's UI ownership; it cannot abort
    // the PUT that changeUserEmail has already sent to the server.
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    openEmail(reopenedRow);

    await act(async () => late.reject(
      new ApiError(409, "Users.DuplicateEmail", "A user with this email already exists.")));

    expect(emailInput()).toHaveValue(reopenedEmail);
    expect(emailInput()).toHaveAttribute("aria-invalid", "false");
    expect(within(dialog()).queryByText("A user with this email already exists.")).not.toBeInTheDocument();
  });

  it("freezes the submitted email while a late duplicate response is pending for the same target", async () => {
    const user = userEvent.setup();
    const late = deferred<void>();
    mockStepUp.mockResolvedValue({ token: "email-grant", expiresAt: "2026-01-01T00:05:00Z" });
    mockChangeUserEmail.mockReturnValue(late.promise);
    await renderReady(ADMIN);
    openEmail(/worker@farm.test/);
    fireEvent.change(emailInput(), { target: { value: "taken@farm.test" } });
    fireEvent.change(passwordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });

    await act(async () => { fireEvent.click(submit()); });

    expect(emailInput()).toBeDisabled();
    expect(passwordInput()).toBeDisabled();
    await user.type(emailInput(), "different@farm.test");
    expect(emailInput()).toHaveValue("taken@farm.test");

    await act(async () => late.reject(
      new ApiError(409, "Users.DuplicateEmail", "A user with this email already exists.")));

    expect(emailInput()).toHaveValue("taken@farm.test");
    expect(emailInput()).toHaveAttribute("aria-invalid", "true");
  });

  it("does not render a generic dialog failure when a self-change refresh reports credentials superseded", async () => {
    mockListUsers.mockReset()
      .mockResolvedValueOnce([WORKER_USER, ADMIN_USER, SELF_USER])
      .mockRejectedValueOnce(new ApiError(
        401, "Auth.CredentialsSuperseded", "Your credentials changed."));
    mockStepUp.mockResolvedValue({ token: "email-grant", expiresAt: "2026-01-01T00:05:00Z" });
    mockChangeUserEmail.mockResolvedValue(undefined);
    await renderReady(ADMIN);
    openEmail(/self@farm.test/);
    fireEvent.change(emailInput(), { target: { value: "new-self@farm.test" } });
    fireEvent.change(passwordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });

    await act(async () => { fireEvent.click(submit()); });

    expect(mockListUsers).toHaveBeenCalledTimes(2);
    expect(within(dialog()).queryByText("Your credentials changed.")).not.toBeInTheDocument();
  });

  it("self-change lets the next authenticated request enter the credentials-superseded sign-in path", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        title: "Auth.CredentialsSuperseded",
        detail: "Your credentials changed.",
      }), { status: 401, headers: { "Content-Type": "application/problem+json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        title: "Identity.InvalidRefreshToken",
        detail: "The refresh token is invalid.",
      }), { status: 401, headers: { "Content-Type": "application/problem+json" } }));
    vi.stubGlobal("fetch", fetchMock);
    mockListUsers.mockReset()
      .mockResolvedValueOnce([WORKER_USER, ADMIN_USER, SELF_USER])
      .mockImplementationOnce(() => apiGet<User[]>("/users"));
    mockStepUp.mockResolvedValue({ token: "email-grant", expiresAt: "2026-01-01T00:05:00Z" });
    mockChangeUserEmail.mockResolvedValue(undefined);
    renderWithProviders(
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/users" element={<UsersPage />} />
        </Route>
      </Routes>,
      {
        route: "/users",
        token: { sub: "u1", role: "Admin", account_id: "account-1" },
        me: {
          id: SELF_USER.id, email: SELF_USER.email, name: null, role: SELF_USER.role,
          language: null, preferredStepperUnit: null,
        },
      },
    );
    await screen.findByText("worker@farm.test");
    openEmail(/self@farm.test/);
    fireEvent.change(emailInput(), { target: { value: "new-self@farm.test" } });
    fireEvent.change(passwordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });

    await act(async () => { fireEvent.click(submit()); });

    expect(await screen.findByText(i18n.t("auth:credentialsSuperseded"))).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockListUsers).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getAccessToken()).toBeNull();
  });

  it("a successful non-self change refreshes the row and reports the new email", async () => {
    mockStepUp.mockResolvedValue({ token: "email-grant", expiresAt: "2026-01-01T00:05:00Z" });
    mockChangeUserEmail.mockResolvedValue(undefined);
    mockListUsers
      .mockResolvedValueOnce([WORKER_USER, ADMIN_USER])
      .mockResolvedValueOnce([{ ...WORKER_USER, email: "corrected@farm.test" }, ADMIN_USER]);
    await renderReady(ADMIN);
    openEmail(/worker@farm.test/);
    fireEvent.change(emailInput(), { target: { value: "corrected@farm.test" } });
    fireEvent.change(passwordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });

    await act(async () => { fireEvent.click(submit()); });

    expect(await screen.findByRole("cell", { name: "corrected@farm.test" })).toBeInTheDocument();
    expect(screen.getByText(/Login email changed to corrected@farm\.test/)).toBeInTheDocument();
    expect(mockListUsers).toHaveBeenCalledTimes(2);
  });

  it("does not claim that a confirmation email will be sent", async () => {
    await renderReady(ADMIN);
    openEmail(/worker@farm.test/);

    expect(within(dialog()).getByText(/no confirmation email is sent/i)).toBeInTheDocument();
    expect(within(dialog()).queryByText(/confirmation email will be sent/i)).not.toBeInTheDocument();
  });
});

describe("UsersPage role gating", () => {
  // The admin-only gate for this screen lives OUTSIDE the component: AppLayout
  // renders the /users nav link only when role === "Admin", and ProtectedRoute
  // plus the API enforce it. UsersPage itself has no useAuth check, so it renders
  // identically for any authenticated session. Asserted here so a future
  // in-component gate that silently hid the form would trip this test.
  it("UsersPage does not self-gate — renders for any authenticated role", async () => {
    await renderReady(WORKER);
    expect(screen.getByRole("button", { name: "New user" })).toBeInTheDocument();
    openCreate();
    expect(within(dialog()).getByLabelText("Email *")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// i18n wiring (#182, Task 22, batch B4)
// ---------------------------------------------------------------------------

// `users` is English-only (not in TRANSLATED_NAMESPACES — see
// translations-status.ts), so under ANY UI language the rendered text falls
// back to this exact English string, same as a still-hardcoded literal would
// render — asserting it, even under a non-English locale, would prove nothing
// (CONTRIBUTING-i18n.md's fallback trap). Swap the catalog value at runtime
// instead, the same i18n.addResource technique the other batches use, so each
// marker only renders if the screen actually reads the catalog rather than a
// literal that happens to still match it.
describe("UsersPage i18n wiring (#182, Task 22)", () => {
  function withOverride(ns: string, key: string, value: string, run: () => Promise<void> | void) {
    const original = i18n.getResource("en", ns, key) as string;
    i18n.addResource("en", ns, key, value);
    return Promise.resolve(run()).finally(() => {
      i18n.addResource("en", ns, key, original);
    });
  }

  it("reads the heading from the catalog, not a hardcoded literal", async () => {
    await withOverride("users", "heading", "HEADING-MARKER", async () => {
      await renderReady(ADMIN);
      expect(screen.getByRole("heading", { name: "HEADING-MARKER" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Users" })).not.toBeInTheDocument();
    });
  });

  it("reads the New-user button label and reuses it as the create-dialog title, not a hardcoded literal", async () => {
    await withOverride("users", "newUserButton", "NEW-USER-MARKER", async () => {
      await renderReady(ADMIN);
      const trigger = screen.getByRole("button", { name: /NEW-USER-MARKER/ });
      expect(trigger).toBeInTheDocument();
      fireEvent.click(trigger);
      expect(await screen.findByRole("heading", { name: "NEW-USER-MARKER" })).toBeInTheDocument();
      expect(screen.queryByText("New user")).not.toBeInTheDocument();
    });
  });

  it("reads the role-description prose from the catalog, not a hardcoded literal", async () => {
    await withOverride("users", "roleDescription", "ROLE-DESC-MARKER", async () => {
      await renderReady(ADMIN);
      expect(screen.getByText("ROLE-DESC-MARKER")).toBeInTheDocument();
      expect(screen.queryByText(/Workers record the day/)).not.toBeInTheDocument();
    });
  });

  it("reads the Email table column header from the catalog, not a hardcoded literal", async () => {
    await withOverride("users", "emailColumnHeader", "EMAIL-HEADER-MARKER", async () => {
      await renderReady(ADMIN);
      expect(screen.getByText("EMAIL-HEADER-MARKER")).toBeInTheDocument();
    });
  });

  it("reads the row 'edit' button label from the catalog, not a hardcoded literal", async () => {
    await withOverride("users", "editButton", "EDIT-MARKER", async () => {
      await renderReady(ADMIN);
      const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
      expect(within(workerRow).getByRole("button", { name: /EDIT-MARKER/ })).toBeInTheDocument();
      expect(within(workerRow).queryByRole("button", { name: /^edit$/ })).not.toBeInTheDocument();
    });
  });

  it("interpolates the worker's email into the flock-access dialog title from the catalog", async () => {
    await withOverride("users", "flockAccessTitle", "FLOCK-MARKER {{email}} MARKER-END", async () => {
      await renderReady(ADMIN);
      const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
      await act(async () => {
        fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
      });
      expect(
        await screen.findByRole("dialog", { name: "FLOCK-MARKER worker@farm.test MARKER-END" }),
      ).toBeInTheDocument();
    });
  });

  it("reads the shared step-up hint from the catalog in the flock dialog, not a hardcoded literal", async () => {
    await withOverride("account", "proofHintPassword", "STEPUP-HINT-MARKER", async () => {
      await renderReady(ADMIN);
      const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
      await act(async () => {
        fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
      });
      expect(await screen.findByText("STEPUP-HINT-MARKER")).toBeInTheDocument();
    });
  });

  it("reads the no-assignments message from the catalog, not a hardcoded literal", async () => {
    setAssignmentsFor("u-w", []);
    await withOverride("users", "noAssignmentsMessage", "NO-ASSIGN-MARKER", async () => {
      await renderReady(ADMIN);
      const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
      await act(async () => {
        fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
      });
      expect(await screen.findByText("NO-ASSIGN-MARKER")).toBeInTheDocument();
      expect(screen.queryByText(/account-wide access/)).not.toBeInTheDocument();
    });
  });

  it("reads the Create-user submit button from the catalog, not a hardcoded literal", async () => {
    await withOverride("users", "createUserButton", "CREATE-MARKER", async () => {
      await renderReady(ADMIN);
      openCreate();
      expect(within(dialog()).getByRole("button", { name: "CREATE-MARKER" })).toBeInTheDocument();
    });
  });

  // The create-success message is built with the imperative i18n.t() (onCreate
  // is an event handler, not render — see CONTRIBUTING-i18n.md's imperative
  // i18n.t() pattern). Also proves {{role}} carries roleLabel(role) — the
  // THIRD roleLabel site — rather than the raw wire value: picking ReadOnly
  // renders "Read-only" in the interpolated slot.
  it("interpolates roleLabel(role) and the email into the create-success message from the catalog", async () => {
    mockCreateUser.mockResolvedValue({ id: "u-new" });
    await withOverride(
      "users", "createSuccessMessage", "CREATED-MARKER {{role}}/{{email}} MARKER-END",
      async () => {
        await renderReady(ADMIN);
        openCreate();
        fireEvent.change(within(dialog()).getByLabelText("Email *"), { target: { value: "ro@farm.test" } });
        fireEvent.change(within(dialog()).getByLabelText(/Password/), { target: { value: freshPassword() } });
        fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "ReadOnly" } });
        fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
          target: { value: OWNER_STEP_UP_PASSWORD },
        });
        await act(async () => {
          fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" }));
        });
        expect(
          await screen.findByText("CREATED-MARKER Read-only/ro@farm.test MARKER-END"),
        ).toBeInTheDocument();
      },
    );
  });

  // Built with the imperative i18n.t() (onSetPassword's mismatch guard runs in
  // an event handler, not render).
  it("reads the password-mismatch message from the catalog, not a hardcoded literal", async () => {
    await withOverride("users", "passwordMismatchMessage", "MISMATCH-MARKER", async () => {
      await renderReady(ADMIN);
      const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "password" }));
      fireEvent.change(within(dialog()).getByLabelText(/New password/), { target: { value: "aaaaaaaaaaaa" } });
      fireEvent.change(within(dialog()).getByLabelText(/Confirm new password/), { target: { value: "bbbbbbbbbbbb" } });
      fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
        target: { value: OWNER_STEP_UP_PASSWORD },
      });
      await act(async () => {
        fireEvent.click(within(dialog()).getByRole("button", { name: "Set password" }));
      });
      expect(within(dialog()).getByText("MISMATCH-MARKER")).toBeInTheDocument();
      expect(within(dialog()).queryByText(/don't match/i)).not.toBeInTheDocument();
    });
  });

  // Built with the imperative i18n.t() (onSetPassword's success branch runs in
  // an event handler).
  it("interpolates the email into the password-set success message from the catalog", async () => {
    mockSetUserPassword.mockResolvedValue(undefined);
    await withOverride(
      "users", "passwordSetMessage", "PW-SET-MARKER {{email}} MARKER-END",
      async () => {
        await renderReady(ADMIN);
        const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
        fireEvent.click(userActions(workerRow).getByRole("button", { name: "password" }));
        const password = freshPassword();
        fireEvent.change(within(dialog()).getByLabelText(/New password/), { target: { value: password } });
        fireEvent.change(within(dialog()).getByLabelText(/Confirm new password/), { target: { value: password } });
        fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
          target: { value: OWNER_STEP_UP_PASSWORD },
        });
        await act(async () => {
          fireEvent.click(within(dialog()).getByRole("button", { name: "Set password" }));
        });
        expect(await screen.findByText("PW-SET-MARKER worker@farm.test MARKER-END")).toBeInTheDocument();
      },
    );
  });

  // Built with the imperative i18n.t() (onUpdate's success branch runs in an
  // event handler).
  it("interpolates the email into the updated-user message from the catalog", async () => {
    mockUpdateUser.mockResolvedValue(undefined);
    await withOverride("users", "updatedMessage", "UPDATED-MARKER {{email}} MARKER-END", async () => {
      await renderReady(ADMIN);
      const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
      fireEvent.click(within(workerRow).getByRole("button", { name: "edit" }));
      fireEvent.change(within(dialog()).getByLabelText("Name"), { target: { value: "New Name" } });
      await act(async () => {
        fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
      });
      expect(await screen.findByText("UPDATED-MARKER worker@farm.test MARKER-END")).toBeInTheDocument();
    });
  });

  // Proves the Admin picker option's "(owner)" wrapper reads BOTH the `users`
  // catalog string AND roleLabel("Admin") — not two hardcoded literals that
  // happen to concatenate to "Admin (owner)".
  it("interpolates roleLabel('Admin') into the Admin picker option from the catalog", async () => {
    await withOverride("users", "adminRoleOption", "ADMIN-MARKER {{label}} MARKER-END", async () => {
      await renderReady(ADMIN);
      openCreate();
      const select = within(dialog()).getByLabelText("Role");
      expect(within(select).getByRole("option", { name: "ADMIN-MARKER Admin MARKER-END" })).toBeInTheDocument();
      expect(within(select).queryByRole("option", { name: "Admin (owner)" })).not.toBeInTheDocument();
    });
  });

  // Proves BOTH role sites — the table cell (roleLabel(u.role)) and the
  // picker option text (roleLabel(v)) — read the SAME enums:role.ReadOnly
  // catalog entry, not a hardcoded "Read-only" literal at either site.
  it("reads the ReadOnly role label from the enums catalog at both the table cell and the picker option", async () => {
    mockListUsers.mockResolvedValue([WORKER_USER, ADMIN_USER, READONLY_USER]);
    await withOverride("enums", "role.ReadOnly", "READONLY-MARKER", async () => {
      await renderReady(ADMIN);

      const roRow = screen.getByRole("row", { name: /ro@farm.test/ });
      expect(within(roRow).getByText("READONLY-MARKER")).toBeInTheDocument();
      expect(within(roRow).queryByText("ReadOnly")).not.toBeInTheDocument();
      expect(within(roRow).queryByText("Read-only")).not.toBeInTheDocument();

      openCreate();
      const select = within(dialog()).getByLabelText("Role");
      expect(within(select).getByRole("option", { name: "READONLY-MARKER" })).toBeInTheDocument();
      expect(within(select).queryByRole("option", { name: "Read-only" })).not.toBeInTheDocument();
    });
  });
});
