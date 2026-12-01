import { useId } from "react";
import type { FormEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { DialogActions, Stack, Typography } from "@mui/material";
import { BusyButton } from "../../components/BusyButton";
import { Dialog } from "../../components/Dialog";
import { DialogError } from "../../components/DialogError";
import { ConfirmItsYou } from "../../components/StepUpProofFields";
import type { DialogAction } from "../../components/useDialogAction";
import type { en } from "../../i18n/en";
import type { StepUpDialogState } from "../../components/useStepUpDialog";

type AccountKey = keyof typeof en.account;

// The lab's proof() block in a dialog (#1275): what the action is about
// (target), what it does, anything it adds (children), then the step-up proof.
export function StepUpDialog<T extends { kind: string }>({ stepUp, dialog, copy, danger = false, onSubmit, target, children }: {
  stepUp: StepUpDialogState<T>;
  dialog: Pick<DialogAction<T["kind"]>, "busy" | "isPending" | "errors">;
  // The account catalog's keys for the open action's words.
  copy: (kind: T["kind"]) => { title: AccountKey; body: AccountKey; submit: AccountKey };
  danger?: boolean;
  onSubmit: (e: FormEvent) => void;
  target?: ReactNode;
  children?: ReactNode;
}) {
  const bodyId = useId();
  const { t } = useTranslation("account");
  const { t: tc } = useTranslation("common");
  const { active, shown, proof, close } = stepUp;
  const words = shown && copy(shown.kind);
  const { busy, isPending, errors } = dialog;
  return (
    <Dialog
      open={active !== null}
      title={words ? t(words.title) : ""}
      onClose={close}
      closeDisabled={busy}
      describedBy={bodyId}
      actions={(
        <DialogActions>
          <button type="button" className="link" onClick={close} disabled={busy}>{tc("cancel")}</button>
          <BusyButton variant="contained" type="submit" color={danger ? "error" : "primary"} disabled={busy || !proof.canSubmit}
            aria-describedby={proof.describedBy}
            busy={active !== null && isPending(active.kind)}>
            {words && t(words.submit)}
          </BusyButton>
        </DialogActions>
      )}
      formProps={{ onSubmit }}
    >
      <Stack spacing={2}>
        {target && <Typography sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>{target}</Typography>}
        <Typography id={bodyId} sx={{ lineHeight: 1.55 }}>{words && t(words.body)}</Typography>
        {children}
        <ConfirmItsYou proof={proof} disabled={busy} />
        {shown && <DialogError errors={errors} scope={shown.kind} />}
      </Stack>
    </Dialog>
  );
}
