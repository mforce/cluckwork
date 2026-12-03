import { useCallback, useEffect, useRef, useState } from "react";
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

type GateState =
  | { kind: "blocked" }
  | { kind: "checking"; userId: string }
  | { kind: "offer"; userId: string; twoFactorEnabled: boolean };

// #1444 — one-time post-password-sign-in passkey suggestion (pick A, existing
// auth card). Mounted by ProtectedRoute outside SessionProvider so neither
// Dashboard nor /connect runs before eligibility settles or the user chooses.
export function PasskeySuggestionPage() {
  const { userId, hasPasskey, clearPasskeySuggestion } = useAuth();
  const { enabled: passkeysEnabled } = usePasskeysAvailability();
  const finish = useCallback(() => clearPasskeySuggestion?.(), [clearPasskeySuggestion]);

  const [gate, setGate] = useState<GateState>(() => {
    if (
      userId === null
      || hasPasskey
      || passkeyBlockReason(passkeysEnabled === false) !== null
      || isPasskeySuggestionDismissed(userId)
    ) {
      return { kind: "blocked" };
    }
    return { kind: "checking", userId };
  });

  const onEligible = useCallback((twoFactorEnabled: boolean) => {
    setGate((current) => (current.kind === "checking" ? { kind: "offer", userId: current.userId, twoFactorEnabled } : current));
  }, []);

  useEffect(() => {
    if (gate.kind === "blocked") finish();
  }, [gate.kind, finish]);

  if (gate.kind === "blocked") return null;

  if (gate.kind === "checking") {
    return (
      <TwoFactorEligibilityGate
        userId={gate.userId}
        onEligible={onEligible}
        onIneligible={finish}
      />
    );
  }

  return (
    <PasskeySuggestionOffer
      userId={gate.userId}
      twoFactorEnabled={gate.twoFactorEnabled}
      onFinish={finish}
    />
  );
}

// Checks GET /api/v1/auth/two-factor before mounting usePasskeys so ineligible
// users (e.g. Owners seeing the Owner-requirement notice) skip without calling
// GET /api/v1/auth/passkeys.
function TwoFactorEligibilityGate({
  userId,
  onEligible,
  onIneligible,
}: {
  userId: string;
  onEligible: (twoFactorEnabled: boolean) => void;
  onIneligible: () => void;
}) {
  const status = useLatestLoad([userId], getTwoFactorStatus);

  useEffect(() => {
    if (status.loading) return;
    if (status.error !== null || status.data === null) {
      onIneligible();
      return;
    }
    const ownerSeesNotice = Boolean(status.data.requiredBy) && !hasSecondFactor(status.data);
    if (status.data.passkeys > 0 || ownerSeesNotice) {
      onIneligible();
      return;
    }
    onEligible(status.data.enabled);
  }, [status.loading, status.error, status.data, onEligible, onIneligible]);

  return null;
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
    if (stage === "checking") ensureChecked();
  }, [stage, ensureChecked]);

  useEffect(() => {
    if (stage !== "checking") return;
    if (
      passkeysEnabled === false
      || passkeys.list.error !== null
      || (passkeysSettled && passkeysEnabled !== true)
      || (passkeys.list.data !== null && passkeys.list.data.passkeys.length > 0)
    ) {
      onFinish();
      return;
    }
    if (passkeysEnabled === true && passkeys.list.data !== null && passkeys.list.data.passkeys.length === 0) {
      markPasskeySuggestionDismissed(userId);
      setStage("shown");
    }
  }, [stage, passkeysEnabled, passkeysSettled, passkeys.list.error, passkeys.list.data, userId, onFinish]);

  useEffect(() => {
    if (stage === "shown" && passkeysEnabled === false) onFinish();
  }, [stage, passkeysEnabled, onFinish]);

  useEffect(() => {
    if (stage !== "shown") return;
    headingRef.current?.focus();
    document.title = `${t("passkeySuggestionTitle")}${tn("titleSuffix")}`;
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
            onCancel={exitFlow}
            onDone={exitFlow}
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
