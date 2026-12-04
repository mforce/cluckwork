import { adoptingWrite, apiGet, apiPost, STEP_UP_HEADER } from "../client";
import type { AccessTokenResponse } from "../client";
import { newId } from "../../lib/ids";

// #1277 — the signed-in user's own two-factor authentication. Confirm and
// turn-off rotate the session, so they write through adoptingWrite.

export interface TwoFactorStatus {
  enabled: boolean;
  recoveryCodesLeft: number;
  // #1281 — an Owner's grace deadline (ISO 8601), sent only while
  // TwoFactor:RequireForOwners is on, and still sent once two-factor is on.
  requiredBy?: string;
  // #1443 — registered passkey count; counts toward the Owner requirement.
  passkeys: number;
}

export const hasSecondFactor = (status: Pick<TwoFactorStatus, "enabled" | "passkeys">) =>
  status.enabled || status.passkeys > 0;

// The key and the URI are credentials: the enrolment screen shows them and
// keeps them nowhere else.
export interface EnrolmentStart {
  key: string;
  otpauthUri: string;
}

export const getTwoFactorStatus = (signal?: AbortSignal) => apiGet<TwoFactorStatus>("/auth/two-factor", signal);

// apiPost sends a fresh Idempotency-Key: the server keeps no response for
// these routes, so a reused key would replay nothing.
export const startTwoFactor = (stepUpToken: string) =>
  apiPost<EnrolmentStart>("/auth/two-factor/start", undefined, undefined, { [STEP_UP_HEADER]: stepUpToken });

// Optional on the type as on the wire: the caller must check a 200 for it.
export const regenerateRecoveryCodes = (stepUpToken: string) =>
  apiPost<{ recoveryCodes?: string[] }>("/auth/two-factor/recovery-codes", undefined, undefined, { [STEP_UP_HEADER]: stepUpToken });

// #1277 — confirming an enrolment ends every other session and hands this one
// a fresh pair, as change-password does. A first enrolment's answer also holds
// the recovery codes, which the caller shows once and keeps nowhere else.
// The server keeps no response for any two-factor route (ResponseNotCacheable),
// so the key each write must carry is a fresh one, as change-password's is.
export function confirmTwoFactor(code: string): Promise<{ recoveryCodes?: string[] }> {
  return adoptingWrite<AccessTokenResponse & { recoveryCodes?: string[] }>("/auth/two-factor/confirm", {
    method: "POST",
    headers: { "Idempotency-Key": newId() },
    body: JSON.stringify({ code }),
  }, { resendOnSuperseded: false }).then((res) => ({ recoveryCodes: res.recoveryCodes }));
}

// #1280 — 200 with a fresh pair when two-factor was on, 204 when it was not.
export async function turnOffTwoFactor(stepUpToken: string): Promise<void> {
  await adoptingWrite<AccessTokenResponse>("/auth/two-factor", {
    method: "DELETE",
    headers: { "Idempotency-Key": newId(), [STEP_UP_HEADER]: stepUpToken },
  }, { allow: "no-content" });
}
