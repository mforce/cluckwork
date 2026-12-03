import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FormEvent } from "react";
import { PasskeysAvailabilityProvider, usePasskeysAvailability } from "../../components/PasskeysAvailability";
import { usePasskeys } from "./usePasskeys";
import { clearAccessToken, setAccessToken } from "../../auth/tokenStore";
import { startPasskeyRegistration } from "../../api/cluckwork";
import { stepUp } from "../../api/client";

// #1284 (r1, Codex) — a create step the user has left starts no browser
// ceremony and sends no credential: the page's session is checked after the
// options arrive and again after the browser answers, before the grant is spent.
const auth = vi.hoisted(() => ({ isAuthenticated: true, twoFactor: false, credentialKey: "user:1" }));
vi.mock("../../auth/useAuth", () => ({ useAuth: () => auth }));
vi.mock("../../api/cluckwork", async (original) => ({
  ...await original<typeof import("../../api/cluckwork")>(),
  listPasskeys: vi.fn(async () => ({ enabled: true, passkeys: [] })),
  startPasskeyRegistration: vi.fn(),
}));
vi.mock("../../api/client", async (original) => ({
  ...await original<typeof import("../../api/client")>(),
  stepUp: vi.fn(async () => ({ token: crypto.randomUUID(), expiresAt: "2099-01-01T00:00:00Z" })),
}));

const event = { preventDefault() {} } as FormEvent;
const create = vi.fn();
const fetchMock = vi.fn();
const options = () => ({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
const credential = () => ({ toJSON: () => ({ id: crypto.randomUUID(), type: "public-key" }) });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

beforeEach(() => {
  auth.isAuthenticated = true;
  vi.clearAllMocks();
  setAccessToken(crypto.randomUUID());
  vi.stubGlobal("PublicKeyCredential", { parseCreationOptionsFromJSON: (v: unknown) => v, parseRequestOptionsFromJSON: (v: unknown) => v });
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(navigator, "credentials", { configurable: true, value: { create } });
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ passkey: { id: "id", name: "Passkey" } }),
    { status: 201, headers: { "Content-Type": "application/json" } }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearAccessToken();
});

async function toCreateStep() {
  const view = renderHook(() => usePasskeys(), { wrapper: PasskeysAvailabilityProvider });
  await waitFor(() => expect(view.result.current.list.data).not.toBeNull());
  act(() => view.result.current.openAdd());
  await act(async () => { await view.result.current.onStepUp(event); });
  expect(view.result.current.flow.step).toBe("create");
  return view;
}

it("opens no browser ceremony when the page unmounts while the options are pending", async () => {
  const waiting = deferred<ReturnType<typeof options>>();
  vi.mocked(startPasskeyRegistration).mockReturnValueOnce(waiting.promise);
  const view = await toCreateStep();
  let flight!: Promise<void>;
  act(() => { flight = view.result.current.onCreate(event, "Passkey"); });
  view.unmount();
  await act(async () => { waiting.resolve(options()); await flight; });

  expect(create).not.toHaveBeenCalled();
});

it("sends no credential and aborts the WebAuthn signal when the page unmounts while the browser is pending", async () => {
  vi.mocked(startPasskeyRegistration).mockResolvedValueOnce(options());
  const waiting = deferred<ReturnType<typeof credential>>();
  create.mockReturnValueOnce(waiting.promise);
  const view = await toCreateStep();
  let flight!: Promise<void>;
  act(() => { flight = view.result.current.onCreate(event, "Passkey"); });
  await waitFor(() => expect(create).toHaveBeenCalledOnce());
  const signal = (create.mock.calls[0]?.[0] as { signal?: AbortSignal } | undefined)?.signal;
  expect(signal?.aborted).toBe(false);
  view.unmount();
  expect(signal?.aborted).toBe(true);
  await act(async () => { waiting.resolve(credential()); await flight; });

  expect(fetchMock).not.toHaveBeenCalled();
});

