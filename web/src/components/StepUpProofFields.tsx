import type { Dispatch, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Button, Divider, TextField, Typography } from "@mui/material";
import type { TextFieldProps } from "@mui/material";
import type { StepUpProof } from "../api/client";
import type { PasskeyBlockReason } from "../auth/passkey";
import { useAuth } from "../auth/useAuth";
import { useMe } from "../session/SessionContext";
import { SecondFactorCodeField } from "./SecondFactorCodeField";
import type { StepUpProofHandle } from "./useStepUpProof";

const UNAVAILABLE_KEY: Record<PasskeyBlockReason, "passkeySecondIpHost" | "passkeySecondUnsupported" | "passkeyStepUpOff"> = {
  ipHost: "passkeySecondIpHost",
  browser: "passkeySecondUnsupported",
  off: "passkeyStepUpOff",
};

type ProofInputProps =
  | { proof: StepUpProofHandle; value?: never; onChange?: never }
  | { proof?: never; value: StepUpProof; onChange: Dispatch<SetStateAction<StepUpProof>> };

// #1398/#1443 — the lab's proof() in every step-up dialog: "Confirm it's you",
// who is signed in, and either the passkey prompt line, the unavailable
// warning, or the password (+ code) fields.
export function ConfirmItsYou({ disabled = false, ruled = true, ...input }: ProofInputProps & {
  disabled?: boolean;
  // The rule sets the block apart from what sits above it; with nothing
  // above, it would only underline the dialog's title.
  ruled?: boolean;
}) {
  const { t } = useTranslation("users");
  const { t: ta } = useTranslation("account");
  const { twoFactor } = useAuth();
  const me = useMe();
  const passwordMode = !input.proof || input.proof.state.kind === "password";
  const needsCode = input.proof ? (input.proof.state.kind === "password" && input.proof.state.needsCode) : twoFactor;
  return (
    <>
      {ruled && <Divider />}
      <Typography component="h3" variant="h3">{t("confirmItsYouHeading")}</Typography>
      {passwordMode && <p className="muted">{ta(needsCode ? "proofHint" : "proofHintPassword")}</p>}
      {me && (
        <Typography variant="caption" sx={{ overflowWrap: "anywhere" }}>
          {t("signedInAsCaption", { email: me.email })}
        </Typography>
      )}
      <StepUpProofFields
        {...input}
        label={t("stepUpFieldLabel")}
        codeLabel={t("stepUpCodeFieldLabel")}
        disabled={disabled}
      />
    </>
  );
}

// #308/#798/#1443 — renders the active step-up proof: passkey one-step intro
// (with method switch when an app is also set up), unavailable warning when
// passkey-only and blocked, or current password (+ authenticator/recovery code
// and switch back to passkey when available).
export function StepUpProofFields({
  proof, value, onChange, disabled, codeLabel, ...field
}: Omit<TextFieldProps, "type" | "value" | "onChange" | "slotProps"> & ProofInputProps & {
  // A shorter code label, for a dialog too narrow for the full one at 390px.
  codeLabel?: string;
}) {
  const { t: ta } = useTranslation("auth");
  const { twoFactor } = useAuth();
  // The code field marks itself required the way the caller's password label
  // does: the Users dialogs write a literal asterisk, /connect writes none.
  const marked = typeof field.label === "string" && field.label.trimEnd().endsWith("*");

  if (proof) {
    if (proof.state.kind === "unavailable") {
      return <Alert severity="warning">{ta(UNAVAILABLE_KEY[proof.state.reason])}</Alert>;
    }
    if (proof.state.kind === "passkey") {
      return (
        <>
          <p className="muted">{ta("passkeyStepUpIntro")}</p>
          {proof.otherMethod === "password" ? (
            <Button variant="text" type="button" disabled={disabled} onClick={proof.switchMethod} sx={{ alignSelf: "flex-start" }}>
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
          <Button variant="text" type="button" disabled={disabled} onClick={proof.switchMethod} sx={{ alignSelf: "flex-start" }}>
            {ta("passkeySecondSubmit")}
          </Button>
        )}
      </>
    );
  }

  return (
    <>
      <TextField
        {...field}
        disabled={disabled}
        type="password"
        value={value.password}
        slotProps={{ htmlInput: { required: true, maxLength: 256, autoComplete: "current-password" } }}
        onChange={(e) => {
          const password = e.target.value;
          onChange((prev) => ({ ...prev, password }));
        }}
      />
      {twoFactor && (
        <SecondFactorCodeField
          required={marked}
          {...(codeLabel !== undefined && { label: codeLabel })}
          value={value.code ?? ""}
          disabled={disabled}
          onChange={(code) => onChange((prev) => ({ ...prev, code }))}
        />
      )}
    </>
  );
}
