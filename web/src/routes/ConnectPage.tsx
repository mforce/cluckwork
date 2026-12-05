import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, ReactNode, Ref } from "react";
import { useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Eye, Laptop, PenLine, UserRound } from "lucide-react";
import { Alert, Box, Button, Checkbox, Paper, Stack, Typography } from "@mui/material";
import { ApiError, isProblem, PROBLEM_TITLES } from "../api/client";
import { approveConsent, askConsent, declineConsent } from "../api/oauth";
import type { AuthorizeAnswer, ConsentRequest } from "../api/oauth";
import { useAuth } from "../auth/useAuth";
import { currentUserRole } from "../auth/claims";
import { READ_SCOPE, scopeEntry, scopeRank } from "../auth/oauthScopes";
import { PasskeyBrowserError, PasskeyCancelledError } from "../auth/passkey";
import { BusyButton } from "../components/BusyButton";
import { StepUpProofFields } from "../components/StepUpProofFields";
import { usePasskeysEnabled } from "../components/usePasskeysEnabled";
import { useStepUpProof } from "../components/useStepUpProof";
import { IncorrectAuthenticatorCodeError, secondFactorMessage } from "../lib/secondFactorMessage";
import { usePendingAction } from "../components/usePendingAction";
import { useLatestLoad } from "../components/useLatestLoad";
import { useFarm } from "../farm/useFarm";
import { roleLabel } from "../i18n/enums";
import { useMe } from "../session/SessionContext";

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

type View =
  | { kind: "loading" }
  | { kind: "refused" }
  | { kind: "off" }
  | { kind: "leaving" }
  | { kind: "ask"; request: ConsentRequest; selected: readonly string[] };

