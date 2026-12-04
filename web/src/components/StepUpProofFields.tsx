import { useAuth } from "../auth/useAuth";
import { useEffect, useRef } from "react";
import type { MouseEvent, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Button, Divider, TextField, Typography } from "@mui/material";
import type { TextFieldProps } from "@mui/material";
import type { PasskeyBlockReason } from "../auth/passkey";
import { useMe } from "../session/SessionContext";
import { SecondFactorCodeField } from "./SecondFactorCodeField";
import type { StepUpProofView } from "./useStepUpProof";

export const STEP_UP_UNAVAILABLE_KEY: Record<PasskeyBlockReason, "passkeySecondIpHost" | "passkeySecondUnsupported" | "passkeyStepUpOff"> = {
  ipHost: "passkeySecondIpHost",
  browser: "passkeySecondUnsupported",
  off: "passkeyStepUpOff",
};

// #1398/#1443 — the lab's proof() in every step-up dialog: "Confirm it's you",
// who is signed in, and either the passkey prompt line, the unavailable
// warning, or the password (+ code) fields.
export function ConfirmItsYou({ proof, disabled = false, ruled = true, primaryActionRef }: {
  proof: StepUpProofView;
  disabled?: boolean;
  // The rule sets the block apart from what sits above it; with nothing
  // above, it would only underline the dialog's title.
  ruled?: boolean;
  primaryActionRef?: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useTranslation("users");
  const { t: ta } = useTranslation("account");
  const { email: tokenEmail } = useAuth();
  const me = useMe();
  const email = tokenEmail ?? me?.email;
  return (
    <>
      {ruled && <Divider />}
      <Typography component="h3" variant="h3">{t("confirmItsYouHeading")}</Typography>
      {proof.state.kind === "password" && (
        <p className="muted">{ta(proof.state.needsCode ? "proofHint" : "proofHintPassword")}</p>
      )}
      {email && (
        <Typography variant="caption" sx={{ overflowWrap: "anywhere" }}>
          {t("signedInAsCaption", { email })}
        </Typography>
      )}
      <StepUpProofFields
        proof={proof}
        label={t("stepUpFieldLabel")}
        codeLabel={t("stepUpCodeFieldLabel")}
        disabled={disabled}
        primaryActionRef={primaryActionRef}
      />
    </>
  );
}

// #308/#798/#1443 — renders the active step-up proof: passkey one-step intro
// (with method switch when an app is also set up), unavailable warning when
// passkey-only and blocked, or current password (+ authenticator/recovery code
// and switch back to passkey when available).
export function StepUpProofFields({
  proof, disabled, codeLabel, inputRef, primaryActionRef, ...field
}: Omit<TextFieldProps, "type" | "value" | "onChange" | "slotProps"> & {
  proof: StepUpProofView;
  // A shorter code label, for a dialog too narrow for the full one at 390px.
  codeLabel?: string;
  // Focus target after switching back to passkey when the dialog has no form
  // submit button (e.g. FlockAccessDialog's Assign button).
  primaryActionRef?: RefObject<HTMLButtonElement | null>;
}) {
  const { t: ta } = useTranslation("auth");
  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const switchButtonRef = useRef<HTMLButtonElement | null>(null);
  const focusRootRef = useRef<Element | null>(null);
  const switchedRef = useRef(false);

  // Move focus after a user-initiated method switch so keyboard and screen-reader
  // users land on the new method's first input (or the main action button when
  // switching back to passkey) rather than falling to <body> or the dialog shell.
  useEffect(() => {
    if (!switchedRef.current) return;
    switchedRef.current = false;
    if (proof.state.kind === "password") {
      passwordInputRef.current?.focus();
    } else if (proof.state.kind === "passkey") {
      const refTarget = primaryActionRef?.current && !primaryActionRef.current.disabled
        ? primaryActionRef.current
        : null;
      const mainBtn = refTarget
        ?? focusRootRef.current?.querySelector<HTMLButtonElement>('button[type="submit"]:not(:disabled)');
      (mainBtn ?? switchButtonRef.current)?.focus();
    }
  }, [proof.state.kind, primaryActionRef]);

  const onSwitchClick = (e: MouseEvent<HTMLButtonElement>) => {
    focusRootRef.current = e.currentTarget.closest("form, [role='dialog']");
    switchedRef.current = true;
    proof.switchMethod();
  };

  const mergePasswordRef = (el: HTMLInputElement | null) => {
    passwordInputRef.current = el;
    if (typeof inputRef === "function") inputRef(el);
    else if (inputRef && "current" in inputRef) (inputRef as { current: HTMLInputElement | null }).current = el;
  };

  // The code field marks itself required the way the caller's password label
  // does: the Users dialogs write a literal asterisk, /connect writes none.
  const marked = typeof field.label === "string" && field.label.trimEnd().endsWith("*");

  if (proof.state.kind === "unavailable") {
    // role="note": persistent state explanation, not a page error (the E2E suite
    // reads role="alert" as an error); the disabled submit button points here.
    return <Alert id={proof.describedBy} severity="warning" role="note">{ta(STEP_UP_UNAVAILABLE_KEY[proof.state.reason])}</Alert>;
  }
  if (proof.state.kind === "passkey") {
    return (
      <>
        <p className="muted">{ta("passkeyStepUpIntro")}</p>
        {proof.otherMethod === "password" ? (
          <Button ref={switchButtonRef} variant="text" type="button" disabled={disabled} onClick={onSwitchClick} sx={{ alignSelf: "flex-start" }}>
            {ta("passkeyStepUpUsePasswordCode")}
          </Button>
        ) : (
          <Typography variant="caption" color="text.secondary">{ta("passkeyStepUpOnly")}</Typography>
        )}
      </>
    );
  }
  return (
    <>
      <TextField
        {...field}
        inputRef={mergePasswordRef}
        disabled={disabled}
        type="password"
        value={proof.state.password}
        slotProps={{ htmlInput: { required: true, maxLength: 256, autoComplete: "current-password" } }}
        onChange={(e) => proof.setPassword(e.target.value)}
      />
      {proof.state.needsCode && (
        <SecondFactorCodeField
          required={marked}
          {...(codeLabel !== undefined && { label: codeLabel })}
          value={proof.state.code}
          disabled={disabled}
          onChange={proof.setCode}
        />
      )}
      {proof.otherMethod === "passkey" && (
        <Button ref={switchButtonRef} variant="text" type="button" disabled={disabled} onClick={onSwitchClick} sx={{ alignSelf: "flex-start" }}>
          {ta("passkeySecondSubmit")}
        </Button>
      )}
    </>
  );
}
