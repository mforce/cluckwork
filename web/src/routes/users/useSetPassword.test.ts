import { act, renderHook } from "@testing-library/react";
import type { FormEvent } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import type { User } from "../../api/cluckwork";
import { useDialogAction } from "../../components/useDialogAction";
import { useSetPassword } from "./useSetPassword";

const mockSetUserPassword = vi.fn();
const mockStepUp = vi.fn();

vi.mock("../../auth/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true, twoFactor: false, hasPasskey: false, credentialKey: "u1:1" }),
}));

vi.mock("../../api/cluckwork", () => ({
  setUserPassword: (...args: unknown[]) => mockSetUserPassword(...args),
}));

vi.mock("../../api/client", async (orig) => ({
  ...(await orig<typeof import("../../api/client")>()),
  stepUp: (...args: unknown[]) => mockStepUp(...args),
}));

const TARGET: User = {
  id: "u-target",
  email: "worker@farm.test",
  displayName: null,
  role: "Worker",
  disabledAt: null,
  twoFactorEnabled: false,
  passkeyCount: 0,
};

const submitEvent = { preventDefault() {} } as FormEvent;

beforeEach(() => {
  mockSetUserPassword.mockReset();
  mockStepUp.mockReset().mockResolvedValue({ token: crypto.randomUUID(), expiresAt: "2099-01-01T00:05:00Z" });
});

function createKeyStore() {
  const keys = new Map<string, string>();
  let seq = 0;
  return {
    keyFor: (scope: string) => {
      const existing = keys.get(scope);
      if (existing) return existing;
      const fresh = `key-${++seq}`;
      keys.set(scope, fresh);
      return fresh;
    },
    clearKey: (scope: string) => { keys.delete(scope); },
  };
}

it("reuses the pending idempotency key for an unchanged retry after a lost response", async () => {
  const store = createKeyStore();
  mockSetUserPassword.mockRejectedValueOnce(new Error("network lost")).mockResolvedValueOnce(undefined);
  const { result } = renderHook(() => useSetPassword({
    dialog: useDialogAction(["set-password"]),
    ...store,
    setMessage: vi.fn(),
    passkeysOff: true,
    onPasskeysOff: vi.fn(),
  }));

  const pw = crypto.randomUUID();
  act(() => result.current.openPassword(TARGET));
  act(() => {
    result.current.setPwValue(pw);
    result.current.setPwConfirm(pw);
    result.current.proof.setPassword(crypto.randomUUID());
  });
  await act(async () => { await result.current.onSetPassword(submitEvent); });

  act(() => { result.current.proof.setPassword(crypto.randomUUID()); });
  await act(async () => { await result.current.onSetPassword(submitEvent); });

  expect(mockSetUserPassword).toHaveBeenCalledTimes(2);
  expect(mockSetUserPassword.mock.calls[1][2]).toBe(mockSetUserPassword.mock.calls[0][2]);
});

it("mints a fresh idempotency key when the password is edited after a lost response", async () => {
  const store = createKeyStore();
  mockSetUserPassword.mockRejectedValueOnce(new Error("network lost")).mockResolvedValueOnce(undefined);
  const { result } = renderHook(() => useSetPassword({
    dialog: useDialogAction(["set-password"]),
    ...store,
    setMessage: vi.fn(),
    passkeysOff: true,
    onPasskeysOff: vi.fn(),
  }));

  const first = crypto.randomUUID();
  const second = crypto.randomUUID();
  act(() => result.current.openPassword(TARGET));
  act(() => {
    result.current.setPwValue(first);
    result.current.setPwConfirm(first);
    result.current.proof.setPassword(crypto.randomUUID());
  });
  await act(async () => { await result.current.onSetPassword(submitEvent); });

  act(() => {
    result.current.setPwValue(second);
    result.current.setPwConfirm(second);
    result.current.proof.setPassword(crypto.randomUUID());
  });
  await act(async () => { await result.current.onSetPassword(submitEvent); });

  expect(mockSetUserPassword).toHaveBeenCalledTimes(2);
  expect(mockSetUserPassword.mock.calls[1][2]).not.toBe(mockSetUserPassword.mock.calls[0][2]);
});

it("mints a fresh idempotency key when the dialog is dismissed and reopened after a lost response", async () => {
  const store = createKeyStore();
  mockSetUserPassword.mockRejectedValueOnce(new Error("network lost")).mockResolvedValueOnce(undefined);
  const { result } = renderHook(() => useSetPassword({
    dialog: useDialogAction(["set-password"]),
    ...store,
    setMessage: vi.fn(),
    passkeysOff: true,
    onPasskeysOff: vi.fn(),
  }));

  const first = crypto.randomUUID();
  const second = crypto.randomUUID();
  act(() => result.current.openPassword(TARGET));
  act(() => {
    result.current.setPwValue(first);
    result.current.setPwConfirm(first);
    result.current.proof.setPassword(crypto.randomUUID());
  });
  await act(async () => { await result.current.onSetPassword(submitEvent); });

  act(() => result.current.closePassword());
  act(() => result.current.openPassword(TARGET));
  act(() => {
    result.current.setPwValue(second);
    result.current.setPwConfirm(second);
    result.current.proof.setPassword(crypto.randomUUID());
  });
  await act(async () => { await result.current.onSetPassword(submitEvent); });

  expect(mockSetUserPassword).toHaveBeenCalledTimes(2);
  expect(mockSetUserPassword.mock.calls[1][2]).not.toBe(mockSetUserPassword.mock.calls[0][2]);
});
