// specs/passkey.spec.ts — #1285 G8.8: passkey sign-in with Chrome's virtual
// authenticator, over the e2e job's TLS proxy (record 1282 decision 20).
//
// WebAuthn needs a secure context and a host name, so this spec runs at
// PASSKEY_BASE_URL, https://localhost:8495 in e2e-smoke.yml, where the
// passkeys-e2e overlay turns passkeys on. reset.sh registers the passkey of
// twoFactorOwner() there and the cast file carries its private key, which is
// loaded into the virtual authenticator.
//
// A conditional (autofill) request is answered only if the authenticator's
// presence simulation is on when the request starts. So every case loads the
// page with it off, waits for any initial conditional request it means to
// ignore to start (usePasskeySignIn awaits isConditionalMediationAvailable
// first), and only then turns presence on before the request it means to answer.
//
// Renewal: Playwright's page clock moves only the page, not the server, so the
// cases count the options requests rather than wait out a real ceremony.

import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page, Request } from "@playwright/test";
import { expect, submitSignIn, test } from "../src/fixtures";
import { castMember, owner, twoFactorOwner } from "../src/cast";
import { tEn } from "../src/i18n";

const PASSKEY_BASE_URL = process.env.PASSKEY_BASE_URL?.trim();
if (!PASSKEY_BASE_URL && process.env.CI)
  throw new Error("PASSKEY_BASE_URL is unset: e2e-smoke.yml must start the TLS proxy and set it.");

const OPTIONS = "/api/v1/auth/login/passkey/options";
const SIGN_IN = "/api/v1/auth/login/passkey";
const MAX_SIGN_COUNT = 0xffffffff;
const OUT_DIR = fileURLToPath(new URL("../../out", import.meta.url));
const SIGN_COUNT_FILE = join(OUT_DIR, "passkey-signcount.json");
const toBase64 = (b64url: string) => Buffer.from(b64url, "base64url").toString("base64");

test.use({ baseURL: PASSKEY_BASE_URL });
test.skip(!PASSKEY_BASE_URL, "PASSKEY_BASE_URL is unset; start the TLS proxy (tools/verify/features/mcp.md).");

interface Authenticator {
  presence: (on: boolean) => Promise<void>;
  waitForAutofill: () => Promise<void>;
}

// The server refuses a sign count at or below the one it stored, as a cloned
// authenticator (G8.6), and each test makes a new virtual authenticator. Each
// --repeat-each iteration and each in-playwright-image.sh container run also
// starts a fresh worker process, so the last count for this credential is
// persisted in git-ignored tools/simulation/out/ alongside the clock floor.
// reset.sh creates a new random credentialId, so a mismatch resets to 0.
let signCount = 0;

function readPersistedSignCount(credentialId: string): number {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(SIGN_COUNT_FILE, "utf8"));
  } catch {
    return 0;
  }
  if (typeof parsed !== "object" || parsed === null) return 0;
  const id = Reflect.get(parsed, "credentialId");
  const count = Reflect.get(parsed, "signCount");
  return id === credentialId
    && typeof count === "number"
    && Number.isInteger(count)
    && count > 0
    && count <= MAX_SIGN_COUNT
    ? count
    : 0;
}

