import { PROBLEM_TITLES } from "./problemTitles";
// #532 — the per-farm refresh cookie makes the round-6 cross-tab bootstrap
// broadcast unnecessary: a login writes ONLY its own farm's cookie, so the
// other tabs' cookies are no longer invalidated by it. The BroadcastChannel
// receiver is deleted outright with it — round 9 showed it was untested and
// that any same-origin context could post an unauthenticated or malformed
// message to force-logout every tab and strip the client half of the guard.
import { clearAccessToken, getAccessToken, setAccessToken, bindAccount, clearBoundAccount, getBoundAccountId } from "../auth/tokenStore";
import { accountIdFromToken } from "../auth/claims";
import { announceSessionChange } from "../auth/sessionSignal";
import { newId } from "../lib/ids";
import type { AccessTokenResponse, LoginRequest } from "./types";
import { raw, CSRF_HEADER, ACCOUNT_HEADER } from "./request";
import { ApiError } from "./errors";
import { session, StaleSessionError, revokeSupersededCookie, onTokensChanged } from "./sessionState";
import { withAuthCookieLock, REFRESH_TIMEOUT_MS, abortInFlightAuthCookieOperation } from "./authCookieLock";
import { adoptingWrite } from "./adoptingWrite";
import { apiPost } from "./refresh";

// #1274 decision 10 — an enrolled user's correct password answers 401 with
// this title and a challenge for the code step.
export const SECOND_FACTOR_REQUIRED = PROBLEM_TITLES.secondFactorRequired;

// #532 — a suspended farm's answer at the password step, the code step, and
// when a session is torn down.
export const FARM_SUSPENDED = PROBLEM_TITLES.farmSuspended;

// #1285 — the proofs the pending 401's `secondFactors` names (record 1282).
export type SecondFactor = "authenticator" | "passkey";
const SECOND_FACTORS: readonly SecondFactor[] = ["authenticator", "passkey"];

export type LoginOutcome =
  | { kind: "signedIn" }
  | { kind: "secondFactor"; challenge: string; expiresAt: string; factors: SecondFactor[] };

export async function login(body: LoginRequest): Promise<LoginOutcome> {
  try {
    await signIn("/auth/login", body);
    return { kind: "signedIn" };
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401 || err.title !== SECOND_FACTOR_REQUIRED) throw err;
    // The challenge is a credential until it is used: taken off the error at
    // once, so no generic catch can print or report it.
    const { challenge, challengeExpiresAt, secondFactors } = err.extensions;
    delete err.extensions.challenge;
    if (typeof challenge !== "string" || typeof challengeExpiresAt !== "string") throw err;
    const factors = SECOND_FACTORS.filter((f) => Array.isArray(secondFactors) && secondFactors.includes(f));
    if (factors.length === 0) throw err;
    return { kind: "secondFactor", challenge, expiresAt: challengeExpiresAt, factors };
  }
}

// #1285 — a WebAuthn ceremony: its id and the browser's request options JSON.
export interface PasskeyCeremony {
  ceremony: string;
  options: PublicKeyCredentialRequestOptionsJSON;
}

// The ceremony and the browser's credential JSON, sent back unparsed.
export interface PasskeyAnswer {
  ceremony: string;
  credential: AuthenticationResponseJSON;
}

// #1285 — anonymous and sent with raw, so a 401 is never refreshed and resent.
export const startPasskeySignIn = () =>
  raw<PasskeyCeremony>("/auth/login/passkey/options", { method: "POST", body: "{}" });

export const startSecondFactorPasskey = (challenge: string) =>
  raw<PasskeyCeremony>("/auth/login/second-factor/passkey-options", { method: "POST", body: JSON.stringify({ challenge }) });

// #1285 — a passkey sign-in mints the session as login does. A blank farm
// code goes as null: the passkey names the farm (record 1282 decision 11),
// and the answer's farmCode is the farm it signed in to.
export async function passkeyLogin(farmCode: string, answer: PasskeyAnswer): Promise<string> {
  const res = await signIn<AccessTokenResponse & { farmCode: string }>(
    "/auth/login/passkey", { ...answer, farmCode: farmCode.trim() || null });
  return res.farmCode;
}

