import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Button, Stack, TextField, Typography,
} from "@mui/material";
import { changePassword, isProblem, PROBLEM_TITLES } from "../../api/client";
import { useAuth } from "../../auth/useAuth";
import { BusyButton } from "../../components/BusyButton";
import { SecondFactorCodeField } from "../../components/SecondFactorCodeField";
import { STEP_UP_UNAVAILABLE_KEY } from "../../components/StepUpProofFields";
import { usePendingAction } from "../../components/usePendingAction";
import { useStepUpPasskey } from "../../components/useStepUpProof";
import { isAuthenticatorCode } from "../../lib/secondFactorMessage";
import { errText } from "../../lib/errText";

const MIN_LENGTH = 12;

// #165/#1279/#1443 — self-service password change. Keeps the three password
// fields for everyone and delegates passkey/code mode, unavailability, abort
// and 404 Passkeys.Off handling to useStepUpPasskey (using assertPasskey rather
// than prove, because /auth/change-password verifies the factor directly).
export function ChangePasswordSection({ passkeysOff, onPasskeysOff }: {
  passkeysOff: boolean;
  onPasskeysOff: () => void;
}) {
  const { t } = useTranslation("account");
  const { t: ta } = useTranslation("auth");
  const { isAuthenticated } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const { busy, run } = usePendingAction();
  const proof = useStepUpPasskey({ passkeysOff, onPasskeysOff, onSwitch: () => setError(null) });
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const submitButtonRef = useRef<HTMLButtonElement | null>(null);
  const switchedRef = useRef(false);

  useEffect(() => {
    if (!switchedRef.current) return;
    switchedRef.current = false;
    if (proof.state.kind === "password") codeInputRef.current?.focus();
    else if (proof.state.kind === "passkey") submitButtonRef.current?.focus();
  }, [proof.state.kind]);

  const onSwitchClick = () => {
    switchedRef.current = true;
    proof.switchMethod();
  };

  useEffect(() => {
    if (!isAuthenticated) {
      setCurrent("");
      setNext("");
      setConfirm("");
    }
  }, [isAuthenticated]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || !proof.canSubmit) return;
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
      const isPasskey = proof.state.kind === "passkey";
      try {
        let body: Parameters<typeof changePassword>[0];
        if (isPasskey) {
          const answer = await proof.assertPasskey();
          if (!answer) return;
          body = { currentPassword: current, newPassword: next, passkey: answer };
        } else if (proof.state.kind === "password") {
          const entered = proof.state.code;
          proof.setCode("");
          body = { currentPassword: current, newPassword: next, ...(proof.state.needsCode && { code: entered }) };
        } else {
          return;
        }
        await changePassword(body);
        setMessage(t("passwordChangedMessage"));
        setCurrent("");
        setNext("");
        setConfirm("");
        proof.reset();
      } catch (err) {
        if (isPasskey && isProblem(err, PROBLEM_TITLES.passkeysOff, 404)) {
          onPasskeysOff();
          return;
        }
        setError(errText(err, proof.state.kind === "password" && proof.state.needsCode && isAuthenticatorCode(proof.state.code)));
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
            disabled={busy}
            required
            autoComplete="current-password"
            onChange={(e) => setCurrent(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 256 } }}
          />
          <TextField
            label={t("newPasswordLabel", { min: MIN_LENGTH })}
            type="password"
            value={next}
            disabled={busy}
            required
            autoComplete="new-password"
            onChange={(e) => setNext(e.target.value)}
            slotProps={{ htmlInput: { minLength: MIN_LENGTH, maxLength: 256 } }}
          />
          <TextField
            label={t("confirmPasswordLabel")}
            type="password"
            value={confirm}
            disabled={busy}
            required
            autoComplete="new-password"
            onChange={(e) => setConfirm(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 256 } }}
          />
          {proof.state.kind === "passkey" && (
            <>
              <Typography variant="body2" color="text.secondary">{t("changePasswordPasskeyHint")}</Typography>
              {proof.otherMethod === "password" && (
                <Button variant="text" type="button" disabled={busy} sx={{ alignSelf: "flex-start" }}
                  onClick={onSwitchClick}>
                  {ta("passkeySecondUseCode")}
                </Button>
              )}
            </>
          )}
          {proof.state.kind === "password" && proof.state.needsCode && (
            <>
              <SecondFactorCodeField inputRef={codeInputRef} value={proof.state.code} onChange={proof.setCode} disabled={busy} />
              {proof.otherMethod === "passkey" && (
                <Button variant="text" type="button" disabled={busy} sx={{ alignSelf: "flex-start" }}
                  onClick={onSwitchClick}>
                  {ta("passkeySecondSubmit")}
                </Button>
              )}
            </>
          )}
          {proof.state.kind === "unavailable" && (
            <Alert id={proof.describedBy} severity="warning" role="note">{ta(STEP_UP_UNAVAILABLE_KEY[proof.state.reason])}</Alert>
          )}
          {error && <Alert severity="error">{error}</Alert>}
          {message && <Alert severity="success">{message}</Alert>}
          <Stack direction="row">
            <BusyButton ref={submitButtonRef} variant="contained" type="submit" busy={busy} disabled={busy || !proof.canSubmit}
              aria-describedby={proof.describedBy}>
              {t("changePasswordButton")}
            </BusyButton>
          </Stack>
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}
