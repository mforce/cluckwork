import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useDialogAction } from "./useDialogAction";
import { useStepUpDialog } from "./useStepUpDialog";

const auth = vi.hoisted(() => ({ isAuthenticated: true, twoFactor: false, hasPasskey: false, credentialKey: "u1:1" }));
vi.mock("../auth/useAuth", () => ({ useAuth: () => auth }));

// #1466 r5 (Gemini P3-1) — opening one dialog straight after another, with
// no close between, starts with no proof.
it("opens with no proof from the dialog it replaces", () => {
  auth.isAuthenticated = true;
  const view = renderHook(() => useStepUpDialog<{ kind: "a" | "b" }>({ ...useDialogAction(["a", "b"]), passkeysOff: false, onPasskeysOff: vi.fn() }));
  act(() => view.result.current.open({ kind: "a" }));
  act(() => view.result.current.proof.setPassword(crypto.randomUUID()));

  act(() => view.result.current.open({ kind: "b" }));

  expect(view.result.current.proof.state).toEqual({ kind: "password", password: "", code: "", needsCode: false });
});

// #1466 r1 — the hook ends its own open dialog's session on logout, so a
// caller that relies on it alone sees current() false for an attempt that
// was in flight when the session ended.
it("ends the open dialog's session when the session ends", async () => {
  auth.isAuthenticated = true;
  const view = renderHook(() => {
    const dialog = useDialogAction(["remove"]);
    return { dialog, stepUp: useStepUpDialog<{ kind: "remove" }>({ ...dialog, passkeysOff: false, onPasskeysOff: vi.fn() }) };
  });
  act(() => view.result.current.stepUp.open({ kind: "remove" }));
  let answer!: () => void;
  const waiting = new Promise<void>((resolve) => { answer = resolve; });
  let attempt!: Promise<boolean | undefined>;
  act(() => {
    attempt = view.result.current.dialog.run("remove", async (current) => {
      await waiting;
      return current();
    }, { dialog: "remove" });
  });

  auth.isAuthenticated = false;
  view.rerender();
  await act(async () => { answer(); });

  expect(await attempt).toBe(false);
  expect(view.result.current.stepUp.active).toBeNull();
});
