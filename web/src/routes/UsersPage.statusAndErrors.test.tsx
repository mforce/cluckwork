import { useState } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, fireEvent, act, waitFor } from "@testing-library/react";
import { UsersPage } from "./UsersPage";
import { renderWithProviders } from "../test/renderWithProviders";
import type { FlockAssignment, User } from "../api/cluckwork";
import { ApiError } from "../api/client";
import i18n from "../i18n";
import { freshPassword } from "../test/passwords";
import {
  ADMIN,
  ADMIN_USER,
  ASSIGN_1,
  DISABLED_USER,
  OWNER_STEP_UP_PASSWORD,
  SELF_USER,
  WORKER_USER,
  assignTrigger,
  dialog,
  fillFlockPassword,
  mockAssignFlock,
  mockChangeUserRole,
  mockCreateUser,
  mockDisableUser,
  mockEnableUser,
  mockListAssignments,
  mockListUsers,
  mockSetUserPassword,
  mockStepUp,
  mockUnassignFlock,
  mockUpdateUser,
  openCreate,
  pickFlock,
  renderReady,
  resetUsersMocks,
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

// #356 — disable/enable a user, both in ONE dialog that is itself the
// confirmation: a destructive warning, an OPTIONAL reason (disable only —
// the API's DisableUserCommand.Reason is nullable), and the mandatory
// step-up proof, matching the other durable user-access mutations.
describe("UsersPage disable/enable (#356)", () => {
  const disableRow = (rowName: RegExp) =>
    userActions(screen.getByRole("row", { name: rowName, hidden: true })).getByRole("button", { name: "disable", hidden: true });
  const enableRow = (rowName: RegExp) =>
    userActions(screen.getByRole("row", { name: rowName, hidden: true })).getByRole("button", { name: "enable", hidden: true });

  // Same idiom as the #236 pending-states block below (client.test.ts style):
  // a promise this test controls, so it can assert what the component does
  // WHILE a request is genuinely in flight, not just before/after it.
  function deferred<T>() {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((r) => { resolve = r; });
    return { promise, resolve };
  }

  it("renders a disabled user's row muted with a Disabled badge, an active row with an Active badge", async () => {
    mockListUsers.mockResolvedValue([WORKER_USER, DISABLED_USER]);
    await renderReady(ADMIN);

    // #908 acceptance: the Actions column carries a header, like Products.
    expect(screen.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();

    const row = screen.getByRole("row", { name: /disabled@farm.test/ });
    expect(row).toHaveClass("muted");
    expect(within(row).getByText("Disabled")).toHaveClass("badge", "badge-danger");
    expect(within(row).queryByText("Active")).not.toBeInTheDocument();
    expect(userActions(row).getByRole("button", { name: "enable" })).toBeInTheDocument();
    expect(userActions(row).queryByRole("button", { name: "disable" })).not.toBeInTheDocument();

    // #908 acceptance: status is never blank — the still-active sibling row
    // stays unmuted, shows an explicit Active badge (the real StatusBadge,
    // not plain text), and offers Disable.
    const activeRow = screen.getByRole("row", { name: /worker@farm.test/ });
    expect(activeRow).not.toHaveClass("muted");
    expect(within(activeRow).getByText("Active")).toHaveClass("badge", "badge-ok");
    expect(within(activeRow).queryByText("Disabled")).not.toBeInTheDocument();
    expect(userActions(activeRow).getByRole("button", { name: "disable" })).toBeInTheDocument();
  });

  it("offers neither Disable nor Enable on the caller's own row", async () => {
    mockListUsers.mockResolvedValue([WORKER_USER, SELF_USER]);
    await renderReady(ADMIN); // ADMIN token's sub is "u1", matching SELF_USER's id

    const selfRow = screen.getByRole("row", { name: /self@farm.test/ });
    expect(userActions(selfRow).queryByRole("button", { name: "disable" })).not.toBeInTheDocument();
    expect(userActions(selfRow).queryByRole("button", { name: "enable" })).not.toBeInTheDocument();
    // A non-self row in the same render is unaffected.
    expect(userActions(screen.getByRole("row", { name: /worker@farm.test/ }))
      .getByRole("button", { name: "disable" })).toBeInTheDocument();
  });

  // Round-10 codex review of #492: SessionProvider deliberately keeps the
  // shell visible with me === null when /me fails, so the self-target guard
  // must not depend on /me — a submit that reaches the server for a
  // self-target only 400s, after already spending a step-up password
  // confirmation. `me: null` here reproduces exactly that failure.
  it("hides self-target actions from the TOKEN's id even when /me is null", async () => {
    mockListUsers.mockResolvedValue([WORKER_USER, SELF_USER]);
    renderWithProviders(<UsersPage />, { token: ADMIN, me: null }); // ADMIN token's sub is "u1", matching SELF_USER's id
    await screen.findByText("worker@farm.test");

    const selfRow = screen.getByRole("row", { name: /self@farm.test/ });
    expect(userActions(selfRow).queryByRole("button", { name: "disable" })).not.toBeInTheDocument();
    expect(userActions(selfRow).queryByRole("button", { name: "enable" })).not.toBeInTheDocument();
    expect(userActions(screen.getByRole("row", { name: /worker@farm.test/ }))
      .getByRole("button", { name: "disable" })).toBeInTheDocument();
  });

  it("wires the destructive warning into the dialog's aria-describedby", async () => {
    mockListUsers.mockResolvedValue([WORKER_USER, ADMIN_USER, DISABLED_USER]);
    await renderReady(ADMIN);
    fireEvent.click(disableRow(/worker@farm.test/));

    const dialog = await screen.findByRole("dialog", { name: /Disable — worker@farm\.test/ });
    const describedBy = dialog.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)).toHaveTextContent(/signed out of every device/);

    // Enable has no destructive-warning paragraph to point at.
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    fireEvent.click(enableRow(/disabled@farm.test/));
    const enableDialog = await screen.findByRole("dialog", { name: /Enable — disabled@farm\.test/ });
    expect(enableDialog).not.toHaveAttribute("aria-describedby");
  });

  it("opening Disable and closing the dialog fires no disableUser call", async () => {
    await renderReady(ADMIN);
    fireEvent.click(disableRow(/worker@farm.test/));

    const dialog = await screen.findByRole("dialog", { name: /Disable — worker@farm\.test/ });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockStepUp).not.toHaveBeenCalled();
    expect(mockDisableUser).not.toHaveBeenCalled();
  });

  it("submitting with the reason left empty sends reason: null — the optional-reason regression", async () => {
    mockStepUp.mockResolvedValue({ token: "grant-d1", expiresAt: "2026-01-01T00:05:00Z" });
    mockDisableUser.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    fireEvent.click(disableRow(/worker@farm.test/));
    const dialog = await screen.findByRole("dialog", { name: /Disable — worker@farm\.test/ });
    // The reason textarea is left untouched — blank — and the dialog still
    // submits: a mandatory reason was the bug (#356), so this is the case
    // that must pass without ever being forced to type anything.
    fireEvent.change(within(dialog).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Disable" }));
    });

    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(mockDisableUser).toHaveBeenCalledWith(
      "u-w", { reason: null }, expect.any(String), "grant-d1");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText(/worker@farm\.test has been disabled/)).toBeInTheDocument();
    expect(mockListUsers).toHaveBeenCalledTimes(2); // initial load + post-disable refresh
  });

  it("submitting with a reason sends that exact trimmed string", async () => {
    mockStepUp.mockResolvedValue({ token: "grant-d1", expiresAt: "2026-01-01T00:05:00Z" });
    mockDisableUser.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    fireEvent.click(disableRow(/worker@farm.test/));
    const dialog = await screen.findByRole("dialog", { name: /Disable — worker@farm\.test/ });
    fireEvent.change(within(dialog).getByLabelText(/Reason/), {
      target: { value: "  No longer works here  " },
    });
    fireEvent.change(within(dialog).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Disable" }));
    });

    expect(mockDisableUser).toHaveBeenCalledWith(
      "u-w", { reason: "No longer works here" }, expect.any(String), "grant-d1");
  });

  it("enabling a disabled user opens the shared dialog directly, with no reason field", async () => {
    mockListUsers.mockResolvedValue([DISABLED_USER]);
    mockStepUp.mockResolvedValue({ token: "grant-e1", expiresAt: "2026-01-01T00:05:00Z" });
    mockEnableUser.mockResolvedValue(undefined);
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText("disabled@farm.test");

    fireEvent.click(enableRow(/disabled@farm.test/));
    const stepUpDialog = await screen.findByRole("dialog", { name: /Enable — disabled@farm\.test/ });
    expect(within(stepUpDialog).queryByLabelText(/Reason/)).not.toBeInTheDocument();
    fireEvent.change(within(stepUpDialog).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(stepUpDialog).getByRole("button", { name: "Enable" }));
    });

    expect(mockStepUp).toHaveBeenCalledWith({ password: OWNER_STEP_UP_PASSWORD });
    expect(mockEnableUser).toHaveBeenCalledWith("u-d", expect.any(String), "grant-e1");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText(/disabled@farm\.test has been re-enabled/)).toBeInTheDocument();
  });

  it("keeps the dialog open and shows the error in the shared error slot when a disable is rejected", async () => {
    mockStepUp.mockResolvedValue({ token: "grant-d2", expiresAt: "2026-01-01T00:05:00Z" });
    mockDisableUser.mockRejectedValue(
      new ApiError(422, "Users.LastOwner", "Cannot disable the sole remaining owner."));
    await renderReady(ADMIN);

    fireEvent.click(disableRow(/worker@farm.test/));
    const dialog = await screen.findByRole("dialog", { name: /Disable — worker@farm\.test/ });
    fireEvent.change(within(dialog).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Disable" }));
    });

    // Renders through the "disable-enable" scope of useDialogErrors (#491
    // merge, #492 round-4 local review) — same DialogError component every
    // other dialog on this screen uses.
    expect(within(dialog).getByText(/sole remaining owner/)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(mockEnableUser).not.toHaveBeenCalled();
  });

  // Local review of the #491 merge (round-4 of #492): both modes share ONE
  // error scope ("disable-enable") since it's one dialog with a swapped
  // title, not two. openStepUp only abandoned that scope on a DIFFERENT
  // user, so a same-user reopen that flips MODE without ever closing (the
  // row's button label follows u.disabledAt, which a background listUsers()
  // refresh — triggered here by an unrelated edit — can flip while this
  // dialog is still open) would otherwise carry the failed disable's error
  // text into the enable dialog: a message about the wrong operation.
  it("does not carry a failed disable's error into an enable dialog reopened for the same user", async () => {
    mockListUsers.mockResolvedValueOnce([WORKER_USER, ADMIN_USER]);
    await renderReady(ADMIN);

    fireEvent.click(disableRow(/worker@farm.test/));
    const dialog = await screen.findByRole("dialog", { name: /Disable — worker@farm\.test/ });
    fireEvent.change(within(dialog).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    mockStepUp.mockResolvedValue({ token: "grant-d3", expiresAt: "2026-01-01T00:05:00Z" });
    mockDisableUser.mockRejectedValue(
      new ApiError(422, "Users.LastOwner", "Cannot disable the sole remaining owner."));
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Disable" }));
    });
    expect(within(dialog).getByText(/sole remaining owner/)).toBeInTheDocument();

    // Simulate a concurrent external disable of the SAME user: the next
    // listUsers() refresh (triggered here by an unrelated, successful edit
    // on a different row) reflects it, flipping worker's row to Enable —
    // the disable dialog above stays open throughout; nothing closed it.
    mockListUsers.mockResolvedValueOnce([
      { ...WORKER_USER, disabledAt: "2026-08-09T12:00:00Z" }, ADMIN_USER,
    ]);
    mockUpdateUser.mockResolvedValue(undefined);
    fireEvent.click(within(screen.getByRole("row", { name: /boss@farm.test/, hidden: true }))
      .getByRole("button", { name: /edit/i, hidden: true }));
    const editDialog = await screen.findByRole("dialog", { name: /boss@farm\.test/ });
    await act(async () => {
      fireEvent.click(within(editDialog).getByRole("button", { name: "Save" }));
    });
    expect(await userActions(screen.getByRole("row", { name: /worker@farm.test/, hidden: true }))
      .findByRole("button", { name: /enable/i, hidden: true })).toBeInTheDocument();

    // The still-open dialog is still titled Disable, still showing the old
    // error — reopening it is a fresh user action, not automatic.
    expect(screen.getByRole("dialog", { name: /Disable — worker@farm\.test/, hidden: true })).toBeInTheDocument();

    fireEvent.click(userActions(screen.getByRole("row", { name: /worker@farm.test/, hidden: true }))
      .getByRole("button", { name: /enable/i, hidden: true }));
    const enableDialog = await screen.findByRole("dialog", { name: /Enable — worker@farm\.test/ });
    expect(within(enableDialog).queryByText(/sole remaining owner/)).not.toBeInTheDocument();
  });

  // NOT a regression test for the #356 reason/await reorder — see the report
  // to whoever asked for this file for the full reasoning. Short version: the
  // canonical shape for this kind of race elsewhere in the file ("discards a
  // stale refresh from a worker whose dialog was closed and reopened for
  // another", flock scoping above) doesn't reach here. The row's
  // disable/enable buttons are `disabled={busy}` for the WHOLE flight (stepUp
  // + disableUser + the listUsers refresh — confirmed directly: clicking a
  // different row's trigger while one is pending fires no handler, matching
  // Dialog.tsx's own comment that a busy save "leaves its row trigger
  // disabled for one more render"), so a second dialog for another worker
  // can never open while one is in flight, and reopening for a different
  // TARGET is the only way `disableReason` could plausibly carry someone
  // else's text — `onSubmitStepUp` closes over `disableReason` fresh on every
  // render, so a value read later in the SAME invocation is identical to one
  // read earlier regardless of any retyping into the still-open dialog in the
  // meantime (confirmed by reverting the fix's line order locally: the
  // suite's outcome for this exact test was unchanged — see report). This
  // test instead pins the resulting, still-true behavior: the reason actually
  // sent is the one present at submit time, not whatever the field holds by
  // the time the write resolves.
  it("sends the reason present at submit time, not a later edit made to the still-open dialog while the write is in flight", async () => {
    const gate = deferred<{ token: string; expiresAt: string }>();
    mockStepUp.mockReturnValue(gate.promise);
    mockDisableUser.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    fireEvent.click(disableRow(/worker@farm.test/));
    const dlg = await screen.findByRole("dialog", { name: /Disable — worker@farm\.test/ });
    fireEvent.change(within(dlg).getByLabelText(/Reason/), { target: { value: "first reason" } });
    fireEvent.change(within(dlg).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });

    // Submit — stepUp() hangs on the deferred, so the write is now in flight.
    await act(async () => {
      fireEvent.click(within(dlg).getByRole("button", { name: "Disable" }));
    });

    // While still pending, retype the SAME still-open dialog's reason field.
    // Pre-fix, reading `disableReason` after the step-up await would pick
    // this up and file it as worker@farm.test's disable reason.
    fireEvent.change(within(dlg).getByLabelText(/Reason/), { target: { value: "second reason" } });

    await act(async () => {
      gate.resolve({ token: "grant-d1", expiresAt: "2026-01-01T00:05:00Z" });
    });

    expect(mockDisableUser).toHaveBeenCalledWith(
      "u-w", { reason: "first reason" }, expect.any(String), "grant-d1");
  });

  // Every other mutation on this screen has a replay/rotate test; disable did
  // not. Mirrors "replays the SAME create key after a failure, and rotates it
  // after success" above.
  it("replays the SAME disable key after a failure, and rotates it after success", async () => {
    // Round-2 review (#492) caught the first version of this test: attempt 3
    // disabled a DIFFERENT user, so its key came from a DIFFERENT scope
    // (`disable:u-a` vs `disable:u-w`) and would differ from k2 whether or not
    // a real success ever rotates anything — deleting clearKey(scope) entirely
    // left it green. Disable can't be resubmitted on the SAME target once it
    // succeeds (the row flips to Enable), so proving rotation on the disable
    // scope specifically means going disable -> enable -> disable again on one
    // user, and controlling each refresh so the row actually flips back.
    const worker = WORKER_USER;
    const workerDisabled: User = { ...worker, disabledAt: "2026-08-05T00:00:00Z" };
    mockListUsers
      .mockResolvedValueOnce([worker, ADMIN_USER]) // initial load
      .mockResolvedValueOnce([workerDisabled, ADMIN_USER]) // after the successful disable
      .mockResolvedValueOnce([worker, ADMIN_USER]); // after the enable — Disable is back
    mockStepUp.mockResolvedValue({ token: "grant-d1", expiresAt: "2026-01-01T00:05:00Z" });
    mockDisableUser.mockRejectedValueOnce(new ApiError(500, "Server error", "boom"));
    mockDisableUser.mockResolvedValue(undefined);
    mockEnableUser.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    fireEvent.click(disableRow(/worker@farm.test/));
    const dlg = await screen.findByRole("dialog", { name: /Disable — worker@farm\.test/ });
    fireEvent.change(within(dlg).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    const submit = () => within(dlg).getByRole("button", { name: "Disable" });

    // Attempt 1 — fails, so the key is kept and the dialog stays open. The
    // step-up password is cleared unconditionally the instant it's captured
    // (#308 — read-then-clear-before-await), win or lose, so it must be
    // retyped for the retry below; that's independent of the idempotency key.
    await act(async () => { fireEvent.click(submit()); });
    expect(within(dlg).getByText(/Server error|boom/)).toBeInTheDocument();

    // Attempt 2 — same target/scope, refilled password → replay of the kept key.
    fireEvent.change(within(dlg).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => { fireEvent.click(submit()); });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText(/worker@farm\.test has been disabled/)).toBeInTheDocument();

    const k1 = mockDisableUser.mock.calls[0][2];
    const k2 = mockDisableUser.mock.calls[1][2];
    expect(k2).toBe(k1); // failure kept the key → exact replay

    // Re-enable the SAME user, so the row offers Disable again.
    fireEvent.click(enableRow(/worker@farm.test/));
    const enableDlg = await screen.findByRole("dialog", { name: /Enable — worker@farm\.test/ });
    fireEvent.change(within(enableDlg).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(enableDlg).getByRole("button", { name: "Enable" }));
    });
    expect(await screen.findByText(/worker@farm\.test has been re-enabled/)).toBeInTheDocument();

    // A THIRD disable, of the SAME user — the SAME "disable:u-w" scope k2 came
    // from. Only a real post-success rotation can make this key differ from k2.
    fireEvent.click(disableRow(/worker@farm.test/));
    const dlg3 = await screen.findByRole("dialog", { name: /Disable — worker@farm\.test/ });
    fireEvent.change(within(dlg3).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => { fireEvent.click(within(dlg3).getByRole("button", { name: "Disable" })); });

    const k3 = mockDisableUser.mock.calls[2][2];
    expect(k3).not.toBe(k2); // the prior success rotated it → this write is fresh
  });

  // The existing "reason left empty" test (above) never types anything into
  // the textarea, so `disableReason || null` (missing the `.trim()`) would
  // still pass it — this pins the trim explicitly.
  it("sends reason: null for a whitespace-only reason, not the raw whitespace string", async () => {
    mockStepUp.mockResolvedValue({ token: "grant-d1", expiresAt: "2026-01-01T00:05:00Z" });
    mockDisableUser.mockResolvedValue(undefined);
    await renderReady(ADMIN);

    fireEvent.click(disableRow(/worker@farm.test/));
    const dialog = await screen.findByRole("dialog", { name: /Disable — worker@farm\.test/ });
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: "   " } });
    fireEvent.change(within(dialog).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Disable" }));
    });

    expect(mockDisableUser).toHaveBeenCalledWith(
      "u-w", { reason: null }, expect.any(String), "grant-d1");
  });
});

