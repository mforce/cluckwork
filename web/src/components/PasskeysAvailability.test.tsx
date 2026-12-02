import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listPasskeys } from "../api/cluckwork";
import { resetAuthStub } from "../test/passkeys";
import { PasskeysAvailabilityProvider, usePasskeysAvailability } from "./PasskeysAvailability";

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
      view.result.current.recordEnabled(true);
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

  it("reuses recordEnabled without fetching, and recordOff overrides enabled: true until credentialKey changes", async () => {
    const view = renderHook(() => usePasskeysAvailability(), { wrapper });

    act(() => view.result.current.recordEnabled(true));
    expect(view.result.current.enabled).toBe(true);

    act(() => view.result.current.ensureChecked());
    await Promise.resolve();
    expect(mockListPasskeys).not.toHaveBeenCalled();

    // Runtime 404 Passkeys.Off wins even if recordEnabled(true) arrives again for the same session.
    act(() => view.result.current.recordOff());
    expect(view.result.current.enabled).toBe(false);
    act(() => view.result.current.recordEnabled(true));
    expect(view.result.current.enabled).toBe(false);

    // Next credential change clears the off latch.
    auth.credentialKey = "u1:2";
    view.rerender();
    expect(view.result.current.enabled).toBeNull();
    act(() => view.result.current.recordEnabled(true));
    expect(view.result.current.enabled).toBe(true);
  });
});
