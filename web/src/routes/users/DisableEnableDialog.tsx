import { useId } from "react";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { DialogActions, Stack, TextField, Typography } from "@mui/material";
import type { User } from "../../api/cluckwork";
import { BusyButton } from "../../components/BusyButton";
import { Dialog } from "../../components/Dialog";
import { DialogError } from "../../components/DialogError";
import { ConfirmItsYou } from "../../components/StepUpProofFields";
import type { StepUpProofHandle } from "../../components/useStepUpProof";
import type { DialogErrors } from "../../components/useDialogErrors";

// The shared disable/enable dialog (#356), moved out of UsersPage (#1215).
// It renders at the page's old position, unconditionally; the destructive
// warning's described-by id is this component's own (the linkage is unchanged).
export function DisableEnableDialog({
  stepUpUser,
  stepUpMode,
  closeStepUp,
  onSubmitStepUp,
  busy,
  isPending,
  errors,
  disableReason,
  setDisableReason,
  proof,
}: {
  stepUpUser: User | null;
  stepUpMode: "disable" | "enable" | null;
  closeStepUp: () => void;
  onSubmitStepUp: (e: FormEvent) => void;
  busy: boolean;
  isPending: (scope: string) => boolean;
  errors: DialogErrors;
  disableReason: string;
  setDisableReason: Dispatch<SetStateAction<string>>;
  proof: StepUpProofHandle;
}) {
  const disableWarningId = useId();
  const { t } = useTranslation("users");
  const { t: tc } = useTranslation("common");
  return (
    <Dialog
      open={stepUpUser !== null}
      title={stepUpMode === "disable"
        ? t("disableStepUpTitle", { email: stepUpUser?.email ?? "" })
        : t("enableStepUpTitle", { email: stepUpUser?.email ?? "" })}
      onClose={closeStepUp}
      describedBy={stepUpMode === "disable" ? disableWarningId : undefined}
      actions={(
        <DialogActions>
          <button type="button" className="link" onClick={closeStepUp}>{tc("cancel")}</button>
          <BusyButton variant="contained" type="submit" disabled={busy || !proof.canSubmit} aria-describedby={proof.describedBy}
            color={stepUpMode === "disable" ? "error" : undefined}
            busy={stepUpUser !== null && stepUpMode !== null
              && isPending(`${stepUpMode}:${stepUpUser.id}`)}>
            {stepUpMode === "disable" ? t("disableSubmitButton") : t("enableSubmitButton")}
          </BusyButton>
        </DialogActions>
      )}
      formProps={{ onSubmit: onSubmitStepUp }}
    >
      <Stack spacing={2}>
        {stepUpMode === "disable" && (
          <>
            <Typography id={disableWarningId} color="text.secondary" sx={{ lineHeight: 1.55 }}>
              {t("disableWarningBody")}
            </Typography>
            <TextField
              label={t("disableReasonFieldLabel")}
              value={disableReason}
              multiline
              rows={3}
              slotProps={{ htmlInput: { maxLength: 200 } }}
              onChange={(e) => setDisableReason(e.target.value)}
            />
          </>
        )}
        <ConfirmItsYou proof={proof} disabled={busy} ruled={stepUpMode === "disable"} />
        <DialogError errors={errors} scope="disable-enable" />
      </Stack>
    </Dialog>
  );
}
