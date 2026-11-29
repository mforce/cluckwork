import { useCallback, useEffect, useState } from "react";
import { NO_PROOF, stepUp } from "../api/client";
import type { StepUpProof } from "../api/client";
import { useAuth } from "../auth/useAuth";

// #1277/#1284 — a screen's step-up dialogs (Account → Security, and the Users
// page's factor resets since #1466's review): which one is open,
// what it acts on, and the proof typed into it. The proof never outlives the
// dialog or the session (#308): every way out clears it (cancel, send,
// logout), and so does opening, because a closing dialog's field can still
// take input while it fades. A closed dialog keeps what it showed, so its
// words stay through the exit fade; only an open one (active) can act.
export function useStepUpDialog<T extends { kind: string }>({ openDialog, dismissDialog }: {
  openDialog: (scope: T["kind"]) => void;
  dismissDialog: (scope: T["kind"]) => void;
}) {
  const { isAuthenticated } = useAuth();
  const [shown, setShown] = useState<{ value: T; open: boolean } | null>(null);
  const [proof, setProof] = useState<StepUpProof>(NO_PROOF);
  const active = shown?.open ? shown.value : null;

  // Logout also ends the open dialog's session, so an attempt in flight from
  // it is no longer current().
  useEffect(() => {
    if (isAuthenticated) return;
    setProof(NO_PROOF);
    setShown(null);
    if (active) dismissDialog(active.kind);
  }, [isAuthenticated, active, dismissDialog]);

  const open = useCallback((value: T) => {
    openDialog(value.kind);
    setProof(NO_PROOF);
    setShown({ value, open: true });
  }, [openDialog]);

  function close() {
    setProof(NO_PROOF);
    setShown((s) => s && { ...s, open: false });
    if (active) dismissDialog(active.kind);
  }

  // The step-up proof the dialog sends first; the grant it returns is spent once.
  async function prove() {
    const entered = proof;
    setProof(NO_PROOF);
    return (await stepUp(entered)).token;
  }

  return { active, shown: shown?.value ?? null, proof, setProof, open, close, prove };
}

export type StepUpDialogState<T extends { kind: string }> = ReturnType<typeof useStepUpDialog<T>>;
