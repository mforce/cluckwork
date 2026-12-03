import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useDialogAction } from "../../components/useDialogAction";
import { useFactorReset } from "./useFactorReset";

vi.mock("../../auth/useAuth", () => ({ useAuth: () => ({ isAuthenticated: true, twoFactor: false, hasPasskey: false, credentialKey: "u1:1" }) }));

// #1280 — the page tests see the proof only on reopen, which also clears it,
// so closing is pinned here on its own.
it("clears the proof the moment the dialog closes", () => {
  const { result } = renderHook(() => useFactorReset({
    dialog: useDialogAction(["reset-two-factor", "remove-passkeys"]),
    setUsers: vi.fn(), keyFor: () => "key", clearKey: vi.fn(), setMessage: vi.fn(),
    passkeysOff: false, onPasskeysOff: vi.fn(),
  }));
  act(() => result.current.openReset({
    id: "target", email: "target@farm.test", displayName: null, role: "Worker",
    disabledAt: null, twoFactorEnabled: true, passkeyCount: 0,
  }, "reset-two-factor"));
  act(() => {
    result.current.proof.setPassword(crypto.randomUUID());
    result.current.proof.setCode(crypto.randomUUID());
  });
  act(() => result.current.closeReset());

  expect(result.current.proof.state).toEqual({ kind: "password", password: "", code: "", needsCode: false });
});
