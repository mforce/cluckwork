import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, Paper, Stack, TextField, Typography } from "@mui/material";
import { PASSKEY_NAME_MAX } from "../../api/cluckwork";
import { useAuth } from "../../auth/useAuth";
import { BusyButton } from "../../components/BusyButton";
import { DialogError } from "../../components/DialogError";
import { useFarm } from "../../farm/useFarm";
import { useMe } from "../../session/SessionContext";
import type { Passkeys } from "./usePasskeys";

const CREATE_LABEL = { ready: "createPasskeyButton", cancelled: "tryAgainButton", spent: "startAgainButton" } as const;

// #1283 "Registration A": after the step-up, the create step takes the
// Account page, as the app's enrolment does (TwoFactorFlow).
export function PasskeyFlow({
  passkeys,
  onSetUpApp,
  embedded = false,
  onLeave,
  deviceEmail,
  deviceFarm,
}: {
  passkeys: Passkeys;
  onSetUpApp?: () => void;
  embedded?: boolean;
  onLeave?: () => void;
  deviceEmail?: string;
  deviceFarm?: string;
}) {
  const { t } = useTranslation("account");
  const { t: tc } = useTranslation("common");
  const { twoFactor: enrolled } = useAuth();
  const meEmail = useMe()?.email;
  const farmName = useFarm().farm?.name;
  const email = deviceEmail ?? meEmail;
  const farm = deviceFarm ?? farmName;
  const { flow, list, onCreate, leaveFlow, dialog: { busy, isPending, errors } } = passkeys;
  const leave = onLeave ?? leaveFlow;
  // A first factor ends every other session (record 1282 decision 16). The
  // warning reads the session and the list as they are now, and shows while
  // the list is not known: an extra warning is the safe side.
  const first = !enrolled && !list.data?.passkeys.length;
  // The flow leaves the page between two create steps, so a new one starts
  // from the default name and Start again keeps the one the user typed.
  // Maintainer, 2026-11-24: one neutral name for everyone, no device guess.
  const [createName, setCreateName] = useState<string>(() => t("passkeyDefaultName"));
  // The control that opened this step has left the page, so its heading takes focus.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, [flow.step]);

  let body;
  if (flow.step === "created") {
    body = (
      <Stack spacing={2}>
        <Typography variant="h2" ref={headingRef} tabIndex={-1}>{t("passkeyCreatedHeading")}</Typography>
        <Alert severity="success">{t("passkeyReady", { name: flow.name })}</Alert>
        <Typography>{t("passkeyReadyHint")}</Typography>
        <Typography color="text.secondary">{t("passkeyManageHint")}</Typography>
        <Box><Button variant="contained" onClick={leave}>{t("doneButton")}</Button></Box>
      </Stack>
    );
  } else if (flow.step === "unsupported") {
    body = (
      <Stack spacing={2}>
        <Typography variant="h2" ref={headingRef} tabIndex={-1}>{t("passkeyUnsupportedHeading")}</Typography>
        <Alert severity="warning">{t("passkeyUnsupported")}</Alert>
        <Typography>{t("passkeyUnsupportedHint")}</Typography>
        <Stack direction="row" spacing={2} sx={{ flexWrap: "wrap", gap: 1 }}>
          <Button variant="contained" onClick={leave}>{t("backToSecurityButton")}</Button>
          {!enrolled && onSetUpApp && (
            <Button variant="outlined" onClick={() => { leaveFlow(); onSetUpApp(); }}>{t("setUpTitle")}</Button>
          )}
        </Stack>
      </Stack>
    );
  } else if (flow.step === "create") {
    const waiting = isPending("create");
    const blank = !createName.trim();
    body = (
      <Stack spacing={2} component="form" onSubmit={(e) => onCreate(e, createName)} sx={{ maxWidth: "32rem" }}>
        <Typography variant="h2" ref={headingRef} tabIndex={-1}>{t("createPasskeyHeading")}</Typography>
        <Typography color="text.secondary">{t("createPasskeyHint")}</Typography>
        {flow.phase === "cancelled" && <Alert severity="warning">{t("passkeyCancelled")}</Alert>}
        <TextField label={t("passkeyNameLabel")} helperText={t(blank ? "passkeyNameRequired" : "passkeyNameHint")} error={blank}
          value={createName} required disabled={busy}
          onChange={(e) => setCreateName(e.target.value)} slotProps={{ htmlInput: { maxLength: PASSKEY_NAME_MAX } }} />
        {email && farm && (
          <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
            {t("passkeyDeviceName", { email, farm })}
          </Typography>
        )}
        {first && <Alert severity="warning" role="note">{t("passkeySessionWarning")}</Alert>}
        {waiting && <Alert severity="info">{t("passkeyWaiting")}</Alert>}
        <DialogError errors={errors} scope="create" />
        <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
          <BusyButton variant="contained" type="submit" busy={waiting} disabled={busy || blank || passkeys.passkeysOff}>
            {t(CREATE_LABEL[flow.phase])}
          </BusyButton>
          <button type="button" className="link" onClick={leave} disabled={busy}>{tc("cancel")}</button>
        </Stack>
      </Stack>
    );
  }

  if (embedded) return body ?? null;

  return (
    <Box component="section" sx={{ maxWidth: "760px" }}>
      <Typography variant="overline" color="text.secondary" component="p" sx={{ m: 0 }}>{t("flowEyebrow")}</Typography>
      <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 }, mt: 1 }}>{body}</Paper>
    </Box>
  );
}
