import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { confirmTwoFactor, regenerateRecoveryCodes, startTwoFactor, turnOffTwoFactor } from "../../api/cluckwork";
import type { EnrolmentStart } from "../../api/cluckwork";
import { PROBLEM_TITLES, ApiError, isCredentialsSuperseded, isProblem } from "../../api/client";
import { useAuth } from "../../auth/useAuth";
import { useDialogAction } from "../../components/useDialogAction";
import { useTwoFactorStatus } from "../../auth/useTwoFactorStatus";
import i18n from "../../i18n";
import { useMe } from "../../session/SessionContext";
import { useRecoveryCodesSlot } from "../../auth/RecoveryCodesProvider";
import { useStepUpDialog } from "../../components/useStepUpDialog";
import type { Delivery } from "../../auth/RecoveryCodesProvider";

// #1277 — the Security section's two-factor authentication. Start,
// Regenerate and Turn off each step up in a dialog first; confirm is the
// enrolment screen's own form.
export type ProofAction = "start" | "regenerate" | "turn-off";
const SCOPES = ["start", "regenerate", "turn-off", "confirm"] as const;

// From this many recovery codes left, the section warns (#1274 decision 9).
export const LOW_RECOVERY_CODES = 2;

// What the section shows. The key and the URI live only in the step that
// shows them, and leave with it. New recovery codes go to the slot above the
// routes (RecoveryCodesProvider.tsx), never into this state.
export type Flow =
  | { step: "summary" }
  | { step: "scan"; enrolment: EnrolmentStart; replacing: boolean }
  | { step: "restart"; replacing: boolean; reason: "expired" | "attempts" | "session" };

const SUMMARY: Flow = { step: "summary" };

