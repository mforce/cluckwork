import { useState } from "react";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import { changeUserRole, listUsers } from "../../api/cluckwork";
import type { User } from "../../api/cluckwork";
import type { DialogAction } from "../../components/useDialogAction";
import { useStepUpProof } from "../../components/useStepUpProof";
import type { StepUpProofView } from "../../components/useStepUpProof";
import i18n from "../../i18n";
import { roleLabel } from "../../i18n/enums";

// The role-change dialog's state and handlers, moved out of UsersPage
// (#1215). The flight guard, the message slots and the idempotency keys stay
// on the page (#703) and are passed in.
export function useChangeRole({
  dialog,
  setUsers,
  keyFor,
  clearKey,
  setMessage,
  passkeysOff,
  onPasskeysOff,
}: {
  dialog: DialogAction<"change-role">;
  setUsers: Dispatch<SetStateAction<User[] | null>>;
  keyFor: (scope: string) => string;
  clearKey: (scope: string) => void;
  setMessage: Dispatch<SetStateAction<string | null>>;
  passkeysOff?: boolean;
  onPasskeysOff?: () => void;
}) {
  const { busy, errors, run, openDialog, dismissDialog } = dialog;
  const proof = useStepUpProof({ passkeysOff, onPasskeysOff, onSwitch: () => errors.clearDialog("change-role") });

  // #355 — promote/demote an existing user's role, own dialog for the same
  // reason as password reset above: a higher-consequence action than a name
  // edit, not one stray keystroke away from a typo.
  const [roleUser, setRoleUser] = useState<User | null>(null);
  const [roleValue, setRoleValue] = useState("Worker");

  // #355 — open/close the role dialog for a user, seeded with their current role.
  function openRole(u: User) {
    openDialog("change-role");
    setMessage(null);
    setRoleValue(u.role);
    proof.reset();
    setRoleUser(u);
  }

  function closeRole() {
    proof.reset(); // #308 — never leave a typed proof behind
    setRoleUser(null);
    dismissDialog("change-role");
  }

  async function onChangeRole(e: FormEvent) {
    e.preventDefault();
    const target = roleUser;
    if (!target || busy) return;
    setMessage(null);
    const keyScope = `role:${target.id}`;
    await run(`change-role:${target.id}`, async (current) => {
      const stepUpToken = await proof.prove();
      if (!stepUpToken || !current()) return;

      await changeUserRole(target.id, { role: roleValue }, keyFor(keyScope), stepUpToken);
      clearKey(keyScope); // write confirmed before any refresh (#163 review)
      setUsers(await listUsers());
      if (!current()) return;
      setMessage(i18n.t("users:roleChangedMessage", { email: target.email, role: roleLabel(roleValue) }));
      closeRole();
    }, { dialog: "change-role" });
  }

  const proofView: StepUpProofView = proof;
  return { roleUser, roleValue, setRoleValue, proof: proofView, openRole, closeRole, onChangeRole };
}
