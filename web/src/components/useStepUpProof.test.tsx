import { useRef, useState } from "react";
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, stepUp } from "../api/client";
import { assertStepUpPasskey, PasskeyCancelledError } from "../auth/passkey";
import i18n from "../i18n";
import { MeContext } from "../session/SessionContext";
import { freshCode } from "../test/codes";
import { passkeyAnswer, resetAuthStub, stubPublicKeyCredential } from "../test/passkeys";
import { StepUpDialog } from "../routes/account/StepUpDialog";
import { ConfirmItsYou, StepUpProofFields } from "./StepUpProofFields";
import { useDialogAction } from "./useDialogAction";
import { useStepUpDialog } from "./useStepUpDialog";
import { useStepUpPasskey, useStepUpProof } from "./useStepUpProof";

const auth = vi.hoisted(() => ({
  isAuthenticated: true,
  twoFactor: false,
  hasPasskey: false,
  credentialKey: "u1:1" as string | null,
}));
vi.mock("../auth/useAuth", () => ({ useAuth: () => auth }));
vi.mock("../api/client", async (importOriginal) => ({
  ...await importOriginal<typeof import("../api/client")>(),
  stepUp: vi.fn(),
}));
vi.mock("../auth/passkey", async (importOriginal) => ({
  ...await importOriginal<typeof import("../auth/passkey")>(),
  assertStepUpPasskey: vi.fn(),
}));

const mockStepUp = vi.mocked(stepUp);
const mockAssertPasskey = vi.mocked(assertStepUpPasskey);
const OPTS = { passkeysOff: false, onPasskeysOff: () => {} };

