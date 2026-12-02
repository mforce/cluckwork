import { useEffect } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Alert, Button } from "@mui/material";
import { hasSecondFactor } from "../api/cluckwork";
import type { TwoFactorStatus } from "../api/cluckwork";
import { passkeyBlockReason } from "../auth/passkey";
import { useAuth } from "../auth/useAuth";
import { usePasskeysAvailability } from "../components/PasskeysAvailability";
import { requestSetUp } from "./account/useTwoFactor";

// #1281/#1443 — names a passkey only where passkeys can be used here (server
// enabled: true, no live 404 Passkeys.Off, non-IP host, WebAuthn-capable
// browser). When the banner starts its own GET /api/v1/auth/passkeys check
// (Dashboard on a supported host/browser with no cached state yet), it stays
// hidden until the bounded check settles so the sentence never changes under
// the reader's eyes; on failure or timeout, or wherever passkeys cannot be
// used, it renders the two-factor-only sentence. Where no read is started (IP
// host, unsupported browser, cached session state, or Account passing its own
// state), nothing waits. Shown on Dashboard and Account only while the status
// route sends requiredBy and the Owner has neither factor. Once the deadline
// has passed, it hands over to the setup screen. Set up hands the intent to
// Account: Account focuses Security when passkeys are on, or opens app set-up
// when off.
export function TwoFactorDeadlineBanner({
  status,
  onSetUp,
  passkeysEnabled,
}: {
  status: TwoFactorStatus | null;
  onSetUp?: () => void;
  passkeysEnabled?: boolean | null;
}) {
  const { t, i18n } = useTranslation("account");
  const { setMustEnrolTwoFactor } = useAuth();
  const { enabled: cachedPasskeysEnabled, settled: availabilitySettled, ensureChecked } = usePasskeysAvailability();
  const navigate = useNavigate();
  const ms = status && !hasSecondFactor(status) && status.requiredBy ? Date.parse(status.requiredBy) : NaN;
  const passed = ms <= Date.now();
  const visible = !Number.isNaN(ms) && !passed;
  const passkeyClientSupported = passkeyBlockReason(false) === null;
  const needsCheck = visible && passkeysEnabled === undefined && passkeyClientSupported;
  const waiting = needsCheck && !availabilitySettled;

  useEffect(() => {
    if (passed) setMustEnrolTwoFactor(true);
  }, [passed, setMustEnrolTwoFactor]);

  useEffect(() => {
    if (needsCheck) ensureChecked();
  }, [needsCheck, ensureChecked]);

  if (!visible || waiting) return null;
  const serverEnabled = passkeysEnabled !== undefined ? passkeysEnabled : cachedPasskeysEnabled;
  const canUsePasskey = serverEnabled === true && passkeyClientSupported;
  const when = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(ms);
  const setUp = onSetUp ?? (() => void navigate("/account", { state: requestSetUp() }));
  // role="note": the MUI default "alert" would read to the E2E suite as an error.
  return (
    <Alert severity="warning" role="note" sx={{ mb: 2 }}
      action={<Button color="inherit" size="small" onClick={setUp}>{t("setUpButton")}</Button>}>
      {t(canUsePasskey ? "deadlineBannerWithPasskey" : "deadlineBanner", { deadline: when })}
    </Alert>
  );
}
