import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { UsersPage } from "./UsersPage";
import { renderWithProviders } from "../test/renderWithProviders";
import { NO_RECORD_HISTORY } from "../test/fixtures";
import { ApiError, stepUp } from "../api/client";
import {
  assignFlock, changeUserEmail, changeUserRole, createUser, disableUser, enableUser,
  listFlockAssignments, listFlocks, listPasskeys, listUsers, removeUserPasskeys,
  resetUserTwoFactor, setUserPassword, unassignFlock,
} from "../api/cluckwork";
import type { User } from "../api/cluckwork";
import { assertStepUpPasskey } from "../auth/passkey";
import i18n from "../i18n";
import { freshCode } from "../test/codes";
import { passkeyAnswer, stubPublicKeyCredential } from "../test/passkeys";
import { productionStepUpActions } from "../test/stepUpCallers";

vi.mock("../api/client", async (importOriginal) => ({
  ...await importOriginal<typeof import("../api/client")>(),
  stepUp: vi.fn(),
}));
vi.mock("../auth/passkey", async (importOriginal) => ({
  ...await importOriginal<typeof import("../auth/passkey")>(),
  assertStepUpPasskey: vi.fn(),
}));
vi.mock("../api/cluckwork", () => ({
  listUsers: vi.fn(),
  listFlocks: vi.fn(),
  listFlockAssignments: vi.fn(),
  listPasskeys: vi.fn(),
  createUser: vi.fn(),
  updateUser: vi.fn(),
  setUserPassword: vi.fn(),
  changeUserRole: vi.fn(),
  changeUserEmail: vi.fn(),
  disableUser: vi.fn(),
  enableUser: vi.fn(),
  assignFlock: vi.fn(),
  unassignFlock: vi.fn(),
  resetUserTwoFactor: vi.fn(),
  removeUserPasskeys: vi.fn(),
}));

const WORKER: User = {
  id: "u-w", email: "worker@farm.test", displayName: "Worker", role: "Worker",
  disabledAt: null, twoFactorEnabled: true, passkeyCount: 2,
};
const DISABLED: User = {
  id: "u-d", email: "disabled@farm.test", displayName: "Disabled", role: "Worker",
  disabledAt: "2026-10-01T00:00:00Z", twoFactorEnabled: false, passkeyCount: 0,
};
const FLOCK = {
  ...NO_RECORD_HISTORY,
  id: "fl-1", farmId: "farm-1", houseId: "h-1", name: "Coop B", breed: "Lohmann",
  placementDate: "2026-01-01", initialCount: 100, currentBirds: 100, status: "Active", version: 0,
};
const mockStepUp = vi.mocked(stepUp);
const mockAssertPasskey = vi.mocked(assertStepUpPasskey);
const mockListPasskeys = vi.mocked(listPasskeys);

