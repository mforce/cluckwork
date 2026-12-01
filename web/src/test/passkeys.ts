import { vi } from "vitest";
import type { PasskeyAnswer } from "../api/client";

// #1443 — shared WebAuthn and auth-stub helpers for passkey step-up tests.
// `vi.mock(...)` calls stay in each test file because Vitest hoists them.
export function passkeyAnswer(): PasskeyAnswer {
  return {
    ceremony: crypto.randomUUID(),
    credential: {
      id: crypto.randomUUID(),
      rawId: crypto.randomUUID(),
      type: "public-key",
    } as unknown as AuthenticationResponseJSON,
  };
}

export function stubPublicKeyCredential(
  supported: boolean,
  parse: (options: unknown) => unknown = vi.fn(),
) {
  vi.stubGlobal(
    "PublicKeyCredential",
    supported
      ? { parseRequestOptionsFromJSON: parse, parseCreationOptionsFromJSON: parse }
      : undefined,
  );
}

export interface AuthStub {
  isAuthenticated: boolean;
  twoFactor: boolean;
  hasPasskey: boolean;
  credentialKey: string | null;
}

export function resetAuthStub(stub: AuthStub, overrides: Partial<AuthStub> = {}) {
  stub.isAuthenticated = overrides.isAuthenticated ?? true;
  stub.twoFactor = overrides.twoFactor ?? false;
  stub.hasPasskey = overrides.hasPasskey ?? false;
  stub.credentialKey = overrides.credentialKey !== undefined ? overrides.credentialKey : "u1:1";
}
