import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, changePassword } from "../../api/client";
import { assertStepUpPasskey } from "../../auth/passkey";
import i18n from "../../i18n";
import { freshCode } from "../../test/codes";
import { passkeyAnswer, resetAuthStub, stubPublicKeyCredential } from "../../test/passkeys";
import { freshPassword } from "../../test/passwords";
import { ChangePasswordSection } from "./ChangePasswordSection";

const auth = vi.hoisted(() => ({
  isAuthenticated: true,
  twoFactor: false,
  hasPasskey: false,
  credentialKey: "u1:1" as string | null,
}));
vi.mock("../../auth/useAuth", () => ({ useAuth: () => auth }));
vi.mock("../../api/client", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../api/client")>(),
  changePassword: vi.fn(),
}));
vi.mock("../../auth/passkey", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../auth/passkey")>(),
  assertStepUpPasskey: vi.fn(),
}));

const mockChangePassword = vi.mocked(changePassword);
const mockAssertPasskey = vi.mocked(assertStepUpPasskey);

function fillPasswords(current = freshPassword(), next = freshPassword(), confirm = next) {
  fireEvent.change(screen.getByLabelText(/Current password/), { target: { value: current } });
  fireEvent.change(screen.getByLabelText(/New password/), { target: { value: next } });
  fireEvent.change(screen.getByLabelText(/Confirm new password/), { target: { value: confirm } });
  return { current, next };
}

function submitButton() {
  return screen.getAllByRole("button", { name: "Change password" })
    .find((b) => !b.hasAttribute("aria-expanded"))!;
}

