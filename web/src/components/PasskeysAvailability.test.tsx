import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listPasskeys } from "../api/cluckwork";
import { resetAuthStub } from "../test/passkeys";
import { PASSKEYS_CHECK_TIMEOUT_MS, PasskeysAvailabilityProvider, usePasskeysAvailability } from "./PasskeysAvailability";

const auth = vi.hoisted(() => ({
  isAuthenticated: true,
  twoFactor: false,
  hasPasskey: false,
  credentialKey: "u1:1" as string | null,
}));
vi.mock("../auth/useAuth", () => ({ useAuth: () => auth }));
vi.mock("../api/cluckwork", () => ({ listPasskeys: vi.fn() }));

const mockListPasskeys = vi.mocked(listPasskeys);
const wrapper = ({ children }: { children: ReactNode }) => (
  <PasskeysAvailabilityProvider>{children}</PasskeysAvailabilityProvider>
);

beforeEach(() => {
  vi.resetAllMocks();
  resetAuthStub(auth);
});

describe("PasskeysAvailabilityProvider", () => {
  it("reads listPasskeys at most once per sign-in, resets on sign-out and credential change, and stays null on failure", async () => {
    mockListPasskeys.mockResolvedValueOnce({ enabled: true, passkeys: [] });
    const view = renderHook(() => usePasskeysAvailability(), { wrapper });
    expect(view.result.current.enabled).toBeNull();
    expect(mockListPasskeys).not.toHaveBeenCalled();

    // Repeated ensureChecked calls within one session issue a single request.
    act(() => {
      view.result.current.ensureChecked();
      view.result.current.ensureChecked();
    });
    await waitFor(() => expect(view.result.current.enabled).toBe(true));
    expect(mockListPasskeys).toHaveBeenCalledTimes(1);

    act(() => view.result.current.ensureChecked());
    await Promise.resolve();
    expect(mockListPasskeys).toHaveBeenCalledTimes(1);

    // A credentialKey change drops the previous result until checked again.
    mockListPasskeys.mockResolvedValueOnce({ enabled: false, passkeys: [] });
    auth.credentialKey = "u1:2";
    view.rerender();
    expect(view.result.current.enabled).toBeNull();
    act(() => view.result.current.ensureChecked());
    await waitFor(() => expect(view.result.current.enabled).toBe(false));
    expect(mockListPasskeys).toHaveBeenCalledTimes(2);

    // Sign-out clears the cache so signing back in as the same user does not auto-fetch or reuse stale state.
    act(() => {
      view.result.current.recordOff();
    });
    expect(view.result.current.enabled).toBe(false);

    auth.isAuthenticated = false;
    view.rerender();
    expect(view.result.current.enabled).toBeNull();

    mockListPasskeys.mockRejectedValueOnce(new Error("offline"));
    auth.isAuthenticated = true;
    view.rerender();
    expect(view.result.current.enabled).toBeNull();
    expect(mockListPasskeys).toHaveBeenCalledTimes(2);
    act(() => view.result.current.ensureChecked());
    await waitFor(() => expect(mockListPasskeys).toHaveBeenCalledTimes(3));
    expect(view.result.current.enabled).toBeNull();
  });

  it("reuses loadList without fetching again, and recordOff overrides enabled: true until credentialKey changes", async () => {
    mockListPasskeys.mockResolvedValue({ enabled: true, passkeys: [] });
    const view = renderHook(() => usePasskeysAvailability(), { wrapper });

    await act(async () => {
      await view.result.current.loadList(new AbortController().signal);
    });
    expect(view.result.current.enabled).toBe(true);
    expect(mockListPasskeys).toHaveBeenCalledTimes(1);

    act(() => view.result.current.ensureChecked());
    await Promise.resolve();
    expect(mockListPasskeys).toHaveBeenCalledTimes(1);

    // A later failed loadList preserves an already-known boolean answer for the same session.
    mockListPasskeys.mockRejectedValueOnce(new Error("500"));
    await act(async () => {
      await expect(view.result.current.loadList(new AbortController().signal)).rejects.toThrow("500");
    });
    expect(view.result.current.enabled).toBe(true);

    // Runtime 404 Passkeys.Off wins even if a subsequent loadList answers enabled: true for the same session.
    act(() => view.result.current.recordOff());
    expect(view.result.current.enabled).toBe(false);
    await act(async () => {
      await view.result.current.loadList(new AbortController().signal);
    });
    expect(view.result.current.enabled).toBe(false);

    // Next credential change clears the off latch.
    auth.credentialKey = "u1:2";
    view.rerender();
    expect(view.result.current.enabled).toBeNull();
    await act(async () => {
      await view.result.current.loadList(new AbortController().signal);
    });
    expect(view.result.current.enabled).toBe(true);
  });

  it("throws outside PasskeysAvailabilityProvider and starts no fetch or timer on an already-aborted signal", async () => {
    expect(() => renderHook(() => usePasskeysAvailability())).toThrow(
      "usePasskeysAvailability needs a PasskeysAvailabilityProvider above it.",
    );

    vi.useFakeTimers();
    try {
      const view = renderHook(() => usePasskeysAvailability(), { wrapper });
      await expect(view.result.current.loadList(AbortSignal.abort())).rejects.toThrow();
      expect(mockListPasskeys).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
      view.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports settled false until the read answers, fails, or times out, and aborts a hung request at the timeout", async () => {
    vi.useFakeTimers();
    try {
      let capturedSignal: AbortSignal | undefined;
      mockListPasskeys.mockImplementationOnce((signal) => {
        capturedSignal = signal;
        return new Promise(() => {});
      });
      const view = renderHook(() => usePasskeysAvailability(), { wrapper });
      expect(view.result.current.settled).toBe(false);

      act(() => view.result.current.ensureChecked());
      expect(mockListPasskeys).toHaveBeenCalledTimes(1);
      expect(capturedSignal?.aborted).toBe(false);
      expect(view.result.current.settled).toBe(false);

      await act(async () => { await vi.advanceTimersByTimeAsync(PASSKEYS_CHECK_TIMEOUT_MS); });
      expect(capturedSignal?.aborted).toBe(true);
      expect(view.result.current.settled).toBe(true);
      expect(view.result.current.enabled).toBeNull();
      view.unmount();

      // Unmounting, signing out, and changing credentialKey while a check is pending each
      // abort listPasskeys and clear the 3 s timer so no orphan timer leaks.
      let unmountSignal: AbortSignal | undefined;
      mockListPasskeys.mockImplementationOnce((signal) => {
        unmountSignal = signal;
        return new Promise(() => {});
      });
      const pending = renderHook(() => usePasskeysAvailability(), { wrapper });
      act(() => pending.result.current.ensureChecked());
      expect(unmountSignal?.aborted).toBe(false);
      expect(vi.getTimerCount()).toBe(1);
      pending.unmount();
      expect(unmountSignal?.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);

      let signOutSignal: AbortSignal | undefined;
      mockListPasskeys.mockImplementationOnce((signal) => {
        signOutSignal = signal;
        return new Promise(() => {});
      });
      const signedIn = renderHook(() => usePasskeysAvailability(), { wrapper });
      act(() => signedIn.result.current.ensureChecked());
      expect(vi.getTimerCount()).toBe(1);
      auth.isAuthenticated = false;
      signedIn.rerender();
      expect(signOutSignal?.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
      signedIn.unmount();

      auth.isAuthenticated = true;
      let credSignal: AbortSignal | undefined;
      mockListPasskeys.mockImplementationOnce((signal) => {
        credSignal = signal;
        return new Promise(() => {});
      });
      const credView = renderHook(() => usePasskeysAvailability(), { wrapper });
      act(() => credView.result.current.ensureChecked());
      expect(vi.getTimerCount()).toBe(1);
      auth.credentialKey = "u1:2";
      credView.rerender();
      expect(credSignal?.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
      credView.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