export function useTwoFactor({ passkeysOff, passkeysUnknown = false, onPasskeysOff, passkeysSettled = 0 }: {
  passkeysOff: boolean;
  passkeysUnknown?: boolean;
  onPasskeysOff: () => void;
  passkeysSettled?: number;
}) {
  const { isAuthenticated, email: tokenEmail, twoFactor: enrolled } = useAuth();
  const dialog = useDialogAction(SCOPES);
  const { busy, run, openDialog, dismissDialog } = dialog;
  const [flow, setFlow] = useState<Flow>(SUMMARY);
  // passkeysUnknown stays out of useStepUpDialog so a passkey step-up is not
  // blocked while GET /auth/passkeys is still loading.
  const stepUp = useStepUpDialog<{ kind: ProofAction }>({ ...dialog, passkeysOff, onPasskeysOff });
  const { active, prove } = stepUp;
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const slot = useRecoveryCodesSlot();
  // #1277/#1443 — reloaded each time a code-issuing request settles, when
  // passkeys are added/removed, and whenever the session's two_factor claim
  // changes.
  const status = useTwoFactorStatus(slot.settled, passkeysSettled);
  // #1281 — counts returns to the summary with no dialog to take focus (a
  // Cancel, or a Replace that issues no codes), so the screen can move focus
  // to where the user goes back to.
  const [backToSummary, setBackToSummary] = useState(0);
  const me = useMe();
  const email = tokenEmail ?? me?.email ?? "";

  // #308 — a code, a key or a recovery code never outlives the session.
  useEffect(() => {
    if (isAuthenticated) return;
    setCode("");
    setFlow(SUMMARY);
    for (const scope of SCOPES) dismissDialog(scope);
  }, [isAuthenticated, dismissDialog]);

  const { open, close } = stepUp;
  // #1443 — a stored passkey still counts as a second factor even where
  // passkeys cannot run, so turn-off is blocked whenever passkeys are off for a
  // user with stored passkeys: close any open Turn off dialog and never send.
  const turnOffBlocked = passkeysOff && (status.data?.passkeys ?? 0) > 0;
  const turnOffBlockedRef = useRef(turnOffBlocked);
  useLayoutEffect(() => { turnOffBlockedRef.current = turnOffBlocked; }, [turnOffBlocked]);

  useEffect(() => {
    if (!turnOffBlocked || active?.kind !== "turn-off") return;
    close();
    setBackToSummary((n) => n + 1);
  }, [turnOffBlocked, active?.kind, close]);

  const openProof = useCallback((next: ProofAction) => {
    if (next === "turn-off" && turnOffBlockedRef.current) return;
    open({ kind: next });
    setMessage(null);
  }, [open]);

  async function send(next: "start" | "turn-off", token: string, current: () => boolean) {
    if (next === "start") {
      // As the dialog does: replacing means the session proved two factors.
      const replacing = enrolled;
      const enrolment = await startTwoFactor(token);
      if (!current()) return;
      setCode("");
      openDialog("confirm");
      setFlow({ step: "scan", enrolment, replacing });
    } else {
      if (turnOffBlockedRef.current) {
        close();
        setBackToSummary((n) => n + 1);
        return;
      }
      await turnOffTwoFactor(token).catch((err: unknown) => {
        if (!isProblem(err, PROBLEM_TITLES.ownerCannotTurnOffTwoFactor, 403)) throw err;
        throw new Error(i18n.t(passkeysOff || passkeysUnknown ? "account:turnOffRequiredNoPasskey" : "account:turnOffRequired"));
      });
      // A 204 (two-factor was already off) rotates nothing, so neither the
      // claim nor a settle would reload the status; this does.
      status.retry();
      if (!current()) return;
      setMessage(i18n.t("account:turnedOffMessage"));
    }
    stepUp.close();
  }

  // dialogCurrent is the Regenerate dialog's session; delivery.live() is the
  // slot's request in this tab's session. Either can end without the other.
  async function regenerate(token: string, dialogCurrent: () => boolean, delivery: Delivery) {
    // Either refusal reloads the status through the slot: release ends the
    // request and the status reads again.
    const { recoveryCodes } = await regenerateRecoveryCodes(token).catch((err: unknown) => {
      // The status was stale (#1277 contract item 8).
      if (!isProblem(err, PROBLEM_TITLES.twoFactorNotEnabled, 409)) throw err;
      throw new Error(i18n.t("account:regenerateNotEnabled"));
    });
    // The old set no longer works, so a broken answer is said, not shown.
    if (!isCodeSet(recoveryCodes)) throw new Error(i18n.t("account:codesMissing"));
    // Before the dialogCurrent() check: the codes are shown even if the user
    // has left this page, because the old set no longer works.
    delivery.deliver(recoveryCodes, { regenerated: true, email });
    if (!dialogCurrent()) return;
    stepUp.close();
  }

  async function onProof(e: FormEvent) {
    e.preventDefault();
    const next = active?.kind;
    if (!next || busy) return;
    if (next === "turn-off" && turnOffBlockedRef.current) {
      close();
      setBackToSummary((n) => n + 1);
      return;
    }
    setMessage(null);
    await run(next, async (current) => {
      if (next !== "regenerate") {
        const token = await prove();
        if (!token || !current()) return;
        await send(next, token, current);
        return;
      }
      // Taken before the step-up proof, so the slot reads the session then,
      // and released however the request ends.
      const delivery = slot.expect();
      if (delivery === null) return;
      try {
        const token = await prove();
        // #1277 — a session that ended during the proof sends nothing: the
        // server would replace the set, and deliver would drop the only copy.
        if (!token || !current() || !delivery.live()) return;
        await regenerate(token, current, delivery);
      } finally {
        delivery.release();
      }
    }, { dialog: next });
  }

  async function onConfirm(e: FormEvent) {
    e.preventDefault();
    if (flow.step !== "scan" || busy) return;
    const { replacing } = flow;
    await run("confirm", async (current) => {
      const delivery = slot.expect();
      if (delivery === null) return;
      try {
        await confirmWith(delivery, current, replacing);
      } finally {
        delivery.release();
      }
    });
  }

  async function confirmWith(delivery: Delivery, current: () => boolean, replacing: boolean) {
    const typed = code;
    setCode("");
    let recoveryCodes: string[] | undefined;
    try {
      ({ recoveryCodes } = await confirmTwoFactor(typed));
    } catch (err) {
      // The fifth wrong code ended the enrolment, and every later confirm
      // answers 409. A stale session's enrolment is bound to the old epoch,
      // so it can only answer 409 too. Each way the user starts again.
      const attemptsLeft = err instanceof ApiError ? err.extensions.attemptsLeft : undefined;
      const reason = isProblem(err, PROBLEM_TITLES.enrolmentExpired, 409) ? "expired"
        : isCredentialsSuperseded(err) ? "session"
        : isProblem(err, PROBLEM_TITLES.enrolmentCodeIncorrect, 400) && attemptsLeft === 0 ? "attempts" : null;
      if (reason === null) throw incorrect(err, attemptsLeft);
      if (current()) setFlow({ step: "restart", replacing, reason });
      return;
    }
    // A first enrolment's answer carries the codes; without them the user is
    // enrolled with none to save, and Regenerate is the way out.
    if (!replacing && !isCodeSet(recoveryCodes)) throw new Error(i18n.t("account:codesMissing"));
    // Before the current() check, as regenerate does: the user is enrolled
    // now, so the codes are shown wherever the user has gone.
    if (isCodeSet(recoveryCodes)) delivery.deliver(recoveryCodes, { regenerated: false, email });
    if (!current()) return;
    setFlow(SUMMARY);
    if (isCodeSet(recoveryCodes)) return;
    setMessage(i18n.t("account:replacedMessage"));
    setBackToSummary((n) => n + 1);
  }

  function leaveFlow() {
    dismissDialog("confirm");
    setCode("");
    setFlow(SUMMARY);
    setBackToSummary((n) => n + 1);
  }

  return {
    status, flow, stepUp, code, setCode, message, dialog,
    openProof, onProof, onConfirm, leaveFlow, backToSummary,
  };
}

// An answer's codes, if it has any: a missing or empty list is no set.
const isCodeSet = (codes: string[] | undefined): codes is string[] => Array.isArray(codes) && codes.length > 0;

// A malformed code answers without a count (#1277 contract item 7).
function incorrect(err: unknown, attemptsLeft: unknown): unknown {
  if (!isProblem(err, PROBLEM_TITLES.enrolmentCodeIncorrect, 400)) return err;
  return new Error(typeof attemptsLeft === "number"
    ? i18n.t("account:codeIncorrectAttempts", { count: attemptsLeft })
    : i18n.t("account:codeIncorrect"));
}

export type TwoFactor = ReturnType<typeof useTwoFactor>;