// #1274 — the code step mints the session exactly as login does, so it is the
// same flight: the same cross-tab lock, deadline, generation check and stale
// cookie revoke. #1285 — it also takes a passkey.
export async function completeSecondFactor(challenge: string, answer: string | PasskeyAnswer): Promise<void> {
  await (typeof answer === "string"
    ? signIn("/auth/login/second-factor", { challenge, code: answer })
    : signIn("/auth/login/second-factor", { challenge, passkey: answer }));
}

function signIn<T extends AccessTokenResponse = AccessTokenResponse>(path: string, body: unknown): Promise<T> {
  // #310 — bump first, and SYNCHRONOUSLY, before this login queues for the
  // lock: login is a NEWER session than anything already in flight (a
  // bootstrap refresh, say), so its resolution must be the one that wins, and
  // any earlier flight must see its captured generation go stale.
  const generation = ++session.generation;
  // #438 — published before the first await, so a request that parks while
  // this login is still queued can find it.
  const flight = performLogin<T>(path, body, generation).finally(() => {
    if (session.loginInFlight === flight) session.loginInFlight = null;
  });
  session.loginInFlight = flight;
  return flight;
}

// #438 — login takes the SAME cross-tab cookie lock as refresh/changePassword.
// session.generation and the token store are per-tab module state, so a refresh
// in another tab cannot see this login's generation bump: its completion looks
// uncontested there and #393's stale branch never fires, leaving real network
// arrival order to decide whose Set-Cookie survives. Ordering is the fix a
// page-owned lock can actually give — any in-flight refresh settles, cookie
// applied, before this login sends a byte, so login's cookie is provably last.
async function performLogin<T extends AccessTokenResponse>(path: string, body: unknown, generation: number): Promise<T> {
  // #648 review — `withAuthCookieLock`'s own timeout starts when this login's
  // TURN arrives, so it caps the request and not the wait for the turn. That was
  // enough while every holder of this lock was itself bounded, but
  // changePassword holds it deliberately unbounded (it cannot be replayed after
  // an ambiguous commit), and the lock name is global — one stalled password
  // change would otherwise park a sign-in forever, including one in another tab
  // on another farm. So the clock starts HERE, at the call, and a turn that
  // arrives past it sends nothing: an abandoned login must never put credentials
  // on the wire or a cookie in the jar behind the user's back.
  let abandoned = false;
  let abandon!: () => void;
  const abandonedAtDeadline = new Promise<never>((_, reject) => {
    abandon = () => {
      abandoned = true;
      // #648 review — GIVE THE GENERATION BACK. The eager bump in `login()` is
      // what makes the newest sign-in win, but a login that never sends has not
      // superseded anything: leaving the bump in place makes an in-flight
      // password change discard a response the SERVER ALREADY COMMITTED, revoke
      // the cookie it just issued, and report failure to a user whose password
      // did change. Failing closed is the right instinct for a write that might
      // not have landed; this one has landed.
      //
      // Two conditions, and both are load-bearing. `session.generation ===
      // generation` means nothing bumped after us, so this rollback restores
      // exactly the value every earlier flight captured. `session.refreshInFlight ===
      // null` means no refresh can have captured OUR value while we waited —
      // one that had would be discarded by the rollback and have its own valid
      // cookie revoked, trading this bug for a forced re-auth. When either
      // fails we keep the conservative behaviour rather than guess.
      if (session.generation === generation && session.refreshInFlight === null)
        session.generation = generation - 1;
      reject(
        new DOMException("Timed out waiting for the auth cookie lock.", "AbortError"),
      );
    };
  });
  const deadline = setTimeout(abandon, REFRESH_TIMEOUT_MS);
  // The server sets the HttpOnly refresh cookie; the body returns only the
  // access token, which lives in memory for this tab's lifetime.
  const queued = withAuthCookieLock(
    (signal) =>
      // Superseded while queued (a logout, or a newer login on another form) —
      // never send the credentials at all, exactly as changePassword does.
      session.generation !== generation
        ? Promise.reject(new StaleSessionError())
        : abandoned
          ? Promise.reject(
              new DOMException("Abandoned before its turn on the auth cookie lock.", "AbortError"),
            )
          : raw<T>(
            path,
            {
              method: "POST",
              body: JSON.stringify(body),
              signal,
            },
            // #532 — login's response token is decoded to bind this tab to
            // its farm. The REAL server token always carries the account_id
            // claim (the cross-farm guard depends on it), so this is an
            // attribution of a known token, not adoption of an unknown one —
            // unlike a refresh, which must fail closed on an unattributable
            // token.
            "",
          ),
    // Login is replayable (the user simply signs in again), so it must not hold
    // the cross-tab lock indefinitely on a hung request, unlike a password
    // change. Same cap as refresh.
    REFRESH_TIMEOUT_MS,
  );
  // The abandoned branch still settles the queued attempt later; nothing awaits
  // it by then, and an unobserved rejection must not surface as an unhandled one.
  queued.catch(() => undefined);
  const res = await Promise.race([queued, abandonedAtDeadline]).finally(() =>
    clearTimeout(deadline),
  );
  // Superseded while in flight (e.g. a logout landed before this resolved) —
  // do not resurrect a session the user already ended. The response already
  // set a refresh cookie, so revoke it too, not just the in-memory token.
  if (session.generation !== generation) {
    await revokeSupersededCookie(res.accessToken);
    throw new StaleSessionError();
  }
  session.signOutIntent = false;
  setAccessToken(res.accessToken);
  // #532 — a tab that logged in must be bound to its farm before its first
  // refresh, or that refresh is treated as a cold restore and could adopt a
  // foreign session. bindAccount(null) leaves the tab unbound when the token
  // carries no usable account claim: the next refresh then fails closed on the
  // unattributable-token rule instead of trusting a fresh farm.
  bindAccount(accountIdFromToken(res.accessToken));
  // #532 — the other tabs' sessions stay valid: a login writes only its own
  // farm's cookie. #1398 — they hear only that a session here changed.
  announceSessionChange();
  onTokensChanged?.();
  return res;
}

