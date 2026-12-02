import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { Trans, useTranslation } from "react-i18next";
import { ChevronDown, Plug } from "lucide-react";
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Stack, Typography,
} from "@mui/material";
import { disconnectMyApp, listMyConnectedApps } from "../api/cluckwork";
import type { AppConnection } from "../api/cluckwork";
import { useConnectionFacts, useDisconnect } from "../components/ConnectedApps";
import { EmptyState } from "../components/EmptyState";
import { PhoneDetailsField } from "../components/PhoneLedger";
import { usePasskeysOffLatch } from "../components/usePasskeysEnabled";
import { usePasskeysAvailability } from "../components/PasskeysAvailability";
import { useAuth } from "../auth/useAuth";
import { LanguageSelector } from "../session/LanguageSelector";
import { StepperUnitSelector } from "../session/StepperUnitSelector";
import { SUPPORTED_LANGUAGES } from "../i18n";
import { roleLabel } from "../i18n/enums";
import { ChangePasswordSection } from "./account/ChangePasswordSection";
import { ProofDialog, SecurityPanel } from "./account/SecurityPanel";
import { TwoFactorFlow } from "./account/TwoFactorFlow";
import { PasskeyFlow } from "./account/PasskeyFlow";
import { PasskeyStepUpDialog, PasskeysSection, RenamePasskeyDialog } from "./account/PasskeysSection";
import { usePasskeys } from "./account/usePasskeys";
import { takeSetUpRequest, useTwoFactor } from "./account/useTwoFactor";
import { SECURITY_SUMMARY_ID } from "./account/recoveryCodes";
import { TwoFactorDeadlineBanner } from "./TwoFactorDeadlineBanner";

