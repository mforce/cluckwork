import { getAccessToken } from "../auth/tokenStore";
import { raw, CSRF_HEADER, ACCOUNT_HEADER } from "./request";
import { accountIdFromToken } from "../auth/claims";

// Called when the session is unrecoverable (refresh failed). AuthContext wires
// this to drop React auth state and bounce to /login.
export let onUnauthenticated: ((title?: string) => void) | null = null;
export function setOnUnauthenticated(cb: ((title?: string) => void) | null): void {
  onUnauthenticated = cb;
}

// Called whenever a new token pair is saved (login or transparent refresh).
// AuthContext re-derives the role from the fresh access token so a demotion
// or promotion shows in the UI within one token lifetime, not at next reload.
export let onTokensChanged: (() => void) | null = null;
export function setOnTokensChanged(cb: (() => void) | null): void {
  onTokensChanged = cb;
}

// #1281 — called when the API answers 403 Auth.TwoFactorEnrolmentRequired:
// an Owner past the grace deadline. AuthContext wires this to the setup screen.
export let onTwoFactorEnrolmentRequired: (() => void) | null = null;
export function setOnTwoFactorEnrolmentRequired(cb: (() => void) | null): void {
  onTwoFactorEnrolmentRequired = cb;
}

export class StaleSessionError extends Error {
  constructor() {
    super("Discarded: superseded by a newer login or an intervening logout.");
    this.name = "StaleSessionError";
  }
}

// #310 review — discarding the JS result is NOT enough for a request that also
// rotates the refresh cookie (/auth/login and /auth/refresh both do). The
// browser applies Set-Cookie the moment the response arrives, before any of our
// code runs, so a login that lands after logout leaves a VALID HttpOnly refresh
// cookie behind: the next reload authenticates straight through
// restoreSession() and the session the user ended comes back.
//
// So when a cookie-setting response is discarded, ask the server to revoke what
// it just issued.
//
// #393 — ALWAYS revoke, even when an access token is currently present. A
// present token only proves a newer login has ALSO happened; it proves nothing
// about which of the two responses' Set-Cookie headers the browser actually
// kept — that's real network arrival order, which JS cannot observe, and the
// HttpOnly cookie itself can't be read back to check. Skipping the revoke
// whenever a token happened to be present (the previous behavior) could leave
// the PREVIOUS user's rotated cookie live in the browser, silently, with the
// new session's correct in-memory token masking it until reload. Revoking
// unconditionally is safe in both branches: worst case, the newer session's
// own cookie was the one actually live, and this forces IT to re-authenticate
// too — an inconvenience confined to an already-narrow race window, never a
// wrong-session security hole.
export async function revokeSupersededCookie(discardedAccessToken: string): Promise<void> {
  // #547 made the account selector mandatory for a precise logout: omitting it
  // is now a deliberate no-op when there is no bearer fallback. The discarded
  // response's own token is the authority: that response wrote the cookie named
  // for the token's farm. The tab binding may already name the NEWER session
  // that superseded it, so using the binding as a fallback could revoke exactly
  // the session the user chose. If the response token cannot identify its farm,
  // refuse to guess and report that best-effort cleanup could not uphold #393.
  const accountId = accountIdFromToken(discardedAccessToken);
  if (accountId === null) {
    console.error("discarded response: cannot attribute its refresh cookie to a farm; revoke skipped");
    return;
  }
  try {
    await raw<void>("/auth/logout", {
      method: "POST",
      headers: { [CSRF_HEADER]: "1", [ACCOUNT_HEADER]: accountId },
    });
  } catch (err) {
    // Best-effort, like logout's own revoke: report it rather than swallow, but
    // never surface it to the caller whose result was already discarded.
    console.error("discarded response: revoking its refresh cookie failed", err);
  }
}

interface SessionCoordination {
  generation: number;
  signOutIntent: boolean;
  loginInFlight: Promise<unknown> | null;
  refreshInFlight: Promise<string> | null;
}

export const session: SessionCoordination = {
  generation: 0, signOutIntent: false, loginInFlight: null, refreshInFlight: null,
};

export const currentSessionGeneration = () => session.generation;

// Whether the session a caller captured with currentSessionGeneration() is
// still the live one: no logout or new sign-in since, and a refused refresh
// has not cleared its token.
export const isSessionLive = (generation: number) => session.generation === generation && getAccessToken() !== null;

// #438 — resolve once there is no login still pending. Its FAILURE is the login
// caller's to report; a parked request only needs to know no login is on its way
// before it decides whether a session exists.
//
// #648 review — LOOP ON IDENTITY, not on a single snapshot. A snapshot returns
// as soon as the login it happened to observe settles, and logins replace one
// another: with A pending, B replacing it, and A then settling as stale, the
// parked caller would resume while B is still queued, read no token, and 401 —
// the same premature 401 this function exists to prevent, one layer out. Each
// pass consumes exactly one settled flight, so this terminates; re-reading after
// the await and comparing IDENTITY (never truthiness) is the same rule the
// generation check follows. The identity guard on `session.loginInFlight`'s clear below
// is what makes the re-read meaningful: without it a stale settle nulls a newer
// flight's handle and this loop exits early on the `!flight` branch.
export async function settledLogin(): Promise<void> {
  for (;;) {
    const flight = session.loginInFlight;
    if (!flight) return;
    // A rejection is as much a settlement as a success, and just as stale: the
    // caller must re-read rather than conclude anything from it.
    await flight.catch(() => undefined);
    if (session.loginInFlight === flight) return;
  }
}

export const isSignedOut = () => session.signOutIntent;

// A test that signs out must not leave the next test signed out: tests seed
// tokens directly instead of signing in, which would end the refusal.
export function resetSignOutForTests(): void {
  session.signOutIntent = false;
}