// #1279 — the step-up request body. `code` is the authenticator or recovery
// code, present only for a user with two-factor authentication on.
interface StepUpProof {
  password: string;
  code?: string;
}

export type StepUpInput = StepUpProof | { passkey: PasskeyAnswer };

// A code of only spaces is no code: the server would answer it with
// Auth.SecondFactorRequired, uncharged.
const withCode = <T extends object>(body: T, code: string | undefined): T & { code?: string } =>
  code?.trim() ? { ...body, code } : body;

// #165 — self-service password change. The server revokes every session for the
// user (other devices are signed out) and hands this one a fresh pair, so we
// swap in the returned access token; the rotated refresh cookie is set by the
// response.
//
// apiPost attaches an Idempotency-Key like any write, but the SERVER exempts
// this route from the response cache, so that key is inert here. Caching this
// response would persist the access token and, on replay, return it WITHOUT the
// rotated Set-Cookie — leaving the client holding a revoked refresh cookie
// (#165 review). Replay protection isn't needed anyway: a repeat can't re-apply,
// because the current password no longer matches.
//
// #1279 — an enrolled user also sends a code, with step-up's answers.
export async function changePassword(
  { code, passkey, ...passwords }: { currentPassword: string; newPassword: string; code?: string; passkey?: PasskeyAnswer },
): Promise<void> {
  const body = passkey ? { ...passwords, passkey } : withCode(passwords, code);
  await adoptingWrite<AccessTokenResponse>("/auth/change-password", {
    method: "POST",
    headers: { "Idempotency-Key": newId() },
    body: JSON.stringify(body),
  });
}

// #308/#360/#606 — re-confirms the CURRENT password to mint a short-lived
// step-up grant for one durable user-access mutation: creating any user,
// resetting any user's password, changing any user's role, changing a login
// email, disabling a user, re-enabling a user, assigning a worker to a flock,
// or removing a worker's flock assignment. The grant is returned to the caller and
// used EXACTLY ONCE, immediately, as the X-Cluckwork-Step-Up header on that
// one follow-up request (see the UsersPage dialog hooks under
// web/src/routes/users/) — this function itself never
// stores the token or the password anywhere longer-lived than its own return
// value, and there is nothing here to clear on logout: unlike the access
// token, no module-level state holds a step-up grant at all.
//
// #336 review — this goes through apiPost, so it inherits the transparent
// refresh-and-retry every 401 triggers. That is only safe because the server
// answers a REJECTED password with 400 (Users.CurrentPasswordIncorrect), the
// same status change-password uses, and reserves 401 for a genuinely
// unauthenticated caller. If /auth/step-up ever went back to 401 for a wrong
// password, one typed password would be replayed as two failed accesses —
// halving the server's five-attempt account lockout and rotating the refresh
// token per attempt. The contract is pinned by a test in client.test.ts.
//
// #1279 — an enrolled user proves the password AND a code (#1274 decision 11).
// A wrong code is 400 Auth.SecondFactorIncorrect, never 401, for the same
// reason. An empty code is not sent, so an unenrolled user's body is unchanged.
export async function stepUp(proof: StepUpInput): Promise<{ token: string; expiresAt: string }> {
  if ("passkey" in proof) return apiPost<{ token: string; expiresAt: string }>("/auth/step-up", { passkey: proof.passkey });
  const body = withCode({ password: proof.password }, proof.code);
  return apiPost<{ token: string; expiresAt: string }>("/auth/step-up", body);
}