beforeEach(() => {
  vi.resetAllMocks();
  resetAuthStub(auth);
  stubPublicKeyCredential(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useStepUpProof", () => {
  it("exposes the exact 9-member handle without assertPasskey, and useStepUpPasskey exposes 8 members without prove or setPassword", () => {
    const { result } = renderHook(() => useStepUpProof(OPTS));
    expect(Object.keys(result.current).sort()).toEqual([
      "canSubmit", "describedBy", "otherMethod", "prove", "reset", "setCode", "setPassword", "state", "switchMethod",
    ]);

    const { result: passkeyResult } = renderHook(() => useStepUpPasskey(OPTS));
    expect(Object.keys(passkeyResult.current).sort()).toEqual([
      "assertPasskey", "canSubmit", "describedBy", "otherMethod", "reset", "setCode", "state", "switchMethod",
    ]);
    expect(passkeyResult.current.state).toEqual({ kind: "password", code: "", needsCode: false });
  });

  it("password-only user sends { password } and clears secrets before awaiting", async () => {
    const pw = crypto.randomUUID();
    const token = crypto.randomUUID();
    mockStepUp.mockResolvedValueOnce({ token, expiresAt: "2099-01-01T00:00:00Z" });

    const { result } = renderHook(() => useStepUpProof(OPTS));
    expect(result.current.state).toEqual({ kind: "password", password: "", code: "", needsCode: false });
    expect(result.current.otherMethod).toBeNull();
    expect(result.current.canSubmit).toBe(true);

    act(() => result.current.setPassword(pw));
    let grant!: string | null;
    await act(async () => { grant = await result.current.prove(); });

    expect(grant).toBe(token);
    expect(mockStepUp).toHaveBeenCalledWith({ password: pw });
    expect(result.current.state).toEqual({ kind: "password", password: "", code: "", needsCode: false });
  });

  it("passkey-only user proves with assertStepUpPasskey and stepUp({ passkey })", async () => {
    auth.hasPasskey = true;
    const answer = passkeyAnswer();
    const token = crypto.randomUUID();
    mockAssertPasskey.mockResolvedValueOnce(answer);
    mockStepUp.mockResolvedValueOnce({ token, expiresAt: "2099-01-01T00:00:00Z" });

    const { result } = renderHook(() => useStepUpProof(OPTS));
    expect(result.current.state).toEqual({ kind: "passkey" });
    expect(result.current.otherMethod).toBeNull();
    expect(result.current.canSubmit).toBe(true);

    let grant!: string | null;
    await act(async () => { grant = await result.current.prove(); });

    expect(grant).toBe(token);
    expect(mockAssertPasskey).toHaveBeenCalledTimes(1);
    expect(mockStepUp).toHaveBeenCalledWith({ passkey: answer });
  });

  it("passkey + app user starts on passkey, switches to password+code and clears secrets on switch or reset", async () => {
    auth.hasPasskey = true;
    auth.twoFactor = true;
    const pw = crypto.randomUUID();
    const code = freshCode();
    const token = crypto.randomUUID();
    mockStepUp.mockResolvedValueOnce({ token, expiresAt: "2099-01-01T00:00:00Z" });

    const { result } = renderHook(() => useStepUpProof(OPTS));
    expect(result.current.state).toEqual({ kind: "passkey" });
    expect(result.current.otherMethod).toBe("password");

    act(() => result.current.switchMethod());
    expect(result.current.state).toEqual({ kind: "password", password: "", code: "", needsCode: true });
    expect(result.current.otherMethod).toBe("passkey");

    act(() => {
      result.current.setPassword(pw);
      result.current.setCode(code);
    });
    act(() => result.current.switchMethod());
    expect(result.current.state).toEqual({ kind: "passkey" });

    // Switching back has cleared the previously typed password and code.
    act(() => result.current.switchMethod());
    expect(result.current.state).toEqual({ kind: "password", password: "", code: "", needsCode: true });

    act(() => {
      result.current.setPassword(pw);
      result.current.setCode(code);
    });
    await act(async () => {
      expect(await result.current.prove()).toBe(token);
    });
    expect(mockStepUp).toHaveBeenCalledWith({ password: pw, code });

    // reset() returns to passkey mode.
    act(() => result.current.reset());
    expect(result.current.state).toEqual({ kind: "passkey" });
  });

  it("passkey-only user blocked by off or unsupported browser gets unavailable state with canSubmit=false", async () => {
    auth.hasPasskey = true;

    const offView = renderHook(() => useStepUpProof({ ...OPTS, passkeysOff: true }));
    expect(offView.result.current.state).toEqual({ kind: "unavailable", reason: "off" });
    expect(offView.result.current.otherMethod).toBeNull();
    expect(offView.result.current.canSubmit).toBe(false);
    await expect(offView.result.current.prove()).resolves.toBeNull();
    expect(mockAssertPasskey).not.toHaveBeenCalled();

    stubPublicKeyCredential(false);
    const browserView = renderHook(() => useStepUpProof(OPTS));
    expect(browserView.result.current.state).toEqual({ kind: "unavailable", reason: "browser" });
    expect(browserView.result.current.canSubmit).toBe(false);
  });

  it("passkey + app user blocked by off or unsupported browser gets password+code with no passkey switch", () => {
    auth.hasPasskey = true;
    auth.twoFactor = true;

    const offView = renderHook(() => useStepUpProof({ ...OPTS, passkeysOff: true }));
    expect(offView.result.current.state).toEqual({ kind: "password", password: "", code: "", needsCode: true });
    expect(offView.result.current.otherMethod).toBeNull();
    expect(offView.result.current.canSubmit).toBe(true);

    stubPublicKeyCredential(false);
    const browserView = renderHook(() => useStepUpProof(OPTS));
    expect(browserView.result.current.state).toEqual({ kind: "password", password: "", code: "", needsCode: true });
    expect(browserView.result.current.otherMethod).toBeNull();
    expect(browserView.result.current.canSubmit).toBe(true);
  });

  it("throws PasskeyCancelledError when the user cancels the browser prompt", async () => {
    auth.hasPasskey = true;
    mockAssertPasskey.mockResolvedValueOnce(null);

    const { result } = renderHook(() => useStepUpProof(OPTS));
    await expect(result.current.prove()).rejects.toBeInstanceOf(PasskeyCancelledError);
    expect(mockStepUp).not.toHaveBeenCalled();
  });

  it("aborts in-flight passkey ceremony and returns null on reset", async () => {
    auth.hasPasskey = true;
    let capturedSignal: AbortSignal | undefined;
    let resolveAssert!: (value: null) => void;
    mockAssertPasskey.mockImplementationOnce((signal) => {
      capturedSignal = signal;
      return new Promise((resolve) => { resolveAssert = resolve; });
    });

    const { result } = renderHook(() => useStepUpProof(OPTS));
    let pending!: Promise<string | null>;
    act(() => { pending = result.current.prove(); });
    expect(capturedSignal?.aborted).toBe(false);

    act(() => result.current.reset());
    expect(capturedSignal?.aborted).toBe(true);
    resolveAssert(null);
    await expect(pending).resolves.toBeNull();
    expect(mockStepUp).not.toHaveBeenCalled();
  });

  it("aborts in-flight passkey ceremony and returns null on unmount", async () => {
    auth.hasPasskey = true;
    let capturedSignal: AbortSignal | undefined;
    let resolveAssert!: (value: ReturnType<typeof passkeyAnswer>) => void;
    mockAssertPasskey.mockImplementationOnce((signal) => {
      capturedSignal = signal;
      return new Promise((resolve) => { resolveAssert = resolve; });
    });

    const view = renderHook(() => useStepUpProof(OPTS));
    let pending!: Promise<string | null>;
    act(() => { pending = view.result.current.prove(); });
    expect(capturedSignal?.aborted).toBe(false);

    view.unmount();
    expect(capturedSignal?.aborted).toBe(true);
    resolveAssert(passkeyAnswer());
    await expect(pending).resolves.toBeNull();
    expect(mockStepUp).not.toHaveBeenCalled();
  });

  it("discards a stepUp grant that arrives after reset, method switch, or unmount", async () => {
    auth.hasPasskey = true;
    auth.twoFactor = true;

    for (const action of ["reset", "switch", "unmount"] as const) {
      let resolveStepUp!: (value: { token: string; expiresAt: string }) => void;
      mockAssertPasskey.mockResolvedValueOnce(passkeyAnswer());
      mockStepUp.mockImplementationOnce(() => new Promise((resolve) => { resolveStepUp = resolve; }));

      const view = renderHook(() => useStepUpProof(OPTS));
      let pending!: Promise<string | null>;
      act(() => { pending = view.result.current.prove(); });
      await act(async () => { await Promise.resolve(); });

      if (action === "reset") act(() => view.result.current.reset());
      else if (action === "switch") act(() => view.result.current.switchMethod());
      else view.unmount();

      resolveStepUp({ token: `late-${action}`, expiresAt: "2099-01-01T00:00:00Z" });
      await expect(pending).resolves.toBeNull();
    }
  });

  it("discards a stepUp error (including 404 Passkeys.Off) that arrives after reset, method switch, or unmount", async () => {
    auth.hasPasskey = true;
    auth.twoFactor = true;

    for (const action of ["reset", "switch", "unmount"] as const) {
      let rejectStepUp!: (err: unknown) => void;
      const onPasskeysOff = vi.fn();
      mockAssertPasskey.mockResolvedValueOnce(passkeyAnswer());
      mockStepUp.mockImplementationOnce(() => new Promise((_, reject) => { rejectStepUp = reject; }));

      const view = renderHook(() => useStepUpProof({ passkeysOff: false, onPasskeysOff }));
      let pending!: Promise<string | null>;
      act(() => { pending = view.result.current.prove(); });
      await act(async () => { await Promise.resolve(); });

      if (action === "reset") act(() => view.result.current.reset());
      else if (action === "switch") act(() => view.result.current.switchMethod());
      else view.unmount();

      rejectStepUp(new ApiError(404, "Passkeys.Off", "Passkeys are off."));
      await expect(pending).resolves.toBeNull();
      expect(onPasskeysOff).not.toHaveBeenCalled();
    }
  });

  it("flips to unavailable (passkey-only) or password+code (with app) on live 404 Passkeys.Off from assertStepUpPasskey or stepUp", async () => {
    auth.hasPasskey = true;
    const onOff = vi.fn();
    mockAssertPasskey.mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));

    const onlyView = renderHook(() => {
      const [off, setOff] = useState(false);
      return useStepUpProof({ passkeysOff: off, onPasskeysOff: () => { onOff(); setOff(true); } });
    });
    let grant!: string | null;
    await act(async () => { grant = await onlyView.result.current.prove(); });

    expect(grant).toBeNull();
    expect(onOff).toHaveBeenCalledTimes(1);
    expect(onlyView.result.current.state).toEqual({ kind: "unavailable", reason: "off" });
    expect(onlyView.result.current.canSubmit).toBe(false);

    // Passkey + app user hitting 404 Passkeys.Off at stepUp() flips to password+code with no switch.
    auth.twoFactor = true;
    const onOffApp = vi.fn();
    mockAssertPasskey.mockResolvedValueOnce(passkeyAnswer());
    mockStepUp.mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));

    const appView = renderHook(() => {
      const [off, setOff] = useState(false);
      return useStepUpProof({ passkeysOff: off, onPasskeysOff: () => { onOffApp(); setOff(true); } });
    });
    await act(async () => { grant = await appView.result.current.prove(); });

    expect(grant).toBeNull();
    expect(onOffApp).toHaveBeenCalledTimes(1);
    expect(appView.result.current.state).toEqual({ kind: "password", password: "", code: "", needsCode: true });
    expect(appView.result.current.otherMethod).toBeNull();
    expect(appView.result.current.canSubmit).toBe(true);
  });

  it("supersedes an earlier prove() or assertPasskey() when a second call overlaps", async () => {
    auth.hasPasskey = true;
    let resolveFirstStepUp!: (v: { token: string; expiresAt: string }) => void;
    let resolveSecondStepUp!: (v: { token: string; expiresAt: string }) => void;
    mockAssertPasskey
      .mockResolvedValueOnce(passkeyAnswer())
      .mockResolvedValueOnce(passkeyAnswer());
    mockStepUp
      .mockImplementationOnce(() => new Promise((r) => { resolveFirstStepUp = r; }))
      .mockImplementationOnce(() => new Promise((r) => { resolveSecondStepUp = r; }));

    const { result } = renderHook(() => useStepUpProof(OPTS));
    let p1!: Promise<string | null>;
    let p2!: Promise<string | null>;
    act(() => { p1 = result.current.prove(); });
    await act(async () => { await Promise.resolve(); });

    act(() => { p2 = result.current.prove(); });
    await act(async () => { await Promise.resolve(); });

    resolveFirstStepUp({ token: "grant-1", expiresAt: "2099-01-01T00:00:00Z" });
    resolveSecondStepUp({ token: "grant-2", expiresAt: "2099-01-01T00:00:00Z" });
    const [g1, g2] = await Promise.all([p1, p2]);
    expect(g1).toBeNull();
    expect(g2).toBe("grant-2");

    // Overlapping assertPasskey() on useStepUpPasskey also supersedes the earlier call.
    const ans1 = passkeyAnswer();
    const ans2 = passkeyAnswer();
    let resolveA1!: (v: ReturnType<typeof passkeyAnswer>) => void;
    let resolveA2!: (v: ReturnType<typeof passkeyAnswer>) => void;
    let sig1: AbortSignal | undefined;
    mockAssertPasskey
      .mockImplementationOnce((s) => { sig1 = s; return new Promise((r) => { resolveA1 = r; }); })
      .mockImplementationOnce(() => new Promise((r) => { resolveA2 = r; }));

    const pkView = renderHook(() => useStepUpPasskey(OPTS));
    let a1!: Promise<ReturnType<typeof passkeyAnswer> | null>;
    let a2!: Promise<ReturnType<typeof passkeyAnswer> | null>;
    act(() => { a1 = pkView.result.current.assertPasskey(); });
    act(() => { a2 = pkView.result.current.assertPasskey(); });
    expect(sig1?.aborted).toBe(true);
    resolveA1(ans1);
    resolveA2(ans2);
    expect(await a1).toBeNull();
    expect(await a2).toEqual(ans2);
  });
});

