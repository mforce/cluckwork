import { useEffect, useState } from "react";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import { listUsers, removeUserPasskeys, resetUserTwoFactor } from "../../api/cluckwork";
import type { User } from "../../api/cluckwork";
import { ApiError, currentSessionGeneration, getAccessToken, stepUp, NO_PROOF } from "../../api/client";
import type { StepUpProof } from "../../api/client";
import { useAuth } from "../../auth/useAuth";
import type { DialogAction } from "../../components/useDialogAction";
import i18n from "../../i18n";

// #1280 — an Owner resets another user's two-factor so they can enrol again.
// #1284 — and, as a separate action, removes their passkeys (record 1282
// decision 10). Each kind is its own dialog, run scope and idempotency key,
// and one record here says everything about it: its request and the users
// catalog's keys for its words.
export const FACTOR_RESETS = {
  "reset-two-factor": {
    send: resetUserTwoFactor,
    title: "resetTwoFactorTitle", warning: "resetTwoFactorWarningBody", note: null,
    submit: "resetTwoFactorSubmitButton", done: "twoFactorResetMessage",
  },
  "remove-passkeys": {
    send: removeUserPasskeys,
    title: "removePasskeysTitle", warning: "removePasskeysWarningBody", note: "removePasskeysNote",
    submit: "removePasskeysSubmitButton", done: "passkeysRemovedMessage",
  },
} as const;
export type FactorReset = keyof typeof FACTOR_RESETS;

// What the dialog's words may name about the target user.
export const wordsFor = (u: User) => ({ name: u.displayName ?? u.email, count: u.passkeyCount });

type Reset = { kind: FactorReset; user: User };

// Same shape as useDisableEnable: the flight guard, the message slots and the
// idempotency keys stay on the page (#703). One dialog serves every kind, so
// one proof does too, and both end with the session (#308). A closed dialog
// keeps what it showed, so its words stay through the exit fade; only an open
// one (active) can act.
export function useFactorReset({
  dialog,
  setUsers,
  keyFor,
  clearKey,
  setMessage,
}: {
  dialog: DialogAction<FactorReset>;
  setUsers: Dispatch<SetStateAction<User[] | null>>;
  keyFor: (scope: string) => string;
  clearKey: (scope: string) => void;
  setMessage: Dispatch<SetStateAction<string | null>>;
}) {
  const { isAuthenticated } = useAuth();
  const { busy, run, openDialog, dismissDialog } = dialog;
  const [shown, setShown] = useState<{ reset: Reset; open: boolean } | null>(null);
  const [proof, setProof] = useState<StepUpProof>(NO_PROOF);
  const active = shown?.open ? shown.reset : null;
  useEffect(() => {
    if (isAuthenticated) return;
    setProof(NO_PROOF);
    setShown(null);
    for (const kind of Object.keys(FACTOR_RESETS) as FactorReset[]) dismissDialog(kind);
  }, [isAuthenticated, dismissDialog]);

  function openReset(user: User, kind: FactorReset) {
    openDialog(kind);
    setMessage(null);
    setProof(NO_PROOF);
    setShown({ reset: { kind, user }, open: true });
  }

  function closeReset() {
    setProof(NO_PROOF);
    setShown((s) => s && { ...s, open: false });
    if (active) dismissDialog(active.kind);
  }

  async function onReset(e: FormEvent) {
    e.preventDefault();
    const target = active;
    if (!target || busy) return;
    const { kind, user } = target;
    const config = FACTOR_RESETS[kind];
    setMessage(null);
    const scope = `${kind}:${user.id}`;
    // A request that settles after a Cancel or an unmount still reads the list
    // again, but not once this session is over: a logout or a new sign-in
    // changes the generation, and a refused refresh clears the token. Either
    // unmounts this page with no render that sees it, so the session is read
    // here, before the list read and again before its answer is written.
    const generation = currentSessionGeneration();
    const sessionOver = () => currentSessionGeneration() !== generation || getAccessToken() === null;
    await run(scope, async (current) => {
      const enteredProof = proof;
      setProof(NO_PROOF);
      const token = (await stepUp(enteredProof)).token;
      if (!current()) return;

      await config.send(user.id, keyFor(scope), token).catch((err: unknown) => {
        // A 404 has no problem body for the errors catalog to key on.
        throw err instanceof ApiError && err.status === 404 ? new Error(i18n.t("users:userNotFoundError")) : err;
      });
      clearKey(scope);
      if (sessionOver()) return;
      const users = await listUsers();
      if (sessionOver()) return;
      setUsers(users);
      if (!current()) return;
      setMessage(i18n.t(`users:${config.done}`, { email: user.email }));
      closeReset();
    }, { dialog: kind });
  }

  return { shown: shown?.reset ?? null, active, openReset, closeReset, onReset, proof, setProof };
}