function advanceSignCount(credentialId: string, observed: number): void {
  if (!Number.isInteger(observed) || observed <= signCount || observed > MAX_SIGN_COUNT) return;
  mkdirSync(OUT_DIR, { recursive: true });
  const tmp = `${SIGN_COUNT_FILE}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, `${JSON.stringify({ credentialId, signCount: observed })}\n`, "utf8");
    renameSync(tmp, SIGN_COUNT_FILE);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
  signCount = observed;
}

// The virtual authenticator, holding twoFactorOwner()'s passkey, with presence off.
async function authenticator(page: Page): Promise<Authenticator> {
  const passkey = twoFactorOwner().passkey;
  if (!passkey) throw new Error(".sim-cast.json has no twoFactorOwner.passkey. Re-run reset.sh with SIM_COMPOSE_OVERLAY set to the passkeys-e2e overlay.");
  signCount = Math.max(signCount, readPersistedSignCount(passkey.credentialId), Math.floor(Date.now() / 1000));
  let autofillStarted = false;
  await page.exposeFunction("__e2eConditionalGet", () => { autofillStarted = true; });
  await page.addInitScript(() => {
    const container = navigator.credentials;
    if (!container) return;
    const orig = container.get.bind(container);
    container.get = (options) => {
      const pending = orig(options);
      if (options?.mediation === "conditional") {
        const notify = Reflect.get(window, "__e2eConditionalGet");
        if (typeof notify === "function") Promise.resolve(notify()).catch(() => {});
      }
      return pending;
    };
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId: id } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: false,
    },
  });
  cdp.on("WebAuthn.credentialAsserted", ({ authenticatorId, credential }) => {
    if (authenticatorId === id) advanceSignCount(passkey.credentialId, credential.signCount);
  });
  await cdp.send("WebAuthn.addCredential", {
    authenticatorId: id,
    credential: {
      credentialId: toBase64(passkey.credentialId), isResidentCredential: true, rpId: passkey.rpId,
      privateKey: passkey.privateKey, userHandle: toBase64(passkey.userHandle), signCount,
    },
  });
  return {
    presence: async (enabled) => {
      await cdp.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId: id, enabled });
    },
    waitForAutofill: async () => {
      await expect.poll(() => autofillStarted).toBe(true);
    },
  };
}

// Every options request the page makes, in order.
function optionsRequests(page: Page): Request[] {
  const seen: Request[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).pathname === OPTIONS) seen.push(r); });
  return seen;
}

// Playwright reports a page's requests in the order the page makes them, so
// once it has seen this one it has seen every request made before it.
async function seenEveryRequest(page: Page) {
  const marker = page.waitForRequest((r) => new URL(r.url()).pathname === "/health/ready");
  await page.evaluate(() => fetch("/health/ready"));
  await marker;
}

async function setVisibility(page: Page, state: "visible" | "hidden") {
  await page.evaluate((s) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}

// /reports opens its first report once signed in; either URL is the deep link.
const REPORTS = /\/reports(\/production)?$/;
const passkeyButton = (page: Page) => page.getByRole("button", { name: tEn("auth:passkeySignIn") });
const signedIn = (page: Page) => expect(page.locator("main#main-content")).toBeVisible();

test.describe("Passkey sign-in (#1285 G8.8)", () => {
  test("signs in from the button with a blank farm code, returns to the deep link and remembers the farm", async ({ page }) => {
    const auth = await authenticator(page);
    await page.goto("/reports");
    await expect(page).toHaveURL(/\/login$/);
    await expect(passkeyButton(page)).toBeEnabled();
    await auth.waitForAutofill();

    await auth.presence(true);
    await passkeyButton(page).click();

    await expect(page).toHaveURL(REPORTS);
    await signedIn(page);
    expect(await page.evaluate(() => localStorage.getItem("cluckwork.farmCodes"))).toContain("default-farm");
  });

  test("returns to a connected app's request after a passkey sign-in", async ({ page }) => {
    const auth = await authenticator(page);
    await page.goto("/connect?client_id=e2e-passkey-return&scope=farm%3Aread");
    await expect(page).toHaveURL(/\/login$/);
    await expect(passkeyButton(page)).toBeEnabled();
    await auth.waitForAutofill();

    await auth.presence(true);
    await passkeyButton(page).click();

    await expect(page).toHaveURL(/\/connect\?client_id=e2e-passkey-return&scope=farm%3Aread$/);
  });

  test("signs in through autofill in the email field", async ({ page }) => {
    const auth = await authenticator(page);
    await auth.presence(true);
    await page.goto("/reports");

    await expect(page).toHaveURL(REPORTS);
    await signedIn(page);
  });

  test("twoFactorOwner answers their password's second step with a passkey", async ({ page }) => {
    const auth = await authenticator(page);
    await page.goto("/reports");
    await expect(passkeyButton(page)).toBeEnabled();
    const member = twoFactorOwner();
    await page.getByLabel(tEn("auth:farmCode")).fill("default-farm");
    await page.getByLabel(tEn("auth:email")).fill(member.email);
    await page.getByLabel(tEn("auth:password")).fill(member.password);
    await page.getByRole("button", { name: tEn("auth:signIn"), exact: true }).click();

    await expect(page.getByRole("heading", { name: tEn("auth:passkeySecondTitle") })).toBeVisible();
    await auth.presence(true);
    const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/auth/login/second-factor");
    await page.getByRole("button", { name: tEn("auth:passkeySecondSubmit") }).click();

    expect((await answered).status()).toBe(200);
    await expect(page).toHaveURL(REPORTS);
    await signedIn(page);
  });

  test("renews the autofill ceremony at 4 minutes, and the autofill sign-in posts the new one", async ({ page }) => {
    const auth = await authenticator(page);
    await page.clock.install();
    const requests = optionsRequests(page);
    await page.goto("/reports");
    await expect(passkeyButton(page)).toBeEnabled();
    expect(requests).toHaveLength(1);
    await auth.waitForAutofill();

    await auth.presence(true);
    const posted = page.waitForRequest((r) => new URL(r.url()).pathname === SIGN_IN);
    await page.clock.runFor("04:00");

    await expect.poll(() => requests.length).toBe(2);
    const second = await (await requests[1]!.response())!.json() as { ceremony: string };
    expect((await posted).postDataJSON().ceremony).toBe(second.ceremony);
    await signedIn(page);
  });

  test("asks for no ceremony while hidden, and exactly one on return once it is 4 minutes old", async ({ page }) => {
    await authenticator(page);
    await page.clock.install();
    const requests = optionsRequests(page);
    await page.goto("/login");
    await expect(passkeyButton(page)).toBeEnabled();

    await setVisibility(page, "hidden");
    await page.clock.runFor("04:30");
    await seenEveryRequest(page);
    expect(requests).toHaveLength(1);

    await setVisibility(page, "visible");
    await expect.poll(() => requests.length).toBe(2);
    const response = await requests[1]!.response();
    expect(response).not.toBeNull();
    expect(response!.status()).toBe(200);
    await response!.finished();
    await page.clock.runFor("00:30");
    await seenEveryRequest(page);
    expect(requests).toHaveLength(2);
    await expect(passkeyButton(page)).toBeEnabled();
  });

  test("a 429 from the options route stops autofill and disables the button, and the password still works", async ({ page }) => {
    const auth = await authenticator(page);
    // The e2e stack lifts this policy (decision 20); G8.9 covers the real one.
    await page.route(`**${OPTIONS}`, (route) => route.fulfill({
      status: 429, headers: { "Retry-After": "120" }, contentType: "application/problem+json",
      body: JSON.stringify({ title: "Too Many Requests", status: 429 }),
    }));
    const passkeySignIns: Request[] = [];
    page.on("request", (r) => { if (new URL(r.url()).pathname === SIGN_IN) passkeySignIns.push(r); });
    await page.goto("/reports");

    await expect(passkeyButton(page)).toBeDisabled();
    const note = tEn("auth:passkeyLimited_other", { count: 2 });
    await expect(passkeyButton(page)).toHaveAccessibleDescription(note);
    // The description is read even from a hidden element; a sighted user needs the visible note.
    await expect(page.locator("p", { hasText: note })).toBeVisible();
    await expect(page.getByLabel(tEn("auth:email"))).toHaveAttribute("autocomplete", "username");

    await auth.presence(true);
    await submitSignIn(page, owner());
    await expect(page).toHaveURL(REPORTS);
    await signedIn(page);
    expect(passkeySignIns).toHaveLength(0);
  });
});

const freshSecret = () => `Aa1!${randomBytes(12).toString("base64url")}`;
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test.describe("One-time passkey suggestion (#1444 G10.1)", () => {
  const createdEmails: string[] = [];

  test.beforeAll(() => {
    createdEmails.length = 0;
  });

  test.afterAll(async ({ browser }) => {
    if (!PASSKEY_BASE_URL || createdEmails.length === 0) return;
    const toDisable = [...createdEmails].reverse();
    createdEmails.length = 0;
    const context = await browser.newContext({ baseURL: PASSKEY_BASE_URL, ignoreHTTPSErrors: true });
    const page = await context.newPage();
    const inspector = page.getByRole("region", {
      name: tEn("common:inspectorLabel", { entity: tEn("users:entitySingular") }),
    });
    try {
      await page.goto("/users");
      await submitSignIn(page, owner());
      await expect(page).toHaveURL(/\/users$/);
      // Wait for GET /api/v1/users to render the table before looking up rows.
      await expect(page.getByRole("button", { name: tEn("users:newUserButton") })).toBeVisible();
      await expect(page.getByRole("row", { name: new RegExp(escapeRegExp(owner().email)) })).toBeVisible();
      const failures: string[] = [];
      for (const email of toDisable) {
        try {
          const row = page.getByRole("row", { name: new RegExp(escapeRegExp(email)) });
          await expect(row).toBeVisible();
          await row.click();
          await expect(inspector).toContainText(email);
          const disableBtn = inspector.getByRole("button", { name: tEn("users:disableButton"), exact: true });
          await expect(disableBtn).toBeVisible();
          await disableBtn.click();
          const dlg = page.getByRole("dialog", { name: tEn("users:disableStepUpTitle", { email }) });
          await dlg.getByLabel(tEn("users:stepUpFieldLabel")).fill(owner().password);
          await dlg.getByRole("button", { name: tEn("users:disableSubmitButton") }).click();
          await expect(dlg).toBeHidden();
          await expect(inspector.getByRole("button", { name: tEn("users:enableButton"), exact: true })).toBeVisible();
        } catch (err) {
          await page.keyboard.press("Escape").catch(() => {});
          failures.push(`${email}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      if (failures.length > 0) {
        throw new Error(`afterAll cleanup failed for ${failures.length} user(s):\n${failures.join("\n")}`);
      }
    } finally {
      await context.close();
    }
  });

  test("shows once after a password sign-in, preserves the deep link on Not now, and never shows again in this browser", async ({ page }) => {
    const manager = castMember("Manager");
    const heading = page.getByRole("heading", { name: tEn("auth:passkeySuggestionTitle") });

    await page.goto("/reports");
    await submitSignIn(page, manager);
    await expect(heading).toBeVisible();
    await expect(page.locator("main#main-content")).toHaveCount(0);

    await page.getByRole("button", { name: tEn("auth:passkeySuggestionNotNow") }).click();
    await expect(page).toHaveURL(REPORTS);
    await signedIn(page);

    // Sign out and sign back in with password in the same browser: suggestion stays gone.
    await page.getByRole("button", { name: tEn("nav:signOut") }).click();
    await expect(page).toHaveURL(/\/login$/);
    await submitSignIn(page, manager);
    await expect(page).toHaveURL(REPORTS);
    await signedIn(page);
    await expect(heading).toHaveCount(0);
  });

  test("does not show when passkeys are off", async ({ page }) => {
    let passkeyChecks = 0;
    await page.route("**/api/v1/auth/passkeys", async (route) => {
      if (route.request().method() !== "GET") {
        await route.continue();
        return;
      }
      passkeyChecks += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        json: { enabled: false, passkeys: [] },
      });
    });

    await page.goto("/reports");
    await submitSignIn(page, castMember("Manager"));
    await expect(page).toHaveURL(REPORTS);
    await signedIn(page);
    expect(passkeyChecks).toBeGreaterThanOrEqual(1);
    await expect(page.getByRole("heading", { name: tEn("auth:passkeySuggestionTitle") })).toHaveCount(0);
    const dismissedKeys = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith("cluckwork.passkeySuggestionDismissed:")));
    expect(dismissedKeys).toEqual([]);
  });

  test("does not show after a passkey sign-in", async ({ page }) => {
    const auth = await authenticator(page);
    await page.goto("/reports");
    await expect(passkeyButton(page)).toBeEnabled();
    await auth.waitForAutofill();

    await auth.presence(true);
    await passkeyButton(page).click();

    await expect(page).toHaveURL(REPORTS);
    await signedIn(page);
    await expect(page.getByRole("heading", { name: tEn("auth:passkeySuggestionTitle") })).toHaveCount(0);
  });

  test("creates a passkey from the suggestion screen with Chrome's virtual authenticator", async ({ page }) => {
    const runId = randomUUID().slice(0, 6);
    const workerEmail = `e2e-s1-${runId}@sim.local`;
    const workerPassword = freshSecret();

    // 1. Seeded Owner creates a fresh disposable Worker so seeded personas stay untouched.
    await page.goto("/users");
    await submitSignIn(page, owner());
    await expect(page).toHaveURL(/\/users$/);
    await page.getByRole("button", { name: tEn("users:newUserButton") }).click();
    const createDlg = page.getByRole("dialog", { name: tEn("users:newUserButton") });
    await createDlg.getByLabel(tEn("users:emailFieldLabel")).fill(workerEmail);
    await createDlg.getByLabel(tEn("users:nameFieldLabel")).fill(`E2E S1 ${runId}`);
    await createDlg.getByLabel(tEn("users:roleFieldLabel")).selectOption("Worker");
    await createDlg.getByLabel(tEn("users:passwordFieldLabel")).fill(workerPassword);
    await createDlg.getByLabel(tEn("users:stepUpFieldLabel")).fill(owner().password);
    await createDlg.getByRole("button", { name: tEn("users:createUserButton") }).click();
    await expect(createDlg).toBeHidden();
    createdEmails.push(workerEmail);

    await page.getByRole("button", { name: tEn("nav:signOut") }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 2. Attach a clean virtual authenticator for the disposable Worker.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true,
        isUserVerified: true, automaticPresenceSimulation: false,
      },
    });

    // 3. Sign in with password -> suggestion appears -> Create passkey -> step-up -> register -> Done -> destination.
    await page.goto("/daily-entry");
    await submitSignIn(page, { email: workerEmail, password: workerPassword, role: "Worker", spaRole: "Worker", isAdmin: false });
    await expect(page.getByRole("heading", { name: tEn("auth:passkeySuggestionTitle") })).toBeVisible();

    await page.getByRole("button", { name: tEn("auth:passkeySuggestionCreate") }).click();
    const stepUpDlg = page.getByRole("dialog", { name: tEn("account:addPasskeyTitle") });
    await stepUpDlg.getByLabel(tEn("users:stepUpFieldLabel")).fill(workerPassword);
    await stepUpDlg.getByRole("button", { name: tEn("account:continueButton") }).click();
    await expect(page.getByRole("heading", { name: tEn("account:createPasskeyHeading") })).toBeVisible();

    await cdp.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId, enabled: true });
    await page.getByRole("button", { name: tEn("account:createPasskeyButton") }).click();
    await expect(page.getByRole("heading", { name: tEn("account:passkeyCreatedHeading") })).toBeVisible();

    await page.getByRole("button", { name: tEn("account:doneButton") }).click();
    await expect(page).toHaveURL(/\/daily-entry$/);
    await signedIn(page);
  });
});