describe("UsersPage dialog dismissal", () => {
  it("closes the create dialog on Cancel without writing", async () => {
    await renderReady(ADMIN);
    openCreate();
    fireEvent.change(within(dialog()).getByLabelText("Email *"), { target: { value: "nope@farm.test" } });

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockCreateUser).not.toHaveBeenCalled();
  });

  // #314 — the typed plaintext password used to survive every close path
  // except a successful submit, and reappear when the dialog was reopened.
  const passwordInput = () => within(dialog()).getByLabelText(/Password/);
  // Runtime-generated so no literal secret lands in source (GitGuardian).
  const typeCreatePassword = () => {
    fireEvent.change(within(dialog()).getByLabelText("Email *"), { target: { value: "leaky@farm.test" } });
    fireEvent.change(passwordInput(), { target: { value: freshPassword() } });
  };

  it("clears the typed password on Cancel, so reopening the dialog shows it empty (#314)", async () => {
    await renderReady(ADMIN);
    openCreate();
    typeCreatePassword();

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    openCreate();
    expect(passwordInput()).toHaveValue("");
  });

  // #314 review — password wasn't the only state that leaked across a close.
  // An abandoned "Admin" selection stayed selected on reopen, so an operator
  // who believed they were starting a fresh entry could grant admin by
  // accident. The whole form resets, not just the credential field.
  it("resets an abandoned Admin role selection, so reopening never pre-grants admin (#314)", async () => {
    await renderReady(ADMIN);
    openCreate();
    typeCreatePassword();
    fireEvent.change(within(dialog()).getByLabelText(/Role/), { target: { value: "Admin" } });

    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    openCreate();
    expect(within(dialog()).getByLabelText(/Role/)).toHaveValue("Worker");
    expect(within(dialog()).getByLabelText("Email *")).toHaveValue("");
  });

  it("clears the typed password on the close (X) button, so reopening the dialog shows it empty (#314)", async () => {
    await renderReady(ADMIN);
    openCreate();
    typeCreatePassword();

    fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));

    openCreate();
    expect(passwordInput()).toHaveValue("");
  });

  it("clears the typed password on Escape, so reopening the dialog shows it empty (#314)", async () => {
    await renderReady(ADMIN);
    openCreate();
    typeCreatePassword();

    // MUI's Modal answers Escape via its own onKeyDown, which only sees an
    // event that bubbles up through the dialog subtree — a keydown dispatched
    // straight at `document` (the old inert-based Dialog's own listener
    // target) never reaches it.
    fireEvent.keyDown(dialog(), { key: "Escape" });

    openCreate();
    expect(passwordInput()).toHaveValue("");
  });

  it("clears the typed password on a backdrop click, so reopening the dialog shows it empty (#314)", async () => {
    await renderReady(ADMIN);
    openCreate();
    typeCreatePassword();

    fireEvent.click(document.querySelector(".dialog-backdrop")!);

    openCreate();
    expect(passwordInput()).toHaveValue("");
  });

  it("clears the typed password once creation succeeds, before/as the dialog unmounts (#314)", async () => {
    mockCreateUser.mockResolvedValue({ id: "u-new" });
    await renderReady(ADMIN);
    openCreate();
    typeCreatePassword();
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });

    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" }));
    });

    openCreate();
    expect(passwordInput()).toHaveValue("");
  });

  it("clears the typed password if the Users route unmounts while the dialog is open, so a fresh mount never shows it (#314)", async () => {
    // Stands in for a route change: toggling this flag mounts/unmounts a
    // real UsersPage instance, the same lifecycle react-router drives when
    // navigating away from and back to /users.
    function ToggleHarness() {
      const [show, setShow] = useState(true);
      return (
        <>
          <button onClick={() => setShow((s) => !s)}>toggle users page</button>
          {show && <UsersPage />}
        </>
      );
    }
    renderWithProviders(<ToggleHarness />, { token: ADMIN });
    await screen.findByText("worker@farm.test");
    openCreate();
    typeCreatePassword();

    fireEvent.click(screen.getByRole("button", { name: "toggle users page", hidden: true })); // unmount
    fireEvent.click(screen.getByRole("button", { name: "toggle users page" })); // remount
    await screen.findByText("worker@farm.test");

    openCreate();
    expect(passwordInput()).toHaveValue("");
  });
});