beforeEach(() => {
  vi.resetAllMocks();
  stubPublicKeyCredential(true);
  vi.mocked(listUsers).mockResolvedValue([WORKER, DISABLED]);
  vi.mocked(listFlocks).mockResolvedValue([FLOCK]);
  vi.mocked(listFlockAssignments).mockResolvedValue([
    { id: "as-1", flockId: "fl-0", flockName: "Coop A" },
  ]);
  mockListPasskeys.mockResolvedValue({ enabled: true, passkeys: [] });
  mockStepUp.mockImplementation(async () => ({ token: crypto.randomUUID(), expiresAt: "2099-01-01T00:00:00Z" }));
  mockAssertPasskey.mockImplementation(async () => passkeyAnswer());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderUsers(claims: Record<string, unknown> = { passkey: "true" }) {
  const view = renderWithProviders(<UsersPage />, {
    token: { sub: "u1", role: "Admin", credential_epoch: "1", ...claims },
    me: { id: "u1", email: "owner@farm.test", name: null, role: "Admin", language: null, preferredStepperUnit: null },
  });
  await screen.findByText("worker@farm.test");
  return view;
}

function openInspectorAction(email: RegExp, action: RegExp) {
  fireEvent.click(screen.getByRole("row", { name: email, hidden: true }));
  const inspector = screen.getByRole("region", { name: /user details/i, hidden: true });
  fireEvent.click(within(inspector).getByRole("button", { name: action, hidden: true }));
}

const dialog = () => screen.getByRole("dialog");

describe("UsersPage passkey step-up (#1443)", () => {
  it("does not call listPasskeys when the Owner has no passkey claim", async () => {
    await renderUsers({});
    expect(mockListPasskeys).not.toHaveBeenCalled();
  });

  it("calls listPasskeys at most once across opening multiple dialogs", async () => {
    await renderUsers({ passkey: "true" });
    expect(mockListPasskeys).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "New user" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    openInspectorAction(/worker@farm.test/, /^password$/i);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    openInspectorAction(/worker@farm.test/, /^role$/i);

    expect(mockListPasskeys).toHaveBeenCalledTimes(1);
  });

  const cases: {
    site: string;
    name: string;
    open: () => Promise<void> | void;
    fill?: () => void;
    submit: string;
    verifyWrite: () => void;
  }[] = [
    {
      site: "routes/users/useCreateUser.ts:useCreateUser.onCreate",
      name: "Create user",
      open: () => { fireEvent.click(screen.getByRole("button", { name: "New user" })); },
      fill: () => {
        fireEvent.change(within(dialog()).getByLabelText(/^Email/), { target: { value: "new@farm.test" } });
        fireEvent.change(within(dialog()).getByLabelText(/^Password/), { target: { value: crypto.randomUUID() } });
      },
      submit: "Create user",
      verifyWrite: () => expect(createUser).toHaveBeenCalledTimes(1),
    },
    {
      site: "routes/users/useSetPassword.ts:useSetPassword.onSetPassword",
      name: "Set password",
      open: () => openInspectorAction(/worker@farm.test/, /^password$/i),
      fill: () => {
        const pw = crypto.randomUUID();
        fireEvent.change(within(dialog()).getByLabelText(/^New password/), { target: { value: pw } });
        fireEvent.change(within(dialog()).getByLabelText(/^Confirm new password/), { target: { value: pw } });
      },
      submit: "Set password",
      verifyWrite: () => expect(setUserPassword).toHaveBeenCalledTimes(1),
    },
    {
      site: "routes/users/useChangeRole.ts:useChangeRole.onChangeRole",
      name: "Change role",
      open: () => openInspectorAction(/worker@farm.test/, /^role$/i),
      submit: "Change role",
      verifyWrite: () => expect(changeUserRole).toHaveBeenCalledTimes(1),
    },
    {
      site: "routes/users/useChangeEmail.ts:useChangeEmail.onChangeEmail",
      name: "Change email",
      open: () => openInspectorAction(/worker@farm.test/, /change email/i),
      fill: () => {
        fireEvent.change(within(dialog()).getByLabelText(/Login email/), { target: { value: "moved@farm.test" } });
      },
      submit: "Change email",
      verifyWrite: () => expect(changeUserEmail).toHaveBeenCalledTimes(1),
    },
    {
      site: "routes/users/useDisableEnable.ts:useDisableEnable.onSubmitStepUp",
      name: "Disable user",
      open: () => openInspectorAction(/worker@farm.test/, /^disable$/i),
      submit: "Disable",
      verifyWrite: () => expect(disableUser).toHaveBeenCalledTimes(1),
    },
    {
      site: "routes/users/useDisableEnable.ts:useDisableEnable.onSubmitStepUp",
      name: "Enable user",
      open: () => openInspectorAction(/disabled@farm.test/, /^enable$/i),
      submit: "Enable",
      verifyWrite: () => expect(enableUser).toHaveBeenCalledTimes(1),
    },
    {
      site: "routes/users/useFactorReset.ts:useFactorReset.onReset",
      name: "Reset two-factor",
      open: () => openInspectorAction(/worker@farm.test/, /reset two-factor/i),
      submit: "Reset two-factor",
      verifyWrite: () => expect(resetUserTwoFactor).toHaveBeenCalledTimes(1),
    },
    {
      site: "routes/users/useFactorReset.ts:useFactorReset.onReset",
      name: "Remove passkeys",
      open: () => openInspectorAction(/worker@farm.test/, /remove passkeys/i),
      submit: "Remove passkeys",
      verifyWrite: () => expect(removeUserPasskeys).toHaveBeenCalledTimes(1),
    },
  ];

  // Tied to the same AST walk as UsersPage.test.tsx so every new step-up
  // action needs both a password+code case and a passkey case.
  // Cold AST walk over 278 production files measured 1,248 ms under idle V8 coverage (3,197 ms under full-suite load); 20s gives headroom on slower CI runners.
  it("covers every Users step-up action found by the AST walk", () => {
    const expected = [
      ...new Set(cases.map((c) => c.site)),
      "routes/users/useFlockAccess.ts:useFlockAccess.onAssign",
      "routes/users/useFlockAccess.ts:useFlockAccess.onUnassign",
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

  it.each(cases)("%s confirms in one step with a passkey and keeps its normal submit label", async ({ open, fill, submit, verifyWrite }) => {
    await renderUsers({ passkey: "true" });
    await open();
    fill?.();

    const dlg = dialog();
    expect(within(dlg).getByText(i18n.t("auth:passkeyStepUpIntro"))).toBeInTheDocument();
    const btn = within(dlg).getByRole("button", { name: submit });
    expect(btn).toBeEnabled();

    await act(async () => { fireEvent.click(btn); });

    expect(mockAssertPasskey).toHaveBeenCalledTimes(1);
    expect(mockStepUp).toHaveBeenCalledWith({ passkey: expect.objectContaining({ ceremony: expect.any(String) }) });
    verifyWrite();
  });

  it("Flock access assigns and removes with a passkey without requiring password fields", async () => {
    await renderUsers({ passkey: "true" });
    openInspectorAction(/worker@farm.test/, /flocks/i);
    await screen.findByText("Coop A");

    expect(within(dialog()).getByText(i18n.t("auth:passkeyStepUpIntro"))).toBeInTheDocument();
    const removeBtn = within(dialog()).getByRole("button", { name: "remove" });
    expect(removeBtn).toBeEnabled();

    await act(async () => { fireEvent.click(removeBtn); });
    expect(unassignFlock).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog()).getByLabelText("Flock"));
    fireEvent.click(await screen.findByRole("option", { name: /Coop B/ }));
    const assignBtn = within(dialog()).getByRole("button", { name: "Assign flock" });
    expect(assignBtn).toBeEnabled();

    await act(async () => { fireEvent.click(assignBtn); });
    expect(assignFlock).toHaveBeenCalledTimes(1);
    expect(mockStepUp).toHaveBeenCalledTimes(2);
  });

  it("places Confirm it's you before remove and Assign flock in Flock access for both passkey and password Owners", async () => {
    for (const claims of [{ passkey: "true" }, {}]) {
      const view = await renderUsers(claims);
      openInspectorAction(/worker@farm.test/, /flocks/i);
      const dlg = await screen.findByRole("dialog");
      await within(dlg).findByText("Coop A");

      const heading = within(dlg).getByRole("heading", { name: i18n.t("users:confirmItsYouHeading") });
      const removeBtn = within(dlg).getByRole("button", { name: "remove" });
      const assignBtn = within(dlg).getByRole("button", { name: "Assign flock" });

      expect(heading.compareDocumentPosition(removeBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(heading.compareDocumentPosition(assignBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      view.unmount();
    }
  });

  it("passkey + app Owner can switch to password and authenticator code, and reopen resets to passkey", async () => {
    await renderUsers({ passkey: "true", two_factor: "true" });
    openInspectorAction(/worker@farm.test/, /^role$/i);

    fireEvent.click(within(dialog()).getByRole("button", { name: i18n.t("auth:passkeyStepUpUsePasswordCode") }));
    const pw = crypto.randomUUID();
    const code = freshCode();
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: pw } });
    fireEvent.change(within(dialog()).getByLabelText(/Authenticator or recovery code/), { target: { value: code } });

    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Change role" })); });
    expect(mockStepUp).toHaveBeenCalledWith({ password: pw, code });
    expect(mockAssertPasskey).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    openInspectorAction(/worker@farm.test/, /^role$/i);
    expect(within(dialog()).getByText(i18n.t("auth:passkeyStepUpIntro"))).toBeInTheDocument();
  });

  it("passkey-only Owner sees warning and disabled submit when passkeys are off", async () => {
    mockListPasskeys.mockResolvedValue({ enabled: false, passkeys: [] });
    await renderUsers({ passkey: "true" });
    openInspectorAction(/worker@farm.test/, /^role$/i);

    const note = within(dialog()).getByRole("note");
    expect(note).toHaveTextContent(i18n.t("auth:passkeyStepUpOff"));
    const submit = within(dialog()).getByRole("button", { name: "Change role" });
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute("aria-describedby", note.id);
  });

  it("passkey + app Owner sees only password and code with no passkey wording when passkeys are off", async () => {
    mockListPasskeys.mockResolvedValue({ enabled: false, passkeys: [] });
    await renderUsers({ passkey: "true", two_factor: "true" });
    openInspectorAction(/worker@farm.test/, /^role$/i);

    expect(within(dialog()).getByLabelText(/Your current password/)).toBeInTheDocument();
    expect(within(dialog()).getByLabelText(/Authenticator or recovery code/)).toBeInTheDocument();
    expect(within(dialog()).queryByText(/passkey/i)).not.toBeInTheDocument();
  });

  it("surfaces passkey cancellation and Auth.PasskeyRefused in the dialog without running the write", async () => {
    await renderUsers({ passkey: "true" });
    openInspectorAction(/worker@farm.test/, /^role$/i);

    mockAssertPasskey.mockResolvedValueOnce(null);
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Change role" })); });
    expect(within(dialog()).getByRole("alert")).toHaveTextContent(i18n.t("auth:passkeyStepUpCancelled"));
    expect(changeUserRole).not.toHaveBeenCalled();

    mockStepUp.mockRejectedValueOnce(new ApiError(400, "Auth.PasskeyRefused", "Refused."));
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Change role" })); });
    expect(within(dialog()).getByRole("alert")).toHaveTextContent(i18n.t("errors:Auth.PasskeyRefused"));
    expect(changeUserRole).not.toHaveBeenCalled();
  });

  // Mounts 8 fresh UsersPage dialogs in one loop (measured 3,250–3,710 ms under full-suite V8 coverage); 20s gives headroom on slower CI runners.
  it("sends no write when prove() returns null on live 404 Passkeys.Off across every Users caller", async () => {
    const first = await renderUsers({ passkey: "true" });

    // Create user
    mockAssertPasskey.mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));
    fireEvent.click(screen.getByRole("button", { name: "New user" }));
    fireEvent.change(within(dialog()).getByLabelText("Email *"), { target: { value: "n@farm.test" } });
    fireEvent.change(within(dialog()).getAllByLabelText(/Password/)[0]!, { target: { value: crypto.randomUUID() } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Create user" })); });
    expect(createUser).not.toHaveBeenCalled();
    expect(within(dialog()).getByRole("button", { name: "Create user" })).toBeDisabled();
    first.unmount();

    // Fresh page mount for Change role, Set password, Change email, Disable, Factor reset, Flock access
    for (const check of [
      { open: () => openInspectorAction(/worker@farm.test/, /^role$/i), submit: "Change role", fn: changeUserRole },
      { open: () => {
        openInspectorAction(/worker@farm.test/, /^password$/i);
        const pw = crypto.randomUUID();
        fireEvent.change(within(dialog()).getByLabelText(/New password/), { target: { value: pw } });
        fireEvent.change(within(dialog()).getByLabelText(/Confirm new password/), { target: { value: pw } });
      }, submit: "Set password", fn: setUserPassword },
      { open: () => {
        openInspectorAction(/worker@farm.test/, /change email/i);
        fireEvent.change(within(dialog()).getByLabelText("Login email"), { target: { value: "m@farm.test" } });
      }, submit: "Change email", fn: changeUserEmail },
      { open: () => openInspectorAction(/worker@farm.test/, /^disable$/i), submit: "Disable", fn: disableUser },
      { open: () => openInspectorAction(/worker@farm.test/, /reset two-factor/i), submit: "Reset two-factor", fn: resetUserTwoFactor },
      { open: async () => {
        openInspectorAction(/worker@farm.test/, /^flocks$/i);
        const dlg = await screen.findByRole("dialog");
        await within(dlg).findByRole("listitem");
      }, submit: "remove", fn: unassignFlock },
      { open: async () => {
        openInspectorAction(/worker@farm.test/, /^flocks$/i);
        const dlg = await screen.findByRole("dialog");
        await within(dlg).findByRole("listitem");
        fireEvent.click(within(dlg).getByLabelText("Flock"));
        fireEvent.click(await screen.findByRole("option", { name: /Coop B/ }));
      }, submit: "Assign flock", fn: assignFlock },
    ]) {
      const view = await renderUsers({ passkey: "true" });
      mockAssertPasskey.mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));
      await check.open();
      await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: check.submit })); });
      expect(check.fn).not.toHaveBeenCalled();
      view.unmount();
    }
  }, 20_000);

  const dialogChecks = [
    ...cases.filter((c) => c.name !== "Enable user" && c.name !== "Remove passkeys"),
    {
      site: "useFlockAccess.onUnassign",
      name: "Flock access",
      open: async () => {
        openInspectorAction(/worker@farm.test/, /^flocks$/i);
        await within(await screen.findByRole("dialog")).findByRole("listitem");
      },
      submit: "remove",
      verifyWrite: () => {},
    },
  ];

  it.each(dialogChecks)("$name disables the method-switch button while a submit is running", async ({ open, fill, submit }) => {
    await renderUsers({ passkey: "true", two_factor: "true" });
    mockAssertPasskey.mockImplementationOnce(() => new Promise(() => {}));

    await open();
    fill?.();
    const dlg = dialog();
    fireEvent.click(within(dlg).getByRole("button", { name: submit }));
    await waitFor(() => expect(mockAssertPasskey).toHaveBeenCalledTimes(1));

    expect(within(dlg).getByRole("button", { name: i18n.t("auth:passkeyStepUpUsePasswordCode") })).toBeDisabled();
  });

  it.each(dialogChecks)("$name clears the previous method's error when switching proof method", async ({ open, fill, submit }) => {
    await renderUsers({ passkey: "true", two_factor: "true" });
    mockAssertPasskey.mockResolvedValueOnce(null);

    await open();
    fill?.();
    const dlg = dialog();
    await act(async () => { fireEvent.click(within(dlg).getByRole("button", { name: submit })); });

    expect(within(dlg).getByText(i18n.t("auth:passkeyStepUpCancelled"))).toBeInTheDocument();
    fireEvent.click(within(dlg).getByRole("button", { name: i18n.t("auth:passkeyStepUpUsePasswordCode") }));
    expect(within(dlg).queryByText(i18n.t("auth:passkeyStepUpCancelled"))).not.toBeInTheDocument();
  });

  it("latches passkeys off across sibling Users dialogs without remounting after a live 404 Passkeys.Off", async () => {
    await renderUsers({ passkey: "true" });
    mockAssertPasskey.mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));

    openInspectorAction(/worker@farm.test/, /^role$/i);
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Change role" })); });
    expect(within(dialog()).getByRole("button", { name: "Change role" })).toBeDisabled();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // Opening a different dialog on the same mounted page already shows the off warning with submit disabled.
    openInspectorAction(/worker@farm.test/, /^password$/i);
    expect(within(dialog()).getByRole("note")).toHaveTextContent(i18n.t("auth:passkeyStepUpOff"));
    expect(within(dialog()).getByRole("button", { name: "Set password" })).toBeDisabled();
  });
});
