import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Button, Stack, TextField, Typography,
} from "@mui/material";
import { changePassword, isProblem } from "../../api/client";
import { assertStepUpPasskey, passkeyBlockReason } from "../../auth/passkey";
import type { PasskeyBlockReason } from "../../auth/passkey";
import { useAuth } from "../../auth/useAuth";
import { BusyButton } from "../../components/BusyButton";
import { SecondFactorCodeField } from "../../components/SecondFactorCodeField";
import { usePendingAction } from "../../components/usePendingAction";
import { errText } from "../../lib/errText";

const MIN_LENGTH = 12;

const UNAVAILABLE_KEY: Record<PasskeyBlockReason, "passkeySecondIpHost" | "passkeySecondUnsupported" | "passkeyStepUpOff"> = {
  ipHost: "passkeySecondIpHost",
  browser: "passkeySecondUnsupported",
  off: "passkeyStepUpOff",
};

// #165/#1279/#1443 — self-service password change. Keeps the three password
// fields for everyone; a passkey user confirms with their passkey on submit
// after client-side validation, or switches to an authenticator code if they
// also have the app.
export function ChangePasswordSection({ passkeysOff, onPasskeysOff }: {
  passkeysOff: boolean;
  onPasskeysOff: () => void;
}) {
  const { t } = useTranslation("account");
  const { t: ta } = useTranslation("auth");
  const { isAuthenticated, twoFactor, hasPasskey } = useAuth();
  const [current, setCurrent] = useState("");
  const [code, setCode] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [choice, setChoice] = useState<"passkey" | "code">("passkey");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const { busy, run } = usePendingAction();
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      abortRef.current?.abort();
      abortRef.current = null;
      setCurrent("");
      setCode("");
      setNext("");
      setConfirm("");
      setChoice("passkey");
    }
  }, [isAuthenticated]);

  const blocked = hasPasskey ? passkeyBlockReason(passkeysOff) : null;
  const mode: "passkey" | "code" | "password" | "unavailable" = !hasPasskey
    ? (twoFactor ? "code" : "password")
    : blocked !== null
      ? (twoFactor ? "code" : "unavailable")
      : (choice === "passkey" || !twoFactor)
        ? "passkey"
        : "code";
  const canSwitch = hasPasskey && twoFactor && blocked === null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || mode === "unavailable") return;
    setError(null);
    setMessage(null);

    // Caught here before opening any passkey prompt or making a round-trip.
    if (next !== confirm) {
      setError(t("passwordMismatchError"));
      return;
    }
    if (next.length < MIN_LENGTH) {
      setError(t("passwordTooShortError", { min: MIN_LENGTH }));
      return;
    }

    await run("change-password", async () => {
      if (mode === "passkey") {
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          const answer = await assertStepUpPasskey(controller.signal);
          if (controller.signal.aborted) return;
          if (answer === null) {
            setError(ta("passkeyStepUpCancelled"));
            return;
          }
          await changePassword({ currentPassword: current, newPassword: next, passkey: answer });
          setMessage(t("passwordChangedMessage"));
          setCurrent("");
          setNext("");
          setConfirm("");
          setChoice("passkey");
        } catch (err) {
          if (isProblem(err, 404, "Passkeys.Off")) {
            onPasskeysOff();
            return;
          }
          setError(errText(err));
        } finally {
          if (abortRef.current === controller) abortRef.current = null;
        }
        return;
      }

      const entered = code;
      setCode("");
      try {
        await changePassword({ currentPassword: current, newPassword: next, ...(twoFactor && { code: entered }) });
        setMessage(t("passwordChangedMessage"));
        setCurrent("");
        setNext("");
        setConfirm("");
        setChoice("passkey");
      } catch (err) {
        setError(errText(err));
      }
    });
  }

  return (
    <Accordion defaultExpanded disableGutters slotProps={{ transition: { unmountOnExit: true } }}>
      <AccordionSummary expandIcon={<ChevronDown size={18} aria-hidden />}>
        <Typography variant="h3" component="span">{t("changePasswordHeading")}</Typography>
      </AccordionSummary>
      <AccordionDetails>
        <Typography variant="body2" color="text.secondary">
          {t("changePasswordHint")}
        </Typography>
        <Stack component="form" spacing={2} sx={{ mt: 2, maxWidth: "24rem" }} onSubmit={onSubmit}>
          <TextField
            label={t("currentPasswordLabel")}
            type="password"
            value={current}
            required
            autoComplete="current-password"
            onChange={(e) => setCurrent(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 256 } }}
          />
          <TextField
            label={t("newPasswordLabel", { min: MIN_LENGTH })}
            type="password"
            value={next}
            required
            autoComplete="new-password"
            onChange={(e) => setNext(e.target.value)}
            slotProps={{ htmlInput: { minLength: MIN_LENGTH, maxLength: 256 } }}
          />
          <TextField
            label={t("confirmPasswordLabel")}
            type="password"
            value={confirm}
            required
            autoComplete="new-password"
            onChange={(e) => setConfirm(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 256 } }}
          />
          {mode === "passkey" && (
            <>
              <Typography variant="body2" color="text.secondary">{t("changePasswordPasskeyHint")}</Typography>
              {canSwitch && (
                <Button variant="text" type="button" disabled={busy} sx={{ alignSelf: "flex-start" }}
                  onClick={() => { setError(null); setCode(""); setChoice("code"); }}>
                  {ta("passkeySecondUseCode")}
                </Button>
              )}
            </>
          )}
          {mode === "code" && (
            <>
              <SecondFactorCodeField value={code} onChange={setCode} disabled={busy} />
              {canSwitch && (
                <Button variant="text" type="button" disabled={busy} sx={{ alignSelf: "flex-start" }}
                  onClick={() => { setError(null); setCode(""); setChoice("passkey"); }}>
                  {ta("passkeySecondSubmit")}
                </Button>
              )}
            </>
          )}
          {mode === "unavailable" && blocked !== null && (
            <Alert severity="warning">{ta(UNAVAILABLE_KEY[blocked])}</Alert>
          )}
          {error && <Alert severity="error">{error}</Alert>}
          {message && <Alert severity="success">{message}</Alert>}
          <Stack direction="row">
            <BusyButton variant="contained" type="submit" busy={busy} disabled={busy || mode === "unavailable"}>
              {t("changePasswordButton")}
            </BusyButton>
          </Stack>
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}