it("aborts a pending WebAuthn creation prompt when the user signs out", async () => {
  vi.mocked(startPasskeyRegistration).mockResolvedValueOnce(options());
  const waiting = deferred<ReturnType<typeof credential>>();
  create.mockReturnValueOnce(waiting.promise);
  const view = await toCreateStep();
  let flight!: Promise<void>;
  act(() => { flight = view.result.current.onCreate(event, "Passkey"); });
  await waitFor(() => expect(create).toHaveBeenCalledOnce());
  const signal = (create.mock.calls[0]?.[0] as { signal?: AbortSignal } | undefined)?.signal;
  expect(signal?.aborted).toBe(false);
  await act(async () => {
    auth.isAuthenticated = false;
    view.rerender();
  });
  expect(signal?.aborted).toBe(true);
  await act(async () => { waiting.resolve(credential()); await flight; });

  expect(fetchMock).not.toHaveBeenCalled();
});

it("opens no browser ceremony after a logout while the options are pending", async () => {
  const waiting = deferred<ReturnType<typeof options>>();
  vi.mocked(startPasskeyRegistration).mockReturnValueOnce(waiting.promise);
  const view = await toCreateStep();
  let flight!: Promise<void>;
  act(() => { flight = view.result.current.onCreate(event, "Passkey"); });
  await act(async () => {
    auth.isAuthenticated = false;
    view.rerender();
  });
  expect(view.result.current.flow.step).toBe("list");
  await act(async () => { waiting.resolve(options()); await flight; });

  expect(create).not.toHaveBeenCalled();
});

it("refuses to open Add passkey when passkeys are already off", async () => {
  const view = renderHook(() => ({ passkeys: usePasskeys(), avail: usePasskeysAvailability() }), { wrapper: PasskeysAvailabilityProvider });
  await waitFor(() => expect(view.result.current.passkeys.list.data).not.toBeNull());
  act(() => view.result.current.avail.recordOff());

  act(() => view.result.current.passkeys.openAdd());
  expect(view.result.current.passkeys.stepUp.active).toBeNull();
  expect(view.result.current.passkeys.stepUp.shown).toBeNull();
  expect(view.result.current.passkeys.flow.step).toBe("list");
  expect(view.result.current.passkeys.backToList).toBe(0);
});

it("closes an open Add passkey dialog and ignores a racing submit when passkeys turn off", async () => {
  const view = renderHook(() => ({ passkeys: usePasskeys(), avail: usePasskeysAvailability() }), { wrapper: PasskeysAvailabilityProvider });
  await waitFor(() => expect(view.result.current.passkeys.list.data).not.toBeNull());

  act(() => view.result.current.passkeys.openAdd());
  expect(view.result.current.passkeys.stepUp.active).toEqual({ kind: "add" });
  const submitBeforeClose = view.result.current.passkeys.onStepUp;

  act(() => view.result.current.avail.recordOff());
  expect(view.result.current.passkeys.stepUp.active).toBeNull();
  expect(view.result.current.passkeys.backToList).toBe(1);

  await act(async () => { await submitBeforeClose(event); });
  expect(stepUp).not.toHaveBeenCalled();
  expect(view.result.current.passkeys.flow.step).toBe("list");
});

it("ends an open create flow and ignores a racing create submit when passkeys turn off", async () => {
  const view = renderHook(() => ({ passkeys: usePasskeys(), avail: usePasskeysAvailability() }), { wrapper: PasskeysAvailabilityProvider });
  await waitFor(() => expect(view.result.current.passkeys.list.data).not.toBeNull());
  act(() => view.result.current.passkeys.openAdd());
  await act(async () => { await view.result.current.passkeys.onStepUp(event); });
  expect(view.result.current.passkeys.flow.step).toBe("create");
  const createBeforeClose = view.result.current.passkeys.onCreate;

  act(() => view.result.current.avail.recordOff());
  expect(view.result.current.passkeys.flow.step).toBe("list");
  expect(view.result.current.passkeys.backToList).toBe(1);

  await act(async () => { await createBeforeClose(event, "Passkey"); });
  expect(startPasskeyRegistration).not.toHaveBeenCalled();
  expect(view.result.current.passkeys.stepUp.active).toBeNull();
});

it("surfaces a foreign AbortError (e.g. refresh lock timeout) from startPasskeyRegistration when the create flow was not aborted", async () => {
  vi.mocked(startPasskeyRegistration).mockRejectedValueOnce(new DOMException("lock timeout", "AbortError"));
  const view = await toCreateStep();

  await act(async () => { await view.result.current.onCreate(event, "Passkey"); });

  expect(view.result.current.dialog.errors.forDialog("create")).toBeTruthy();
});