export async function logout(): Promise<void> {
  // #310 — bump the generation and clear in-memory state SYNCHRONOUSLY, before
  // any await: local logout must win immediately, whatever a slower in-flight
  // login/refresh does later. Also cancel any refresh currently in flight —
  // note this only reaches a refresh that has already been GRANTED the
  // cross-tab lock (#169); one still queued behind another tab has no
  // controller yet, and the sign-out intent refuses it before it sends.
  // Correctness rests on the generation and the intent, not on the abort; the
  // abort is only an optimisation so it stops sooner.
  session.signOutIntent = true;
  session.generation++;
  abortInFlightAuthCookieOperation?.();
  // #336/#532 — capture BEFORE clearing: the bearer identifies the actor and
  // the farm binding selects this tab's refresh cookie. The clears below are
  // deliberately synchronous; read either value afterward and logout would
  // lose the context needed for its best-effort server-side revocation.
  const bearer = getAccessToken();
  const accountId = getBoundAccountId();
  clearAccessToken();
  // #532 — explicit logout is the user ending the session: the binding is
  // cleared with the token, and the next login rebinds.
  clearBoundAccount();
  announceSessionChange();
  // Cookie-authenticated: the HttpOnly refresh cookie rides along and the CSRF
  // header satisfies the check. Always fires — JS can't read the HttpOnly
  // cookie to know whether a session exists, so we always ask the server to
  // revoke + clear it.
  //
  // #336/#532 — the bearer records the actor when this tab still has one;
  // the account header selects the same tab's per-farm cookie even after the
  // access token expires. Both remain optional because the endpoint is
  // AllowAnonymous, and it is exempt from the Idempotency-Key requirement.
  const headers: Record<string, string> = { [CSRF_HEADER]: "1" };
  if (accountId !== null) headers[ACCOUNT_HEADER] = accountId;
  // #1277 — the wait ends at the refresh timeout, and so does the request. Its
  // late answer would carry a Set-Cookie that deletes this farm's refresh
  // cookie by name, by then a newer sign-in's; the browser drops an aborted
  // request's answer. What the server does depends on whether the request got
  // there, as the backend half of #1277 makes it:
  // - Once the request reaches the handler, the server finishes the revoke:
  //   Logout runs its writes with CancellationToken.None and skips the
  //   flock-scope read. The browser keeps the revoked cookie, which is marked
  //   as a logout revocation, so reusing it fails quietly instead of tripping
  //   #176's replay rule.
  // - A request that never arrives revokes nothing. The cookie stays live, and
  //   a reload restores the session.
  const giveUp = new AbortController();
  const gaveUp = setTimeout(() => giveUp.abort(), REFRESH_TIMEOUT_MS);
  await raw<void>("/auth/logout", { method: "POST", headers, signal: giveUp.signal }, bearer ?? undefined).catch((err: unknown) => {
    // Only this tab's own abort is a give-up: fetch rejects with the signal's
    // reason, so identity proves the abort caused this error. A 500 whose body
    // was still arriving at the deadline is a failure, and so is an abort
    // from elsewhere.
    if (err === giveUp.signal.reason) {
      console.warn("logout: stopped waiting for the server-side revoke");
      return;
    }
    // Best-effort revoke: the in-memory token is already cleared above and this
    // failure can never reverse that. Still surfaced (not silently swallowed,
    // #310) so an operator can see the server-side session may be un-revoked —
    // logged, never the (already-cleared) token itself.
    console.error("logout: server-side session revoke failed", err);
  });
  clearTimeout(gaveUp);
}
