import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listPasskeys } from "../api/cluckwork";
import { resetAuthStub } from "../test/passkeys";
import { PasskeysAvailabilityProvider } from "./PasskeysAvailability";
import { usePasskeysEnabled } from "./usePasskeysEnabled";

const auth = vi.hoisted(() => ({
  isAuthenticated: true,
  twoFactor: false,
  hasPasskey: false,
  userId: "u1" as string | null,
  credentialKey: "u1:1" as string | null,
}));
vi.mock("../auth/useAuth", () => ({ useAuth: () => auth }));
vi.mock("../api/cluckwork", () => ({ listPasskeys: vi.fn() }));

const mockListPasskeys = vi.mocked(listPasskeys);
const wrapper = PasskeysAvailabilityProvider;

beforeEach(() => {
  vi.resetAllMocks();
  resetAuthStub(auth);
  auth.userId = "u1";
});

describe("usePasskeysEnabled", () => {
  it("does not call listPasskeys when the token has no passkey claim", async () => {
    auth.hasPasskey = false;
    const view = renderHook(() => usePasskeysEnabled(), { wrapper });
    view.rerender();
    await Promise.resolve();

    expect(mockListPasskeys).not.toHaveBeenCalled();
    expect(view.result.current.passkeysOff).toBe(false);
  });

  it("calls listPasskeys at most once per sign-in, keeps it across credential changes, and reads again for a new sign-in", async () => {
    auth.hasPasskey = true;
    mockListPasskeys.mockResolvedValue({ enabled: true, passkeys: [] });

    const view = renderHook(() => usePasskeysEnabled(), { wrapper });
    await waitFor(() => expect(mockListPasskeys).toHaveBeenCalledTimes(1));

    // Re-renders and credential changes within the same sign-in make no second request.
    view.rerender();
    auth.credentialKey = "u1:2";
    view.rerender();
    await Promise.resolve();
    expect(mockListPasskeys).toHaveBeenCalledTimes(1);
    expect(view.result.current.passkeysOff).toBe(false);

    // A new sign-in reads once again.
    mockListPasskeys.mockResolvedValueOnce({ enabled: false, passkeys: [] });
    auth.isAuthenticated = false;
    view.rerender();
    auth.isAuthenticated = true;
    view.rerender();
    await waitFor(() => expect(view.result.current.passkeysOff).toBe(true));
    expect(mockListPasskeys).toHaveBeenCalledTimes(2);
  });

  it("keeps a runtime 404 Passkeys.Off across credential changes until the next sign-in", async () => {
    auth.hasPasskey = true;
    mockListPasskeys.mockResolvedValue({ enabled: true, passkeys: [] });

    const view = renderHook(() => usePasskeysEnabled(), { wrapper });
    await waitFor(() => expect(mockListPasskeys).toHaveBeenCalledTimes(1));
    expect(view.result.current.passkeysOff).toBe(false);

    act(() => view.result.current.markPasskeysOff());
    expect(view.result.current.passkeysOff).toBe(true);

    // A credential change in the same sign-in keeps the runtime-off mark.
    auth.credentialKey = "u1:2";
    view.rerender();
    await Promise.resolve();
    expect(view.result.current.passkeysOff).toBe(true);
    expect(mockListPasskeys).toHaveBeenCalledTimes(1);

    // Sign-out and a new sign-in clears the previous sign-in's runtime-off mark.
    auth.isAuthenticated = false;
    view.rerender();
    auth.isAuthenticated = true;
    view.rerender();
    await waitFor(() => expect(mockListPasskeys).toHaveBeenCalledTimes(2));
    expect(view.result.current.passkeysOff).toBe(false);
  });

  it("fails open when listPasskeys rejects, and aborts in-flight fetch on provider unmount", async () => {
    auth.hasPasskey = true;
    mockListPasskeys.mockRejectedValueOnce(new Error("offline"));

    const failed = renderHook(() => usePasskeysEnabled(), { wrapper });
    await waitFor(() => expect(mockListPasskeys).toHaveBeenCalledTimes(1));
    expect(failed.result.current.passkeysOff).toBe(false);
    failed.unmount();

    let captured: AbortSignal | undefined;
    mockListPasskeys.mockImplementationOnce((signal) => {
      captured = signal;
      return new Promise(() => {});
    });
    const pending = renderHook(() => usePasskeysEnabled(), { wrapper });
    await waitFor(() => expect(captured).toBeDefined());
    pending.unmount();
    expect(captured?.aborted).toBe(true);
  });
});
