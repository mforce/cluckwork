import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NO_PROOF } from "../../api/client";
import { useDialogAction } from "../../components/useDialogAction";
import { useFactorReset } from "./useFactorReset";

vi.mock("../../auth/useAuth", () => ({ useAuth: () => ({ isAuthenticated: true }) }));

// #1280 — the page tests see the proof only on reopen, which also clears it,
// so closing is pinned here on its own.
it("clears the proof the moment the dialog closes", () => {
  const { result } = renderHook(() => useFactorReset({
    dialog: useDialogAction(["reset-two-factor", "remove-passkeys"]),
    setUsers: vi.fn(), keyFor: () => "key", clearKey: vi.fn(), setMessage: vi.fn(),
  }));
  act(() => result.current.openReset({
    id: "target", email: "target@farm.test", displayName: null, role: "Worker",
    disabledAt: null, twoFactorEnabled: true, passkeyCount: 0,
  }, "reset-two-factor"));
  act(() => result.current.setProof({ password: crypto.randomUUID(), code: crypto.randomUUID() }));
  act(() => result.current.closeReset());

  expect(result.current.proof).toEqual(NO_PROOF);
});