// #236 — busy state swapped for the shared usePendingAction. Held flights
// (deferred promises, client.test.ts idiom) pin that exactly the clicked
// trigger spins while every sibling verb merely disables.
describe("UsersPage pending states (#236)", () => {
  function deferred<T>() {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  it("spins the create submit while its flight is open, then closes clean", async () => {
    const gate = deferred<{ id: string }>();
    mockCreateUser.mockReturnValue(gate.promise);
    await renderReady(ADMIN);
    openCreate();
    fireEvent.change(within(dialog()).getByLabelText("Email *"), { target: { value: "held@farm.test" } });
    fireEvent.change(within(dialog()).getByLabelText(/Password/), { target: { value: freshPassword() } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" }));
    });

    const submit = within(dialog()).getByRole("button", { name: "Create user" });
    expect(submit).toHaveAttribute("aria-busy", "true");
    expect(submit).toBeDisabled();

    await act(async () => { gate.resolve({ id: "u-new" }); });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    expect(await screen.findByText(/account created for held@farm\.test/)).toBeInTheDocument();
  });

  it("spins only the removed assignment's own verb; the sibling rows and Assign merely disable", async () => {
    const ASSIGN_2: FlockAssignment = { id: "as2", flockId: "fl2", flockName: "Coop B" };
    mockListAssignments.mockResolvedValue([ASSIGN_1, ASSIGN_2]);
    const gate = deferred<void>();
    mockUnassignFlock.mockReturnValue(gate.promise);
    await renderReady(ADMIN);

    const workerRow = screen.getByRole("row", { name: /worker@farm.test/ });
    await act(async () => {
      fireEvent.click(userActions(workerRow).getByRole("button", { name: "flocks" }));
    });
    const items = await screen.findAllByRole("listitem");
    // #646 — the dialog no longer preselects a flock (a role grant must not
    // carry one the admin never chose), so this test picks the flock it used
    // to inherit. What it asserts is unchanged.
    await pickFlock("Coop A");
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(within(items[0]).getByRole("button", { name: "remove" }));
    });

    const rows = screen.getAllByRole("listitem");
    const removeA = within(rows[0]).getByRole("button", { name: "remove" });
    expect(removeA).toHaveAttribute("aria-busy", "true");
    expect(removeA).toBeDisabled();
    const removeB = within(rows[1]).getByRole("button", { name: "remove" });
    expect(removeB).toBeDisabled();
    expect(removeB).not.toHaveAttribute("aria-busy");
    const assignButton = screen.getByRole("button", { name: "Assign flock" });
    expect(assignButton).toBeDisabled();
    expect(assignButton).not.toHaveAttribute("aria-busy");
    // The flock picker embeds the selection in the assign scope: changing it
    // mid-flight would re-point isPending at a scope nobody runs and drop
    // the spinner while the request is open — so it locks with the flight.
    expect(assignTrigger()).toBeDisabled();

    await act(async () => { gate.resolve(); });
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    // #606 — the flight clearing is not enough on its own: Assign stays
    // disabled until a fresh password is re-entered (spent by the remove
    // above), same "require re-entry for the next action" contract as every
    // other step-up site.
    expect(screen.getByRole("button", { name: "Assign flock" })).toBeDisabled();
    fillFlockPassword();
    expect(screen.getByRole("button", { name: "Assign flock" })).toBeEnabled();
    expect(assignTrigger()).toBeEnabled();
  });
});

