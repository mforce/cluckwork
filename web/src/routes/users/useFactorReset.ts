import type { Dispatch, FormEvent, SetStateAction } from "react";
import { listUsers, removeUserPasskeys, resetUserTwoFactor } from "../../api/cluckwork";
import type { User } from "../../api/cluckwork";
import { ApiError, currentSessionGeneration, isSessionLive } from "../../api/client";
import type { DialogAction } from "../../components/useDialogAction";
import { useStepUpDialog } from "../../components/useStepUpDialog";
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
// idempotency keys stay on the page (#703). One dialog serves every kind. Its
// open payload, its proof and the proof's send, the exit fade and the logout
// cleanup are the shared step-up dialog's, as on the Account page.
export function useFactorReset({
  dialog,
  setUsers,
  keyFor,
  clearKey,
  setMessage,
  passkeysOff,
  onPasskeysOff,
}: {
  dialog: DialogAction<FactorReset>;
  setUsers: Dispatch<SetStateAction<User[] | null>>;
  keyFor: (scope: string) => string;
  clearKey: (scope: string) => void;
  setMessage: Dispatch<SetStateAction<string | null>>;
  passkeysOff?: boolean;
  onPasskeysOff?: () => void;
}) {
  const { busy, run } = dialog;
  const resetDialog = useStepUpDialog<Reset>({ ...dialog, passkeysOff, onPasskeysOff });
  const { active, proof } = resetDialog;

  function openReset(user: User, kind: FactorReset) {
    setMessage(null);
    resetDialog.open({ kind, user });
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
    await run(scope, async (current) => {
      const token = await resetDialog.prove();
      if (!token || !current()) return;

      await config.send(user.id, keyFor(scope), token).catch((err: unknown) => {
        // A 404 has no problem body for the errors catalog to key on.
        throw err instanceof ApiError && err.status === 404 ? new Error(i18n.t("users:userNotFoundError")) : err;
      });
      clearKey(scope);
      if (!isSessionLive(generation)) return;
      const users = await listUsers();
      if (!isSessionLive(generation)) return;
      setUsers(users);
      if (!current()) return;
      setMessage(i18n.t(`users:${config.done}`, { email: user.email }));
      resetDialog.close();
    }, { dialog: kind });
  }

  return { shown: resetDialog.shown, active, openReset, closeReset: resetDialog.close, onReset, proof };
}
