import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, renderHook, screen, waitFor } from "@testing-library/react";
import { useLayoutEffect, useState } from "react";
import type { FormEvent } from "react";
import { useTwoFactor } from "./useTwoFactor";
import { RecoveryCodesProvider } from "../../auth/RecoveryCodesProvider";
import { getTwoFactorStatus, regenerateRecoveryCodes, turnOffTwoFactor } from "../../api/cluckwork";
import { stepUp } from "../../api/client";

// #1277 — the hook hands new recovery codes to the slot above the routes and
// never keeps them itself. JSON.stringify sees only the
// serializable part of the hook's result (its state, not its closures), which
// is where a kept set would sit.
const auth = vi.hoisted(() => ({ isAuthenticated: true }));
vi.mock("../../auth/useAuth", () => ({ useAuth: () => auth }));
vi.mock("../../api/cluckwork", async (original) => ({
  ...await original<typeof import("../../api/cluckwork")>(),
  getTwoFactorStatus: vi.fn(), regenerateRecoveryCodes: vi.fn(), turnOffTwoFactor: vi.fn(),
}));
vi.mock("../../api/client", async (original) => ({
  ...await original<typeof import("../../api/client")>(), stepUp: vi.fn(),
}));

let code: string;

beforeEach(() => {
  code = crypto.randomUUID();
  auth.isAuthenticated = true;
  vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 0 });
  vi.mocked(regenerateRecoveryCodes).mockResolvedValue({ recoveryCodes: [code] });
  vi.mocked(turnOffTwoFactor).mockResolvedValue(undefined);
  vi.mocked(stepUp).mockResolvedValue({ token: crypto.randomUUID(), expiresAt: "2099-01-01T00:00:00Z" });
  vi.clearAllMocks();
});

describe("new recovery codes", () => {
  it("go to the slot, which shows them, and never into the hook's state", async () => {
    const { result } = renderHook(() => useTwoFactor({ passkeysOff: false, onPasskeysOff: vi.fn() }), { wrapper: RecoveryCodesProvider });
    await waitFor(() => expect(result.current.status.data?.enabled).toBe(true));
    act(() => result.current.openProof("regenerate"));
    act(() => result.current.stepUp.proof.setPassword(crypto.randomUUID()));

    await act(async () => { await result.current.onProof({ preventDefault() {} } as FormEvent); });

    expect(await screen.findByText(code)).toBeInTheDocument();
    expect(JSON.stringify(result.current)).not.toContain(code);
    expect(result.current.flow).toEqual({ step: "summary" });
  });
});

describe("turn-off guard when passkeys are off", () => {
  const formEvent = { preventDefault() {} } as FormEvent;

  it("closes an open turn-off dialog and never sends turn-off when passkeys turn off for a user with stored passkeys", async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 1 });
    const { result, rerender } = renderHook(
      ({ passkeysOff }: { passkeysOff: boolean }) => useTwoFactor({ passkeysOff, onPasskeysOff: vi.fn() }),
      { initialProps: { passkeysOff: false }, wrapper: RecoveryCodesProvider },
    );
    await waitFor(() => expect(result.current.status.data?.passkeys).toBe(1));

    act(() => result.current.openProof("turn-off"));
    expect(result.current.stepUp.active).toEqual({ kind: "turn-off" });
    act(() => result.current.stepUp.proof.setPassword(crypto.randomUUID()));
    // Snapshot onProof before passkeysOff flips to cover a submit racing the close effect.
    const submitBeforeClose = result.current.onProof;

    rerender({ passkeysOff: true });
    expect(result.current.stepUp.active).toBeNull();
    expect(result.current.backToSummary).toBe(1);

    await act(async () => { await submitBeforeClose(formEvent); });
    expect(stepUp).not.toHaveBeenCalled();
    expect(turnOffTwoFactor).not.toHaveBeenCalled();
  });

  it("refuses to open turn-off when passkeys are already off for a user with stored passkeys", async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 1 });
    const { result } = renderHook(
      () => useTwoFactor({ passkeysOff: true, onPasskeysOff: vi.fn() }),
      { wrapper: RecoveryCodesProvider },
    );
    await waitFor(() => expect(result.current.status.data?.passkeys).toBe(1));

    act(() => result.current.openProof("turn-off"));
    expect(result.current.stepUp.active).toBeNull();
    expect(result.current.stepUp.shown).toBeNull();
    expect(result.current.backToSummary).toBe(0);
  });

  it("still allows turn-off when passkeys are off for a user with no stored passkeys", async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 0 });
    const { result } = renderHook(
      () => useTwoFactor({ passkeysOff: true, onPasskeysOff: vi.fn() }),
      { wrapper: RecoveryCodesProvider },
    );
    await waitFor(() => expect(result.current.status.data?.passkeys).toBe(0));

    act(() => result.current.openProof("turn-off"));
    expect(result.current.stepUp.active).toEqual({ kind: "turn-off" });
    act(() => result.current.stepUp.proof.setPassword(crypto.randomUUID()));
    await act(async () => { await result.current.onProof(formEvent); });

    expect(turnOffTwoFactor).toHaveBeenCalledOnce();
  });

  it("never sends turn-off if passkeys turn off and commit before step-up resolves and before the passive close effect runs", async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 1 });
    let resolveStepUp: ((v: { token: string; expiresAt: string }) => void) | null = null;
    vi.mocked(stepUp).mockImplementationOnce(() => new Promise((r) => { resolveStepUp = r; }));

    let flipOff!: () => void;
    const { result } = renderHook(() => {
      const [off, setOff] = useState(false);
      flipOff = () => setOff(true);
      const hook = useTwoFactor({ passkeysOff: off, onPasskeysOff: vi.fn() });
      // Resolve stepUp during layout commit (after turnOffBlockedRef updated in
      // render, before passive useEffect runs close()).
      useLayoutEffect(() => {
        if (off && resolveStepUp) {
          const r = resolveStepUp;
          resolveStepUp = null;
          r({ token: crypto.randomUUID(), expiresAt: "2099-01-01T00:00:00Z" });
        }
      }, [off]);
      return hook;
    }, { wrapper: RecoveryCodesProvider });
    await waitFor(() => expect(result.current.status.data?.passkeys).toBe(1));

    act(() => result.current.openProof("turn-off"));
    act(() => result.current.stepUp.proof.setPassword(crypto.randomUUID()));
    let inflight!: Promise<void>;
    act(() => { inflight = result.current.onProof(formEvent); });
    await waitFor(() => expect(stepUp).toHaveBeenCalledOnce());

    const prevAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;
    try {
      flipOff();
      await inflight;
    } finally {
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevAct;
    }
    await act(async () => {});

    expect(turnOffTwoFactor).not.toHaveBeenCalled();
    expect(result.current.stepUp.active).toBeNull();
  });
});
