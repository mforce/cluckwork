import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listPasskeys } from "../api/cluckwork";
import type { PasskeyList } from "../api/cluckwork";
import { resetAuthStub } from "../test/passkeys";
import { PASSKEYS_CHECK_TIMEOUT_MS, PasskeysAvailabilityProvider, usePasskeysAvailability } from "./PasskeysAvailability";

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
const wrapper = ({ children }: { children: ReactNode }) => (
  <PasskeysAvailabilityProvider>{children}</PasskeysAvailabilityProvider>
);

beforeEach(() => {
  vi.resetAllMocks();
  resetAuthStub(auth);
  auth.userId = "u1";
});

describe("PasskeysAvailabilityProvider", () => {
  it("reads listPasskeys at most once per sign-in, keeps it across a credential change, resets on sign-out or user change, and stays null on failure", async () => {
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

    // A credential change for the same sign-in keeps the session's answer with no extra read.
    auth.credentialKey = "u1:2";
    view.rerender();
    expect(view.result.current.enabled).toBe(true);
    act(() => view.result.current.ensureChecked());
    await Promise.resolve();
    expect(mockListPasskeys).toHaveBeenCalledTimes(1);

    // A different user starts with no answer until checked again.
    mockListPasskeys.mockResolvedValueOnce({ enabled: false, passkeys: [] });
    auth.userId = "u2";
    auth.credentialKey = "u2:1";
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

  it("reuses loadList without fetching again, and recordOff overrides enabled: true across credential changes until sign-out", async () => {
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

    // Runtime 404 Passkeys.Off wins even if a subsequent loadList answers enabled: true or credentialKey changes.
    act(() => view.result.current.recordOff());
    expect(view.result.current.enabled).toBe(false);
    auth.credentialKey = "u1:2";
    view.rerender();
    expect(view.result.current.enabled).toBe(false);
    await act(async () => {
      await view.result.current.loadList(new AbortController().signal);
    });
    expect(view.result.current.enabled).toBe(false);

    // Sign-out and a new sign-in clears the off latch.
    auth.isAuthenticated = false;
    view.rerender();
    auth.isAuthenticated = true;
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
      let userSignal: AbortSignal | undefined;
      mockListPasskeys.mockImplementationOnce((signal) => {
        userSignal = signal;
        return new Promise(() => {});
      });
      const userView = renderHook(() => usePasskeysAvailability(), { wrapper });
      act(() => userView.result.current.ensureChecked());
      expect(vi.getTimerCount()).toBe(1);
      auth.userId = "u2";
      userView.rerender();
      expect(userSignal?.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
      userView.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("recordOff clears the 3 s check timer without aborting an in-flight list read, and aborting the last list waiter afterwards aborts immediately with 0 timers", async () => {
    vi.useFakeTimers();
    try {
      // Part 1: recordOff while loadList + ensureChecked share an entry keeps list fetch alive and clears timer.
      let resolveList!: (v: PasskeyList) => void;
      let listSignal: AbortSignal | undefined;
      mockListPasskeys.mockImplementationOnce((signal) => {
        listSignal = signal;
        return new Promise((r) => { resolveList = r; });
      });
      const view = renderHook(() => usePasskeysAvailability(), { wrapper });
      const c1 = new AbortController();
      let pendingList!: Promise<unknown>;
      act(() => {
        pendingList = view.result.current.loadList(c1.signal);
        view.result.current.ensureChecked();
      });
      expect(vi.getTimerCount()).toBe(1);

      act(() => view.result.current.recordOff());
      expect(vi.getTimerCount()).toBe(0);
      expect(listSignal?.aborted).toBe(false);

      const pk = { id: "pk-1", name: "YubiKey", createdAt: "2026-01-01T00:00:00Z", lastUsedAt: null, synced: false, address: null };
      await act(async () => {
        resolveList({ enabled: true, passkeys: [pk] });
        await expect(pendingList).resolves.toEqual({ enabled: true, passkeys: [pk] });
      });
      expect(view.result.current.enabled).toBe(false);
      view.unmount();

      // Part 2: after recordOff clears the check waiter, aborting the sole list waiter aborts the fetch immediately.
      let unmountSignal: AbortSignal | undefined;
      mockListPasskeys.mockImplementationOnce((signal) => {
        unmountSignal = signal;
        return new Promise(() => {});
      });
      const view2 = renderHook(() => usePasskeysAvailability(), { wrapper });
      const c2 = new AbortController();
      let abandoned!: Promise<unknown>;
      act(() => {
        abandoned = view2.result.current.loadList(c2.signal);
        view2.result.current.ensureChecked();
      });
      expect(vi.getTimerCount()).toBe(1);

      act(() => view2.result.current.recordOff());
      expect(vi.getTimerCount()).toBe(0);
      expect(unmountSignal?.aborted).toBe(false);

      await act(async () => {
        c2.abort();
        await expect(abandoned).rejects.toThrow();
      });
      expect(unmountSignal?.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
      view2.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