// #798 — the consent screen a connected app sends the user to (compact
// direction D, docs/designs/788-oauth-screens/SELECTION.md). Every Allow spends
// a step-up grant, a reconnect included. #1326 — the person ticks which of the
// requested permissions to grant; the choice belongs to the one request it was
// made for and is never stored.
export function ConnectPage() {
  const { t } = useTranslation("connect");
  const { search } = useLocation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const me = useMe();
  const { farm } = useFarm();
  // #1185 — the request this page is for. The answer carries its query, so an answer for a
  // query the person has left never shows under the new one.
  const ask = useLatestLoad([search], async (signal) => ({ search, answer: await askConsent(search, signal) }));
  // Where Allow or Cancel led, for the one read it answered: a fresh read clears it.
  const [outcome, setOutcome] = useState<{ read: typeof ask.data; kind: "leaving" | "off" } | null>(null);
  // The ticks belong to the one request they were made on; a new request starts afresh.
  const [choice, setChoice] = useState<{ request: ConsentRequest; selected: readonly string[] } | null>(null);
  const loaded = ask.data?.search === search ? ask.data.answer : null;
  const view: View = outcome && outcome.read === ask.data ? { kind: outcome.kind }
    : ask.error ? { kind: isOff(ask.error) ? "off" : "refused" }
    : !loaded ? { kind: "loading" }
    : "redirectUri" in loaded ? { kind: "leaving" }
    : { kind: "ask", request: loaded, selected: choice?.request === loaded ? choice.selected : initialSelection(loaded) };
  const [error, setError] = useState<string | null>(null);
  const { passkeysOff, markPasskeysOff } = usePasskeysEnabled();
  const proof = useStepUpProof({ passkeysOff, onPasskeysOff: markPasskeysOff, onSwitch: () => setError(null) });
  const { reset: resetProof } = proof;
  const activeSearchRef = useRef<string | null>(search);
  const { busy, run } = usePendingAction();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const wrongPassword = error === t("wrongPassword");

  // A new OAuth request or leaving the screen discards any pending proof or
  // prior error so one app's ceremony never approves or redirects for another.
  useEffect(() => {
    activeSearchRef.current = search;
    resetProof();
    setError(null);
    return () => {
      activeSearchRef.current = null;
    };
  }, [search, resetProof]);

  // A screen reader starts at the request, and a phone keeps its keyboard closed until
  // the user reaches the password. Only a wrong password sends focus back to the field.
  useEffect(() => {
    if (view.kind === "ask" || view.kind === "off") headingRef.current?.focus();
  }, [view.kind]);
  useEffect(() => {
    if (wrongPassword && !busy) passwordRef.current?.focus();
  }, [wrongPassword, busy]);

  useEffect(() => {
    if (loaded && "redirectUri" in loaded) window.location.assign(loaded.redirectUri);
  }, [loaded]);

  function follow(answer: AuthorizeAnswer, read: typeof ask.data) {
    if ("redirectUri" in answer) {
      setOutcome({ read, kind: "leaving" });
      window.location.assign(answer.redirectUri);
    } else {
      ask.retry();
    }
  }

  // A second-factor or passkey answer first, so a wrong code is not called a wrong password.
  function stepUpMessage(err: unknown): string {
    if (err instanceof PasskeyCancelledError || err instanceof PasskeyBrowserError || err instanceof IncorrectAuthenticatorCodeError) return err.message;
    if (!(err instanceof ApiError)) return t("failed");
    const secondFactor = secondFactorMessage(err);
    if (secondFactor !== null) return secondFactor;
    if (err.status === 400 && err.title === "Users.CurrentPasswordIncorrect") return t("wrongPassword");
    if (err.status === 429) return t("tooManyAttempts");
    return t("failed");
  }

  async function allow(e: FormEvent) {
    e.preventDefault();
    if (view.kind !== "ask") return;
    // Fixed before the first await: the checkboxes stay disabled until this settles.
    const asked = search;
    const read = ask.data;
    const { selected } = view;
    if (selected.length === 0) return cancel();
    await run("allow", async () => {
      setError(null);
      let grant: string | null;
      try {
        grant = await proof.prove();
      } catch (err) {
        if (activeSearchRef.current !== asked) return;
        setError(stepUpMessage(err));
        return;
      }
      if (!grant || activeSearchRef.current !== asked) return;
      try {
        const answer = await approveConsent(asked, grant, selected);
        if (activeSearchRef.current !== asked) return;
        follow(answer, read);
      } catch (err) {
        if (activeSearchRef.current !== asked) return;
        if (isOff(err)) setOutcome({ read, kind: "off" });
        else setError(t("failed"));
      }
    });
  }

  async function cancel() {
    const asked = search;
    const read = ask.data;
    await run("cancel", async () => {
      setError(null);
      try {
        const answer = await declineConsent(asked);
        if (activeSearchRef.current !== asked) return;
        follow(answer, read);
      } catch {
        if (activeSearchRef.current !== asked) return;
        setError(t("failed"));
      }
    });
  }

  function choose(selected: readonly string[]) {
    if (view.kind !== "ask") return;
    if (selected.length === 0) proof.reset();
    setChoice({ request: view.request, selected });
  }

  const email = me?.email ?? "";

  return (
    <Box component="main" sx={{ minHeight: "100dvh", background: "var(--surface-2)", padding: { xs: "14px", md: "32px" } }}>
      <Box sx={{ maxWidth: 432, marginInline: "auto" }}>
        <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", columnGap: 2, marginBottom: 1.5 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, color: "var(--stat-accent)" }}>{farm?.name}</Typography>
          {/* body1 sets tabular figures, which space an address's hyphens like gaps. */}
          <Typography variant="body1" sx={{ fontWeight: 600, color: "var(--ink)", overflowWrap: "anywhere", fontVariantNumeric: "normal" }}>
            <span className="sr-only">{t("signedInAs")} </span>{email}
          </Typography>
        </Stack>
        <Paper elevation={0} sx={{ padding: { xs: "20px", md: "24px" }, border: "1px solid var(--hairline)", borderRadius: "var(--r-panel)" }}>
          {view.kind === "loading" && <Typography role="status">{t("loading")}</Typography>}
          {view.kind === "leaving" && <Typography role="status">{t("leaving")}</Typography>}
          {view.kind === "refused" && (
            <Stack spacing={2}>
              <Typography variant="h2" component="h1">{t("refusedTitle")}</Typography>
              <Typography variant="body2">{t("refusedBody")}</Typography>
              <Button variant="contained" onClick={() => navigate("/")}>{t("refusedButton")}</Button>
            </Stack>
          )}
          {view.kind === "off" && (
            <Stack spacing={2}>
              <Typography ref={headingRef} tabIndex={-1} variant="h2" component="h1" sx={{ "&:focus": { outline: "none" } }}>
                {t("offTitle")}
              </Typography>
              <Typography variant="body2">{t("offBody")}</Typography>
              <Box aria-live="assertive">{error && <Alert severity="error" role="alert">{error}</Alert>}</Box>
              <Button variant="outlined" onClick={() => void cancel()} disabled={busy}>{t("cancel")}</Button>
            </Stack>
          )}
          {view.kind === "ask" && (
            <Stack component="form" spacing={2} onSubmit={allow}>
              <Headline request={view.request} ref={headingRef} />
              <Permissions request={view.request} selected={view.selected} disabled={busy} onChange={choose} />
              {/* Nothing ticked is Cancel, which needs no password (#1326). */}
              {view.selected.length > 0
                ? <StepUpProofFields label={t("password")} proof={proof} inputRef={passwordRef} disabled={busy} />
                : <Typography variant="body2">{t("noSelection", { cancel: t("cancel") })}</Typography>}
              <Box aria-live="assertive">{error && <Alert severity="error" role="alert">{error}</Alert>}</Box>
              <Stack direction="row" spacing={1}>
                {view.selected.length > 0 && (
                  <BusyButton variant="contained" type="submit" disabled={busy || !proof.canSubmit} aria-describedby={proof.describedBy} busy={busy} sx={{ flex: 1 }}>{t("allow")}</BusyButton>
                )}
                <Button variant="outlined" onClick={() => void cancel()} disabled={busy} sx={{ flex: 1 }}>{t("cancel")}</Button>
              </Stack>
              <Typography variant="caption" color="text.secondary">{t("undo")}</Typography>
              {view.selected.length > 0 && (
                <Details request={view.request} selected={view.selected} email={email} onSignOut={() => void logout()} />
              )}
            </Stack>
          )}
        </Paper>
        {/* Present from the first render, so either way into the refusal is announced. */}
        <span role="status" className="sr-only">{view.kind === "off" ? t("offBody") : ""}</span>
      </Box>
    </Box>
  );
}

