import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiGet, changePassword, setOnTokensChanged, setOnUnauthenticated, STEP_UP_HEADER, stepUp } from "./client";
import type { PasskeyAnswer } from "./client";
import { registerPasskey, removePasskey, removeUserPasskeys, startStepUpPasskey } from "./cluckwork";
import { clearAccessToken, clearBoundAccount, getAccessToken, setAccessToken } from "../auth/tokenStore";
import { freshCode } from "../test/codes";
import i18n from "../i18n";

// #1284 — registering and removing your own passkey (record 1282 decisions
// 10 and 16). Removal always hands this device a fresh pair; registration only
// when the passkey was the first factor.
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const b64url = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const token = () =>
  `hdr.${b64url(JSON.stringify({ sub: crypto.randomUUID(), account_id: "acct-A", exp: 9999999999 }))}.sig`;
const summary = () => ({ id: crypto.randomUUID(), name: "Phone", createdAt: "2026-11-24T00:00:00Z", synced: false, address: null });
const body = () => ({
  ceremony: crypto.randomUUID(),
  credential: { id: crypto.randomUUID(), rawId: crypto.randomUUID(), type: "public-key" } as unknown as RegistrationResponseJSON,
  name: "Phone",
});

type Call = [string, RequestInit];
let fetchMock: ReturnType<typeof vi.fn>;
let onTokens: ReturnType<typeof vi.fn<() => void>>;
const call = () => fetchMock.mock.calls[0] as Call;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  onTokens = vi.fn();
  setOnTokensChanged(onTokens);
  setAccessToken("at1");
  clearBoundAccount();
});

afterEach(() => {
  vi.unstubAllGlobals();
  setOnTokensChanged(null);
  clearAccessToken();
  clearBoundAccount();
});

describe("registerPasskey", () => {
  it("sends the ceremony, credential and name with the grant, and keeps the session on a 201", async () => {
    const passkey = summary();
    fetchMock.mockResolvedValueOnce(json({ passkey }, 201));
    const sent = body();
    const grant = crypto.randomUUID();

    await expect(registerPasskey(sent, grant)).resolves.toEqual(passkey);

    expect(call()[0]).toMatch(/\/auth\/passkeys$/);
    expect(call()[1].method).toBe("POST");
    expect(new Headers(call()[1].headers).get(STEP_UP_HEADER)).toBe(grant);
    expect(JSON.parse(String(call()[1].body))).toEqual(sent);
    expect(getAccessToken()).toBe("at1");
    expect(onTokens).not.toHaveBeenCalled();
  });

  it("refuses an answer that holds no passkey", async () => {
    fetchMock.mockResolvedValueOnce(json({}, 201));

    await expect(registerPasskey(body(), crypto.randomUUID())).rejects.toThrow();
  });

  it("adopts the fresh pair a first factor answers with", async () => {
    const fresh = token();
    fetchMock.mockResolvedValueOnce(json({ passkey: summary(), accessToken: fresh, accessTokenExpiry: "2099-01-01T00:00:00Z" }));

    await registerPasskey(body(), crypto.randomUUID());

    expect(getAccessToken()).toBe(fresh);
    expect(onTokens).toHaveBeenCalled();
  });
});

describe("removePasskey", () => {
  it("deletes the passkey by its id with the grant and adopts the fresh pair", async () => {
    const fresh = token();
    fetchMock.mockResolvedValueOnce(json({ accessToken: fresh, accessTokenExpiry: "2099-01-01T00:00:00Z" }));
    const grant = crypto.randomUUID();

    await removePasskey("a-_b", grant);

    expect(call()[0]).toMatch(/\/auth\/passkeys\/a-_b$/);
    expect(call()[1].method).toBe("DELETE");
    expect(new Headers(call()[1].headers).get(STEP_UP_HEADER)).toBe(grant);
    expect(getAccessToken()).toBe(fresh);
  });

  it("treats an answer without a fresh pair as broken", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(removePasskey("id", crypto.randomUUID())).rejects.toThrow();
    expect(getAccessToken()).toBe("at1");
  });
});

describe("removeUserPasskeys", () => {
  it("sends a DELETE to the user's passkeys route with the key and the step-up grant", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const grant = crypto.randomUUID();

    await removeUserPasskeys("u-e", "key-1", grant);

    expect(call()[0]).toMatch(/\/users\/u-e\/passkeys$/);
    expect(call()[1].method).toBe("DELETE");
    expect(new Headers(call()[1].headers).get("Idempotency-Key")).toBe("key-1");
    expect(new Headers(call()[1].headers).get(STEP_UP_HEADER)).toBe(grant);
  });
});

// r2 (Fable G3) — the same title also ends a session whose refresh is refused,
// so the one catalog text must hold there too.
it("words a read whose session really ended with the same catalog text", async () => {
  const onUnauth = vi.fn();
  setOnUnauthenticated(onUnauth);
  fetchMock
    .mockResolvedValueOnce(json({ title: "Auth.CredentialsSuperseded", detail: "Your credentials changed." }, 401))
    .mockResolvedValueOnce(json({ title: "Identity.InvalidRefreshToken", detail: "The refresh token is invalid." }, 401));

  await expect(apiGet("/stock")).rejects.toMatchObject({ message: i18n.t("errors:Auth.CredentialsSuperseded") });
  expect(onUnauth).toHaveBeenCalledWith("Auth.CredentialsSuperseded");
  setOnUnauthenticated(null);
});

// #1443 — step-up and change-password passkey transport. Every refusal on these
// routes is 400, 404 or 429 (never 401), so a refused passkey never triggers a
// refresh-and-resend.
const passkeyAnswer = (): PasskeyAnswer => ({
  ceremony: crypto.randomUUID(),
  credential: { id: crypto.randomUUID(), rawId: crypto.randomUUID(), type: "public-key" } as unknown as AuthenticationResponseJSON,
});

