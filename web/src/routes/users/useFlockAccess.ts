import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { assignFlock as apiAssignFlock, listFlockAssignments, unassignFlock } from "../../api/cluckwork";
import type { Flock, FlockAssignment } from "../../api/cluckwork";
import type { PickerSnapshot } from "../../components/NamedEntityPicker";
import type { DialogAction } from "../../components/useDialogAction";
import { useStepUpProof } from "../../components/useStepUpProof";
import { errText } from "../../lib/errText";

// The flock-access dialog's state and handlers, moved out of UsersPage
// (#1215): the per-worker open/close edges and the step-up-guarded
// assign/remove. The flight guard, the message slots and the idempotency
// keys stay on the page (#703) and are passed in, as does the controlled
// picker state (the page's load effect seeds it).
export function useFlockAccess({
  dialog,
  keyFor,
  clearKey,
  assignFlock,
  setAssignFlock,
  setAssignFlockGen,
  assignFlockSnapshot,
  setAssignPickerOpen,
  passkeysOff,
  onPasskeysOff,
}: {
  dialog: DialogAction<"flock-access">;
  keyFor: (scope: string) => string;
  clearKey: (scope: string) => void;
  assignFlock: Flock | null;
  setAssignFlock: Dispatch<SetStateAction<Flock | null>>;
  setAssignFlockGen: Dispatch<SetStateAction<number>>;
  assignFlockSnapshot: PickerSnapshot<Flock>;
  setAssignPickerOpen: Dispatch<SetStateAction<boolean>>;
  passkeysOff?: boolean;
  onPasskeysOff?: () => void;
}) {
  const { busy, errors, run, startLoad, openDialog, dismissDialog } = dialog;
  const proof = useStepUpProof({ passkeysOff, onPasskeysOff, onSwitch: () => errors.clearDialog("flock-access") });

  const [openUser, setOpenUser] = useState<string | null>(null);
  const [assignments, setAssignments] = useState<FlockAssignment[]>([]);
  const [flockWriteInFlight, setFlockWriteInFlight] = useState(false);

  async function openAssignments(userId: string) {
    const current = startLoad("flock-access");
    let list: FlockAssignment[];
    try {
      list = await listFlockAssignments(userId);
    } catch (err) {
      if (!current()) return;
      errors.setPage(errText(err)); // load failed → no dialog; surface on the page
      return;
    }
    if (!current()) return; // superseded by another open/close
    setAssignments(list);
    setAssignFlock(null);
    setAssignFlockGen((g) => g + 1);
    openDialog("flock-access");
    setOpenUser(userId);
    proof.reset(); // fresh re-entry per open, including same-worker reopen
  }

  function closeAssignments() {
    setOpenUser(null);
    proof.reset(); // #308 — never leave a typed proof behind
    setAssignPickerOpen(false);
    setAssignFlock(null);
    setAssignFlockGen((g) => g + 1);
    dismissDialog("flock-access");
  }

  async function onAssign() {
    const target = openUser;
    const selectedFlock = assignFlock;
    if (!target || !selectedFlock || !assignFlockSnapshot.canSubmit || busy) return;
    const scope = `assign:${target}:${selectedFlock.id}`;
    await run(scope, async (current) => {
      const stepUpToken = await proof.prove();
      if (!stepUpToken || !current()) return;

      setFlockWriteInFlight(true);
      try {
        await apiAssignFlock(target, selectedFlock.id, keyFor(scope), stepUpToken);
        const fresh = await listFlockAssignments(target);
        clearKey(scope);
        if (current()) setAssignments(fresh);
      } finally {
        setFlockWriteInFlight(false);
      }
    }, { dialog: "flock-access" });
  }

  async function onUnassign(a: FlockAssignment) {
    const target = openUser;
    if (!target || busy) return;
    const keyScope = `unassign:${a.id}`;
    await run(`unassign:${target}:${a.flockId}`, async (current) => {
      const stepUpToken = await proof.prove();
      if (!stepUpToken || !current()) return;

      setFlockWriteInFlight(true);
      try {
        await unassignFlock(target, a.id, keyFor(keyScope), stepUpToken);
        const fresh = await listFlockAssignments(target);
        clearKey(keyScope);
        if (current()) setAssignments(fresh);
      } finally {
        setFlockWriteInFlight(false);
      }
    }, { dialog: "flock-access" });
  }

  return {
    openUser, assignments, flockWriteInFlight, proof,
    openAssignments, closeAssignments, onAssign, onUnassign,
  };
}