// #165 — the one self-service surface: every role can change their own password
// and manage their security settings and connected apps.
export function AccountPage() {
  const { t } = useTranslation("account");
  const { role } = useAuth();
  const { enabled: cachedPasskeysEnabled } = usePasskeysAvailability();
  const { runtimeOff, markPasskeysOff } = usePasskeysOffLatch();
  const passkeys = usePasskeys({ passkeysOff: runtimeOff, onPasskeysOff: markPasskeysOff });
  const { passkeysOff } = passkeys;
  const passkeysUnknown = !runtimeOff && (passkeys.list.loading || passkeys.list.data === null || passkeys.list.error !== null);
  const bannerPasskeysEnabled =
    passkeysOff || passkeys.list.error !== null ? false
    : passkeys.list.data !== null ? passkeys.list.data.enabled
    : cachedPasskeysEnabled;
  const twoFactorSection = useTwoFactor({ passkeysOff, passkeysUnknown, onPasskeysOff: markPasskeysOff, passkeysSettled: passkeys.settled });
  const setUpRequest = useLocation().state as unknown;
  const { openProof, backToSummary } = twoFactorSection;
  const { backToList } = passkeys;
  const pendingSetUpRef = useRef(false);

  const focusSecurity = useCallback(() => {
    const summary = document.getElementById(SECURITY_SUMMARY_ID);
    summary?.scrollIntoView?.({ block: "start" });
    summary?.focus();
  }, []);

  const runBannerSetUp = useCallback(() => {
    if (passkeys.list.data?.enabled === true && !runtimeOff) {
      focusSecurity();
    } else {
      openProof("start");
    }
  }, [passkeys.list.data?.enabled, runtimeOff, focusSecurity, openProof]);

  // #1281/#1443 — Dashboard navigates here with a one-shot set-up intent.
  // Once Account's passkey list settles: with passkeys enabled, scroll and
  // focus Security so the Owner chooses Add passkey or Set up; with passkeys
  // off, open app set-up at once.
  useEffect(() => {
    if (takeSetUpRequest(setUpRequest)) pendingSetUpRef.current = true;
    if (!pendingSetUpRef.current) return;
    if (passkeys.list.data === null && passkeys.list.error === null) return;
    pendingSetUpRef.current = false;
    runBannerSetUp();
  }, [setUpRequest, passkeys.list.data, passkeys.list.error, runBannerSetUp]);

  function onBannerSetUp() {
    if (passkeys.list.data === null && passkeys.list.error === null) {
      pendingSetUpRef.current = true;
      return;
    }
    runBannerSetUp();
  }
  // #1281 — back from the scan step (a Cancel, or a Replace), the control
  // that opened it was unmounted, so the Security section's heading takes
  // focus. #1466 review — the same after the passkey flow. A layout effect,
  // so the heading holds focus before a dialog opened in the same click
  // (unsupported → Set up) records where to return it.
  useLayoutEffect(() => {
    if (backToSummary > 0 || backToList > 0) document.getElementById(SECURITY_SUMMARY_ID)?.focus();
  }, [backToSummary, backToList]);

  // #1443 — when a modal dialog closes itself because passkeys turned off
  // (removing its trigger button), the layout effect above runs while MUI's
  // FocusTrap is still active and yanks focus back into the closing portal.
  // This passive effect runs after the child FocusTrap cleanup so focus lands
  // on #account-security, without stealing focus when a dialog is opening or
  // when a later unrelated dialog closes.
  const handledBackRef = useRef({ summary: 0, list: 0 });
  const anyStepUpOpen = twoFactorSection.stepUp.active !== null || passkeys.stepUp.active !== null;
  useEffect(() => {
    const prev = handledBackRef.current;
    if (backToSummary === prev.summary && backToList === prev.list) return;
    handledBackRef.current = { summary: backToSummary, list: backToList };
    if (!anyStepUpOpen) document.getElementById(SECURITY_SUMMARY_ID)?.focus();
  }, [backToSummary, backToList, anyStepUpOpen]);

  // #1277 — enrolment takes the page while it runs. New recovery codes open in
  // the slot above the routes (account/recoveryCodes.tsx).
  const dialogs = <><ProofDialog twoFactor={twoFactorSection} /><PasskeyStepUpDialog passkeys={passkeys} /><RenamePasskeyDialog passkeys={passkeys} /></>;
  const { flow } = twoFactorSection;
  if (flow.step !== "summary") return <><TwoFactorFlow twoFactor={twoFactorSection} />{dialogs}</>;
  // #1284 — the passkey create step takes the page the same way.
  if (passkeys.flow.step !== "list")
    return <><PasskeyFlow passkeys={passkeys} onSetUpApp={() => openProof("start")} />{dialogs}</>;

  return (
    <Box component="section" sx={{ maxWidth: "760px" }}>
      <TwoFactorDeadlineBanner status={twoFactorSection.status.data} onSetUp={onBannerSetUp} passkeysEnabled={bannerPasskeysEnabled} />
      <Typography variant="overline" color="text.secondary" component="p" sx={{ m: 0 }}>
        {t("eyebrow")}
      </Typography>
      <Typography variant="h2">{t("heading")}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        <Trans ns="account" i18nKey="roleLine" values={{ role: roleLabel(role) }} components={{ strong: <strong /> }} />
      </Typography>

      <Accordion defaultExpanded disableGutters>
        <AccordionSummary expandIcon={<ChevronDown size={18} aria-hidden />}>
          <Typography variant="h3" component="span">{t("preferences")}</Typography>
        </AccordionSummary>
        <AccordionDetails>
          {SUPPORTED_LANGUAGES.length > 1 && (
            <>
              <Typography variant="body2" color="text.secondary">{t("languageHint")}</Typography>
              <LanguageSelector />
            </>
          )}
          {/* #444 — the pack unit YOUR Daily Entry steppers bump by, overriding
              the farm default set in Settings. */}
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>{t("stepperUnitHint")}</Typography>
          <StepperUnitSelector />
        </AccordionDetails>
      </Accordion>

      <ChangePasswordSection passkeysOff={passkeysOff} onPasskeysOff={markPasskeysOff} />

      <SecurityPanel twoFactor={twoFactorSection} passkeysOff={passkeysOff} passkeysUnknown={passkeysUnknown}>
        <PasskeysSection
          passkeys={passkeys}
          passkeysOff={passkeysOff}
          twoFactorStatus={twoFactorSection.status.data}
          statusLoading={twoFactorSection.status.loading}
        />
      </SecurityPanel>
      {dialogs}

      <ConnectedAppsPanel />
    </Box>
  );
}

