import { useState } from "react";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import { createUser, listUsers } from "../../api/cluckwork";
import type { User } from "../../api/cluckwork";
import type { DialogAction } from "../../components/useDialogAction";
import { useStepUpProof } from "../../components/useStepUpProof";
import type { StepUpProofView } from "../../components/useStepUpProof";
import i18n from "../../i18n";
import { roleLabel } from "../../i18n/enums";

// The create-user dialog's state and handlers, moved out of UsersPage
// (#1215): the form state, the open/close edges and the step-up-guarded
// create. The flight guard, the message slots and the idempotency keys stay
// on the page (#703) and are passed in.
export function useCreateUser({
  dialog,
  setUsers,
  keyFor,
  clearKey,
  setMessage,
  passkeysOff,
  onPasskeysOff,
}: {
  dialog: DialogAction<"create">;
  setUsers: Dispatch<SetStateAction<User[] | null>>;
  keyFor: (scope: string) => string;
  clearKey: (scope: string) => void;
  setMessage: Dispatch<SetStateAction<string | null>>;
  passkeysOff: boolean;
  onPasskeysOff: () => void;
}) {
  const { errors, run, openDialog, dismissDialog } = dialog;
  const proof = useStepUpProof({ passkeysOff, onPasskeysOff, onSwitch: () => errors.clearDialog("create") });

  const [creating, setCreating] = useState(false); // F131: create moved into a dialog
  const [email, setEmailState] = useState("");
  const [password, setPasswordState] = useState("");
  const [role, setRole] = useState("Worker");
  const [name, setName] = useState(""); // #163 optional display name at creation

  function clearPendingKey() {
    const trimmed = email.trim().toLowerCase();
    if (trimmed) clearKey(`create:${trimmed}`);
  }

  function setEmail(value: string) {
    if (value !== email) clearPendingKey();
    setEmailState(value);
  }

  function setPassword(value: string) {
    if (value !== password) clearPendingKey();
    setPasswordState(value);
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    const submittedEmail = email.trim();
    const submittedPassword = password;
    const submittedRole = role;
    const submittedName = name.trim() || undefined;
    const scope = `create:${submittedEmail.toLowerCase()}`;
    // The hook clears this dialog's slot, claims its session and reports a
    // failure into it (#703); `current()` says whether the session that
    // started this attempt is still the one on screen.
    await run("create", async (current) => {
      setMessage(null);
      const key = keyFor(scope);
      const stepUpToken = await proof.prove();
      if (!stepUpToken || !current()) return;

      await createUser(
        { email: submittedEmail, password: submittedPassword, role: submittedRole, name: submittedName },
        key, stepUpToken);
      // Clear the key the instant the WRITE is confirmed — before the refresh —
      // so a later edit of the just-created user (a changed payload) can't replay
      // this cached response if the refresh below fails (#163 review).
      clearKey(scope);
      setUsers(await listUsers());
      // Superseded: the user exists and the list shows them, but the message
      // and the close belong to the session on screen now (#703).
      if (!current()) return;
      setMessage(i18n.t("users:createSuccessMessage", { role: roleLabel(submittedRole), email: submittedEmail }));
      closeCreate();
    });
  }

  function openCreate() {
    setMessage(null);
    openDialog("create");
    proof.reset();
    setCreating(true);
  }

  // #314 — close the create dialog from any path (Cancel, X, Escape, overlay).
  // Don't leave the typed plaintext password sitting in component state after
  // the dialog is gone (same pattern as closePassword's #165 fix). Role resets
  // too: a stale "Admin" from an abandoned attempt would otherwise still be
  // selected on reopen, so an operator who thinks they're starting fresh can
  // grant admin by accident. Matches the full reset onCreate does on success.
  function closeCreate() {
    clearPendingKey();
    setCreating(false);
    setEmailState("");
    setPasswordState("");
    setRole("Worker");
    setName("");
    proof.reset(); // #308 — never leave a typed proof behind
    dismissDialog("create");
  }

  const proofView: StepUpProofView = proof;
  return {
    creating,
    email, setEmail,
    password, setPassword,
    role, setRole,
    name, setName,
    proof: proofView,
    onCreate,
    openCreate,
    closeCreate,
  };
}
