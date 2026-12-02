// specs/passkey-step-up.spec.ts — #1443: passkey step-up, change-password and
// Owner last-factor rules with Chrome's virtual authenticator over the TLS
// proxy (PASSKEY_BASE_URL).
//
// Kept in its own spec file separate from passkey.spec.ts, and never mutates
// twoFactorOwner() or owner() — creates a fresh disposable Owner and Worker so
// twoFactorOwner()'s password, authenticator step and passkey signCount remain
// untouched for every other spec. Both disposable users are disabled in
// afterAll (disabled rows stay in the Users history table; specs that open
// /users select cast members by email).

import { randomBytes, randomUUID } from "node:crypto";
import type { CDPSession, Page } from "@playwright/test";
import { expect, submitSignIn, test } from "../src/fixtures";
import { owner } from "../src/cast";
import { tEn } from "../src/i18n";
import { STEP_SECONDS, totpCode } from "../src/totp";

const PASSKEY_BASE_URL = process.env.PASSKEY_BASE_URL?.trim();
if (!PASSKEY_BASE_URL && process.env.CI)
  throw new Error("PASSKEY_BASE_URL is unset: e2e-smoke.yml must start the TLS proxy and set it.");

test.use({ baseURL: PASSKEY_BASE_URL });
test.skip(!PASSKEY_BASE_URL, "PASSKEY_BASE_URL is unset; start the TLS proxy (tools/verify/features/mcp.md).");

const freshSecret = () => `Aa1!${randomBytes(12).toString("base64url")}`;

interface StoredCredential {
  credentialId: string;
  isResidentCredential: boolean;
  rpId?: string;
  privateKey: string;
  userHandle?: string;
  signCount: number;
}

interface VirtualAuth {
  cdp: CDPSession;
  id: string;
  setPresence: (enabled: boolean) => Promise<void>;
  setUserVerified: (verified: boolean) => Promise<void>;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const [bannerBefore, bannerAfter] = tEn("account:deadlineBannerWithPasskey", { deadline: "\u0000" }).split("\u0000");
const deadlineBanner = (page: Page) =>
  page.getByRole("note").filter({ hasText: new RegExp(`^${escape(bannerBefore!)}.+${escape(bannerAfter!)}`) });
const signedIn = (page: Page) => expect(page.locator("main#main-content")).toBeVisible();

let activeAuth: VirtualAuth | null = null;
let savedCredential: StoredCredential | null = null;

async function attachAuthenticator(page: Page, preload: StoredCredential | null): Promise<VirtualAuth> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId: id } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: false,
    },
  });
  if (preload) {
    await cdp.send("WebAuthn.addCredential", {
      authenticatorId: id,
      credential: {
        credentialId: preload.credentialId,
        isResidentCredential: preload.isResidentCredential,
        ...(preload.rpId ? { rpId: preload.rpId } : {}),
        privateKey: preload.privateKey,
        ...(preload.userHandle ? { userHandle: preload.userHandle } : {}),
        signCount: preload.signCount,
      },
    });
  }
  activeAuth = {
    cdp,
    id,
    setPresence: async (enabled) => {
      await cdp.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId: id, enabled });
    },
    setUserVerified: async (isUserVerified) => {
      await cdp.send("WebAuthn.setUserVerified", { authenticatorId: id, isUserVerified });
    },
  };
  return activeAuth;
}

test.afterEach(async () => {
  const auth = activeAuth;
  activeAuth = null;
  if (!auth) return;
  const { credentials } = await auth.cdp.send("WebAuthn.getCredentials", { authenticatorId: auth.id });
  if (credentials.length > 0) {
    const latest = credentials[credentials.length - 1]!;
    savedCredential = {
      credentialId: latest.credentialId,
      isResidentCredential: latest.isResidentCredential,
      ...(latest.rpId ? { rpId: latest.rpId } : {}),
      privateKey: latest.privateKey,
      ...(latest.userHandle ? { userHandle: latest.userHandle } : {}),
      signCount: latest.signCount,
    };
  }
});

