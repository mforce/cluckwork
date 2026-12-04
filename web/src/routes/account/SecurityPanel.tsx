import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Stack, Typography,
} from "@mui/material";
import { useAuth } from "../../auth/useAuth";
import { StatusDot } from "../dashboard/StatusDot";
import { SECURITY_SUMMARY_ID, useRecoveryCodesSlot } from "../../auth/RecoveryCodesProvider";
import { StepUpDialog } from "./StepUpDialog";
import { LOW_RECOVERY_CODES } from "./useTwoFactor";
import type { ProofAction, TwoFactor } from "./useTwoFactor";

// #1275 "Account": the status, the recovery codes left, Regenerate and Turn
// off together in one accordion.
// #1284 — children: the passkeys, under the app in the same accordion.
export function SecurityPanel({ twoFactor, passkeysOff = false, passkeysUnknown = false, children }: {
  twoFactor: TwoFactor;
  passkeysOff?: boolean;
  passkeysUnknown?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation("account");
  const { status, message, openProof } = twoFactor;
  const state = status.data;
  // One code-issuing request at a time, and none while codes wait to be
  // saved; Turn off waits too, so a late set never lands on a disabled factor.
  // Nor while the status reloads: what is on screen may be out of date.
  const { busy: slotBusy } = useRecoveryCodesSlot();
  const busy = slotBusy || status.loading;
  const low = state?.enabled && state.recoveryCodesLeft <= LOW_RECOVERY_CODES;
  // #1443 — a stored passkey still counts as a second factor even where
  // passkeys cannot be used, so anyone with a stored passkey has Turn off
  // hidden when passkeys are off at this web address (and disabled while the
  // passkey list is loading or failed, with no line promising passkeys work).
  // Without a passkey, only an Owner under requiredBy has Turn off hidden.
  const hasStoredPasskeys = (state?.passkeys ?? 0) > 0;
  const turnOffLocked = hasStoredPasskeys ? passkeysOff : Boolean(state?.requiredBy);
  const turnOffPendingPasskeys = hasStoredPasskeys && passkeysUnknown;

  return (
    <Accordion defaultExpanded disableGutters>
      <AccordionSummary id={SECURITY_SUMMARY_ID} expandIcon={<ChevronDown size={18} aria-hidden />}>
        <Typography variant="h3" component="span">{t("securityHeading")}</Typography>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={2}>
          <Box role="status" sx={{ "&:empty": { display: "none" } }}>
            {message && <Alert severity="success" role="none">{message}</Alert>}
          </Box>
          {status.error !== null && (
            <Alert severity="error" action={<Button color="inherit" onClick={status.retry}>{t("statusRetry")}</Button>}>
              {t("statusLoadFailed")}
            </Alert>
          )}
          {state && (
            <Row action={!state.enabled && <Button variant="contained" disabled={busy} onClick={() => openProof("start")}>{t("setUpButton")}</Button>}>
              <Typography variant="h3" component="h3">{t("twoFactorHeading")}</Typography>
              <Typography variant="body2" color="text.secondary">{t("twoFactorHint")}</Typography>
              {state.enabled
                ? <StatusDot label={t("twoFactorOn")} forceColor="var(--success)" />
                : <StatusDot label={t("twoFactorOff")} />}
            </Row>
          )}
          {state && !state.enabled && state.passkeys === 0 && (
            <Typography variant="body2" color="text.secondary">{t("twoFactorOffHint")}</Typography>
          )}
          {state?.enabled && (
            <>
              <Row action={<Button variant="outlined" disabled={busy} onClick={() => openProof("regenerate")}>{t("regenerateButton")}</Button>}>
                <Typography variant="h3" component="h3">{t("recoveryCodesHeading")}</Typography>
                <Typography>{t("recoveryCodesLeft", { count: state.recoveryCodesLeft })}</Typography>
                <Typography variant="caption" color="text.secondary">{t("recoveryCodesCaption")}</Typography>
              </Row>
              {low && <Alert severity="warning" role="note">{t("recoveryCodesLow", { count: state.recoveryCodesLeft })}</Alert>}
              <Row action={<Button variant="outlined" disabled={busy} onClick={() => openProof("start")}>{t("replaceButton")}</Button>}>
                <Typography variant="body2" color="text.secondary">{t("replaceHint")}</Typography>
              </Row>
              {/* #1281/#1443 — requiredBy comes only to an Owner while the requirement is on;
                  a usable passkey keeps the Owner above the requirement so Turn off stays available. */}
              <Row action={!turnOffLocked && <Button color="error" disabled={busy || turnOffPendingPasskeys} onClick={() => openProof("turn-off")}>{t("turnOffButton")}</Button>}>
                <Typography variant="body2" color="text.secondary">
                  {t(turnOffLocked
                    ? (state.passkeys > 0
                      ? "turnOffRequiredPasskeysOff"
                      : passkeysOff || passkeysUnknown ? "turnOffRequiredNoPasskey" : "turnOffRequired")
                    : state.passkeys > 0 && !passkeysOff && !passkeysUnknown ? "turnOffHintWithPasskeys" : "turnOffHint")}
                </Typography>
              </Row>
            </>
          )}
          {children}
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}

export function Row({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <Box sx={{
      display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2,
      py: 1.5, borderTop: "1px solid var(--rule)",
    }}>
      <Stack spacing={0.5} sx={{ flex: "1 1 14rem", minWidth: 0 }}>{children}</Stack>
      {action && <Box sx={{ flexShrink: 1, maxWidth: "100%", minWidth: 0 }}>{action}</Box>}
    </Box>
  );
}

function copyFor(action: ProofAction, enrolled: boolean, hasPasskeys: boolean) {
  if (action === "regenerate") return { title: "regenerateTitle", body: "regenerateBody", submit: "regenerateButton" } as const;
  if (action === "turn-off") return { title: "turnOffTitle", body: hasPasskeys ? "turnOffBodyWithPasskeys" : "turnOffBody", submit: "turnOffButton" } as const;
  return enrolled
    ? { title: "replaceTitle", body: "replaceBody", submit: "continueButton" } as const
    : { title: "setUpTitle", body: "setUpBody", submit: "continueButton" } as const;
}

// The action's step-up. Start again opens it from the enrolment screen too,
// so the page renders it outside both.
export function ProofDialog({ twoFactor }: { twoFactor: TwoFactor }) {
  const { twoFactor: enrolled } = useAuth();
  const { stepUp, onProof, dialog, status } = twoFactor;
  const hasPasskeys = (status.data?.passkeys ?? 0) > 0;
  return (
    <StepUpDialog stepUp={stepUp} dialog={dialog} danger={stepUp.shown?.kind === "turn-off"} onSubmit={onProof}
      copy={(kind) => copyFor(kind, enrolled, hasPasskeys)} />
  );
}