const isOff = (err: unknown) => isProblem(err, PROBLEM_TITLES.connectedAppsOff);

// What was allowed before starts ticked and the rest unticked; a first request starts with
// everything the role can use. Declined permissions are not remembered.
const initialSelection = (request: ConsentRequest) =>
  request.alreadyAllowed.length > 0 ? request.usable.filter((scope) => request.alreadyAllowed.includes(scope)) : request.usable;

function Headline({ request, ref }: { request: ConsentRequest; ref: Ref<HTMLHeadingElement> }) {
  const { t } = useTranslation("connect");
  const app = request.clientName ?? t("unnamedApp");
  const wider = !request.alreadyApproved && request.alreadyAllowed.length > 0;
  const title = request.alreadyApproved ? "titleReconnect" : wider ? "titleMore" : "title";
  return (
    <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
      <Typography ref={ref} tabIndex={-1} variant="h2" component="h1" sx={{ overflowWrap: "anywhere", "&:focus": { outline: "none" } }}>
        {t(title, { app })}
      </Typography>
      {/* #1148 — only the domain is checked; the name above stays the app's own claim. */}
      {request.verifiedDomain
        ? <span className="badge badge-ok">{t("verifiedDomain", { domain: request.verifiedDomain })}</span>
        : <span className="badge badge-warn">{t("unverified")}</span>}
      <Line icon={<Laptop size={16} aria-hidden />}>
        {LOOPBACK.has(request.redirectHost) ? t("returnsHere") : t("returnsTo", { host: request.redirectHost })}
      </Line>
    </Stack>
  );
}

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", color: "text.secondary" }}>
      {icon}<Typography variant="body2" color="inherit">{children}</Typography>
    </Stack>
  );
}

