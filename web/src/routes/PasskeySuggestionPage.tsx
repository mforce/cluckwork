import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CircularProgress, Stack, Typography } from "@mui/material";
import { getAccount, getMe, getTwoFactorStatus, hasSecondFactor } from "../api/cluckwork";
import type { TwoFactorStatus } from "../api/cluckwork";
import { passkeyBlockReason } from "../auth/passkey";
import { useAuth } from "../auth/useAuth";
import { AuthShell } from "../components/AuthShell";
import { useLatestLoad } from "../components/useLatestLoad";
import { PASSKEYS_CHECK_TIMEOUT_MS, usePasskeysAvailability } from "../components/PasskeysAvailability";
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

function loadTwoFactorStatusBounded(signal: AbortSignal): Promise<TwoFactorStatus> {
  const controller = new AbortController();
  return new Promise<TwoFactorStatus>((resolve, reject) => {
    let settled = false;
    const finish = (cb: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      cb();
    };
    const onAbort = () => {
      controller.abort();
      finish(() => reject(new DOMException("Two-factor status check aborted.", "AbortError")));
    };
    const timer = setTimeout(() => {
      controller.abort();
      finish(() => reject(new DOMException("Two-factor status check timed out.", "AbortError")));
    }, PASSKEYS_CHECK_TIMEOUT_MS);
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    void getTwoFactorStatus(controller.signal).then(
      (data) => finish(() => resolve(data)),
      (err: unknown) => finish(() => reject(err)),
    );
  });
}

function CheckingSpinner() {
  const { t: tc } = useTranslation("common");
  return (
    <Stack
      role="status"
      spacing={1.5}
      sx={{ alignItems: "center", justifyContent: "center", minHeight: 160 }}
    >
      <CircularProgress size={24} aria-hidden="true" />
      <Typography variant="body2" color="text.secondary">{tc("loading")}</Typography>
    </Stack>
  );
}

// #1444 — one-time post-password-sign-in passkey suggestion (pick A, existing
// auth card). Mounted by ProtectedRoute outside SessionProvider so neither
// Dashboard nor /connect runs before eligibility settles or the user chooses.
export function PasskeySuggestionPage() {
  const { t } = useTranslation("auth");
  const { userId, hasPasskey, clearPasskeySuggestion } = useAuth();
  const { enabled: passkeysEnabled } = usePasskeysAvailability();
  const [shown, setShown] = useState(false);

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
    blocked ? Promise.resolve(null) : loadTwoFactorStatusBounded(signal),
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

  const handleShown = useCallback(() => setShown(true), []);

  if (blocked || (!status.loading && !eligible) || userId === null) return null;

  return (
    <AuthShell footerNote={shown ? t("passkeySuggestionShellFooter") : ""}>
      {!eligible || status.data === null ? (
        <CheckingSpinner />
      ) : (
        <PasskeySuggestionOffer
          userId={userId}
          twoFactorEnabled={status.data.enabled}
          onShown={handleShown}
          onFinish={clearPasskeySuggestion}
        />
      )}
    </AuthShell>
  );
}

type OfferStage = "checking" | "shown";

function PasskeySuggestionOffer({
  userId,
  twoFactorEnabled,
  onShown,
  onFinish,
}: {
  userId: string;
  twoFactorEnabled: boolean;
  onShown: () => void;
  onFinish: () => void;
}) {
  const { t } = useTranslation("auth");
  const { t: tn } = useTranslation("nav");
  const { enabled: passkeysEnabled, settled: passkeysSettled, ensureChecked } = usePasskeysAvailability();
  const passkeys = usePasskeys();
  const [stage, setStage] = useState<OfferStage>("checking");
  const headingRef = useRef<HTMLHeadingElement>(null);

  const isCreateStep = passkeys.flow.step === "create";
  const identity = useLatestLoad([isCreateStep], async (signal) => {
    if (!isCreateStep) return null;
    const [meResult, accountResult] = await Promise.allSettled([getMe(signal), getAccount(signal)]);
    return {
      email: meResult.status === "fulfilled" ? meResult.value.email : undefined,
      farm: accountResult.status === "fulfilled" ? accountResult.value.name : undefined,
    };
  });

  useEffect(() => {
    ensureChecked();
  }, [ensureChecked]);

  useEffect(() => {
    if (stage === "checking") {
      if (passkeysEnabled === false || (passkeysSettled && passkeysEnabled !== true)) {
        onFinish();
        return;
      }
      if (passkeysEnabled === true) {
        markPasskeySuggestionDismissed(userId);
        setStage("shown");
        onShown();
      }
      return;
    }
    if (passkeysEnabled === false && passkeys.flow.step !== "created") {
      onFinish();
    }
  }, [stage, passkeysEnabled, passkeysSettled, passkeys.flow.step, userId, onShown, onFinish]);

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

  if (stage !== "shown") return <CheckingSpinner />;

  function exitFlow() {
    passkeys.leaveFlow();
    onFinish();
  }

  return (
    <>
      {passkeys.flow.step !== "list" ? (
        <PasskeyFlow
          passkeys={passkeys}
          embedded
          onLeave={exitFlow}
          deviceEmail={identity.data?.email}
          deviceFarm={identity.data?.farm}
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
      <PasskeyStepUpDialog passkeys={passkeys} />
    </>
  );
}
