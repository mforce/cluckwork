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

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setChoice("passkey");
    setPassword("");
    setCode("");
  }, []);

  const switchMethod = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setChoice((prev) => (prev === "passkey" ? "password" : "passkey"));
    setPassword("");
    setCode("");
    onSwitch?.();
  }, [onSwitch]);

  useEffect(() => () => {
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
    let input: StepUpInput;
    if (state.kind === "passkey") {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const answer = await assertStepUpPasskey(controller.signal);
        if (controller.signal.aborted) return null;
        if (answer === null) throw new PasskeyCancelledError();
        input = { passkey: answer };
      } catch (err) {
        if (isProblem(err, 404, "Passkeys.Off")) {
          setRuntimeOffKey(credentialKey);
          onPasskeysOff?.();
          return null;
        }
        throw err;
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    } else {
      input = state.code ? { password: state.password, code: state.code } : { password: state.password };
      setPassword("");
      setCode("");
    }
    try {
      return (await stepUp(input)).token;
    } catch (err) {
      if ("passkey" in input && isProblem(err, 404, "Passkeys.Off")) {
        setRuntimeOffKey(credentialKey);
        onPasskeysOff?.();
        return null;
      }
      throw err;
    }
  }

  return { state, otherMethod, canSubmit, setPassword, setCode, switchMethod, reset, prove };
}
