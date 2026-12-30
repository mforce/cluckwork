import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, fireEvent, act, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { UsersPage } from "./UsersPage";
import { authState, farmState } from "../test/fixtures";
import { AuthContext } from "../auth/AuthContext";
import { PasskeysAvailabilityProvider } from "../components/PasskeysAvailability";
import type { Role } from "../auth/claims";
import { FarmContext } from "../farm/FarmContext";
import { MeContext } from "../session/SessionContext";
import { removeUserPasskeys, resetUserTwoFactor } from "../api/cluckwork";
import type { Me } from "../api/cluckwork";
import { ApiError } from "../api/client";
import { parseError } from "../api/errors";
import i18n from "../i18n";
import { freshCode } from "../test/codes";
import { productionStepUpActions, productionStepUpCallSites } from "../test/stepUpCallers";
import { freshPassword } from "../test/passwords";
import {
  ADMIN,
  ADMIN_USER,
  DISABLED_USER,
  OWNER_STEP_UP_PASSWORD,
  WORKER_USER,
  dialog,
  mockAssignFlock,
  mockChangeUserEmail,
  mockChangeUserRole,
  mockCreateUser,
  mockDisableUser,
  mockEnableUser,
  mockListUsers,
  mockSetUserPassword,
  mockStepUp,
  mockUnassignFlock,
  openCreate,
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

describe("UsersPage dismissed step-up continuations (#360)", () => {
  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((ok) => { resolve = ok; });
    return { promise, resolve };
  }

  it("does not let a dismissed create continuation write or clear a reopened form", async () => {
    const grant = deferred<{ token: string; expiresAt: string }>();
    mockStepUp.mockReturnValue(grant.promise);
    mockCreateUser.mockResolvedValue({ id: "u-new" });
    await renderReady(ADMIN);

    openCreate();
    fireEvent.change(within(dialog()).getByLabelText("Email *"), {
      target: { value: "dismissed@farm.test" },
    });
    fireEvent.change(within(dialog()).getAllByLabelText(/Password/)[0], {
      target: { value: crypto.randomUUID() },
    });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" }));
    });

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    openCreate();
    const reopenedPassword = crypto.randomUUID();
    fireEvent.change(within(dialog()).getByLabelText("Email *"), {
      target: { value: "current@farm.test" },
    });
    fireEvent.change(within(dialog()).getAllByLabelText(/Password/)[0], {
      target: { value: reopenedPassword },
    });

    await act(async () => {
      grant.resolve({ token: "late-grant", expiresAt: "2026-01-01T00:05:00Z" });
    });

    expect(mockCreateUser).not.toHaveBeenCalled();
    expect(within(dialog()).getByLabelText("Email *")).toHaveValue("current@farm.test");
    expect(within(dialog()).getAllByLabelText(/Password/)[0]).toHaveValue(reopenedPassword);
  });

  it("does not let a dismissed password-reset continuation write", async () => {
    const grant = deferred<{ token: string; expiresAt: string }>();
    mockStepUp.mockReturnValue(grant.promise);
    mockSetUserPassword.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    fireEvent.click(userActions(screen.getByRole("row", { name: /worker@farm.test/, hidden: true }))
      .getByRole("button", { name: "password", hidden: true }));
    const newPassword = crypto.randomUUID();
    fireEvent.change(within(dialog()).getByLabelText(/New password/), {
      target: { value: newPassword },
    });
    fireEvent.change(within(dialog()).getByLabelText(/Confirm new password/), {
      target: { value: newPassword },
    });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Set password" }));
    });

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    fireEvent.click(userActions(screen.getByRole("row", { name: /worker@farm.test/, hidden: true }))
      .getByRole("button", { name: "password", hidden: true }));
    const reopenedPassword = crypto.randomUUID();
    const reopenedProof = crypto.randomUUID();
    fireEvent.change(within(dialog()).getByLabelText(/New password/), {
      target: { value: reopenedPassword },
    });
    fireEvent.change(within(dialog()).getByLabelText(/Confirm new password/), {
      target: { value: reopenedPassword },
    });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: reopenedProof },
    });
    await act(async () => {
      grant.resolve({ token: "late-grant", expiresAt: "2026-01-01T00:05:00Z" });
    });

    expect(mockSetUserPassword).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: /Set password — worker@farm\.test/ })).toBeInTheDocument();
    expect(within(dialog()).getByLabelText(/New password/)).toHaveValue(reopenedPassword);
    expect(within(dialog()).getByLabelText(/Confirm new password/)).toHaveValue(reopenedPassword);
    expect(within(dialog()).getByLabelText(/Your current password/)).toHaveValue(reopenedProof);
  });

  it("does not let a dismissed role-change continuation write", async () => {
    const grant = deferred<{ token: string; expiresAt: string }>();
    mockStepUp.mockReturnValue(grant.promise);
    mockChangeUserRole.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    fireEvent.click(within(screen.getByRole("row", { name: /worker@farm.test/, hidden: true }))
      .getByRole("button", { name: "role", hidden: true }));
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "Manager" } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Change role" }));
    });

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    fireEvent.click(within(screen.getByRole("row", { name: /worker@farm.test/, hidden: true }))
      .getByRole("button", { name: "role", hidden: true }));
    const reopenedProof = crypto.randomUUID();
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "ReadOnly" } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: reopenedProof },
    });
    await act(async () => {
      grant.resolve({ token: "late-grant", expiresAt: "2026-01-01T00:05:00Z" });
    });

    expect(mockChangeUserRole).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: /Change role — worker@farm\.test/ })).toBeInTheDocument();
    expect(within(dialog()).getByLabelText("Role")).toHaveValue("ReadOnly");
    expect(within(dialog()).getByLabelText(/Your current password/)).toHaveValue(reopenedProof);
  });

  it("keeps a reopened create dialog unchanged when its prior write later succeeds", async () => {
    const write = deferred<{ id: string }>();
    mockCreateUser.mockReturnValue(write.promise);
    await renderReady(ADMIN);

    openCreate();
    fireEvent.change(within(dialog()).getByLabelText("Email *"), {
      target: { value: "pending-create@farm.test" },
    });
    fireEvent.change(within(dialog()).getAllByLabelText(/Password/)[0], {
      target: { value: crypto.randomUUID() },
    });
    fireEvent.change(within(dialog()).getByLabelText("Name"), {
      target: { value: "Pending Create" },
    });
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "Manager" } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" }));
    });
    expect(mockCreateUser).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    openCreate();
    const reopenedPassword = crypto.randomUUID();
    const reopenedProof = crypto.randomUUID();
    fireEvent.change(within(dialog()).getByLabelText("Email *"), {
      target: { value: "reopened-create@farm.test" },
    });
    fireEvent.change(within(dialog()).getAllByLabelText(/Password/)[0], {
      target: { value: reopenedPassword },
    });
    fireEvent.change(within(dialog()).getByLabelText("Name"), {
      target: { value: "Reopened Create" },
    });
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "ReadOnly" } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: reopenedProof },
    });

    await act(async () => { write.resolve({ id: "u-new" }); });

    expect(mockListUsers).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("dialog", { name: "New user" })).toBeInTheDocument();
    expect(within(dialog()).getByLabelText("Email *")).toHaveValue("reopened-create@farm.test");
    expect(within(dialog()).getAllByLabelText(/Password/)[0]).toHaveValue(reopenedPassword);
    expect(within(dialog()).getByLabelText("Name")).toHaveValue("Reopened Create");
    expect(within(dialog()).getByLabelText("Role")).toHaveValue("ReadOnly");
    expect(within(dialog()).getByLabelText(/Your current password/)).toHaveValue(reopenedProof);
    expect(screen.queryByText("Manager account created for pending-create@farm.test.")).not.toBeInTheDocument();
  });

  it("keeps a reopened password dialog unchanged when its prior write later succeeds", async () => {
    const write = deferred<void>();
    mockSetUserPassword.mockReturnValue(write.promise);
    await renderReady(ADMIN);

    const openPassword = () => fireEvent.click(
      userActions(screen.getByRole("row", { name: /worker@farm.test/, hidden: true }))
        .getByRole("button", { name: "password", hidden: true }),
    );
    openPassword();
    const pendingPassword = crypto.randomUUID();
    fireEvent.change(within(dialog()).getByLabelText(/New password/), {
      target: { value: pendingPassword },
    });
    fireEvent.change(within(dialog()).getByLabelText(/Confirm new password/), {
      target: { value: pendingPassword },
    });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Set password" }));
    });
    expect(mockSetUserPassword).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    openPassword();
    const reopenedPassword = crypto.randomUUID();
    const reopenedProof = crypto.randomUUID();
    fireEvent.change(within(dialog()).getByLabelText(/New password/), {
      target: { value: reopenedPassword },
    });
    fireEvent.change(within(dialog()).getByLabelText(/Confirm new password/), {
      target: { value: reopenedPassword },
    });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: reopenedProof },
    });

    await act(async () => { write.resolve(); });

    expect(screen.getByRole("dialog", { name: /Set password — worker@farm\.test/ })).toBeInTheDocument();
    expect(within(dialog()).getByLabelText(/New password/)).toHaveValue(reopenedPassword);
    expect(within(dialog()).getByLabelText(/Confirm new password/)).toHaveValue(reopenedPassword);
    expect(within(dialog()).getByLabelText(/Your current password/)).toHaveValue(reopenedProof);
    expect(screen.queryByText("Password set for worker@farm.test. They have been signed out everywhere."))
      .not.toBeInTheDocument();
  });

  it("keeps a reopened role dialog unchanged when its prior write later succeeds", async () => {
    const write = deferred<void>();
    mockChangeUserRole.mockReturnValue(write.promise);
    await renderReady(ADMIN);

    const openRole = () => fireEvent.click(
      within(screen.getByRole("row", { name: /worker@farm.test/, hidden: true }))
        .getByRole("button", { name: "role", hidden: true }),
    );
    openRole();
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "Manager" } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Change role" }));
    });
    expect(mockChangeUserRole).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    openRole();
    const reopenedProof = crypto.randomUUID();
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "ReadOnly" } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: reopenedProof },
    });

    await act(async () => { write.resolve(); });

    expect(mockListUsers).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("dialog", { name: /Change role — worker@farm\.test/ })).toBeInTheDocument();
    expect(within(dialog()).getByLabelText("Role")).toHaveValue("ReadOnly");
    expect(within(dialog()).getByLabelText(/Your current password/)).toHaveValue(reopenedProof);
    expect(screen.queryByText("worker@farm.test is now Manager.")).not.toBeInTheDocument();
  });
});