const DISCONNECT_SX = { minHeight: 44, width: { xs: "100%", md: "auto" } };

// #799 — the apps allowed to act as you (#798's consent says to come here to undo
// one). Each row opens to what it can do and when it was connected and last used.
function ConnectedAppsPanel() {
  const { t } = useTranslation("connectedApps");
  const facts = useConnectionFacts();
  const [apps, setApps] = useState<AppConnection[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(() =>
    listMyConnectedApps().then((rows) => { setApps(rows); setLoadFailed(false); }, () => setLoadFailed(true)), []);
  useEffect(() => { void load(); }, [load]);
  const { disconnect, busy, error, notice, sectionRef, confirmDialog } = useDisconnect(load);
  const ask = (app: AppConnection) => {
    const name = facts.name(app);
    void disconnect(app.clientId, name, t("confirmBody", { app: name }), () => disconnectMyApp(app.clientId));
  };
  const idle = apps?.find(facts.isIdle);

  return (
    <Accordion defaultExpanded disableGutters ref={sectionRef}>
      <AccordionSummary expandIcon={<ChevronDown size={18} aria-hidden />} data-disconnect-fallback>
        <Typography variant="h3" component="span">
          {t("heading")}{apps && apps.length > 0 && <Box component="span" sx={{ color: "text.secondary", fontWeight: 400 }}> {apps.length}</Box>}
        </Typography>
      </AccordionSummary>
      <AccordionDetails>
        <Typography variant="body2" color="text.secondary">{t("hint")}</Typography>
        {notice}
        <Stack spacing={2} sx={{ mt: 2 }}>
          {loadFailed && <Alert severity="error">{t("loadFailed")}</Alert>}
          {error && <Alert severity="error">{error}</Alert>}
          {apps?.length === 0 && <EmptyState icon={Plug} message={t("empty")} />}
          {apps && apps.length > 0 && <Typography>{t("count", { count: apps.length })}</Typography>}
          {idle && (
            <Alert severity="warning" icon={false} sx={{ flexWrap: { xs: "wrap", md: "nowrap" }, "& .MuiAlert-action": { ml: { xs: 0, md: "auto" }, pl: { xs: 0, md: 2 } } }}
              action={(
                <Button variant="outlined" color="error" disabled={busy} onClick={() => ask(idle)} sx={{ ...DISCONNECT_SX, whiteSpace: { md: "nowrap" } }}>
                  {t("disconnectApp", { app: facts.name(idle) })}
                </Button>
              )}>
              {t("nudge", { app: facts.name(idle), days: facts.idleDays(idle) })}
            </Alert>
          )}
          {apps && apps.length > 0 && (
            <Box sx={{ borderTop: "1px solid var(--rule)" }}>
              {apps.map((app) => (
                <Box component="details" key={app.clientId} sx={{ borderBottom: "1px solid var(--rule)", "&[open] > summary svg": { transform: "rotate(180deg)" } }}>
                  <Box component="summary" tabIndex={0} data-disconnect-focus={app.clientId} sx={{ display: "flex", alignItems: "center", gap: 2, py: 1.5, cursor: "pointer", listStyle: "none", "&::-webkit-details-marker": { display: "none" } }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 650, overflowWrap: "anywhere" }}>{facts.name(app)}</Typography>
                      {facts.status(app)}
                    </Box>
                    <ChevronDown size={18} aria-hidden />
                  </Box>
                  <Box component="dl" sx={{ m: 0 }}>
                    <PhoneDetailsField label={t("can")}>{facts.can(app)}</PhoneDetailsField>
                    <PhoneDetailsField label={t("connected")}>{facts.connected(app)}</PhoneDetailsField>
                    <PhoneDetailsField label={t("lastUsed")}>{facts.lastUsed(app)}</PhoneDetailsField>
                  </Box>
                  <Button variant="outlined" color="error" disabled={busy} onClick={() => ask(app)}
                    aria-label={t("disconnectApp", { app: facts.name(app) })} sx={{ ...DISCONNECT_SX, my: 1.5 }}>
                    {t("disconnect")}
                  </Button>
                </Box>
              ))}
            </Box>
          )}
        </Stack>
        {confirmDialog}
      </AccordionDetails>
    </Accordion>
  );
}
