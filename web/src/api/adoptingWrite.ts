import { accountIdFromToken } from "../auth/claims";
import { bindAccount, setAccessToken } from "../auth/tokenStore";
import { withAuthCookieLock } from "./authCookieLock";
import { apiFetch } from "./refresh";
import { onTokensChanged, revokeSupersededCookie, session, StaleSessionError } from "./sessionState";
import type { CredentialReplayOptions } from "./refresh";
import type { AccessTokenResponse } from "./types";

// A write whose answer rotates this farm's refresh cookie and hands this tab a
// fresh pair. allow names the one answer without a pair that a caller takes,
// which rotates nothing: a 204 (turn-off) or a body with no access token
// (passkey registration). Any other answer without a pair is broken and throws.
export function adoptingWrite<T extends AccessTokenResponse>(path: string, init: RequestInit, options?: CredentialReplayOptions): Promise<T>;
export function adoptingWrite<T extends AccessTokenResponse>(path: string, init: RequestInit, options: CredentialReplayOptions & { allow: "no-content" }): Promise<T | undefined>;
export function adoptingWrite<T extends Partial<AccessTokenResponse>>(path: string, init: RequestInit, options: CredentialReplayOptions & { allow: "no-pair" }): Promise<T>;
export async function adoptingWrite<T extends Partial<AccessTokenResponse>>(
  path: string, init: RequestInit, { allow, ...replay }: CredentialReplayOptions & { allow?: "no-content" | "no-pair" } = {},
): Promise<T | undefined> {
  // #310 — this is a token-store writer like login/refresh, so it needs the
  // same generation guard: logout is reachable from every screen (AppLayout's
  // persistent button), so a user who submits and logs out before the answer
  // lands would otherwise have the response write a fresh token back over the
  // cleared session.
  const generation = session.generation;
  // Refresh and these writes all replace this farm's HttpOnly cookie. Keep the
  // write inside the same cross-tab lock as refresh, or an already-started
  // old-epoch refresh can answer last and overwrite the E+1 cookie this request
  // just issued. Passing the held lock context lets apiFetch do its normal 401
  // refresh-and-retry inside this lock without trying to acquire the
  // non-reentrant Web Lock a second time.
  const res = await withAuthCookieLock((signal) => {
    // The operation may have waited behind another tab's refresh. Logout or a
    // newer login that happened while queued wins before this request sends a
    // byte; never let the stale form act on the superseding session.
    if (session.generation !== generation) throw new StaleSessionError();
    return apiFetch<T | undefined>(path, { ...init, signal }, { generation, signal }, replay);
  });
  if (!res?.accessToken) {
    if (allow !== (res === undefined ? "no-content" : "no-pair"))
      throw new Error(`${path} answered ${res === undefined ? "204" : "with no access token"} instead of a fresh pair.`);
    // No cookie to revoke, but a session that ended meanwhile is not told the
    // write happened, as the 200 path below does not tell it either.
    if (session.generation !== generation) throw new StaleSessionError();
    return res;
  }
  // This response rotates the refresh cookie too, so a discarded one needs that
  // cookie revoked, not merely the in-memory token dropped.
  if (session.generation !== generation) {
    await revokeSupersededCookie(res.accessToken);
    throw new StaleSessionError();
  }
  setAccessToken(res.accessToken);
  // #532 — the write adopts a token (the server hands this device a fresh
  // pair after revoking every other session), so like login it must bind the
  // tab to its farm. Without this, the tab's next refresh would omit
  // X-Cluckwork-Account and fall into the bootstrap path instead of naming
  // the farm it just authenticated.
  bindAccount(accountIdFromToken(res.accessToken));
  onTokensChanged?.();
  return res;
}