async function signInWithPasskey(page: Page, auth: VirtualAuth) {
  await auth.setPresence(true);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/account$/);
  await signedIn(page);
}

test.describe.serial("Passkey step-up and Owner factor rules (#1443)", () => {
  let runId = "";
  let ownerEmail = "";
  let workerEmail = "";
  let ownerPassword = "";
  let createdEmails: string[] = [];

  test.beforeAll(() => {
    // Keep disposable email (23 chars) and name (13 chars) within the seeded
    // default-farm maximums (24 chars / 16 chars) so disabled rows left behind
    // never widen the Users table for users-actions-overflow.spec.ts.
    runId = randomUUID().slice(0, 6);
    ownerEmail = `e2e-p1-${runId}@sim.local`;
    workerEmail = `e2e-p2-${runId}@sim.local`;
    ownerPassword = freshSecret();
    createdEmails = [];
    savedCredential = null;
  });

  test("Owner follows deadline banner to Security, registers a passkey, clears the banner and sees last-factor rules", async ({ page }) => {
    // 1. Seeded Owner creates a fresh disposable Owner so twoFactorOwner() stays untouched.
    await page.goto("/users");
    await submitSignIn(page, owner());
    await expect(page).toHaveURL(/\/users$/);
    await page.getByRole("button", { name: tEn("users:newUserButton") }).click();
    const createDlg = page.getByRole("dialog", { name: tEn("users:newUserButton") });
    await createDlg.getByLabel(tEn("users:emailFieldLabel")).fill(ownerEmail);
    await createDlg.getByLabel(tEn("users:nameFieldLabel")).fill(`E2E P1 ${runId}`);
    await createDlg.getByLabel(tEn("users:roleFieldLabel")).selectOption("Admin");
    await createDlg.getByLabel(tEn("users:passwordFieldLabel")).fill(ownerPassword);
    await createDlg.getByLabel(tEn("users:stepUpFieldLabel")).fill(owner().password);
    await createDlg.getByRole("button", { name: tEn("users:createUserButton") }).click();
    await expect(createDlg).toBeHidden();
    createdEmails.push(ownerEmail);

    // Sign out of seeded Owner.
    await page.getByRole("button", { name: tEn("nav:signOut") }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 2. Fresh Owner signs in, sees deadline banner on Dashboard, clicks Set up -> focuses Security with no dialog.
    const auth = await attachAuthenticator(page, null);
    await page.goto("/");
    await submitSignIn(page, { email: ownerEmail, password: ownerPassword, role: "Owner", spaRole: "Admin", isAdmin: true });
    await expect(page).toHaveURL(/\/$/);
    const banner = deadlineBanner(page);
    await expect(banner).toBeVisible();
    await banner.getByRole("button", { name: tEn("account:setUpButton") }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.locator("#account-security")).toBeFocused();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // 3. Register a passkey via Account -> Security -> Add passkey.
    await page.getByRole("button", { name: tEn("account:addPasskeyButton") }).click();
    const stepUpDlg = page.getByRole("dialog", { name: tEn("account:addPasskeyTitle") });
    await stepUpDlg.getByLabel(tEn("users:stepUpFieldLabel")).fill(ownerPassword);
    await stepUpDlg.getByRole("button", { name: tEn("account:continueButton") }).click();
    await expect(page.getByRole("heading", { name: tEn("account:createPasskeyHeading") })).toBeVisible();

    await auth.setPresence(true);
    await page.getByRole("button", { name: tEn("account:createPasskeyButton") }).click();
    await expect(page.getByRole("heading", { name: tEn("account:passkeyCreatedHeading") })).toBeVisible();
    await page.getByRole("button", { name: tEn("account:doneButton") }).click();

    // 4. Banner is gone, backup suggestion shows, and Remove is hidden on the last passkey.
    await expect(deadlineBanner(page)).toHaveCount(0);
    await expect(page.getByText(tEn("account:passkeyBackupSuggestion"))).toBeVisible();
    await expect(page.getByText(tEn("account:passkeyLastFactor"))).toBeVisible();
    await expect(page.getByRole("button", { name: tEn("account:removeButton"), exact: true })).toHaveCount(0);
  });

  test("passkey Owner confirms a Users step-up dialog with their passkey and recovers from a cancelled prompt", async ({ page }) => {
    expect(savedCredential).not.toBeNull();
    const auth = await attachAuthenticator(page, savedCredential);
    await signInWithPasskey(page, auth);

    await page.getByRole("navigation", { name: tEn("nav:primaryNavAriaLabel") }).getByRole("link", { name: tEn("nav:users") }).click();
    await expect(page).toHaveURL(/\/users$/);
    await page.getByRole("button", { name: tEn("users:newUserButton") }).click();
    const dlg = page.getByRole("dialog", { name: tEn("users:newUserButton") });

    // Normal button label with passkey intro line and no password field.
    await expect(dlg.getByText(tEn("auth:passkeyStepUpIntro"))).toBeVisible();
    await expect(dlg.getByLabel(tEn("users:stepUpFieldLabel"))).toHaveCount(0);

    await dlg.getByLabel(tEn("users:emailFieldLabel")).fill(workerEmail);
    await dlg.getByLabel(tEn("users:nameFieldLabel")).fill(`E2E P2 ${runId}`);
    await dlg.getByLabel(tEn("users:roleFieldLabel")).selectOption("Worker");
    await dlg.getByLabel(tEn("users:passwordFieldLabel")).fill(freshSecret());

    // Fail user verification -> browser rejects with NotAllowedError -> cancelled alert, dialog stays open.
    await auth.setUserVerified(false);
    await dlg.getByRole("button", { name: tEn("users:createUserButton") }).click();
    await expect(dlg.getByText(tEn("auth:passkeyStepUpCancelled"))).toBeVisible();
    await expect(dlg).toBeVisible();

    // Restore user verification -> step-up succeeds with { passkey } only and creates the worker.
    await auth.setUserVerified(true);
    const stepUpReq = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/v1/auth/step-up");
    const stepUpRes = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/auth/step-up");
    await dlg.getByRole("button", { name: tEn("users:createUserButton") }).click();

    const body = (await stepUpReq).postDataJSON() as Record<string, unknown>;
    expect(body).toHaveProperty("passkey");
    expect(body).not.toHaveProperty("password");
    expect((await stepUpRes).status()).toBe(200);
    await expect(dlg).toBeHidden();
    await expect(page.getByRole("cell", { name: workerEmail })).toBeVisible();
    createdEmails.push(workerEmail);
  });

  test("passkey Owner changes their own password on submit with their passkey", async ({ page }) => {
    expect(savedCredential).not.toBeNull();
    const auth = await attachAuthenticator(page, savedCredential);
    await signInWithPasskey(page, auth);

    const nextPassword = freshSecret();
    await expect(page.getByText(tEn("account:changePasswordPasskeyHint"))).toBeVisible();
    await page.getByLabel(tEn("account:currentPasswordLabel")).fill(ownerPassword);
    await page.getByLabel(tEn("account:newPasswordLabel", { min: 12 })).fill(nextPassword);
    await page.getByLabel(tEn("account:confirmPasswordLabel")).fill(nextPassword);

    const changeReq = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/v1/auth/change-password");
    const changeRes = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/auth/change-password");
    await page.locator("form").getByRole("button", { name: tEn("account:changePasswordButton") }).click();

    const body = (await changeReq).postDataJSON() as Record<string, unknown>;
    expect(body).toHaveProperty("passkey");
    expect(body).not.toHaveProperty("code");
    expect((await changeRes).status()).toBe(200);
    await expect(page.getByText(tEn("account:passwordChangedMessage"))).toBeVisible();
    ownerPassword = nextPassword;
  });

  test("Owner with both factors can switch Users step-up to password + code and turn off the app while keeping their passkey", async ({ page }) => {
    expect(savedCredential).not.toBeNull();
    const auth = await attachAuthenticator(page, savedCredential);
    await signInWithPasskey(page, auth);

    // 1. Enrol authenticator app using passkey step-up.
    await page.getByRole("button", { name: tEn("account:setUpButton") }).click();
    const setUpDlg = page.getByRole("dialog", { name: tEn("account:setUpTitle") });
    await expect(setUpDlg.getByText(tEn("auth:passkeyStepUpIntro"))).toBeVisible();
    await setUpDlg.getByRole("button", { name: tEn("account:continueButton") }).click();

    await expect(page.getByRole("heading", { name: tEn("account:scanHeading") })).toBeVisible();
    await page.getByText(tEn("account:cannotScan")).click();
    const rawKey = (await page.locator("code").textContent())?.replace(/\s+/g, "") ?? "";
    expect(rawKey.length).toBeGreaterThanOrEqual(16);
    const code = totpCode(rawKey, Math.floor(Date.now() / 1000 / STEP_SECONDS));
    await page.getByLabel(tEn("account:codeLabel")).fill(code);
    await page.getByRole("button", { name: tEn("account:confirmButton") }).click();

    // Capture a single-use recovery code for the switched Users step-up (no 30s TOTP wait).
    const codesDlg = page.getByRole("dialog", { name: tEn("account:codesHeading") });
    await expect(codesDlg).toBeVisible();
    const recoveryCode = (await codesDlg.locator("li").first().textContent())?.trim() ?? "";
    expect(recoveryCode).toMatch(/^[A-Z0-9-]+$/);
    await codesDlg.getByRole("checkbox").check();
    await codesDlg.getByRole("button", { name: tEn("account:doneButton") }).click();
    await expect(codesDlg).toBeHidden();

    // 2. On Users, open Set password for the disposable worker, switch to password + code, and complete step-up.
    await page.getByRole("navigation", { name: tEn("nav:primaryNavAriaLabel") }).getByRole("link", { name: tEn("nav:users") }).click();
    await expect(page).toHaveURL(/\/users$/);
    await page.getByRole("row", { name: new RegExp(escape(workerEmail)) }).click();
    await page.getByRole("button", { name: tEn("users:resetPasswordButton") }).click();
    const pwdDlg = page.getByRole("dialog", { name: tEn("users:setPasswordTitle", { email: workerEmail }) });
    await expect(pwdDlg.getByText(tEn("auth:passkeyStepUpIntro"))).toBeVisible();
    await pwdDlg.getByRole("button", { name: tEn("auth:passkeyStepUpUsePasswordCode") }).click();

    const workerNextPwd = freshSecret();
    await pwdDlg.getByLabel(tEn("users:newPasswordFieldLabel")).fill(workerNextPwd);
    await pwdDlg.getByLabel(tEn("users:confirmPasswordFieldLabel")).fill(workerNextPwd);
    await pwdDlg.getByLabel(tEn("users:stepUpFieldLabel")).fill(ownerPassword);
    await pwdDlg.getByLabel(tEn("users:stepUpCodeFieldLabel")).fill(recoveryCode);
    const stepUpRes = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/auth/step-up");
    await pwdDlg.getByRole("button", { name: tEn("users:setPasswordButton") }).click();
    expect((await stepUpRes).status()).toBe(200);
    await expect(pwdDlg).toBeHidden();

    // 3. Back on Account -> Security, verify live 404 Passkeys.Off closes an open
    // Turn off or Add passkey dialog and moves focus to #account-security (not <body>).
    await page.getByRole("navigation", { name: tEn("nav:primaryNavAriaLabel") }).getByRole("link", { name: tEn("nav:account") }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByText(tEn("account:turnOffHintWithPasskeys"))).toBeVisible();

    await page.route("**/api/v1/auth/step-up/passkey-options", async (route) => {
      await route.fulfill({
        status: 404,
        contentType: "application/problem+json",
        json: { title: "Passkeys.Off", status: 404, detail: "Passkeys are off." },
      });
    });
    for (const [trigger, submit] of [
      [tEn("account:turnOffButton"), tEn("account:turnOffButton")],
      [tEn("account:addPasskeyButton"), tEn("account:continueButton")],
    ] as const) {
      await page.getByRole("button", { name: trigger }).click();
      const dlg = page.getByRole("dialog");
      await expect(dlg).toBeVisible();
      await dlg.getByRole("button", { name: submit }).click();
      await expect(dlg).toBeHidden();
      // Wait for the dialog portal's exit fade to unmount so real-browser focus drop cannot hide.
      await expect(page.locator(".MuiDialog-root")).toHaveCount(0);
      await expect(page.locator("#account-security")).toBeFocused();
      await page.reload();
      await expect(page.getByRole("button", { name: tEn("account:turnOffButton") })).toBeVisible();
    }
    await page.unroute("**/api/v1/auth/step-up/passkey-options");

    // 4. Owner turns off the authenticator app while keeping their passkey.
    await expect(page.getByText(tEn("account:turnOffHintWithPasskeys"))).toBeVisible();
    await page.getByRole("button", { name: tEn("account:turnOffButton") }).click();
    const turnOffDlg = page.getByRole("dialog", { name: tEn("account:turnOffTitle") });
    await expect(turnOffDlg.getByText(tEn("auth:passkeyStepUpIntro"))).toBeVisible();
    await turnOffDlg.getByRole("button", { name: tEn("account:turnOffButton") }).click();
    await expect(turnOffDlg).toBeHidden();
    await expect(page.getByText(tEn("account:turnedOffMessage"))).toBeVisible();
  });

  test.afterAll(async ({ browser }) => {
    if (!PASSKEY_BASE_URL || createdEmails.length === 0) return;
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
      await expect(page.getByRole("row", { name: new RegExp(escape(owner().email)) })).toBeVisible();
      const failures: string[] = [];
      for (const email of [...createdEmails].reverse()) {
        try {
          const row = page.getByRole("row", { name: new RegExp(escape(email)) });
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
          // Dismiss any open dialog before moving on so the next user's row stays clickable.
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
});

test("cold /account load waits while GET /api/v1/auth/passkeys is held 1.5 s, then shows the passkey deadline banner once with no text change", async ({ page }) => {
  await page.addInitScript(() => {
    const texts: string[] = [];
    (window as unknown as { __bannerTexts: string[] }).__bannerTexts = texts;
    const record = () => {
      for (const note of document.querySelectorAll('[role="note"]')) {
        if (!note.querySelector("button")) continue;
        const msg = note.querySelector(".MuiAlert-message")?.textContent?.trim() ?? note.textContent?.trim() ?? "";
        if (msg && texts[texts.length - 1] !== msg) texts.push(msg);
      }
    };
    const obs = new MutationObserver(record);
    obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    window.addEventListener("DOMContentLoaded", record);
  });

  let passkeyReads = 0;
  let releaseHold!: () => void;
  const holdReady = new Promise<void>((resolve) => { releaseHold = resolve; });
  await page.route("**/api/v1/auth/passkeys", async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    passkeyReads += 1;
    releaseHold();
    await new Promise((r) => setTimeout(r, 1_500));
    await route.continue();
  });

  const twoFactorAnswered = page.waitForResponse(
    (r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/api/v1/auth/two-factor" && r.status() === 200,
  );
  await page.goto("/account");
  await submitSignIn(page, owner());
  await expect(page).toHaveURL(/\/account$/);
  await Promise.all([twoFactorAnswered, holdReady]);

  // While GET /api/v1/auth/passkeys is held, the deadline banner stays hidden.
  const deadlineBanner = page.getByRole("note").filter({ has: page.getByRole("button") });
  await expect(deadlineBanner).toHaveCount(0);

  // Once the passkeys list answers, the banner appears once with the passkey sentence and never swaps text.
  await expect(deadlineBanner).toBeVisible();
  await expect(deadlineBanner).toContainText(bannerBefore!);
  await expect(deadlineBanner).toContainText(bannerAfter!);

  const observed = await page.evaluate(() => (window as unknown as { __bannerTexts: string[] }).__bannerTexts);
  expect(passkeyReads).toBe(1);
  expect(observed).toHaveLength(1);
  expect(observed[0]).toContain(bannerBefore!);
  expect(observed[0]).toContain(bannerAfter!);
});
