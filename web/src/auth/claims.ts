import { getAccessToken } from "./tokenStore";

// #103 — the shipped roles (spec §5.1). "Admin" is the Owner's stored name
// (#73 heritage); a user with no role claim is a plain Worker. Typed here so
// screens never compare raw strings (#84).
export type Role = "Admin" | "Manager" | "Sales" | "ReadOnly" | "Worker" | "Denied";

export interface TokenClaims {
  role: Role;
  isAdmin: boolean;
  userId: string | null;
  email: string | null;
  mustChangePassword: boolean;
  twoFactor: boolean;
  hasPasskey: boolean;
  credentialKey: string | null;
}

export const EMPTY_CLAIMS: TokenClaims = {
  role: "Worker", isAdmin: false, userId: null, email: null,
  mustChangePassword: false, twoFactor: false, hasPasskey: false, credentialKey: null,
};

function decodedPayload(token: string | null): Record<string, unknown> | null {
  if (!token) return null;
  try {
    let payloadPart = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    payloadPart = payloadPart.padEnd(payloadPart.length + ((4 - (payloadPart.length % 4)) % 4), "=");
    const bytes = Uint8Array.from(atob(payloadPart), char => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

// This decode drives UI visibility only; the API enforces the policy on every
// gated endpoint regardless of what the client shows.
function roleOf(payload: Record<string, unknown>): Role {
  const roles = (Array.isArray(payload.role) ? payload.role : [payload.role])
    .filter((r): r is string => typeof r === "string" && r.length > 0);
  for (const r of ["Admin", "Manager", "Sales", "ReadOnly"] as const)
    if (roles.includes(r)) return r;
  // A user carrying only unrecognized role claims is denied, not a worker —
  // Worker means NO role claims (codex review of #104).
  return roles.length > 0 ? "Denied" : "Worker";
}

export function accountIdFromToken(token: string | null): string | null {
  const id = decodedPayload(token)?.account_id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

export function readTokenClaims(): TokenClaims {
  const payload = decodedPayload(getAccessToken());
  if (!payload) return EMPTY_CLAIMS;
  const role = roleOf(payload);
  const userId = typeof payload.sub === "string" && payload.sub.length > 0 ? payload.sub : null;
  const epoch = payload.credential_epoch;
  const hasEpoch = (typeof epoch === "string" && epoch.length > 0) || typeof epoch === "number";
  return {
    role, isAdmin: role === "Admin" || role === "Manager", userId,
    email: typeof payload.email === "string" && payload.email.length > 0 ? payload.email : null,
    mustChangePassword: payload.must_change_password === "true",
    twoFactor: payload.two_factor === "true",
    hasPasskey: payload.passkey === "true",
    credentialKey: userId && hasEpoch ? `${userId}:${epoch}` : null,
  };
}

export const currentUserRole = () => readTokenClaims().role;

export const currentUserId = () => readTokenClaims().userId;

export const currentUserHasPasskey = () => readTokenClaims().hasPasskey;

export const currentUserHasTwoFactor = () => readTokenClaims().twoFactor;

export const currentUserIsAdmin = () => readTokenClaims().isAdmin;

export const currentUserMustChangePassword = () => readTokenClaims().mustChangePassword;

export const currentCredentialKey = () => readTokenClaims().credentialKey;