function Permissions({ request, selected, disabled, onChange }: {
  request: ConsentRequest;
  selected: readonly string[];
  disabled: boolean;
  onChange: (selected: readonly string[]) => void;
}) {
  const { t } = useTranslation("connect");
  const id = useId();
  const had = (scope: string) => request.alreadyAllowed.includes(scope);
  // A request for more puts what is new first; what was allowed before drops to a muted line.
  const scopes = [...request.scopes].sort((a, b) => Number(had(a)) - Number(had(b)) || scopeRank(a) - scopeRank(b));
  const role = currentUserRole();
  return (
    <>
      {request.usable.length > 0 && <Typography variant="body2">{t("chooseScopes")}</Typography>}
      <Box component="ul" aria-label={t("scopesLabel")} sx={{ listStyle: "none", margin: 0, padding: 0, borderTop: "1px solid var(--hairline)" }}>
        {scopes.map((scope) => {
          const old = had(scope);
          const isNew = request.alreadyAllowed.length > 0 && !old;
          const read = scope === READ_SCOPE;
          // The server decides what the role can use; such a row has no checkbox.
          const blocked = !request.usable.includes(scope);
          const entry = scopeEntry(scope);
          const line = entry && "line" in entry ? t(entry.line) : null;
          const note = old ? t("scopeHad") : blocked ? null : line;
          const rowId = `${id}-${scope}`;
          return (
            <Box component="li" key={scope} sx={{
              display: "flex", gap: 1.5, paddingBlock: 1.25, paddingInline: isNew ? 1 : 0, marginInline: isNew ? -1 : 0,
              borderBottom: "1px solid var(--hairline)", background: isNew ? "var(--tint-accent)" : undefined,
              color: old ? "text.secondary" : "text.primary",
            }}>
              {blocked
                ? (read ? <Eye size={18} aria-hidden /> : <PenLine size={18} aria-hidden />)
                : (
                  <Checkbox
                    id={rowId} size="small" checked={selected.includes(scope)} disabled={disabled} sx={{ padding: 0 }}
                    onChange={(e) => onChange(e.target.checked ? [...selected, scope] : selected.filter((s) => s !== scope))}
                    slotProps={{ input: { "aria-describedby": note ? `${rowId}-note` : undefined } }}
                  />
                )}
              <Box>
                <Typography variant="body2" component={blocked ? "span" : "label"} htmlFor={blocked ? undefined : rowId}
                  sx={{ display: "block", fontWeight: old ? 400 : 600, color: "inherit" }}>
                  {entry ? t(entry.label) : scope}
                  {isNew && <> <span className="badge badge-accent">{t("scopeNew")}</span></>}
                </Typography>
                {(blocked || note) && (
                  <Typography variant="body2" id={`${rowId}-note`} sx={{ color: "text.secondary" }}>
                    {blocked && <span className="badge badge-warn">{t("scopeBlocked")}</span>}
                    {blocked && note && " "}
                    {note}
                  </Typography>
                )}
              </Box>
            </Box>
          );
        })}
      </Box>
      <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
        <UserRound size={18} aria-hidden />
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{t("acts")}</Typography>
        <Box component="span" sx={{
          display: "inline-flex", alignItems: "center", gap: 0.5, padding: "1px 10px",
          border: "1px solid var(--stat-accent)", borderRadius: "var(--r-pill)", color: "var(--stat-accent)",
          fontSize: "0.8rem", fontWeight: 600,
        }}>
          <span className="sr-only">{t("roleSr")} </span>{roleLabel(role)}
        </Box>
      </Stack>
    </>
  );
}

// Describes only what is ticked: an unticked permission is not promised anywhere.
function Details({ request, selected, email, onSignOut }: {
  request: ConsentRequest;
  selected: readonly string[];
  email: string;
  onSignOut: () => void;
}) {
  const { t } = useTranslation("connect");
  const app = request.clientName ?? t("unnamedApp");
  const host = request.redirectHost;
  const domain = request.verifiedDomain;
  // What this approval would get: the ticked scopes, within the user's role and flock scope.
  const flocks = request.assignedFlocks?.join(", ");
  const read = selected.includes(READ_SCOPE);
  const reads = read && (flocks === undefined ? t("detailsReadAll") : t("detailsReadSome", { flocks }));
  const entries = selected.filter((scope) => scope !== READ_SCOPE).sort((a, b) => scopeRank(a) - scopeRank(b)).map(scopeEntry);
  const writes = entries.length > 0 && (flocks === undefined ? t("detailsWriteAll") : t("detailsWriteSome", { flocks }));
  const wholeFarm = flocks !== undefined && entries.some((entry) => entry && "wholeFarm" in entry) && t("detailsPurchases");
  const atOnce = entries.flatMap((entry) => entry && "atOnce" in entry ? [t(entry.label)] : []);
  return (
    <Box component="details" sx={{ borderTop: "1px solid var(--hairline)", paddingTop: 1.5, "& p": { marginBlock: 1 } }}>
      <Box component="summary" sx={{ cursor: "pointer", fontWeight: 600 }}>{t("details")}</Box>
      <Typography variant="body2" component="p"><strong>{t("detailsActs")}</strong> {[
        reads, writes, wholeFarm, atOnce.length > 0 && t("detailsAtOnce", { permissions: atOnce.join(", ") }),
      ].filter(Boolean).join(" ")}</Typography>
      <Typography variant="body2" component="p" sx={{ overflowWrap: "anywhere" }}>
        {domain ? t("detailsNameVerified", { app, domain, url: request.clientId }) : t("detailsName", { app })}
      </Typography>
      <Typography variant="body2" component="p">
        {LOOPBACK.has(host) ? t("detailsReturnHere", { host }) : t("detailsReturnTo", { host })}
        {domain && LOOPBACK.has(host) && <> {t("detailsLoopbackVerified", { domain })}</>}
      </Typography>
      {read && <Typography variant="body2" component="p">{t("detailsScopes")}</Typography>}
      <Typography variant="body2" component="p">
        {email} · <Button variant="text" size="small" onClick={onSignOut} sx={{ padding: 0, minWidth: 0, verticalAlign: "baseline" }}>{t("notYou")}</Button>
      </Typography>
    </Box>
  );
}