describe("startStepUpPasskey", () => {
  it("POSTs {} to /auth/step-up/passkey-options with the bearer and forwards the signal", async () => {
    const ceremony = { ceremony: crypto.randomUUID(), options: { challenge: crypto.randomUUID() } };
    fetchMock.mockResolvedValueOnce(json(ceremony));
    const controller = new AbortController();

    await expect(startStepUpPasskey(controller.signal)).resolves.toEqual(ceremony);

    expect(call()[0]).toMatch(/\/auth\/step-up\/passkey-options$/);
    expect(call()[1].method).toBe("POST");
    expect(new Headers(call()[1].headers).get("Authorization")).toBe("Bearer at1");
    expect(call()[1].body).toBe("{}");
    expect(call()[1].signal).toBe(controller.signal);
  });

  it("refreshes and retries once on a genuine 401", async () => {
    const refreshed = token();
    const ceremony = { ceremony: crypto.randomUUID(), options: { challenge: crypto.randomUUID() } };
    fetchMock
      .mockResolvedValueOnce(json({ title: "Unauthorized" }, 401))
      .mockResolvedValueOnce(json({ accessToken: refreshed, accessTokenExpiry: "2099-01-01T00:00:00Z" }))
      .mockResolvedValueOnce(json(ceremony));

    await expect(startStepUpPasskey()).resolves.toEqual(ceremony);

    expect(fetchMock.mock.calls.map(([u]) => u)).toEqual([
      "/api/v1/auth/step-up/passkey-options",
      "/api/v1/auth/refresh",
      "/api/v1/auth/step-up/passkey-options",
    ]);
    expect(getAccessToken()).toBe(refreshed);
  });

  it.each([
    [400, "Auth.PasskeyRefused"],
    [404, "Passkeys.Off"],
    [429, "TooManyRequests"],
  ] as const)("sends once with no refresh on %i %s", async (status, title) => {
    fetchMock.mockResolvedValueOnce(json({ title }, status));

    await expect(startStepUpPasskey()).rejects.toMatchObject({ status, title });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBe("at1");
  });
});

describe("stepUp with a passkey", () => {
  it("POSTs { passkey } with no password or code keys and returns the grant", async () => {
    const grant = { token: crypto.randomUUID(), expiresAt: "2099-01-01T00:00:00Z" };
    const passkey = passkeyAnswer();
    fetchMock.mockResolvedValueOnce(json(grant));

    await expect(stepUp({ passkey })).resolves.toEqual(grant);

    expect(call()[0]).toMatch(/\/auth\/step-up$/);
    expect(call()[1].method).toBe("POST");
    expect(new Headers(call()[1].headers).get("Authorization")).toBe("Bearer at1");
    expect(JSON.parse(String(call()[1].body))).toEqual({ passkey });
  });

  it.each([
    [400, "Auth.PasskeyRefused"],
    [400, "Auth.SecondFactorRequired"],
    [404, "Passkeys.Off"],
    [429, "TooManyRequests"],
  ] as const)("sends once with no refresh and no code mark on %i %s", async (status, title) => {
    fetchMock.mockResolvedValueOnce(json({ title }, status));

    await expect(stepUp({ passkey: passkeyAnswer() }))
      .rejects.toMatchObject({ status, title, sentAuthenticatorCode: false });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refreshes and retries once on a genuine 401", async () => {
    const refreshed = token();
    const grant = { token: crypto.randomUUID(), expiresAt: "2099-01-01T00:00:00Z" };
    fetchMock
      .mockResolvedValueOnce(json({ title: "Unauthorized" }, 401))
      .mockResolvedValueOnce(json({ accessToken: refreshed, accessTokenExpiry: "2099-01-01T00:00:00Z" }))
      .mockResolvedValueOnce(json(grant));

    await expect(stepUp({ passkey: passkeyAnswer() })).resolves.toEqual(grant);

    expect(fetchMock.mock.calls.map(([u]) => u)).toEqual([
      "/api/v1/auth/step-up",
      "/api/v1/auth/refresh",
      "/api/v1/auth/step-up",
    ]);
  });
});

describe("changePassword with a passkey", () => {
  it("POSTs currentPassword, newPassword and passkey (omitting code) and adopts the fresh pair", async () => {
    const fresh = token();
    const currentPassword = crypto.randomUUID();
    const newPassword = crypto.randomUUID();
    const passkey = passkeyAnswer();
    fetchMock.mockResolvedValueOnce(json({ accessToken: fresh, accessTokenExpiry: "2099-01-01T00:00:00Z" }));

    await changePassword({ currentPassword, newPassword, passkey });

    expect(call()[0]).toMatch(/\/auth\/change-password$/);
    expect(call()[1].method).toBe("POST");
    expect(JSON.parse(String(call()[1].body))).toEqual({ currentPassword, newPassword, passkey });
    expect(getAccessToken()).toBe(fresh);
    expect(onTokens).toHaveBeenCalled();
  });

  it.each([
    [400, "Auth.PasskeyRefused"],
    [400, "Auth.SecondFactorRequired"],
    [404, "Passkeys.Off"],
    [429, "TooManyRequests"],
  ] as const)("sends once with no refresh and no code mark on %i %s", async (status, title) => {
    fetchMock.mockResolvedValueOnce(json({ title }, status));

    await expect(changePassword({
      currentPassword: crypto.randomUUID(),
      newPassword: crypto.randomUUID(),
      code: freshCode(),
      passkey: passkeyAnswer(),
    })).rejects.toMatchObject({ status, title, sentAuthenticatorCode: false });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(call()[1].body))).not.toHaveProperty("code");
  });
});
