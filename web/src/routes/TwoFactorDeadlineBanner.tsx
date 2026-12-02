import { useEffect, useState } from "react";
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
// browser). On every page (Dashboard and Account), when passkeys could be used
// here and the session check has not settled yet, the banner stays hidden until
// the bounded check settles so the sentence never changes under the reader's
// eyes; on failure or timeout it renders the two-factor-only sentence and keeps
// it until unmount even if a slow Account list read lands later. Where no read
// is needed (IP host, unsupported browser, or cached session state), nothing
// waits. Shown only while the status route sends requiredBy and the Owner has
// neither factor. Once the deadline has passed, it hands over to the setup
// screen. Set up hands the intent to Account: Account focuses Security when
// passkeys are on, or opens app set-up when off.
export function TwoFactorDeadlineBanner({
  status,
  onSetUp,
}: {
  status: TwoFactorStatus | null;
  onSetUp?: () => void;
}) {
  const { t, i18n } = useTranslation("account");
  const { credentialKey, setMustEnrolTwoFactor } = useAuth();
  const { enabled, settled, ensureChecked } = usePasskeysAvailability();
  const navigate = useNavigate();
  const [shown, setShown] = useState<{ key: string | null; withPasskey: boolean } | null>(null);
  const ms = status && !hasSecondFactor(status) && status.requiredBy ? Date.parse(status.requiredBy) : NaN;
  const passed = ms <= Date.now();
  const visible = !Number.isNaN(ms) && !passed;
  const passkeyClientSupported = passkeyBlockReason(false) === null;
  const needsCheck = visible && passkeyClientSupported;
  const waiting = needsCheck && !settled;
  const rendering = visible && !waiting;
  const canUsePasskey = enabled === true && passkeyClientSupported;
  const activeShown = shown !== null && shown.key === credentialKey ? shown.withPasskey : null;
  // Keep the first rendered sentence for this mount so a late Account list
  // answer after the 3 s wait never swaps text; a live 404 still drops it.
  const showPasskeyWording = activeShown === null ? canUsePasskey : (activeShown && canUsePasskey);

  useEffect(() => {
    if (passed) setMustEnrolTwoFactor(true);
  }, [passed, setMustEnrolTwoFactor]);

  useEffect(() => {
    if (needsCheck) ensureChecked();
  }, [needsCheck, ensureChecked]);

  useEffect(() => {
    if (!rendering) return;
    setShown((prev) => (prev !== null && prev.key === credentialKey ? prev : { key: credentialKey, withPasskey: canUsePasskey }));
  }, [rendering, credentialKey, canUsePasskey]);

  if (!rendering) return null;
  const when = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(ms);
  const setUp = onSetUp ?? (() => void navigate("/account", { state: requestSetUp() }));
  // role="note": the MUI default "alert" would read to the E2E suite as an error.
  return (
    <Alert severity="warning" role="note" sx={{ mb: 2 }}
      action={<Button color="inherit" size="small" onClick={setUp}>{t("setUpButton")}</Button>}>
      {t(showPasskeyWording ? "deadlineBannerWithPasskey" : "deadlineBanner", { deadline: when })}
    </Alert>
  );
}
