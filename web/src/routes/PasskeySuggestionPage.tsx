import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Stack, Typography } from "@mui/material";
import { getTwoFactorStatus, hasSecondFactor } from "../api/cluckwork";
import { passkeyBlockReason } from "../auth/passkey";
import { useAuth } from "../auth/useAuth";
import { AuthShell } from "../components/AuthShell";
import { useLatestLoad } from "../components/useLatestLoad";
import { usePasskeysAvailability } from "../components/PasskeysAvailability";
import { PasskeyFlow } from "./account/PasskeyFlow";
import { PasskeyStepUpDialog } from "./account/PasskeysSection";
import { usePasskeys } from "./account/usePasskeys";

const DISMISSED_KEY_PREFIX = "cluckwork.passkeySuggestionDismissed:";

export function passkeySuggestionDismissedKey(userId: string): string {
  return `${DISMISSED_KEY_PREFIX}${userId}`;
}

function isPasskeySuggestionDismissed(userId: string): boolean {
  try {
    return localStorage.getItem(passkeySuggestionDismissedKey(userId)) === "1";
  } catch {
    return false;
  }
}

function markPasskeySuggestionDismissed(userId: string): void {
  try {
    localStorage.setItem(passkeySuggestionDismissedKey(userId), "1");
  } catch {
    // Restricted storage mode: keep the screen working without persisting.
  }
}

// #1444 — one-time post-password-sign-in passkey suggestion (pick A, existing
// auth card). Mounted by ProtectedRoute outside SessionProvider so neither
// Dashboard nor /connect runs before eligibility settles or the user chooses.
export function PasskeySuggestionPage() {
  const { userId, hasPasskey, clearPasskeySuggestion } = useAuth();
  const { enabled: passkeysEnabled } = usePasskeysAvailability();

  const [blocked] = useState(
    () =>
      userId === null
      || hasPasskey
      || passkeyBlockReason(passkeysEnabled === false) !== null
      || isPasskeySuggestionDismissed(userId),
  );

  // Checks GET /api/v1/auth/two-factor before mounting usePasskeys so ineligible
  // users (e.g. Owners seeing the Owner-requirement notice) skip without calling
  // GET /api/v1/auth/passkeys.
  const status = useLatestLoad([userId, blocked], (signal) =>
    blocked ? Promise.resolve(null) : getTwoFactorStatus(signal),
  );

  const eligible =
    !blocked
    && !status.loading
    && status.error === null
    && status.data !== null
    && status.data.passkeys === 0
    && !(Boolean(status.data.requiredBy) && !hasSecondFactor(status.data));

  useEffect(() => {
    if (blocked || (!status.loading && !eligible)) clearPasskeySuggestion();
  }, [blocked, status.loading, eligible, clearPasskeySuggestion]);

  if (!eligible || userId === null || status.data === null) return null;

  return (
    <PasskeySuggestionOffer
      userId={userId}
      twoFactorEnabled={status.data.enabled}
      onFinish={clearPasskeySuggestion}
    />
  );
}

type OfferStage = "checking" | "shown";

function PasskeySuggestionOffer({
  userId,
  twoFactorEnabled,
  onFinish,
}: {
  userId: string;
  twoFactorEnabled: boolean;
  onFinish: () => void;
}) {
  const { t } = useTranslation("auth");
  const { t: tn } = useTranslation("nav");
  const { enabled: passkeysEnabled, settled: passkeysSettled, ensureChecked } = usePasskeysAvailability();
  const passkeys = usePasskeys();
  const [stage, setStage] = useState<OfferStage>("checking");
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    ensureChecked();
  }, [ensureChecked]);

  useEffect(() => {
    if (stage === "checking") {
      if (
        passkeysEnabled === false
        || passkeys.list.error !== null
        || (passkeysSettled && passkeysEnabled !== true)
      ) {
        onFinish();
        return;
      }
      if (passkeysEnabled === true) {
        markPasskeySuggestionDismissed(userId);
        setStage("shown");
      }
      return;
    }
    if (passkeysEnabled === false && passkeys.flow.step !== "created") {
      onFinish();
    }
  }, [stage, passkeysEnabled, passkeysSettled, passkeys.list.error, passkeys.flow.step, userId, onFinish]);

  useEffect(() => {
    if (stage === "shown") headingRef.current?.focus();
  }, [stage]);

  useEffect(() => {
    if (stage !== "shown") return;
    const previous = document.title;
    document.title = `${t("passkeySuggestionTitle")}${tn("titleSuffix")}`;
    return () => {
      document.title = previous;
    };
  }, [stage, t, tn]);

  if (stage !== "shown") return null;

  function exitFlow() {
    passkeys.leaveFlow();
    onFinish();
  }

  return (
    <>
      <AuthShell footerNote={t("passkeySuggestionShellFooter")}>
        {passkeys.flow.step !== "list" ? (
          <PasskeyFlow
            passkeys={passkeys}
            embedded
            onLeave={exitFlow}
          />
        ) : (
          <Stack spacing={2}>
            <Typography variant="h2" ref={headingRef} tabIndex={-1}>
              {t("passkeySuggestionTitle")}
            </Typography>
            <Typography variant="body2">
              {t("passkeySuggestionBody")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t(twoFactorEnabled ? "passkeySuggestionFallbackWithApp" : "passkeySuggestionFallback")}
            </Typography>
            <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", alignItems: "center" }}>
              <Button
                variant="contained"
                type="button"
                disabled={passkeys.dialog.busy}
                onClick={passkeys.openAdd}
              >
                {t("passkeySuggestionCreate")}
              </Button>
              <Button
                variant="text"
                type="button"
                disabled={passkeys.dialog.busy}
                onClick={onFinish}
              >
                {t("passkeySuggestionNotNow")}
              </Button>
            </Stack>
          </Stack>
        )}
      </AuthShell>
      <PasskeyStepUpDialog passkeys={passkeys} />
    </>
  );
}
