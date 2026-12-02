import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useDialogAction } from "../../components/useDialogAction";
import { stubPublicKeyCredential } from "../../test/passkeys";
import { useCreateUser } from "./useCreateUser";

vi.mock("../../auth/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true, twoFactor: true, hasPasskey: true, credentialKey: "u1:1" }),
}));

it("resets stale proof input and method switch when openCreate runs", () => {
  stubPublicKeyCredential(true);
  try {
    const { result } = renderHook(() => useCreateUser({
      dialog: useDialogAction(["create"]),
      setUsers: vi.fn(),
      keyFor: () => "key",
      clearKey: vi.fn(),
      setMessage: vi.fn(),
      passkeysOff: false,
      onPasskeysOff: vi.fn(),
    }));

    act(() => result.current.openCreate());
    act(() => result.current.closeCreate());
    // Input or method switch arriving during a closing dialog's exit fade must not survive reopen.
    act(() => result.current.proof.switchMethod());
    act(() => result.current.proof.setPassword(crypto.randomUUID()));
    expect(result.current.proof.state.kind).toBe("password");

    act(() => result.current.openCreate());
    expect(result.current.proof.state).toEqual({ kind: "passkey" });
    act(() => result.current.proof.switchMethod());
    expect(result.current.proof.state).toEqual({ kind: "password", password: "", code: "", needsCode: true });
  } finally {
    vi.unstubAllGlobals();
  }
});