describe("ConfirmItsYou, StepUpProofFields and StepUpDialog", () => {
  function DialogHarness({ passkeysOff = false, onSubmitted }: { passkeysOff?: boolean; onSubmitted?: (token: string) => void }) {
    const dialog = useDialogAction(["remove"] as const);
    const stepUpDlg = useStepUpDialog<{ kind: "remove" }>({ ...dialog, passkeysOff, onPasskeysOff: () => {} });
    return (
      <MeContext.Provider value={{ id: "u1", email: "ana@example.test", name: null, role: "Admin", language: null, preferredStepperUnit: null }}>
        <button type="button" onClick={() => stepUpDlg.open({ kind: "remove" })}>Open</button>
        <StepUpDialog
          stepUp={stepUpDlg}
          dialog={dialog}
          copy={() => ({ title: "regenerateTitle", body: "regenerateBody", submit: "regenerateButton" })}
          danger
          onSubmit={(e) => {
            e.preventDefault();
            void dialog.run("remove", async (current) => {
              const token = await stepUpDlg.prove();
              if (!token || !current()) return;
              onSubmitted?.(token);
              stepUpDlg.close();
            }, { dialog: "remove" });
          }}
        />
      </MeContext.Provider>
    );
  }

  it("keeps the normal submit label and shows the passkey line above it in one step", async () => {
    auth.hasPasskey = true;
    auth.twoFactor = true;
    const answer = passkeyAnswer();
    const token = crypto.randomUUID();
    mockAssertPasskey.mockResolvedValueOnce(answer);
    mockStepUp.mockResolvedValueOnce({ token, expiresAt: "2099-01-01T00:00:00Z" });
    const onSubmitted = vi.fn();

    render(<DialogHarness onSubmitted={onSubmitted} />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getByText(i18n.t("auth:passkeyStepUpIntro"))).toBeInTheDocument();
    expect(within(dlg).getByRole("button", { name: i18n.t("auth:passkeyStepUpUsePasswordCode") })).toBeInTheDocument();
    const submit = within(dlg).getByRole("button", { name: i18n.t("account:regenerateButton") });
    expect(submit).toBeEnabled();
    expect(submit).not.toHaveAttribute("aria-describedby");

    await act(async () => { fireEvent.click(submit); });
    expect(onSubmitted).toHaveBeenCalledWith(token);
  });

  it("shows warning and disables submit for a passkey-only user when passkeys are off", () => {
    auth.hasPasskey = true;
    auth.twoFactor = false;

    render(<DialogHarness passkeysOff />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    const dlg = screen.getByRole("dialog");
    const note = within(dlg).getByRole("note");
    expect(note).toHaveTextContent(i18n.t("auth:passkeyStepUpOff"));
    const submit = within(dlg).getByRole("button", { name: i18n.t("account:regenerateButton") });
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute("aria-describedby", note.id);
  });

  it("shows only password and code with no passkey wording for a passkey+app user when passkeys are off", () => {
    auth.hasPasskey = true;
    auth.twoFactor = true;

    render(<DialogHarness passkeysOff />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getByLabelText(/Your current password/)).toBeInTheDocument();
    expect(within(dlg).getByLabelText(/Authenticator or recovery code/)).toBeInTheDocument();
    expect(within(dlg).queryByText(/passkey/i)).not.toBeInTheDocument();
    const submit = within(dlg).getByRole("button", { name: i18n.t("account:regenerateButton") });
    expect(submit).toBeEnabled();
    expect(submit).not.toHaveAttribute("aria-describedby");
  });

  it("renders passkey-only caption when passkey is active without an authenticator app", () => {
    auth.hasPasskey = true;
    auth.twoFactor = false;

    function OnlyPasskey() {
      const proof = useStepUpProof(OPTS);
      return <ConfirmItsYou proof={proof} />;
    }

    render(
      <MeContext.Provider value={{ id: "u1", email: "ana@example.test", name: null, role: "Admin", language: null, preferredStepperUnit: null }}>
        <OnlyPasskey />
      </MeContext.Provider>,
    );
    expect(screen.getByText(i18n.t("auth:passkeyStepUpIntro"))).toBeInTheDocument();
    expect(screen.getByText(i18n.t("auth:passkeyStepUpOnly"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: i18n.t("auth:passkeyStepUpUsePasswordCode") })).not.toBeInTheDocument();
  });

  it.each([true, false])("sets the required mark from the explicit flag (%s)", (marked) => {
    auth.twoFactor = true;
    function Fields() {
      const proof = useStepUpProof(OPTS);
      return <StepUpProofFields proof={proof} label={marked ? "Password" : "Password *"} showRequiredMark={marked} />;
    }
    render(<Fields />);
    const label = i18n.t("auth:secondFactorCode");
    expect(screen.getByLabelText(marked ? label + " *" : label)).toBeRequired();
  });

  it("StepUpProofFields renders switch link back to passkey from password+code", () => {
    auth.hasPasskey = true;
    auth.twoFactor = true;

    function FieldsOnly() {
      const proof = useStepUpProof(OPTS);
      return <StepUpProofFields label="Your current password" proof={proof} />;
    }

    render(<FieldsOnly />);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeyStepUpUsePasswordCode") }));
    expect(screen.getByLabelText("Your current password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: i18n.t("auth:passkeySecondSubmit") })).toBeInTheDocument();
  });

  it("clears the dialog error when switching proof method in StepUpDialog", async () => {
    auth.hasPasskey = true;
    auth.twoFactor = true;
    mockAssertPasskey.mockResolvedValueOnce(null);

    render(<DialogHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    const dlg = screen.getByRole("dialog");
    await act(async () => { fireEvent.click(within(dlg).getByRole("button", { name: i18n.t("account:regenerateButton") })); });

    expect(within(dlg).getByText(i18n.t("auth:passkeyStepUpCancelled"))).toBeInTheDocument();
    fireEvent.click(within(dlg).getByRole("button", { name: i18n.t("auth:passkeyStepUpUsePasswordCode") }));
    expect(within(dlg).queryByText(i18n.t("auth:passkeyStepUpCancelled"))).not.toBeInTheDocument();
  });

  it("moves focus to the password input on switch to password+code and to the main button on switch back to passkey", () => {
    auth.hasPasskey = true;
    auth.twoFactor = true;
    render(<DialogHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    const dlg = screen.getByRole("dialog");

    const toPassword = within(dlg).getByRole("button", { name: i18n.t("auth:passkeyStepUpUsePasswordCode") });
    toPassword.focus();
    fireEvent.click(toPassword);
    expect(within(dlg).getByLabelText(/Your current password/)).toHaveFocus();

    const toPasskey = within(dlg).getByRole("button", { name: i18n.t("auth:passkeySecondSubmit") });
    toPasskey.focus();
    fireEvent.click(toPasskey);
    expect(within(dlg).getByRole("button", { name: i18n.t("account:regenerateButton") })).toHaveFocus();
  });

  it("moves focus to primaryActionRef on switch back to passkey when there is no form submit button", () => {
    auth.hasPasskey = true;
    auth.twoFactor = true;

    function NonFormDialog({ actionDisabled = false }: { actionDisabled?: boolean }) {
      const proof = useStepUpProof(OPTS);
      const actionRef = useRef<HTMLButtonElement | null>(null);
      return (
        <MeContext.Provider value={{ id: "u1", email: "ana@example.test", name: null, role: "Admin", language: null, preferredStepperUnit: null }}>
          <div role="dialog">
            <ConfirmItsYou proof={proof} primaryActionRef={actionRef} />
            <button ref={actionRef} type="button" disabled={actionDisabled}>Apply</button>
          </div>
        </MeContext.Provider>
      );
    }

    const { rerender } = render(<NonFormDialog />);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeyStepUpUsePasswordCode") }));
    expect(screen.getByLabelText(/Your current password/)).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySecondSubmit") }));
    expect(screen.getByRole("button", { name: "Apply" })).toHaveFocus();

    // When the primary action is disabled, focus stays on the switch button inside the dialog.
    rerender(<NonFormDialog actionDisabled />);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeyStepUpUsePasswordCode") }));
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySecondSubmit") }));
    expect(screen.getByRole("button", { name: i18n.t("auth:passkeyStepUpUsePasswordCode") })).toHaveFocus();
  });
});