describe("UsersPage change-role step-up (#308, #355)", () => {
  const openRole = (rowName: RegExp) =>
    fireEvent.click(within(screen.getByRole("row", { name: rowName, hidden: true })).getByRole("button", { name: "role", hidden: true }));
  const ownerPasswordInput = () => within(dialog()).getByLabelText(/Your current password/);
  const selectAdminRole = () =>
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "Admin" } });

  // #360 — the field is unconditional: present on every role dialog, whatever
  // the current or requested role.
  it("always shows the required step-up field, whatever the requested role", async () => {
    await renderReady(ADMIN);
    openRole(/worker@farm.test/);

    expect(within(dialog()).getByLabelText(/Your current password/)).toBeRequired();
    selectAdminRole();
    expect(ownerPasswordInput()).toBeRequired();
  });

  it("demoting an existing Owner still re-confirms the password and spends a grant", async () => {
    mockChangeUserRole.mockResolvedValue(undefined);
    await renderReady(ADMIN);
    openRole(/boss@farm.test/);
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "Manager" } });
    expect(ownerPasswordInput()).toBeRequired();
    fireEvent.change(ownerPasswordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Change role" }));
    });

    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(mockChangeUserRole).toHaveBeenCalledWith(
      "u-a", { role: "Manager" }, expect.any(String), "grant-default");
  });

  it("promoting to Owner exchanges the current password for a grant and attaches it", async () => {
    mockStepUp.mockResolvedValue({ token: "grant-789", expiresAt: "2026-01-01T00:05:00Z" });
    mockChangeUserRole.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    openRole(/worker@farm.test/);
    selectAdminRole();
    fireEvent.change(ownerPasswordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Change role" }));
    });

    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(mockChangeUserRole).toHaveBeenCalledWith(
      "u-w", { role: "Admin" }, expect.any(String), "grant-789");
  });

  it("never stores the entered step-up password: reopening after a successful use shows it empty", async () => {
    mockStepUp.mockResolvedValue({ token: "grant-789", expiresAt: "2026-01-01T00:05:00Z" });
    mockChangeUserRole.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    openRole(/worker@farm.test/);
    selectAdminRole();
    fireEvent.change(ownerPasswordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Change role" }));
    });

    openRole(/worker@farm.test/);
    selectAdminRole();
    expect(ownerPasswordInput()).toHaveValue("");
  });

  // Same controlled-AuthContext technique the create/password dialogs use
  // above, applied to the role dialog's own step-up field — the dialog
  // stays mounted across the rerender (its local state untouched), so an
  // empty value here proves the logout effect cleared it, not incidental
  // unmounting.
  it("clears any half-entered step-up password the instant the session ends", async () => {
    const me: Me = {
      id: "u1", email: "test@farm.local", name: null, role: "Admin", language: null,
      preferredStepperUnit: null,
    };
    const tree = (isAuthenticated: boolean) => (
      <MemoryRouter initialEntries={["/"]}>
        <AuthContext.Provider value={authState({
          isAuthenticated, isAdmin: true, role: "Admin" as Role, userId: "u1",
        })}>
          <PasskeysAvailabilityProvider>
            <MeContext.Provider value={me}>
              <FarmContext.Provider value={farmState({ farm: null })}>
                <UsersPage />
              </FarmContext.Provider>
            </MeContext.Provider>
          </PasskeysAvailabilityProvider>
        </AuthContext.Provider>
      </MemoryRouter>
    );
    const view = render(tree(true));
    await screen.findByText("worker@farm.test");

    openRole(/worker@farm.test/);
    selectAdminRole();
    fireEvent.change(ownerPasswordInput(), { target: { value: "still-typing" } });
    expect(ownerPasswordInput()).toHaveValue("still-typing");

    view.rerender(tree(false)); // simulated logout

    expect(ownerPasswordInput()).toHaveValue("");
  });
});

