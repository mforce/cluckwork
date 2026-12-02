import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, Paper, Stack, Typography } from "@mui/material";
import { hasSecondFactor } from "../api/cluckwork";
import { passkeyBlockReason } from "../auth/passkey";
import { useAuth } from "../auth/useAuth";
import { usePendingAction } from "../components/usePendingAction";
import { usePasskeysOffLatch } from "../components/usePasskeysEnabled";
import { PasskeyFlow } from "./account/PasskeyFlow";
import { PasskeyStepUpDialog } from "./account/PasskeysSection";
import { ProofDialog, Row } from "./account/SecurityPanel";
import { TwoFactorFlow } from "./account/TwoFactorFlow";
import { usePasskeys } from "./account/usePasskeys";
import { useTwoFactor } from "./account/useTwoFactor";

// #1281/#1443 — an Owner past the grace deadline. ProtectedRoute renders this
// instead of the app shell, whose loads the Owner gate would refuse, so this
// screen calls only what the gate lets through: the status read, the passkey
// list, step-up, authenticator start/confirm, passkey options/register and
// logout. It leaves at the location the Owner asked for once the status route
// reads two-factor or a passkey on, or sends no requiredBy (the requirement is
// off, or the user is no Owner). A requiredBy still in the future keeps it:
// the gate goes by the server's clock, not this browser's. A plain page, not
// AuthShell: AuthShell's form half is too narrow for the QR step.
export function TwoFactorEnrolmentPage() {
  const { t } = useTranslation("account");
  const { t: tn } = useTranslation("nav");
  const { logout, setMustEnrolTwoFactor } = useAuth();
  const { runtimeOff, markPasskeysOff } = usePasskeysOffLatch();
  const passkeys = usePasskeys({ passkeysOff: runtimeOff, onPasskeysOff: markPasskeysOff });
  const twoFactor = useTwoFactor({
    passkeysSettled: passkeys.settled,
    passkeysOff: passkeys.passkeysOff,
    onPasskeysOff: markPasskeysOff,
  });
  const { flow, status, openProof, backToSummary } = twoFactor;
  const busy = twoFactor.dialog.busy || passkeys.dialog.busy;
  const { busy: signingOut, run } = usePendingAction();
  const heading = useRef<HTMLHeadingElement>(null);
  const passkeyButton = useRef<HTMLButtonElement>(null);
  const appButton = useRef<HTMLButtonElement>(null);
  const released = status.data !== null && (hasSecondFactor(status.data) || !status.data.requiredBy);
  // Record 1282 line 104: offer no passkey ceremony while passkeys are off or
  // while this host/browser cannot run one.
  const canUsePasskey = !passkeys.passkeysOff && passkeys.list.data?.enabled === true && passkeyBlockReason(false) === null;

  useEffect(() => {
    if (released) setMustEnrolTwoFactor(false);
  }, [released, setMustEnrolTwoFactor]);

  useEffect(() => {
    heading.current?.focus();
    document.title = `${t("ownerProtectHeading")}${tn("titleSuffix")}`;
  }, [t, tn]);

  useEffect(() => {
    if (backToSummary > 0) appButton.current?.focus();
  }, [backToSummary]);

  useEffect(() => {
    if (passkeys.backToList > 0) (passkeyButton.current ?? heading.current)?.focus();
  }, [passkeys.backToList]);

  return (
    <Box component="main" sx={{ minHeight: "100dvh", p: { xs: 2, md: 4 }, background: "var(--surface-2)" }}>
      <Stack spacing={3} sx={{ maxWidth: "760px", mx: "auto" }}>
        {/* The setup steps wait while Sign out runs. */}
        <Box inert={signingOut}>
          {flow.step !== "summary" ? (
            <TwoFactorFlow twoFactor={twoFactor} />
          ) : passkeys.flow.step !== "list" ? (
            <PasskeyFlow passkeys={passkeys} onSetUpApp={() => openProof("start")} />
          ) : (
            <Box component="section">
              <Typography variant="overline" color="text.secondary" component="p" sx={{ m: 0 }}>
                {t("flowEyebrow")}
              </Typography>
              <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 }, mt: 1 }}>
                <Stack spacing={2}>
                  <Typography variant="h2" component="h1" ref={heading} tabIndex={-1}>{t("ownerProtectHeading")}</Typography>
                  <Typography>{t(canUsePasskey ? "requiredBodyWithPasskey" : "requiredBody")}</Typography>
                  {status.error !== null && (
                    <Alert severity="error" action={<Button color="inherit" onClick={status.retry}>{t("statusRetry")}</Button>}>
                      {t("statusLoadFailed")}
                    </Alert>
                  )}
                  {passkeys.list.error !== null && passkeyBlockReason(false) === null && (
                    <Alert severity="error" action={<Button color="inherit" onClick={passkeys.list.retry}>{t("statusRetry")}</Button>}>
                      {t("passkeysLoadFailed")}
                    </Alert>
                  )}
                  {canUsePasskey && (
                    <Row action={(
                      <Button variant="contained" ref={passkeyButton} disabled={busy} onClick={passkeys.openAdd}>
                        {t("ownerSetUpPasskeyButton")}
                      </Button>
                    )}>
                      <Typography variant="h3" component="h2">{t("ownerPasskeyHeading")}</Typography>
                      <Typography variant="body2" color="text.secondary">{t("ownerPasskeyHint")}</Typography>
                    </Row>
                  )}
                  <Row action={(
                    <Button variant={canUsePasskey ? "outlined" : "contained"} ref={appButton} disabled={busy} onClick={() => openProof("start")}>
                      {t("ownerSetUpAppButton")}
                    </Button>
                  )}>
                    <Typography variant="h3" component="h2">{t("twoFactorHeading")}</Typography>
                    <Typography variant="body2" color="text.secondary">{t("ownerAppHint")}</Typography>
                  </Row>
                  {canUsePasskey && (
                    <Typography variant="caption" color="text.secondary">{t("ownerEitherOptionCaption")}</Typography>
                  )}
                </Stack>
              </Paper>
            </Box>
          )}
        </Box>
        <Box>
          <button type="button" className="link" onClick={() => void run("sign-out", logout)} disabled={busy || signingOut}>
            {t("requiredSignOut")}
          </button>
        </Box>
      </Stack>
      <ProofDialog twoFactor={twoFactor} />
      <PasskeyStepUpDialog passkeys={passkeys} />
    </Box>
  );
}
