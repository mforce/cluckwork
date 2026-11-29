import { useId } from "react";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { DialogActions, Stack, Typography } from "@mui/material";
import type { StepUpProof } from "../../api/client";
import type { User } from "../../api/cluckwork";
import { BusyButton } from "../../components/BusyButton";
import { Dialog } from "../../components/Dialog";
import { DialogError } from "../../components/DialogError";
import { ConfirmItsYou } from "../../components/StepUpProofFields";
import type { DialogErrors } from "../../components/useDialogErrors";
import { FACTOR_RESETS, wordsFor } from "./useFactorReset";
import type { FactorReset } from "./useFactorReset";

// #1280 — the two-factor reset's confirmation, the #1275 "Users reset" design:
// who is reset and what that ends, then who confirms it with the step-up proof.
// #1284 — the passkey removal's, the #1283 "Users A" design, the same way.
export function FactorResetDialog({
  shown,
  active,
  closeReset,
  onReset,
  busy,
  isPending,
  errors,
  proof,
  setProof,
}: {
  // What the dialog shows, kept after a close; active only while it is open.
  shown: { kind: FactorReset; user: User } | null;
  active: { kind: FactorReset; user: User } | null;
  closeReset: () => void;
  onReset: (e: FormEvent) => void;
  busy: boolean;
  isPending: (scope: string) => boolean;
  errors: DialogErrors;
  proof: StepUpProof;
  setProof: Dispatch<SetStateAction<StepUpProof>>;
}) {
  const identityId = useId();
  const warningId = useId();
  const { t } = useTranslation("users");
  const { t: tc } = useTranslation("common");
  const config = shown && FACTOR_RESETS[shown.kind];
  const words = shown && wordsFor(shown.user);
  return (
    <Dialog
      open={active !== null}
      title={config && words ? t(config.title, words) : ""}
      onClose={closeReset}
      describedBy={`${identityId} ${warningId}`}
      actions={(
        <DialogActions>
          <button type="button" className="link" onClick={closeReset}>{tc("cancel")}</button>
          <BusyButton variant="contained" type="submit" color="error" disabled={busy}
            busy={active !== null && isPending(`${active.kind}:${active.user.id}`)}>
            {config && t(config.submit)}
          </BusyButton>
        </DialogActions>
      )}
      formProps={{ onSubmit: onReset }}
    >
      <Stack spacing={2}>
        <Typography id={identityId} sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
          {[shown?.user.displayName, shown?.user.email].filter(Boolean).join(" · ")}
        </Typography>
        <Typography id={warningId} color="text.secondary" sx={{ lineHeight: 1.55 }}>
          {config && words && t(config.warning, words)}
        </Typography>
        {config?.note && <Typography color="text.secondary" sx={{ lineHeight: 1.55 }}>{t(config.note)}</Typography>}
        <ConfirmItsYou value={proof} onChange={setProof} />
        {shown && <DialogError errors={errors} scope={shown.kind} />}
      </Stack>
    </Dialog>
  );
}