// #308/#360 — step-up re-confirmation is unconditional for interactive user
// creation, administrative password reset, and role changes. This block pins
// grant attachment plus the SPA's proof-state lifecycle: never store the
// password, clear it before awaiting issuance, and clear it on close/logout.
describe("UsersPage step-up authentication (#308)", () => {
  const ownerPasswordInput = () => within(dialog()).getByLabelText(/Your current password/);
  const createPasswordInput = () => within(dialog()).getByLabelText(/Password \(min 12 chars\)/);
  const selectAdminRole = () =>
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "Admin" } });
  const openPwFor = (rowName: RegExp) =>
    fireEvent.click(userActions(screen.getByRole("row", { name: rowName })).getByRole("button", { name: "password" }));

  it("always shows the required step-up field, including for the default Worker role", async () => {
    await renderReady(ADMIN);
    openCreate();

    expect(ownerPasswordInput()).toBeRequired();
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "Manager" } });
    expect(ownerPasswordInput()).toBeRequired();

    selectAdminRole();
    expect(ownerPasswordInput()).toBeRequired();
  });

  it("success: creating another Owner exchanges the current password for a grant and attaches it", async () => {
    mockStepUp.mockResolvedValue({ token: "grant-123", expiresAt: "2026-01-01T00:05:00Z" });
    mockCreateUser.mockResolvedValue({ id: "u-new" });
    await renderReady(ADMIN);
    openCreate();

    fireEvent.change(within(dialog()).getByLabelText("Email *"), { target: { value: "boss@farm.test" } });
    fireEvent.change(createPasswordInput(), { target: { value: freshPassword() } });
    selectAdminRole();
    fireEvent.change(ownerPasswordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" })); });

    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(mockCreateUser.mock.calls[0][2]).toBe("grant-123"); // the grant, as the 3rd arg
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText(/account created for boss@farm\.test/i)).toBeInTheDocument();
  });

  it("never stores the entered step-up password: reopening after a successful use shows it empty", async () => {
    mockStepUp.mockResolvedValue({ token: "grant-123", expiresAt: "2026-01-01T00:05:00Z" });
    mockCreateUser.mockResolvedValue({ id: "u-new" });
    await renderReady(ADMIN);
    openCreate();
    fireEvent.change(within(dialog()).getByLabelText("Email *"), { target: { value: "boss2@farm.test" } });
    fireEvent.change(createPasswordInput(), { target: { value: freshPassword() } });
    selectAdminRole();
    fireEvent.change(ownerPasswordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" })); });

    openCreate();
    selectAdminRole();
    expect(ownerPasswordInput()).toHaveValue("");
  });

  // #336/#360 — switching roles never disables proof. The password is cleared
  // before issuance and remains cleared when the successful dialog is reopened.
  it("still spends and clears step-up when the role is switched away from Owner", async () => {
    mockCreateUser.mockResolvedValue({ id: "u-new" });
    await renderReady(ADMIN);
    openCreate();
    fireEvent.change(within(dialog()).getByLabelText("Email *"), { target: { value: "worker@farm.test" } });
    fireEvent.change(createPasswordInput(), { target: { value: freshPassword() } });

    // Pick Owner, type the step-up password, then change your mind.
    selectAdminRole();
    fireEvent.change(ownerPasswordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
    fireEvent.change(within(dialog()).getByLabelText("Role"), { target: { value: "Worker" } });

    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" })); });

    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(mockCreateUser.mock.calls[0][2]).toBe("grant-default");

    openCreate();
    selectAdminRole();
    expect(ownerPasswordInput()).toHaveValue("");
  });

  it("cancel: closing the create dialog makes no step-up or create call, and clears the field", async () => {
    await renderReady(ADMIN);
    openCreate();
    selectAdminRole();
    fireEvent.change(ownerPasswordInput(), { target: { value: "typed-but-abandoned" } });

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    expect(mockStepUp).not.toHaveBeenCalled();
    expect(mockCreateUser).not.toHaveBeenCalled();

    openCreate();
    selectAdminRole();
    expect(ownerPasswordInput()).toHaveValue("");
  });

  it("server rejection: a wrong current password refuses the grant, keeps the dialog open, and creates no user", async () => {
    mockStepUp.mockRejectedValue(
      new ApiError(401, "Users.CurrentPasswordIncorrect", "Current password is incorrect."));
    await renderReady(ADMIN);
    openCreate();
    fireEvent.change(within(dialog()).getByLabelText("Email *"), { target: { value: "boss3@farm.test" } });
    fireEvent.change(createPasswordInput(), { target: { value: freshPassword() } });
    selectAdminRole();
    fireEvent.change(ownerPasswordInput(), { target: { value: "wrong-password" } });

    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" })); });

    expect(within(dialog()).getByText(/Current password is incorrect/)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(mockCreateUser).not.toHaveBeenCalled();
  });

  it("expiry: a grant the server refuses as no-longer-valid keeps the dialog open and creates no user", async () => {
    mockStepUp.mockResolvedValue({ token: "stale-grant", expiresAt: "2026-01-01T00:05:00Z" });
    mockCreateUser.mockRejectedValue(await parseError(new Response(JSON.stringify({
      title: "Identity.StepUpRequired", status: 403, detail: "Recent re-authentication is required for this action.",
    }), { status: 403 })));
    await renderReady(ADMIN);
    openCreate();
    fireEvent.change(within(dialog()).getByLabelText("Email *"), { target: { value: "boss4@farm.test" } });
    fireEvent.change(createPasswordInput(), { target: { value: freshPassword() } });
    selectAdminRole();
    fireEvent.change(ownerPasswordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });

    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" })); });

    expect(within(dialog()).getByText(i18n.t("errors:Identity.StepUpRequired"))).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(mockCreateUser).toHaveBeenCalledTimes(1);
    expect(mockListUsers).toHaveBeenCalledTimes(1);
  });

  it("requires the step-up field when resetting a non-Owner's password", async () => {
    await renderReady(ADMIN);
    openPwFor(/worker@farm.test/);
    expect(ownerPasswordInput()).toBeRequired();
  });

  it("resetting an Owner's password prompts for the step-up field and attaches the grant", async () => {
    mockStepUp.mockResolvedValue({ token: "grant-456", expiresAt: "2026-01-01T00:05:00Z" });
    mockSetUserPassword.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    openPwFor(/boss@farm.test/);
    expect(ownerPasswordInput()).toBeInTheDocument();

    const newPw = freshPassword();
    fireEvent.change(within(dialog()).getByLabelText(/New password/), { target: { value: newPw } });
    fireEvent.change(within(dialog()).getByLabelText(/Confirm new password/), { target: { value: newPw } });
    fireEvent.change(ownerPasswordInput(), { target: { value: OWNER_STEP_UP_PASSWORD } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Set password" })); });

    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(mockSetUserPassword).toHaveBeenCalledWith(
      "u-a", { newPassword: newPw }, expect.any(String), "grant-456");
  });

  it("cancel on the reset dialog makes no step-up or set-password call", async () => {
    await renderReady(ADMIN);
    openPwFor(/boss@farm.test/);
    fireEvent.change(ownerPasswordInput(), { target: { value: "typed-but-abandoned" } });

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    expect(mockStepUp).not.toHaveBeenCalled();
    expect(mockSetUserPassword).not.toHaveBeenCalled();
  });

  // #308 acceptance criteria — "clears proof state on logout". A controlled
  // AuthContext (rather than the real AuthProvider renderWithProviders uses)
  // lets this test flip isAuthenticated directly, in place, so the dialog
  // stays mounted (its LOCAL state untouched by the rerender) and the field
  // is directly observable — proving the effect cleared it, not incidental
  // unmounting.
  it("clears any half-entered step-up password the instant the session ends", async () => {
    const me: Me = {
      id: "u1", email: "test@farm.local", name: null, role: "Admin", language: null,
      preferredStepperUnit: null,
    };
    const tree = (isAuthenticated: boolean) => (
      <MemoryRouter initialEntries={["/"]}>
        <AuthContext.Provider value={authState({
          isAuthenticated, isAdmin: true, role: "Admin" as Role, userId: "u1",
        })}>
          <PasskeysAvailabilityProvider>
            <MeContext.Provider value={me}>
              <FarmContext.Provider value={farmState({ farm: null })}>
                <UsersPage />
              </FarmContext.Provider>
            </MeContext.Provider>
          </PasskeysAvailabilityProvider>
        </AuthContext.Provider>
      </MemoryRouter>
    );
    const view = render(tree(true));
    await screen.findByText("worker@farm.test");

    openCreate();
    selectAdminRole();
    fireEvent.change(ownerPasswordInput(), { target: { value: "still-typing" } });
    expect(ownerPasswordInput()).toHaveValue("still-typing");

    view.rerender(tree(false)); // simulated logout

    expect(ownerPasswordInput()).toHaveValue("");
  });
});

// #1279 — every step-up on this page asks a user with two-factor
// authentication on for a code and sends it with the password (#1274
// decision 11). An unenrolled user sees no code field and still sends only
// the password.
describe("UsersPage step-up with two-factor authentication (#1279)", () => {
  const inspector = (email: RegExp, action: string) => fireEvent.click(
    userActions(screen.getByRole("row", { name: email, hidden: true })).getByRole("button", { name: action, hidden: true }));
  const fill = (label: RegExp | string, value: string) =>
    fireEvent.change(within(dialog()).getByLabelText(label), { target: { value } });
  const press = (name: string) => act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name })); });
  const passwordField = () => within(dialog()).getByLabelText(/Your current password/);
  const codeField = () => within(dialog()).getByLabelText(/Authenticator or recovery code/);
  const newPassword = freshPassword();

  // `site` is the action function that calls `.prove()` on a step-up handle,
  // as test/stepUpCallers.ts names it. `open` opens the dialog and fills what
  // the action needs besides the proof. `closesOnLogout` marks the dialog the
  // logout effect closes.
  type Caller = { site: string; open: () => Promise<void> | void; submit: string; closesOnLogout?: true };
  const callers: Caller[] = [
    { site: "routes/users/useCreateUser.ts:useCreateUser.onCreate", submit: "Create user", open: () => {
      openCreate();
      fill("Email *", "new@farm.test");
      fireEvent.change(within(dialog()).getAllByLabelText(/Password/)[0]!, { target: { value: newPassword } });
    } },
    { site: "routes/users/useSetPassword.ts:useSetPassword.onSetPassword", submit: "Set password", open: () => {
      inspector(/worker@farm.test/, "password");
      fill(/New password/, newPassword);
      fill(/Confirm new password/, newPassword);
    } },
    { site: "routes/users/useChangeRole.ts:useChangeRole.onChangeRole", submit: "Change role", open: () => {
      fireEvent.click(within(screen.getByRole("row", { name: /worker@farm.test/, hidden: true }))
        .getByRole("button", { name: "role", hidden: true }));
      fill("Role", "Manager");
    } },
    { site: "routes/users/useChangeEmail.ts:useChangeEmail.onChangeEmail", submit: "Change email", closesOnLogout: true, open: () => {
      inspector(/worker@farm.test/, "change email");
      fill("Login email", "moved@farm.test");
    } },
    { site: "routes/users/useDisableEnable.ts:useDisableEnable.onSubmitStepUp", submit: "Disable", open: () => inspector(/worker@farm.test/, "disable") },
    { site: "routes/users/useDisableEnable.ts:useDisableEnable.onSubmitStepUp", submit: "Enable", open: () => inspector(/disabled@farm.test/, "enable") },
    { site: "routes/users/useFactorReset.ts:useFactorReset.onReset", submit: "Reset two-factor", open: () => inspector(/enrolled@farm.test/, "reset two-factor") },
    { site: "routes/users/useFactorReset.ts:useFactorReset.onReset", submit: "Remove passkeys", open: () => inspector(/passkeys@farm.test/, "remove passkeys") },
    { site: "routes/users/useFlockAccess.ts:useFlockAccess.onAssign", submit: "Assign flock", open: async () => {
      setAssignmentsFor("u-w", []);
      await act(async () => { inspector(/worker@farm.test/, "flocks"); });
      await screen.findByText(/account-wide access/);
      await pickFlock("Coop B");
    } },
    { site: "routes/users/useFlockAccess.ts:useFlockAccess.onUnassign", submit: "remove", open: async () => {
      await act(async () => { inspector(/worker@farm.test/, "flocks"); });
      await screen.findByRole("listitem");
    } },
  ];
  const caller = (site: string) => callers.find((c) => c.site === site)!;
  // Disable and enable share one site, so the button tells their rows apart.
  const table = callers.map((c) => [`${c.site} (${c.submit})`, c] as const);
  const proveEnrolled = (code: string) => {
    fill(/Your current password/, OWNER_STEP_UP_PASSWORD);
    fill(/Authenticator or recovery code/, code);
  };

  beforeEach(() => {
    mockListUsers.mockResolvedValue([WORKER_USER, ADMIN_USER, DISABLED_USER,
      { ...WORKER_USER, id: "u-e", email: "enrolled@farm.test", twoFactorEnabled: true },
      { ...WORKER_USER, id: "u-p", email: "passkeys@farm.test", passkeyCount: 2 }]);
    vi.mocked(resetUserTwoFactor).mockResolvedValue(undefined);
    vi.mocked(removeUserPasskeys).mockResolvedValue(undefined);
    mockCreateUser.mockResolvedValue({ id: "u-new" });
    mockSetUserPassword.mockResolvedValue(undefined);
    mockChangeUserRole.mockResolvedValue(undefined);
    mockChangeUserEmail.mockResolvedValue(undefined);
    mockDisableUser.mockResolvedValue(undefined);
    mockEnableUser.mockResolvedValue(undefined);
    mockAssignFlock.mockResolvedValue({ id: "as-new" });
    mockUnassignFlock.mockResolvedValue(undefined);
  });

  it.each(table)("%s sends the code with the password when two-factor is on", async (_, { open, submit }) => {
    await renderReady({ ...ADMIN, two_factor: "true" });
    const code = freshCode();

    await open();
    proveEnrolled(code);
    await press(submit);

    expect(mockStepUp).toHaveBeenCalledTimes(1);
    expect(mockStepUp.mock.calls[0]![0]).toStrictEqual({ password: OWNER_STEP_UP_PASSWORD, code });
  });

  it.each(table)("%s shows no code field and sends only the password when two-factor is off", async (_, { open, submit }) => {
    await renderReady(ADMIN);

    await open();
    expect(within(dialog()).queryByLabelText(/Authenticator or recovery code/)).not.toBeInTheDocument();
    fill(/Your current password/, OWNER_STEP_UP_PASSWORD);
    await press(submit);

    expect(mockStepUp).toHaveBeenCalledTimes(1);
    expect(mockStepUp.mock.calls[0]![0]).toStrictEqual({ password: OWNER_STEP_UP_PASSWORD });
  });

  // #308 — the proof is read, then cleared before /auth/step-up answers; a
  // code works once, so a refusal must not leave it behind either.
  it.each(table)("%s clears the password and the code before the grant arrives and after a refusal", async (_, { open, submit }) => {
    let refuse!: (reason: unknown) => void;
    mockStepUp.mockReturnValue(new Promise((_resolve, reject) => { refuse = reject; }));
    await renderReady({ ...ADMIN, two_factor: "true" });

    await open();
    proveEnrolled(freshCode());
    await press(submit);
    expect(passwordField()).toHaveValue("");
    expect(codeField()).toHaveValue("");

    await act(async () => refuse(new ApiError(400, "Auth.SecondFactorIncorrect", "That code did not work.")));
    expect(await within(dialog()).findByText(`${i18n.t("auth:secondFactorIncorrect")} ${i18n.t("auth:secondFactorClockHint")}`)).toBeInTheDocument();
    expect(passwordField()).toHaveValue("");
    expect(codeField()).toHaveValue("");
  });

  // Closing and reopening each clear the proof, so this holds while either does.
  it.each(table)("%s shows an empty proof when the dialog is reopened", async (_, { open }) => {
    await renderReady({ ...ADMIN, two_factor: "true" });

    await open();
    proveEnrolled(freshCode());
    fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await open();

    expect(passwordField()).toHaveValue("");
    expect(codeField()).toHaveValue("");
  });

  it.each(table)("%s clears a typed code the instant the session ends", async (_, { open, closesOnLogout }) => {
    const tree = (isAuthenticated: boolean) => (
      <MemoryRouter initialEntries={["/"]}>
        <AuthContext.Provider value={authState({
          isAuthenticated, isAdmin: true, role: "Admin" as Role, userId: "u1",
          twoFactor: true,
        })}>
          <PasskeysAvailabilityProvider>
            <MeContext.Provider value={{
              id: "u1", email: "test@farm.local", name: null, role: "Admin", language: null, preferredStepperUnit: null,
            }}
            >
              <FarmContext.Provider value={farmState({ farm: null })}>
                <UsersPage />
              </FarmContext.Provider>
            </MeContext.Provider>
          </PasskeysAvailabilityProvider>
        </AuthContext.Provider>
      </MemoryRouter>
    );
    const view = render(tree(true));
    await screen.findByText("worker@farm.test");
    await open();
    const code = freshCode();
    proveEnrolled(code);
    expect(codeField()).toHaveValue(code);

    view.rerender(tree(false));

    if (closesOnLogout) {
      // The dialog closes, and opening it again resets the proof as well, so
      // the logout reset and the open reset each keep the reopened form empty.
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      view.rerender(tree(true));
      await open();
      expect(passwordField()).toHaveValue("");
      expect(codeField()).toHaveValue("");
    } else {
      expect(passwordField()).toHaveValue("");
      expect(codeField()).toHaveValue("");
    }
  });

  // Round 1 item 10: the two proof fields mark "required" the same way.
  it.each(table)("%s marks the password and the code required alike", async (_, { open }) => {
    await renderReady({ ...ADMIN, two_factor: "true" });
    await open();

    const mark = (field: HTMLElement) => (field as HTMLInputElement).labels![0]!.textContent!.trimEnd().endsWith("*");
    expect(mark(passwordField())).toBe(true);
    expect(mark(codeField())).toBe(true);
  });

  // Maintainer, 2026-11-03: the full label does not fit these dialogs at 390px.
  it.each(table)("%s labels the code field with the dialogs' shorter label", async (_, { open }) => {
    await renderReady({ ...ADMIN, two_factor: "true" });
    await open();

    const label = (codeField() as HTMLInputElement).labels![0]!.textContent!.replace(/[\s*\u2009]+$/, "");
    expect(label).toBe(i18n.t("users:stepUpCodeFieldLabel"));
  });

  // #1398 — the lab's proof(): who confirms, as the signed-in user and never
  // the target, and a hint that names the code only when one is asked for.
  const proofCopy = [
    ["off", ADMIN, "account:proofHintPassword", "account:proofHint"],
    ["on", { ...ADMIN, two_factor: "true" }, "account:proofHint", "account:proofHintPassword"],
  ] as const;
  it.each(table.flatMap(([name, c]) => proofCopy.map((copy) => [name, copy[0], c, copy] as const)))(
    "%s heads the proof with the signed-in user and a hint that matches two-factor %s",
    async (_, _state, { open }, [, token, hint, other]) => {
      await renderReady(token);
      await open();

      const proof = within(dialog());
      expect(proof.getByRole("heading", { level: 3, name: i18n.t("users:confirmItsYouHeading") })).toBeInTheDocument();
      expect(proof.getByText(i18n.t("users:signedInAsCaption", { email: "test@farm.local" }))).toBeInTheDocument();
      expect(proof.getByText(i18n.t(hint))).toBeInTheDocument();
      expect(proof.queryByText(i18n.t(other))).not.toBeInTheDocument();
    },
  );

  // Review r1 — the rule sets the proof apart from what sits above it, so a
  // dialog with nothing above (Enable) opens without one.
  it("rules the proof off from the warning in Disable, and draws no rule under Enable's title", async () => {
    await renderReady(ADMIN);
    await caller("routes/users/useDisableEnable.ts:useDisableEnable.onSubmitStepUp").open();
    expect(within(dialog()).getByRole("separator")).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    inspector(/disabled@farm.test/, "enable");
    expect(within(await screen.findByRole("dialog")).queryByRole("separator")).not.toBeInTheDocument();
  });

  // The flock buttons are not the form's submit, so `required` cannot hold them.
  it("keeps the flock buttons off until the code is typed too", async () => {
    await renderReady({ ...ADMIN, two_factor: "true" });
    await act(async () => { inspector(/worker@farm.test/, "flocks"); });
    await screen.findByRole("listitem");
    await pickFlock("Coop B");

    fill(/Your current password/, OWNER_STEP_UP_PASSWORD);
    expect(within(dialog()).getByRole("button", { name: "Assign flock" })).toBeDisabled();
    expect(within(dialog()).getByRole("button", { name: "remove" })).toBeDisabled();

    fill(/Authenticator or recovery code/, "   ");
    expect(within(dialog()).getByRole("button", { name: "Assign flock" })).toBeDisabled();

    fill(/Authenticator or recovery code/, freshCode());
    expect(within(dialog()).getByRole("button", { name: "Assign flock" })).toBeEnabled();
    expect(within(dialog()).getByRole("button", { name: "remove" })).toBeEnabled();
  });

  // Maintainer, 2026-11-02: the login step's clock hint at step-up too.
  it("adds the clock hint after a wrong authenticator code, and not after a recovery code", async () => {
    mockStepUp
      .mockRejectedValueOnce(new ApiError(400, "Auth.SecondFactorIncorrect", "That code did not work."))
      .mockRejectedValueOnce(new ApiError(400, "Auth.SecondFactorIncorrect", "That code did not work."));
    await renderReady({ ...ADMIN, two_factor: "true" });
    await caller("routes/users/useSetPassword.ts:useSetPassword.onSetPassword").open();

    proveEnrolled(freshCode());
    await press("Set password");
    expect(await within(dialog()).findByText(`${i18n.t("auth:secondFactorIncorrect")} ${i18n.t("auth:secondFactorClockHint")}`)).toBeInTheDocument();

    fill(/New password/, newPassword);
    fill(/Confirm new password/, newPassword);
    proveEnrolled(crypto.randomUUID());
    await press("Set password");
    expect(await within(dialog()).findByText(i18n.t("auth:secondFactorIncorrect"))).toBeInTheDocument();
    expect(within(dialog()).queryByText(i18n.t("auth:secondFactorClockHint"), { exact: false })).not.toBeInTheDocument();
  });

  it("shows the server's wait when the daily code budget is spent", async () => {
    mockStepUp.mockRejectedValue(new ApiError(429, "Auth.SecondFactorThrottled", "Too many.", { retryAfterSeconds: 3 * 3600 }));
    await renderReady({ ...ADMIN, two_factor: "true" });

    await caller("routes/users/useSetPassword.ts:useSetPassword.onSetPassword").open();
    proveEnrolled(freshCode());
    await press("Set password");

    expect(await within(dialog()).findByText(i18n.t("auth:secondFactorThrottledHours", { count: 3 }))).toBeInTheDocument();
    expect(codeField()).toHaveValue("");
  });

  // 407 "walk everything": every step-up flows through the single production
  // stepUp() call site in useStepUpProof.prove, and every `.prove()` action in
  // the SPA matches the callers above plus /connect and Account Security.
  // Cold AST walk over 278 production files measured 1,431 ms under idle V8 coverage (5,648 ms under full-suite load); 20s gives headroom on slower CI runners.
  it("covers exactly the SPA's stepUp() call site and step-up actions", () => {
    expect(productionStepUpCallSites()).toEqual(["useStepUpProof.prove"]);

    const expected = [
      ...new Set(callers.map((c) => c.site)),
      "routes/ConnectPage.tsx:ConnectPage.allow",
      "routes/account/ChangePasswordSection.tsx:ChangePasswordSection.onSubmit",
      "routes/account/usePasskeys.ts:usePasskeys.onStepUp",
      // useTwoFactor.onProof calls prove() in both its start and regenerate/turn-off branches.
      "routes/account/useTwoFactor.ts:useTwoFactor.onProof",
      "routes/account/useTwoFactor.ts:useTwoFactor.onProof",
    ].sort();
    const { sites, violations } = productionStepUpActions();

    expect(violations).toEqual([]);
    expect([...sites].sort()).toEqual(expected);
  }, 20_000);
});
