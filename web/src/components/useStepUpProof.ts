import { useCallback, useEffect, useRef, useState } from "react";
import { isProblem, stepUp } from "../api/client";
import type { StepUpInput } from "../api/client";
import { assertStepUpPasskey, passkeyBlockReason, PasskeyCancelledError } from "../auth/passkey";
import type { PasskeyBlockReason } from "../auth/passkey";
import { useAuth } from "../auth/useAuth";

// #1443 — the one step-up proof state machine shared by every step-up dialog
// and /connect. A passkey user confirms in one step with their passkey; a user
// with both passkey and authenticator app can switch to password + code; when
// a passkey cannot run here (ipHost, browser, off), an app user sees password
// + code alone and a passkey-only user sees an unavailable warning with submit
// disabled.
export type StepUpProofState =
  | { kind: "passkey" }
  | { kind: "password"; password: string; code: string; needsCode: boolean }
  | { kind: "unavailable"; reason: PasskeyBlockReason };

export interface StepUpProofHandle {
  state: StepUpProofState;
  otherMethod: "passkey" | "password" | null;
  canSubmit: boolean;
  setPassword: (value: string) => void;
  setCode: (value: string) => void;
  switchMethod: () => void;
  reset: () => void;
  prove: () => Promise<string | null>;
}

export function useStepUpProof({
  passkeysOff = false,
  onPasskeysOff,
  onSwitch,
}: {
  passkeysOff?: boolean;
  onPasskeysOff?: () => void;
  onSwitch?: () => void;
} = {}): StepUpProofHandle {
  const { isAuthenticated, twoFactor, hasPasskey, credentialKey } = useAuth();
  const [choice, setChoice] = useState<"passkey" | "password">("passkey");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [runtimeOffKey, setRuntimeOffKey] = useState<string | null | undefined>(undefined);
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

  useEffect(() => {
    if (!isAuthenticated) reset();
  }, [isAuthenticated, reset]);

  const blocked = hasPasskey ? passkeyBlockReason(passkeysOff || runtimeOffKey === credentialKey) : null;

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

  async function prove(): Promise<string | null> {
    if (state.kind === "unavailable") return null;
    const startedGen = proveGenRef.current;
    let controller: AbortController | null = null;
    try {
      let input: StepUpInput;
      if (state.kind === "passkey") {
        abortRef.current?.abort();
        controller = new AbortController();
        abortRef.current = controller;
        const answer = await assertStepUpPasskey(controller.signal);
        if (controller.signal.aborted || proveGenRef.current !== startedGen) return null;
        if (answer === null) throw new PasskeyCancelledError();
        input = { passkey: answer };
      } else {
        input = state.code ? { password: state.password, code: state.code } : { password: state.password };
        setPassword("");
        setCode("");
      }
      const grant = await stepUp(input);
      if (proveGenRef.current !== startedGen) return null;
      return grant.token;
    } catch (err) {
      if (proveGenRef.current !== startedGen) return null;
      if (state.kind === "passkey" && isProblem(err, 404, "Passkeys.Off")) {
        setRuntimeOffKey(credentialKey);
        onPasskeysOff?.();
        return null;
      }
      throw err;
    } finally {
      if (controller && abortRef.current === controller) abortRef.current = null;
    }
  }

  return { state, otherMethod, canSubmit, setPassword, setCode, switchMethod, reset, prove };
}
