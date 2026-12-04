import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Alert, Button } from "@mui/material";
import { hasSecondFactor } from "../api/cluckwork";
import type { TwoFactorStatus } from "../api/cluckwork";
import { passkeyBlockReason } from "../auth/passkey";
import { useAuth } from "../auth/useAuth";
import { usePasskeysAvailability } from "../components/PasskeysAvailability";
import { useRecoveryCodesSlot } from "../auth/RecoveryCodesProvider";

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
  const { userId, setMustEnrolTwoFactor } = useAuth();
  const { enabled, settled, ensureChecked } = usePasskeysAvailability();
  const { requestSetUp } = useRecoveryCodesSlot();
  const navigate = useNavigate();
  const [shown, setShown] = useState<{ userId: string | null; withPasskey: boolean } | null>(null);
  const activeShown = shown !== null && shown.userId === userId ? shown.withPasskey : null;
  const ms = status && !hasSecondFactor(status) && status.requiredBy ? Date.parse(status.requiredBy) : NaN;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!Number.isFinite(ms)) return;
    let timer: ReturnType<typeof setTimeout>;
    function checkDeadline() {
      const current = Date.now();
      setNow(current);
      if (current < ms) timer = setTimeout(checkDeadline, Math.min(ms - current, 2_147_483_647));
    }
    checkDeadline();
    return () => clearTimeout(timer);
  }, [ms, userId]);
  const passed = ms <= now;
  const visible = !Number.isNaN(ms) && !passed;
  const passkeyClientSupported = passkeyBlockReason(false) === null;
  const needsCheck = visible && passkeyClientSupported;
  const waiting = needsCheck && !settled;
  const rendering = visible && !waiting;
  const canUsePasskey = enabled === true && passkeyClientSupported;
  // Keep the first rendered sentence for this user on this mount so a late
  // Account list answer after the 3 s wait never swaps text; a live 404 still
  // drops it, and an in-place user change restarts the wait.
  const showPasskeyWording = canUsePasskey && activeShown !== false;

  useEffect(() => {
    if (passed) setMustEnrolTwoFactor(true);
  }, [passed, setMustEnrolTwoFactor]);

  useEffect(() => {
    if (needsCheck) ensureChecked();
  }, [needsCheck, ensureChecked]);

  useEffect(() => {
    if (rendering && activeShown === null) setShown({ userId, withPasskey: canUsePasskey });
  }, [rendering, activeShown, userId, canUsePasskey]);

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
