import { act, renderHook } from "@testing-library/react";
import type { FormEvent } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { useDialogAction } from "../../components/useDialogAction";
import { freshCode } from "../../test/codes";
import { stubPublicKeyCredential } from "../../test/passkeys";
import { useCreateUser } from "./useCreateUser";

const mockCreateUser = vi.fn();
const mockListUsers = vi.fn();
const mockStepUp = vi.fn();

vi.mock("../../auth/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true, twoFactor: true, hasPasskey: true, credentialKey: "u1:1" }),
}));

vi.mock("../../api/cluckwork", () => ({
  createUser: (...args: unknown[]) => mockCreateUser(...args),
  listUsers: (...args: unknown[]) => mockListUsers(...args),
}));

vi.mock("../../api/client", async (orig) => ({
  ...(await orig<typeof import("../../api/client")>()),
  stepUp: (...args: unknown[]) => mockStepUp(...args),
}));

beforeEach(() => {
  mockCreateUser.mockReset();
  mockListUsers.mockReset().mockResolvedValue([]);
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

const submitEvent = { preventDefault() {} } as FormEvent;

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

it("reuses the pending idempotency key for an unchanged retry after a lost response", async () => {
  const store = createKeyStore();
  mockCreateUser.mockRejectedValueOnce(new Error("network lost")).mockResolvedValueOnce({ id: "u-1" });
  const { result } = renderHook(() => useCreateUser({
    dialog: useDialogAction(["create"]),
    setUsers: vi.fn(),
    ...store,
    setMessage: vi.fn(),
    passkeysOff: true,
    onPasskeysOff: vi.fn(),
  }));

  act(() => result.current.openCreate());
  act(() => {
    result.current.setEmail("worker@farm.test");
    result.current.setPassword(crypto.randomUUID());
    result.current.proof.setPassword(crypto.randomUUID());
    result.current.proof.setCode(freshCode());
  });
  await act(async () => { await result.current.onCreate(submitEvent); });

  act(() => {
    result.current.proof.setPassword(crypto.randomUUID());
    result.current.proof.setCode(freshCode());
  });
  await act(async () => { await result.current.onCreate(submitEvent); });

  expect(mockCreateUser).toHaveBeenCalledTimes(2);
  expect(mockCreateUser.mock.calls[1][1]).toBe(mockCreateUser.mock.calls[0][1]);
});

it("mints a fresh idempotency key when the password is edited after a lost response", async () => {
  const store = createKeyStore();
  mockCreateUser.mockRejectedValueOnce(new Error("network lost")).mockResolvedValueOnce({ id: "u-1" });
  const { result } = renderHook(() => useCreateUser({
    dialog: useDialogAction(["create"]),
    setUsers: vi.fn(),
    ...store,
    setMessage: vi.fn(),
    passkeysOff: true,
    onPasskeysOff: vi.fn(),
  }));

  act(() => result.current.openCreate());
  act(() => {
    result.current.setEmail("worker@farm.test");
    result.current.setPassword(crypto.randomUUID());
    result.current.proof.setPassword(crypto.randomUUID());
    result.current.proof.setCode(freshCode());
  });
  await act(async () => { await result.current.onCreate(submitEvent); });

  act(() => {
    result.current.setPassword(crypto.randomUUID());
    result.current.proof.setPassword(crypto.randomUUID());
    result.current.proof.setCode(freshCode());
  });
  await act(async () => { await result.current.onCreate(submitEvent); });

  expect(mockCreateUser).toHaveBeenCalledTimes(2);
  expect(mockCreateUser.mock.calls[1][1]).not.toBe(mockCreateUser.mock.calls[0][1]);
});

it("mints a fresh idempotency key when the dialog is dismissed and reopened after a lost response", async () => {
  const store = createKeyStore();
  mockCreateUser.mockRejectedValueOnce(new Error("network lost")).mockResolvedValueOnce({ id: "u-1" });
  const { result } = renderHook(() => useCreateUser({
    dialog: useDialogAction(["create"]),
    setUsers: vi.fn(),
    ...store,
    setMessage: vi.fn(),
    passkeysOff: true,
    onPasskeysOff: vi.fn(),
  }));

  act(() => result.current.openCreate());
  act(() => {
    result.current.setEmail("worker@farm.test");
    result.current.setPassword(crypto.randomUUID());
    result.current.proof.setPassword(crypto.randomUUID());
    result.current.proof.setCode(freshCode());
  });
  await act(async () => { await result.current.onCreate(submitEvent); });

  act(() => result.current.closeCreate());
  act(() => result.current.openCreate());
  act(() => {
    result.current.setEmail("worker@farm.test");
    result.current.setPassword(crypto.randomUUID());
    result.current.proof.setPassword(crypto.randomUUID());
    result.current.proof.setCode(freshCode());
  });
  await act(async () => { await result.current.onCreate(submitEvent); });

  expect(mockCreateUser).toHaveBeenCalledTimes(2);
  expect(mockCreateUser.mock.calls[1][1]).not.toBe(mockCreateUser.mock.calls[0][1]);
});

it("mints a fresh idempotency key when the password is edited while step-up proof is pending", async () => {
  const store = createKeyStore();
  let resolveProof!: (value: { token: string; expiresAt: string }) => void;
  mockStepUp
    .mockImplementationOnce(() => new Promise((resolve) => { resolveProof = resolve; }))
    .mockResolvedValueOnce({ token: crypto.randomUUID(), expiresAt: "2099-01-01T00:05:00Z" });
  mockCreateUser.mockRejectedValueOnce(new Error("network lost")).mockResolvedValueOnce({ id: "u-1" });
  const { result } = renderHook(() => useCreateUser({
    dialog: useDialogAction(["create"]),
    setUsers: vi.fn(),
    ...store,
    setMessage: vi.fn(),
    passkeysOff: true,
    onPasskeysOff: vi.fn(),
  }));

  act(() => result.current.openCreate());
  act(() => {
    result.current.setEmail("worker@farm.test");
    result.current.setPassword(crypto.randomUUID());
    result.current.proof.setPassword(crypto.randomUUID());
    result.current.proof.setCode(freshCode());
  });

  let firstSubmit!: Promise<void>;
  act(() => { firstSubmit = result.current.onCreate(submitEvent); });
  // Edit the password while the first step-up request is still in flight.
  act(() => { result.current.setPassword(crypto.randomUUID()); });
  await act(async () => {
    resolveProof({ token: crypto.randomUUID(), expiresAt: "2099-01-01T00:05:00Z" });
    await firstSubmit;
  });

  act(() => {
    result.current.proof.setPassword(crypto.randomUUID());
    result.current.proof.setCode(freshCode());
  });
  await act(async () => { await result.current.onCreate(submitEvent); });

  expect(mockCreateUser).toHaveBeenCalledTimes(2);
  expect(mockCreateUser.mock.calls[1][1]).not.toBe(mockCreateUser.mock.calls[0][1]);
});
