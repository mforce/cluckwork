import { createHash, randomBytes, randomUUID } from "node:crypto";
import { twoFactorOwner } from "../src/cast";
import { enterCode, expect, submitPassword, test } from "../src/fixtures";
import { tEn } from "../src/i18n";
import { withCodes } from "../src/totp";

const proxy = process.env.PASSKEY_BASE_URL?.trim();
if (!proxy && process.env.CI)
  throw new Error("PASSKEY_BASE_URL is unset: e2e-smoke.yml must start the TLS proxy and set it.");
test.use({ baseURL: proxy });
test.skip(!proxy, "PASSKEY_BASE_URL is unset; start the TLS proxy (tools/verify/features/mcp.md).");

test("an enrolled Owner signs in through consent and returns an authorization code to the client", async ({ page, request }) => {
  const member = twoFactorOwner();
  const key = member.totpKey!;
  const clientName = `E2E consent ${randomUUID()}`;
  const callback = new URL("http://127.0.0.1/callback");
  const registration = await request.post("/api/v1/oauth/register", {
    data: {
      client_name: clientName,
      redirect_uris: [callback.href],
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
  });
  expect(registration.status()).toBe(201);
  const { client_id } = await registration.json();
  const verifier = randomBytes(32).toString("base64url");
  const state = randomUUID();
  const query = new URLSearchParams({
    client_id,
    response_type: "code",
    redirect_uri: callback.href,
    resource: new URL("/mcp", proxy).href,
    scope: "farm:read",
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    state,
  });

  await page.route(`${callback.href}?**`, (route) => route.fulfill({ contentType: "text/plain", body: "OK" }));
  await page.goto(`/api/v1/oauth/authorize?${query}`);
  await expect(page).toHaveURL(new URL("/login", proxy).href);
  await submitPassword(page, member);
  await page.getByRole("button", { name: tEn("auth:passkeySecondUseCode") }).click();
  await enterCode(page, key);

  await expect(page).toHaveURL(new URL(`/connect?${query}`, proxy).href);
  await expect(page.getByRole("heading", { name: tEn("connect:title", { app: clientName }) })).toBeVisible();
  await page.getByRole("button", { name: tEn("auth:passkeyStepUpUsePasswordCode") }).click();
  await withCodes(key, async (code) => {
    await page.getByLabel(tEn("connect:password")).fill(member.password);
    await page.getByLabel(tEn("auth:secondFactorCode")).fill(code);
    const answered = page.waitForResponse((r) =>
      r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/auth/step-up");
    await page.getByRole("button", { name: tEn("connect:allow") }).click();
    return (await answered).status();
  });

  await expect(page).toHaveURL((url) => url.origin === callback.origin && url.pathname === callback.pathname);
  const returned = new URL(page.url()).searchParams;
  expect(returned.get("state")).toBe(state);
  expect(returned.get("code")).toBeTruthy();
  expect(returned.has("error")).toBe(false);
});