// #479 — one slot per PLACE a message can appear. This screen has five dialogs
// and, before the split, one string behind all of them: every open dialog
// rendered `{error && …}` unconditionally, so whichever failure happened last
// appeared inside every form on screen at once.
describe("UsersPage error placement (#479)", () => {
  const rowFor = (email: string) => screen.getByRole("row", { name: new RegExp(email), hidden: true });
  const openRowDialog = (email: string, action: string) =>
    fireEvent.click(userActions(rowFor(email)).getByRole("button", { name: action, hidden: true }));

  it("shows a failed create inside the create dialog only", async () => {
    mockCreateUser.mockRejectedValue(new ApiError(409, "Conflict", "That email is already registered."));
    await renderReady(ADMIN);
    openCreate();
    fireEvent.change(within(dialog()).getByLabelText(/Email/), { target: { value: "dup@farm.test" } });
    fireEvent.change(within(dialog()).getByLabelText(/^Password/), { target: { value: `Pw${Date.now()}!a` } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });

    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" }));
    });

    expect(within(dialog()).getByText("That email is already registered.")).toBeInTheDocument();
    expect(screen.getAllByText("That email is already registered.")).toHaveLength(1);
  });

  it("shows a failed rename inside the edit dialog only", async () => {
    mockUpdateUser.mockRejectedValue(new ApiError(422, "Validation failed", "That name is too long."));
    await renderReady(ADMIN);
    openRowDialog("worker@farm.test", "edit");

    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });

    expect(within(dialog()).getByText("That name is too long.")).toBeInTheDocument();
    expect(screen.getAllByText("That name is too long.")).toHaveLength(1);
  });

  it("shows a failed password reset inside the password dialog only", async () => {
    mockSetUserPassword.mockRejectedValue(new ApiError(422, "Validation failed", "That password is too weak."));
    await renderReady(ADMIN);
    openRowDialog("worker@farm.test", "password");
    const pw = `Pw${Date.now()}!a`;
    const fields = within(dialog()).getAllByLabelText(/password/i);
    fireEvent.change(fields[0], { target: { value: pw } });
    fireEvent.change(fields[1], { target: { value: pw } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });

    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Set password" }));
    });

    expect(within(dialog()).getByText("That password is too weak.")).toBeInTheDocument();
    expect(screen.getAllByText("That password is too weak.")).toHaveLength(1);
  });

  it("shows a mismatched password inside the password dialog, not on the page behind", async () => {
    // Client-side validation, reachable on every mistyped confirmation — not a
    // race. It is the dialog's own complaint about the dialog's own fields.
    await renderReady(ADMIN);
    openRowDialog("worker@farm.test", "password");
    const fields = within(dialog()).getAllByLabelText(/password/i);
    fireEvent.change(fields[0], { target: { value: `Pw${Date.now()}!a` } });
    fireEvent.change(fields[1], { target: { value: `Different${Date.now()}!b` } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });

    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Set password" }));
    });

    const mismatch = i18n.t("users:passwordMismatchMessage");
    expect(within(dialog()).getByText(mismatch)).toBeInTheDocument();
    expect(screen.getAllByText(mismatch)).toHaveLength(1);
    expect(mockSetUserPassword).not.toHaveBeenCalled();
  });

  it("shows a failed role change inside the role dialog only", async () => {
    mockChangeUserRole.mockRejectedValue(new ApiError(409, "Conflict", "That user is the last Owner."));
    await renderReady(ADMIN);
    openRowDialog("worker@farm.test", "role");
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });

    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Change role" }));
    });

    expect(within(dialog()).getByText("That user is the last Owner.")).toBeInTheDocument();
    expect(screen.getAllByText("That user is the last Owner.")).toHaveLength(1);
  });

  it("shows a failed flock assignment inside the flock dialog only", async () => {
    mockAssignFlock.mockRejectedValue(new ApiError(409, "Conflict", "That flock is already assigned."));
    await renderReady(ADMIN);
    await act(async () => {
      openRowDialog("worker@farm.test", "flocks");
    });
    // #646 — the dialog no longer preselects a flock (a role grant must not
    // carry one the admin never chose), so this test picks the flock it used
    // to inherit. What it asserts is unchanged.
    await pickFlock("Coop A");
    fillFlockPassword();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assign flock" }));
    });

    expect(within(dialog()).getByText("That flock is already assigned.")).toBeInTheDocument();
    expect(screen.getAllByText("That flock is already assigned.")).toHaveLength(1);
  });

  // Displacement: each of these scopes is fixed across users, and a second
  // user's dialog can begin without the first being dismissed — the row
  // buttons behind the backdrop stay reachable to a screen reader's virtual
  // cursor (#480). Without an abandon on the user switch, user A's verdict
  // renders inside a dialog titled with user B's email (pi review of #491).
  it("does not carry one user's failed rename into another user's edit dialog", async () => {
    mockUpdateUser.mockRejectedValue(new ApiError(422, "Validation failed", "That name is too long."));
    await renderReady(ADMIN);
    openRowDialog("worker@farm.test", "edit");
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });
    expect(within(dialog()).getByText("That name is too long.")).toBeInTheDocument();

    openRowDialog("boss@farm.test", "edit");
    // The dialog really swapped users — its title names the new email.
    expect(dialog()).toHaveAccessibleName(/boss@farm\.test/);
    expect(screen.queryByText("That name is too long.")).not.toBeInTheDocument();
  });

  it("does not carry one user's failed password reset into another user's dialog", async () => {
    mockSetUserPassword.mockRejectedValue(new ApiError(422, "Validation failed", "That password is too weak."));
    await renderReady(ADMIN);
    openRowDialog("worker@farm.test", "password");
    const pw = `Pw${Date.now()}!a`;
    const fields = within(dialog()).getAllByLabelText(/password/i);
    fireEvent.change(fields[0], { target: { value: pw } });
    fireEvent.change(fields[1], { target: { value: pw } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Set password" }));
    });
    expect(within(dialog()).getByText("That password is too weak.")).toBeInTheDocument();

    openRowDialog("boss@farm.test", "password");
    expect(dialog()).toHaveAccessibleName(/boss@farm\.test/);
    expect(screen.queryByText("That password is too weak.")).not.toBeInTheDocument();
  });

  it("does not carry one user's failed role change into another user's dialog", async () => {
    mockChangeUserRole.mockRejectedValue(new ApiError(409, "Conflict", "That user is the last Owner."));
    await renderReady(ADMIN);
    openRowDialog("worker@farm.test", "role");
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Change role" }));
    });
    expect(within(dialog()).getByText("That user is the last Owner.")).toBeInTheDocument();

    openRowDialog("boss@farm.test", "role");
    expect(dialog()).toHaveAccessibleName(/boss@farm\.test/);
    expect(screen.queryByText("That user is the last Owner.")).not.toBeInTheDocument();
  });

  it("does not carry one worker's failed assignment into another worker's flock dialog", async () => {
    const WORKER_2: User = { id: "u-w2", email: "second@farm.test", displayName: null, role: "Worker", disabledAt: null, twoFactorEnabled: false, passkeyCount: 0 };
    mockListUsers.mockResolvedValue([WORKER_USER, WORKER_2, ADMIN_USER]);
    mockAssignFlock.mockRejectedValue(new ApiError(409, "Conflict", "That flock is already assigned."));
    await renderReady(ADMIN);
    await act(async () => {
      openRowDialog("worker@farm.test", "flocks");
    });
    // #646 — the dialog no longer preselects a flock (a role grant must not
    // carry one the admin never chose), so this test picks the flock it used
    // to inherit. What it asserts is unchanged.
    await pickFlock("Coop A");
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assign flock" }));
    });
    expect(within(dialog()).getByText("That flock is already assigned.")).toBeInTheDocument();

    await act(async () => {
      openRowDialog("second@farm.test", "flocks");
    });
    expect(dialog()).toHaveAccessibleName(/second@farm\.test/);
    expect(screen.queryByText("That flock is already assigned.")).not.toBeInTheDocument();
  });

  // The load runs BEFORE the dialog rebinds — a failed load never opens the
  // second worker's dialog (see the comment on `openAssignments`), so it
  // must not abandon the first worker's still-open one. Abandoning up front
  // would erase worker A's visible message while A's dialog stays open and
  // unchanged (adversarial review of #491).
  it("keeps worker A's dialog and its message when worker B's load fails", async () => {
    const WORKER_2: User = { id: "u-w2", email: "second@farm.test", displayName: null, role: "Worker", disabledAt: null, twoFactorEnabled: false, passkeyCount: 0 };
    mockListUsers.mockResolvedValue([WORKER_USER, WORKER_2, ADMIN_USER]);
    mockAssignFlock.mockRejectedValue(new ApiError(409, "Conflict", "That flock is already assigned."));
    await renderReady(ADMIN);
    await act(async () => {
      openRowDialog("worker@farm.test", "flocks");
    });
    // #646 — the dialog no longer preselects a flock (a role grant must not
    // carry one the admin never chose), so this test picks the flock it used
    // to inherit. What it asserts is unchanged.
    await pickFlock("Coop A");
    fillFlockPassword();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assign flock" }));
    });
    expect(within(dialog()).getByText("That flock is already assigned.")).toBeInTheDocument();

    mockListAssignments.mockRejectedValueOnce(new ApiError(500, "Server error", "Could not load flock access."));
    await act(async () => {
      openRowDialog("second@farm.test", "flocks");
    });

    // Still worker A's dialog — B's never opened.
    expect(dialog()).toHaveAccessibleName(/worker@farm\.test/);
    expect(within(dialog()).getByText("That flock is already assigned.")).toBeInTheDocument();
  });

  it("keeps one dialog's failure out of another dialog opened beside it", async () => {
    // Nothing on this screen enforces one-open-dialog: `editUser` and `pwUser`
    // are independent state and both row buttons stay live. With one shared
    // slot the rename's failure rendered inside the password form too — the
    // #480 finding, on the screen that has five of them.
    mockUpdateUser.mockRejectedValue(new ApiError(422, "Validation failed", "That name is too long."));
    await renderReady(ADMIN);
    openRowDialog("worker@farm.test", "edit");
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    });

    openRowDialog("worker@farm.test", "password");

    const dialogs = screen.getAllByRole("dialog", { hidden: true });
    const password = dialogs.find((d) => within(d).queryByRole("button", { name: "Set password" }))!;
    expect(within(password).queryByText("That name is too long.")).not.toBeInTheDocument();
    expect(screen.getAllByText("That name is too long.")).toHaveLength(1);
  });

  it("keeps a page failure while a dialog opens and its own write fails", async () => {
    // The flock-assignment READ fails before its dialog can open, so its
    // message is the screen's. Opening an unrelated form must not swallow it,
    // and that form's own failure must not replace it.
    mockListAssignments.mockRejectedValue(new ApiError(500, "Server error", "Could not load flock access."));
    mockCreateUser.mockRejectedValue(new ApiError(409, "Conflict", "That email is already registered."));
    await renderReady(ADMIN);
    await act(async () => {
      openRowDialog("worker@farm.test", "flocks");
    });
    expect(screen.getByText("Could not load flock access.")).toBeInTheDocument();

    openCreate();
    expect(screen.getByText("Could not load flock access.")).toBeInTheDocument();

    fireEvent.change(within(dialog()).getByLabelText(/Email/), { target: { value: "dup@farm.test" } });
    fireEvent.change(within(dialog()).getByLabelText(/^Password/), { target: { value: `Pw${Date.now()}!a` } });
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), {
      target: { value: OWNER_STEP_UP_PASSWORD },
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" }));
    });

    expect(within(dialog()).getByText("That email is already registered.")).toBeInTheDocument();
    expect(screen.getByText("Could not load flock access.")).toBeInTheDocument();
  });
});
