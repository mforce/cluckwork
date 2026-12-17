import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { PROBLEM_TITLES, isProblem, refreshTokens } from "../../api/client";
import { registerPasskey, removePasskey, renamePasskey, startPasskeyRegistration } from "../../api/cluckwork";
import { currentUserHasPasskey } from "../../auth/claims";
import { createPasskey, passkeysSupported } from "../../auth/passkey";
import type { Passkey } from "../../api/cluckwork";
import { useAuth } from "../../auth/useAuth";
import { useDialogAction } from "../../components/useDialogAction";
import { useLatestLoad } from "../../components/useLatestLoad";
import { usePasskeysAvailability } from "../../components/PasskeysAvailability";
import i18n from "../../i18n";
import { useStepUpDialog } from "../../components/useStepUpDialog";

// #1284 — the Security section's passkeys (record 1282). Add steps up first,
// then names the passkey and runs the browser's ceremony (#1283
// "Registration A"); Remove steps up in its dialog; Rename needs no step-up.
const SCOPES = ["add", "remove", "rename", "create"] as const;

// The create step after the step-up. Its grant is spent by the finish
// whatever it answers, so a sent finish leaves the step "spent", and the next
// try steps up again; a browser cancel sends nothing and keeps the grant.
type CreatePhase = { phase: "ready" | "cancelled"; grant: string } | { phase: "spent" };
export type CreateStep = { step: "create" } & CreatePhase;

export type PasskeyFlow =
  | { step: "list" }
  | CreateStep
  | { step: "created"; name: string }
  | { step: "unsupported" };

const LIST: PasskeyFlow = { step: "list" };

// The browser's refusals, as the create step says them. NotAllowedError, a
// cancel or a timeout, is not one: the step shows it as a cancel.
function browserError(err: unknown): Error {
  const exists = err instanceof DOMException && err.name === "InvalidStateError";
  return new Error(i18n.t(exists ? "account:passkeyExists" : "account:passkeyFailed"));
}

// Add's and Remove's step-up, with the passkey Remove acts on.
type PasskeyStepUp = { kind: "add" } | { kind: "remove"; passkey: Passkey };