beforeEach(() => {
  vi.resetAllMocks();
  resetAuthStub(auth);
  stubPublicKeyCredential(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ChangePasswordSection (#1443)", () => {
  it("passkey-only user keeps 3 password fields, sees passkey line, checks client validation before prompting, then sends passkey", async () => {
    auth.hasPasskey = true;
    const answer = passkeyAnswer();
    mockAssertPasskey.mockResolvedValueOnce(answer);
    mockChangePassword.mockResolvedValueOnce(undefined);

    render(<ChangePasswordSection passkeysOff={false} onPasskeysOff={vi.fn()} />);

    expect(screen.getByText(i18n.t("account:changePasswordPasskeyHint"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: i18n.t("auth:passkeySecondUseCode") })).not.toBeInTheDocument();

    // Client-side mismatch runs BEFORE opening the passkey prompt.
    fillPasswords(freshPassword(), freshPassword(), freshPassword());
    await act(async () => { fireEvent.click(submitButton()); });
    expect(mockAssertPasskey).not.toHaveBeenCalled();
    expect(screen.getByText(i18n.t("account:passwordMismatchError"))).toBeInTheDocument();

    // Client-side length check runs BEFORE opening the passkey prompt.
    const short = freshPassword().slice(0, 8);
    fillPasswords(freshPassword(), short, short);
    await act(async () => { fireEvent.click(submitButton()); });
    expect(mockAssertPasskey).not.toHaveBeenCalled();

    // Valid passwords open the passkey prompt and submit with { passkey }.
    const { current, next } = fillPasswords();
    await act(async () => { fireEvent.click(submitButton()); });

    expect(mockAssertPasskey).toHaveBeenCalledTimes(1);
    expect(mockChangePassword).toHaveBeenCalledWith({ currentPassword: current, newPassword: next, passkey: answer });
    expect(screen.getByText(i18n.t("account:passwordChangedMessage"))).toBeInTheDocument();
    expect(screen.getByLabelText(/Current password/)).toHaveValue("");
  });

  it("passkey + app user can switch to authenticator code and back", async () => {
    auth.hasPasskey = true;
    auth.twoFactor = true;
    mockChangePassword.mockResolvedValueOnce(undefined);

    render(<ChangePasswordSection passkeysOff={false} onPasskeysOff={vi.fn()} />);
    expect(screen.getByText(i18n.t("account:changePasswordPasskeyHint"))).toBeInTheDocument();
    expect(submitButton()).not.toHaveAttribute("aria-describedby");

    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySecondUseCode") }));
    const codeField = screen.getByLabelText(/Authenticator code or recovery code/);
    expect(codeField).toHaveFocus();
    expect(screen.getByRole("button", { name: i18n.t("auth:passkeySecondSubmit") })).toBeInTheDocument();

    const { current, next } = fillPasswords();
    const code = freshCode();
    fireEvent.change(codeField, { target: { value: code } });
    await act(async () => { fireEvent.click(submitButton()); });

    expect(mockAssertPasskey).not.toHaveBeenCalled();
    expect(mockChangePassword).toHaveBeenCalledWith({ currentPassword: current, newPassword: next, code });

    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySecondUseCode") }));
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySecondSubmit") }));
    expect(submitButton()).toHaveFocus();
  });

  it("passkey-only user blocked by passkeys off or unsupported browser sees warning and disabled submit", () => {
    auth.hasPasskey = true;

    const { unmount } = render(<ChangePasswordSection passkeysOff onPasskeysOff={vi.fn()} />);
    const offNote = screen.getByRole("note");
    expect(offNote).toHaveTextContent(i18n.t("auth:passkeyStepUpOff"));
    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAttribute("aria-describedby", offNote.id);
    unmount();

    stubPublicKeyCredential(false);
    render(<ChangePasswordSection passkeysOff={false} onPasskeysOff={vi.fn()} />);
    const browserNote = screen.getByRole("note");
    expect(browserNote).toHaveTextContent(i18n.t("auth:passkeySecondUnsupported"));
    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAttribute("aria-describedby", browserNote.id);
  });

  it("passkey + app user when passkeys are off sees only code field with no passkey wording", () => {
    auth.hasPasskey = true;
    auth.twoFactor = true;

    render(<ChangePasswordSection passkeysOff onPasskeysOff={vi.fn()} />);
    expect(screen.getByLabelText(/Authenticator code or recovery code/)).toBeInTheDocument();
    expect(screen.queryByText(/passkey/i)).not.toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
  });

  it("surfaces cancel and Auth.PasskeyRefused while keeping passwords filled, and flips on 404 Passkeys.Off", async () => {
    auth.hasPasskey = true;
    const onPasskeysOff = vi.fn();
    render(<ChangePasswordSection passkeysOff={false} onPasskeysOff={onPasskeysOff} />);
    const { next } = fillPasswords();

    mockAssertPasskey.mockResolvedValueOnce(null);
    await act(async () => { fireEvent.click(submitButton()); });
    expect(screen.getByText(i18n.t("auth:passkeyStepUpCancelled"))).toBeInTheDocument();
    expect(mockChangePassword).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/New password/)).toHaveValue(next);

    mockAssertPasskey.mockResolvedValueOnce(passkeyAnswer());
    mockChangePassword.mockRejectedValueOnce(new ApiError(400, "Auth.PasskeyRefused", "Refused."));
    await act(async () => { fireEvent.click(submitButton()); });
    expect(screen.getByText(i18n.t("errors:Auth.PasskeyRefused"))).toBeInTheDocument();

    mockAssertPasskey.mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Off."));
    await act(async () => { fireEvent.click(submitButton()); });
    expect(onPasskeysOff).toHaveBeenCalledTimes(1);
  });

  it("calls onPasskeysOff and shows no generic error when changePassword itself answers 404 Passkeys.Off", async () => {
    auth.hasPasskey = true;
    const onPasskeysOff = vi.fn();
    mockAssertPasskey.mockResolvedValueOnce(passkeyAnswer());
    mockChangePassword.mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Off."));

    render(<ChangePasswordSection passkeysOff={false} onPasskeysOff={onPasskeysOff} />);
    fillPasswords();
    await act(async () => { fireEvent.click(submitButton()); });

    expect(mockChangePassword).toHaveBeenCalledTimes(1);
    expect(onPasskeysOff).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("aborts in-flight passkey assertion on unmount and at sign-out", async () => {
    auth.hasPasskey = true;
    let signal: AbortSignal | undefined;
    mockAssertPasskey.mockImplementationOnce((s) => {
      signal = s;
      return new Promise(() => {});
    });

    const view = render(<ChangePasswordSection passkeysOff={false} onPasskeysOff={vi.fn()} />);
    fillPasswords();
    fireEvent.click(submitButton());
    expect(signal?.aborted).toBe(false);

    view.unmount();
    expect(signal?.aborted).toBe(true);
    expect(mockChangePassword).not.toHaveBeenCalled();

    let signOutSignal: AbortSignal | undefined;
    let resolveAnswer!: (v: ReturnType<typeof passkeyAnswer>) => void;
    mockAssertPasskey.mockImplementationOnce((s) => {
      signOutSignal = s;
      return new Promise((r) => { resolveAnswer = r; });
    });

    const view2 = render(<ChangePasswordSection passkeysOff={false} onPasskeysOff={vi.fn()} />);
    fillPasswords();
    fireEvent.click(submitButton());
    expect(signOutSignal?.aborted).toBe(false);

    auth.isAuthenticated = false;
    view2.rerender(<ChangePasswordSection passkeysOff={false} onPasskeysOff={vi.fn()} />);
    expect(signOutSignal?.aborted).toBe(true);
    await act(async () => { resolveAnswer(passkeyAnswer()); });
    expect(mockChangePassword).not.toHaveBeenCalled();
  });

  it("disables all three password fields while submit is running", async () => {
    auth.hasPasskey = true;
    mockAssertPasskey.mockImplementationOnce(() => new Promise(() => {}));

    render(<ChangePasswordSection passkeysOff={false} onPasskeysOff={vi.fn()} />);
    fillPasswords();
    fireEvent.click(submitButton());

    expect(screen.getByLabelText(/Current password/)).toBeDisabled();
    expect(screen.getByLabelText(/New password/)).toBeDisabled();
    expect(screen.getByLabelText(/Confirm new password/)).toBeDisabled();
  });
});
