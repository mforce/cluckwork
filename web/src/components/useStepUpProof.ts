import { IncorrectAuthenticatorCodeError, isAuthenticatorCode } from "../lib/secondFactorMessage";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { PROBLEM_TITLES, isProblem, stepUp } from "../api/client";
import type { PasskeyAnswer, StepUpInput } from "../api/client";
import { assertStepUpPasskey, passkeyBlockReason, PasskeyCancelledError } from "../auth/passkey";
import type { PasskeyBlockReason } from "../auth/passkey";
import { useAuth } from "../auth/useAuth";

// #1443 — the one step-up proof state machine shared by every step-up dialog,
// /connect, and change-password. A passkey user confirms in one step with
// their passkey; a user with both passkey and authenticator app can switch to
// password + code (or code on change-password); when a passkey cannot run here
// (ipHost, browser, off), an app user sees password + code alone and a
// passkey-only user sees an unavailable warning with submit disabled.
type StepUpProofState =
  | { kind: "passkey" }
  | { kind: "password"; password: string; code: string; needsCode: boolean }
  | { kind: "unavailable"; reason: PasskeyBlockReason };

type StepUpPasskeyState =
  | { kind: "passkey" }
  | { kind: "password"; code: string; needsCode: boolean }
  | { kind: "unavailable"; reason: PasskeyBlockReason };

// Display-only slice for components that render the proof (ConfirmItsYou,
// StepUpProofFields, step-up dialogs) so they cannot call prove() or assertPasskey().
export interface StepUpProofView {
  state: StepUpProofState;
  otherMethod: "passkey" | "password" | null;
  canSubmit: boolean;
  describedBy: string | undefined;
  setPassword: (value: string) => void;
  setCode: (value: string) => void;
  switchMethod: () => void;
}

export interface StepUpProofHandle extends StepUpProofView {
  reset: () => void;
  prove: () => Promise<string | null>;
}

export interface StepUpPasskeyHandle extends Omit<StepUpProofView, "state" | "setPassword"> {
  state: StepUpPasskeyState;
  reset: () => void;
  assertPasskey: () => Promise<PasskeyAnswer | null>;
}

interface StepUpProofOptions {
  passkeysOff: boolean;
  onPasskeysOff: () => void;
  onSwitch?: () => void;
}

function useStepUpProofCore({
  passkeysOff,
  onPasskeysOff,
  onSwitch,
}: StepUpProofOptions) {
  const unavailableId = useId();
  const { isAuthenticated, twoFactor, hasPasskey } = useAuth();
  const [choice, setChoice] = useState<"passkey" | "password">("passkey");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const proveGenRef = useRef(0);

  const reset = useCallback(() => {
    proveGenRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setChoice("passkey");
    setPassword("");
    setCode("");
  }, []);

  const switchMethod = useCallback(() => {
    proveGenRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setChoice((prev) => (prev === "passkey" ? "password" : "passkey"));
    setPassword("");
    setCode("");
    onSwitch?.();
  }, [onSwitch]);

  useEffect(() => () => {
    proveGenRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  // Resets on sign-out only: a step-up's own 401 refresh changes credentialKey while the proof is in flight, and the server checks every grant against the current credentials.
  useEffect(() => {
    if (!isAuthenticated) reset();
  }, [isAuthenticated, reset]);

  const blocked = hasPasskey ? passkeyBlockReason(passkeysOff) : null;

  let state: StepUpProofState;
  let otherMethod: "passkey" | "password" | null = null;
  if (!hasPasskey) {
    state = { kind: "password", password, code, needsCode: twoFactor };
  } else if (blocked !== null) {
    state = twoFactor
      ? { kind: "password", password, code, needsCode: true }
      : { kind: "unavailable", reason: blocked };
  } else if (choice === "passkey" || !twoFactor) {
    state = { kind: "passkey" };
    otherMethod = twoFactor ? "password" : null;
  } else {
    state = { kind: "password", password, code, needsCode: true };
    otherMethod = "passkey";
  }

  const canSubmit = state.kind !== "unavailable";
  const describedBy = state.kind === "unavailable" ? unavailableId : undefined;

  async function runAssertPasskey(startedGen: number): Promise<PasskeyAnswer | null> {
    if (state.kind !== "passkey") return null;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const answer = await assertStepUpPasskey(controller.signal);
      if (controller.signal.aborted || proveGenRef.current !== startedGen) return null;
      if (answer === null) throw new PasskeyCancelledError();
      return answer;
    } catch (err) {
      if (controller.signal.aborted || proveGenRef.current !== startedGen) return null;
      if (isProblem(err, PROBLEM_TITLES.passkeysOff, 404)) {
        onPasskeysOff();
        return null;
      }
      throw err;
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function assertPasskey(): Promise<PasskeyAnswer | null> {
    if (state.kind !== "passkey") return Promise.resolve(null);
    return runAssertPasskey(++proveGenRef.current);
  }

  return {
    state, otherMethod, canSubmit, describedBy, setPassword, setCode, switchMethod, reset,
    runAssertPasskey, assertPasskey, onPasskeysOff, proveGenRef,
  };
}

export function useStepUpProof(options: StepUpProofOptions): StepUpProofHandle {
  const {
    state, otherMethod, canSubmit, describedBy, setPassword, setCode, switchMethod, reset,
    runAssertPasskey, onPasskeysOff, proveGenRef,
  } = useStepUpProofCore(options);

  async function prove(): Promise<string | null> {
    if (state.kind === "unavailable") return null;
    const startedGen = ++proveGenRef.current;
    let input: StepUpInput;
    if (state.kind === "passkey") {
      const answer = await runAssertPasskey(startedGen);
      if (!answer || proveGenRef.current !== startedGen) return null;
      input = { passkey: answer };
    } else {
      input = state.code ? { password: state.password, code: state.code } : { password: state.password };
      setPassword("");
      setCode("");
    }
    try {
      const grant = await stepUp(input);
      if (proveGenRef.current !== startedGen) return null;
      return grant.token;
    } catch (err) {
      if (proveGenRef.current !== startedGen) return null;
      if ("passkey" in input && isProblem(err, PROBLEM_TITLES.passkeysOff, 404)) {
        onPasskeysOff();
        return null;
      }
      if (isProblem(err, PROBLEM_TITLES.secondFactorIncorrect) &&
        "code" in input && isAuthenticatorCode(input.code)) {
        throw new IncorrectAuthenticatorCodeError(err);
      }
      throw err;
    }
  }

  return { state, otherMethod, canSubmit, describedBy, setPassword, setCode, switchMethod, reset, prove };
}

// Direct passkey assertion handle for change-password only, which submits the
// assertion straight to /auth/change-password instead of minting a step-up grant.
export function useStepUpPasskey(options: StepUpProofOptions): StepUpPasskeyHandle {
  const {
    state, otherMethod, canSubmit, describedBy, setCode, switchMethod, reset, assertPasskey,
  } = useStepUpProofCore(options);
  const passkeyState: StepUpPasskeyState = state.kind === "password"
    ? { kind: "password", code: state.code, needsCode: state.needsCode }
    : state;
  return { state: passkeyState, otherMethod, canSubmit, describedBy, setCode, switchMethod, reset, assertPasskey };
}