export function usePasskeys() {
  const { isAuthenticated, userId, twoFactor: enrolled, credentialKey } = useAuth();
  const { enabled, loadList, recordOff } = usePasskeysAvailability();
  const dialog = useDialogAction(SCOPES);
  const { busy, run, openDialog, dismissDialog } = dialog;
  // #1443 — tag the loaded list with its user so an in-place user swap or
  // synchronous sign-out/sign-in never shows one user's passkeys to another.
  const rawList = useLatestLoad([isAuthenticated, userId, credentialKey], async (signal) =>
    isAuthenticated ? { userId, data: await loadList(signal) } : null,
  );
  const list = {
    ...rawList,
    data: isAuthenticated && rawList.data !== null && rawList.data.userId === userId ? rawList.data.data : null,
  };
  const passkeysOff = enabled === false;
  const stepUp = useStepUpDialog<PasskeyStepUp>({
    ...dialog,
    passkeysOff,
    onPasskeysOff: recordOff,
  });
  const { active: stepUpActive, close: closeStepUp } = stepUp;
  const passkeysOffRef = useRef(passkeysOff);
  useLayoutEffect(() => { passkeysOffRef.current = passkeysOff; }, [passkeysOff]);
  const createAbortRef = useRef<AbortController | null>(null);
  const abortCreate = useCallback(() => {
    createAbortRef.current?.abort();
    createAbortRef.current = null;
  }, []);
  const [flow, setFlow] = useState<PasskeyFlow>(LIST);
  const [renaming, setRenaming] = useState<Passkey | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Counts returns from the flow to the list, so the page can move focus to
  // where the user comes back: the control that started the flow is gone.
  const [backToList, setBackToList] = useState(0);
  // Bumped after a passkey is registered so sibling Security panels (two-factor
  // status) reload the current passkey count (removal reloads via credentialKey).
  const [settled, setSettled] = useState(0);

  useEffect(() => abortCreate, [abortCreate]);

  // #308 — a grant never outlives the session.
  useEffect(() => {
    if (isAuthenticated) return;
    abortCreate();
    setFlow(LIST);
    setRenaming(null);
    for (const scope of SCOPES) dismissDialog(scope);
  }, [isAuthenticated, abortCreate, dismissDialog]);

  // #1443 — once passkeys are off at this web address, an open Add passkey
  // dialog or create flow ends immediately (Remove and Rename keep working).
  useEffect(() => {
    if (!passkeysOff) return;
    let ended = false;
    if (stepUpActive?.kind === "add") {
      closeStepUp();
      ended = true;
    }
    if (flow.step === "create") {
      abortCreate();
      dismissDialog("create");
      setFlow(LIST);
      ended = true;
    }
    if (ended) setBackToList((n) => n + 1);
  }, [passkeysOff, stepUpActive?.kind, closeStepUp, flow.step, abortCreate, dismissDialog]);

  function openAdd() {
    if (passkeysOffRef.current) return;
    setMessage(null);
    if (!passkeysSupported()) {
      setFlow({ step: "unsupported" });
      return;
    }
    stepUp.open({ kind: "add" });
  }

  function openRemove(passkey: Passkey) {
    setMessage(null);
    stepUp.open({ kind: "remove", passkey });
  }

  function openRename(passkey: Passkey) {
    setMessage(null);
    openDialog("rename");
    setRenaming(passkey);
  }

  function closeRename() {
    dismissDialog("rename");
    setRenaming(null);
  }

  async function onStepUp(e: FormEvent) {
    e.preventDefault();
    const target = stepUp.active;
    if (!target || busy) return;
    if (target.kind === "add" && passkeysOffRef.current) {
      closeStepUp();
      setBackToList((n) => n + 1);
      return;
    }
    await run(target.kind, async (current) => {
      const grant = await stepUp.prove();
      if (!grant || !current()) return;
      if (target.kind === "add") {
        closeStepUp();
        if (passkeysOffRef.current) {
          setBackToList((n) => n + 1);
          return;
        }
        openDialog("create");
        setFlow({ step: "create", phase: "ready", grant });
        return;
      }
      await removePasskey(target.passkey.id, grant).catch((err: unknown) => {
        if (!isProblem(err, PROBLEM_TITLES.lastFactor, 409)) throw err;
        throw new Error(i18n.t(passkeysOff ? "account:passkeyLastFactorOff" : "account:passkeyLastFactor"));
      });
      if (!current()) return;
      list.retry();
      setMessage(i18n.t("account:passkeyRemovedMessage"));
      stepUp.close();
    }, { dialog: target.kind });
  }

  async function onRename(e: FormEvent, name: string) {
    e.preventDefault();
    const target = renaming;
    if (!target || busy || !name.trim()) return;
    await run("rename", async (current) => {
      await renamePasskey(target.id, name.trim());
      if (!current()) return;
      list.retry();
      closeRename();
    });
  }

  // Moves the create step to another phase, if the page is still on it.
  function toPhase(next: CreatePhase) {
    setFlow((f) => (f.step === "create" ? { step: "create", ...next } : f));
  }

  function leaveFlow() {
    abortCreate();
    dismissDialog("create");
    setFlow(LIST);
    setBackToList((n) => n + 1);
  }

  async function onCreate(e: FormEvent, name: string) {
    e.preventDefault();
    if (flow.step !== "create" || busy) return;
    if (passkeysOffRef.current) {
      leaveFlow();
      return;
    }
    if (flow.phase === "spent") {
      openAdd();
      return;
    }
    const { grant } = flow;
    const chosen = name.trim();
    if (!chosen) return;
    await run("create", async (current) => {
      const notePasskeysOff = (err: unknown): never => {
        if (isProblem(err, PROBLEM_TITLES.passkeysOff, 404)) recordOff();
        throw err;
      };
      abortCreate();
      const controller = new AbortController();
      createAbortRef.current = controller;
      try {
        toPhase({ phase: "ready", grant });
        const { ceremony, options } = await startPasskeyRegistration(controller.signal).catch(notePasskeysOff);
        // A page the user has left opens no browser prompt and spends no grant.
        if (!current() || controller.signal.aborted) return;
        const credential = await createPasskey(options, controller.signal).catch((err: unknown) => {
          throw browserError(err);
        });
        if (!current() || controller.signal.aborted) return;
        if (credential === null) {
          toPhase({ phase: "cancelled", grant });
          return;
        }
        toPhase({ phase: "spent" });
        const passkey = await registerPasskey(
          { ceremony, credential, name: chosen }, grant,
        ).catch(notePasskeysOff);
        // #1443 — registering a first passkey beside an existing authenticator
        // app answers 201 with no token pair, so refresh once to pick up the new
        // "passkey" claim through AuthContext's onTokensChanged callback.
        if (enrolled && !currentUserHasPasskey()) await refreshTokens().catch(() => undefined);
        if (!current()) return;
        list.retry();
        setSettled((n) => n + 1);
        dismissDialog("create");
        setFlow({ step: "created", name: passkey.name ?? chosen });
      } catch (err) {
        if (controller.signal.aborted) return;
        throw err;
      } finally {
        if (createAbortRef.current === controller) createAbortRef.current = null;
      }
    });
  }

  return {
    list, passkeysOff, flow, stepUp, renaming, message, dialog, backToList, settled,
    openAdd, openRemove, openRename, closeRename, onStepUp, onRename, onCreate, leaveFlow,
  };
}

export type Passkeys = ReturnType<typeof usePasskeys>;
