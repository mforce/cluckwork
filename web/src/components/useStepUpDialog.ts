import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth/useAuth";
import type { DialogErrors } from "./useDialogErrors";
import { useStepUpProof } from "./useStepUpProof";
import type { StepUpProofView } from "./useStepUpProof";

// #1277/#1284/#1443 — a screen's confirmation-only step-up dialogs (Account →
// Security, and the Users page's factor resets): which one is open, what it
// acts on, and its shared proof handle. The proof never outlives the dialog or
// the session (#308): every way out resets it (cancel, send, logout), and so
// does opening, because a closing dialog's field can still take input while it
// fades. A closed dialog keeps what it showed, so its words stay through the
// exit fade; only an open one (active) can act.
export function useStepUpDialog<T extends { kind: string }>({ openDialog, dismissDialog, errors, passkeysOff, onPasskeysOff }: {
  openDialog: (scope: T["kind"]) => void;
  dismissDialog: (scope: T["kind"]) => void;
  errors: Pick<DialogErrors, "clearDialog">;
  passkeysOff: boolean;
  onPasskeysOff: () => void;
}) {
  const { isAuthenticated } = useAuth();
  const [shown, setShown] = useState<{ value: T; open: boolean } | null>(null);
  const active = shown?.open ? shown.value : null;
  const onSwitch = useCallback(() => {
    if (active) errors.clearDialog(active.kind);
  }, [active, errors]);
  const proof = useStepUpProof({ passkeysOff, onPasskeysOff, onSwitch });
  const { reset } = proof;

  // Logout also ends the open dialog's session, so an attempt in flight from
  // it is no longer current().
  useEffect(() => {
    if (isAuthenticated) return;
    reset();
    setShown(null);
    if (active) dismissDialog(active.kind);
  }, [isAuthenticated, active, dismissDialog, reset]);

  const open = useCallback((value: T) => {
    openDialog(value.kind);
    reset();
    setShown({ value, open: true });
  }, [openDialog, reset]);

  const close = useCallback(() => {
    reset();
    setShown((s) => s && { ...s, open: false });
    if (active) dismissDialog(active.kind);
  }, [active, dismissDialog, reset]);

  const proofView: StepUpProofView = proof;
  return { active, shown: shown?.value ?? null, proof: proofView, open, close, prove: proof.prove };
}

export type StepUpDialogState<T extends { kind: string }> = ReturnType<typeof useStepUpDialog<T>>;
export type StepUpDialogView<T extends { kind: string }> = Omit<StepUpDialogState<T>, "prove">;
