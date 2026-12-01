import { useState } from "react";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import { disableUser, enableUser, listUsers } from "../../api/cluckwork";
import type { User } from "../../api/cluckwork";
import type { DialogAction } from "../../components/useDialogAction";
import { useStepUpProof } from "../../components/useStepUpProof";
import i18n from "../../i18n";

// The shared disable/enable dialog's state and handlers, moved out of
// UsersPage (#1215). The flight guard, the message slots and the idempotency
// keys stay on the page (#703) and are passed in.
export function useDisableEnable({
  dialog,
  setUsers,
  keyFor,
  clearKey,
  setMessage,
  passkeysOff,
  onPasskeysOff,
}: {
  dialog: DialogAction<"disable-enable">;
  setUsers: Dispatch<SetStateAction<User[] | null>>;
  keyFor: (scope: string) => string;
  clearKey: (scope: string) => void;
  setMessage: Dispatch<SetStateAction<string | null>>;
  passkeysOff?: boolean;
  onPasskeysOff?: () => void;
}) {
  const { busy, errors, run, openDialog, dismissDialog } = dialog;
  const proof = useStepUpProof({ passkeysOff, onPasskeysOff, onSwitch: () => errors.clearDialog("disable-enable") });

  const [stepUpUser, setStepUpUser] = useState<User | null>(null);
  const [stepUpMode, setStepUpMode] = useState<"disable" | "enable" | null>(null);

  const [disableReason, setDisableReason] = useState("");

  function openStepUp(u: User, mode: "disable" | "enable") {
    openDialog("disable-enable");
    setMessage(null);
    proof.reset();
    setDisableReason("");
    setStepUpMode(mode);
    setStepUpUser(u);
  }

  function closeStepUp() {
    proof.reset(); // #308 — never leave a typed proof behind
    setDisableReason("");
    setStepUpMode(null);
    setStepUpUser(null);
    dismissDialog("disable-enable");
  }

  async function onSubmitStepUp(e: FormEvent) {
    e.preventDefault();
    const target = stepUpUser;
    const mode = stepUpMode;
    if (!target || !mode || busy) return;
    setMessage(null);
    const scope = `${mode}:${target.id}`;
    await run(scope, async (current) => {
      // Reason is optional: empty or whitespace sends null, never "".
      const enteredReason = disableReason.trim() || null;
      const token = await proof.prove();
      if (!token || !current()) return;

      if (mode === "disable") {
        await disableUser(target.id, { reason: enteredReason }, keyFor(scope), token);
      } else {
        await enableUser(target.id, keyFor(scope), token);
      }
      clearKey(scope); // write confirmed before any refresh (#163 review)
      setUsers(await listUsers());
      if (!current()) return;
      setMessage(i18n.t(mode === "disable" ? "users:userDisabledMessage" : "users:userEnabledMessage",
        { email: target.email }));
      closeStepUp();
    }, { dialog: "disable-enable" });
  }

  return { stepUpUser, stepUpMode, disableReason, setDisableReason, proof, openStepUp, closeStepUp, onSubmitStepUp };
}
