import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { AuthContext } from "../auth/AuthContext";
import { PASSKEYS_CHECK_TIMEOUT_MS, PasskeysAvailabilityProvider } from "../components/PasskeysAvailability";
import { Login } from "./Login";
import { ProtectedRoute } from "./ProtectedRoute";
import { passkeySuggestionDismissedKey } from "./PasskeySuggestionPage";
import { renderWithProviders } from "../test/renderWithProviders";
import { makeToken, setStoredToken } from "../test/jwt";
import { freshPassword } from "../test/passwords";
import { freshCode } from "../test/codes";
import { stubPublicKeyCredential } from "../test/passkeys";
import i18n from "../i18n";

// #1444 (G10.1) — one-time passkey suggestion after a password sign-in.
// Drives the real AuthProvider, PasskeysAvailabilityProvider, Login,
// ProtectedRoute, SetPasswordPage, PasskeySuggestionPage and usePasskeys over
// a fetch mock so routing, claims, localStorage and registration stay real.

const ACCOUNT_ID = crypto.randomUUID();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const tokenPair = (claims: Record<string, unknown>, extra: object = {}) => json({
  accessToken: makeToken({ account_id: ACCOUNT_ID, role: "Manager", ...claims }),
  accessTokenExpiry: "2099-01-01T00:00:00Z",
  ...extra,
});

interface ServerState {
  userId: string;
  role: string;
  mustChangePassword: boolean;
  twoFactorEnabled: boolean;
  passkeysEnabled: boolean;
  passkeyCount: number;
  requiredBy?: string;
  loginNeedsSecondFactor: boolean;
  secondFactors: ("authenticator" | "passkey")[];
  passkeyLoginClaims?: Record<string, unknown>;
  secondFactorClaims?: Record<string, unknown>;
  restoreSucceeds: boolean;
  statusFails: boolean;
  passkeysListFails: boolean;
  meFails: boolean;
  accountFails: boolean;
  registrationOptionsOff: boolean;
  disablePasskeysAfterRegister: boolean;
  passkeysListCalls: number;
  meCalls: number;
  accountCalls: number;
  twoFactorDelay?: () => Promise<void>;
  passkeysListDelay?: () => Promise<void>;
  lastTwoFactorSignal?: AbortSignal;
}

let server: ServerState;
let destinationMounts: number;
let connectMounts: number;
let createMock: ReturnType<typeof vi.fn>;
let getMock: ReturnType<typeof vi.fn>;

function DestinationProbe() {
  destinationMounts += 1;
  return <div>destination {useLocation().pathname}</div>;
}

function ConnectProbe() {
  connectMounts += 1;
  return <div>connect {useLocation().search}</div>;
}

function appTree() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<DestinationProbe />} />
        <Route path="/reports" element={<DestinationProbe />} />
        <Route path="/connect" element={<ConnectProbe />} />
      </Route>
    </Routes>
  );
}

function handleFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const path = url.replace(/^https?:\/\/[^/]+/, "").replace(/^\/api\/v1/, "");
  const method = (init.method ?? "GET").toUpperCase();
  const key = `${method} ${path}`;

  if (key === "POST /auth/refresh") {
    if (!server.restoreSucceeds) return Promise.resolve(json({ title: "Unauthorized" }, 401));
    return Promise.resolve(tokenPair({
      sub: server.userId,
      role: server.role,
      ...(server.twoFactorEnabled ? { two_factor: "true" } : {}),
      ...(server.passkeyCount > 0 ? { passkey: "true" } : {}),
    }));
  }
  if (key === "POST /auth/login") {
    if (server.loginNeedsSecondFactor) {
      return Promise.resolve(json({
        title: "Auth.SecondFactorRequired",
        challenge: "ch-1",
        challengeExpiresAt: "2099-01-01T00:00:00Z",
        secondFactors: server.secondFactors,
      }, 401));
    }
    return Promise.resolve(tokenPair({
      sub: server.userId,
      role: server.role,
      ...(server.mustChangePassword ? { must_change_password: "true" } : {}),
      ...(server.twoFactorEnabled ? { two_factor: "true" } : {}),
      ...(server.passkeyCount > 0 ? { passkey: "true" } : {}),
    }));
  }
  if (key === "POST /auth/login/second-factor/passkey-options") {
    return Promise.resolve(json({ ceremony: "c-second", options: { challenge: "ch-2" } }));
  }
  if (key === "POST /auth/login/second-factor") {
    return Promise.resolve(tokenPair(
      server.secondFactorClaims ?? {
        sub: server.userId,
        role: server.role,
        two_factor: "true",
        ...(server.passkeyCount > 0 ? { passkey: "true" } : {}),
      },
    ));
  }
  if (key === "POST /auth/login/passkey/options") {
    if (!server.passkeysEnabled) return Promise.resolve(json({ title: "Passkeys.Off" }, 404));
    return Promise.resolve(json({ ceremony: "c-signin", options: { challenge: "ch" } }));
  }
  if (key === "POST /auth/login/passkey") {
    return Promise.resolve(tokenPair({
      sub: server.userId,
      role: server.role,
      ...server.passkeyLoginClaims,
    }, { farmCode: "default-farm" }));
  }
  if (key === "POST /auth/change-password") {
    server.mustChangePassword = false;
    return Promise.resolve(tokenPair({ sub: server.userId, role: server.role }));
  }
  if (key === "GET /auth/two-factor") {
    server.lastTwoFactorSignal = init.signal ?? undefined;
    const respond = () => {
      if (server.statusFails) return json({ title: "ServerError" }, 500);
      return json({
        enabled: server.twoFactorEnabled,
        recoveryCodesLeft: server.twoFactorEnabled ? 8 : 0,
        passkeys: server.passkeyCount,
        ...(server.requiredBy ? { requiredBy: server.requiredBy } : {}),
      });
    };
    if (server.twoFactorDelay) {
      return server.twoFactorDelay().then(respond);
    }
    return Promise.resolve(respond());
  }
  if (key === "GET /auth/passkeys") {
    server.passkeysListCalls += 1;
    const respond = () => {
      if (server.passkeysListFails) return json({ title: "ServerError" }, 500);
      return json({
        enabled: server.passkeysEnabled,
        passkeys: Array.from({ length: server.passkeyCount }, (_, i) => ({
          id: `pk-${i}`, name: `Key ${i}`, createdAt: "2026-12-01T00:00:00Z", synced: false, address: null,
        })),
      });
    };
    if (server.passkeysListDelay) {
      return server.passkeysListDelay().then(respond);
    }
    return Promise.resolve(respond());
  }
  if (key === "GET /me") {
    server.meCalls += 1;
    if (server.meFails) return Promise.resolve(json({ title: "ServerError" }, 500));
    return Promise.resolve(json({
      id: server.userId,
      email: "worker@farm.test",
      name: "Worker",
      role: server.role,
      language: null,
      preferredStepperUnit: null,
    }));
  }
  if (key === "GET /account") {
    server.accountCalls += 1;
    if (server.accountFails) return Promise.resolve(json({ title: "ServerError" }, 500));
    return Promise.resolve(json({ id: ACCOUNT_ID, name: "Meadowlark Farm" }));
  }
  if (key === "POST /auth/step-up") {
    return Promise.resolve(json({ token: crypto.randomUUID(), expiresAt: "2099-01-01T00:00:00Z" }));
  }
  if (key === "POST /auth/passkeys/options") {
    if (server.registrationOptionsOff) {
      return Promise.resolve(json({ title: "Passkeys.Off", detail: "Passkeys are off." }, 404));
    }
    return Promise.resolve(json({ ceremony: crypto.randomUUID(), options: { challenge: crypto.randomUUID() } }));
  }
  if (key === "POST /auth/passkeys") {
    server.passkeyCount += 1;
    if (server.disablePasskeysAfterRegister) server.passkeysEnabled = false;
    return Promise.resolve(tokenPair(
      { sub: server.userId, role: server.role, passkey: "true", credential_epoch: "2" },
      { passkey: { id: "pk-new", name: "Passkey", createdAt: "2026-12-03T00:00:00Z", synced: false, address: null } },
    ));
  }
  if (key === "POST /auth/logout") {
    return Promise.resolve(new Response(null, { status: 204 }));
  }
  return Promise.resolve(json({}));
}

async function signInWithPassword(password = freshPassword()) {
  await screen.findByRole("button", { name: i18n.t("auth:signIn") });
  fireEvent.change(screen.getByLabelText(new RegExp(`^${i18n.t("auth:farmCode")}`)), { target: { value: "default-farm" } });
  fireEvent.change(screen.getByLabelText(new RegExp(`^${i18n.t("auth:email")}`)), { target: { value: "worker@farm.test" } });
  fireEvent.change(screen.getByLabelText(new RegExp(`^${i18n.t("auth:password")}`)), { target: { value: password } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:signIn") }));
  });
  return password;
}

beforeEach(() => {
  localStorage.clear();
  destinationMounts = 0;
  connectMounts = 0;
  server = {
    userId: "u-manager",
    role: "Manager",
    mustChangePassword: false,
    twoFactorEnabled: false,
    passkeysEnabled: true,
    passkeyCount: 0,
    loginNeedsSecondFactor: false,
    secondFactors: ["authenticator"],
    restoreSucceeds: false,
    statusFails: false,
    passkeysListFails: false,
    meFails: false,
    accountFails: false,
    registrationOptionsOff: false,
    disablePasskeysAfterRegister: false,
    passkeysListCalls: 0,
    meCalls: 0,
    accountCalls: 0,
  };
  createMock = vi.fn(async () => ({
    toJSON: () => ({ id: crypto.randomUUID(), rawId: crypto.randomUUID(), type: "public-key" }),
  }));
  getMock = vi.fn(async () => ({
    toJSON: () => ({ id: crypto.randomUUID(), rawId: crypto.randomUUID(), type: "public-key" }),
  }));
  stubPublicKeyCredential(true, (o) => o);
  Object.defineProperty(navigator, "credentials", {
    configurable: true,
    value: { create: createMock, get: getMock },
  });
  vi.stubGlobal("fetch", vi.fn(handleFetch));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("PasskeySuggestionPage (#1444 G10.1)", () => {
  it("shows once after password sign-in without mounting the destination, goes straight to the deep link on Not now, and never shows again in this browser", async () => {
    const view = renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
    expect(screen.getByText(i18n.t("auth:passkeySuggestionFallback"))).toBeInTheDocument();
    expect(destinationMounts).toBe(0);
    expect(localStorage.getItem(passkeySuggestionDismissedKey("u-manager"))).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySuggestionNotNow") }));
    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();

    // Second password sign-in in the same browser skips straight to /reports.
    view.unmount();
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();
  });

  it("records dismissal on show so leaving the screen without clicking Not now still ends the suggestion", async () => {
    const view = renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
    expect(localStorage.getItem(passkeySuggestionDismissedKey("u-manager"))).toBe("1");
    view.unmount();

    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();
  });

  it("reuses PasskeyStepUpDialog + embedded PasskeyFlow, keeps the offer on step-up cancel, handles browser cancel with Try again + Cancel, and completes registration into the destination", async () => {
    const password = freshPassword();
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword(password);

    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();

    // Closing the step-up dialog returns to the offer card.
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySuggestionCreate") }));
    await screen.findByRole("dialog", { name: i18n.t("account:addPasskeyTitle") });
    fireEvent.click(screen.getByRole("button", { name: i18n.t("common:cancel") }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();

    // Re-open step-up and submit password to enter embedded PasskeyFlow.
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySuggestionCreate") }));
    await screen.findByRole("dialog", { name: i18n.t("account:addPasskeyTitle") });
    fireEvent.change(screen.getByLabelText(new RegExp(`^${i18n.t("users:stepUpFieldLabel")}`)), { target: { value: password } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("account:continueButton") }));
    });
    expect(await screen.findByRole("heading", { name: i18n.t("account:createPasskeyHeading") })).toBeInTheDocument();

    // Cancelled browser prompt stays on PasskeyFlow with warning + Try again.
    createMock.mockRejectedValueOnce(new DOMException("Cancelled", "NotAllowedError"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("account:createPasskeyButton") }));
    });
    expect(await screen.findByText(i18n.t("account:passkeyCancelled"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: i18n.t("account:tryAgainButton") })).toBeInTheDocument();
    expect(destinationMounts).toBe(0);

    // Retry succeeds -> shows Passkey created -> Done goes straight to /reports.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("account:tryAgainButton") }));
    });
    expect(await screen.findByRole("heading", { name: i18n.t("account:passkeyCreatedHeading") })).toBeInTheDocument();
    expect(destinationMounts).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: i18n.t("account:doneButton") }));
    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
  });

  it("goes straight to destination when Cancel is clicked on PasskeyFlow after a browser cancel, and never shows again", async () => {
    const password = freshPassword();
    const view = renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword(password);

    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySuggestionCreate") }));
    await screen.findByRole("dialog", { name: i18n.t("account:addPasskeyTitle") });
    fireEvent.change(screen.getByLabelText(new RegExp(`^${i18n.t("users:stepUpFieldLabel")}`)), { target: { value: password } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("account:continueButton") }));
    });
    await screen.findByRole("heading", { name: i18n.t("account:createPasskeyHeading") });

    createMock.mockRejectedValueOnce(new DOMException("Cancelled", "NotAllowedError"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("account:createPasskeyButton") }));
    });
    await screen.findByText(i18n.t("account:passkeyCancelled"));

    fireEvent.click(screen.getByRole("button", { name: i18n.t("common:cancel") }));
    expect(await screen.findByText("destination /reports")).toBeInTheDocument();

    view.unmount();
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword(password);
    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();
  });

  it("shows after password + authenticator code sign-in with the authenticator fallback wording", async () => {
    server.twoFactorEnabled = true;
    server.loginNeedsSecondFactor = true;
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    const codeField = await screen.findByLabelText(new RegExp(`^${i18n.t("auth:secondFactorCode")}`));
    fireEvent.change(codeField, { target: { value: freshCode() } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:secondFactorSubmit") }));
    });

    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
    expect(screen.getByText(i18n.t("auth:passkeySuggestionFallbackWithApp"))).toBeInTheDocument();
  });

  it("never shows after a passkey sign-in even if the user has no passkey claim", async () => {
    server.passkeyLoginClaims = {}; // Deliberately omit passkey claim so only the sign-in method gate stops it.
    renderWithProviders(appTree(), { route: "/reports", token: null });

    const passkeyBtn = await screen.findByRole("button", { name: i18n.t("auth:passkeySignIn") });
    await waitFor(() => expect(passkeyBtn).toBeEnabled());
    await act(async () => {
      fireEvent.click(passkeyBtn);
    });

    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();
    expect(localStorage.getItem(passkeySuggestionDismissedKey("u-manager"))).toBeNull();
  });

  it("never shows after a silent session restore", async () => {
    server.restoreSucceeds = true;
    renderWithProviders(appTree(), { route: "/reports", token: null });

    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();
  });

  it("never shows when passkeys are off and does not record dismissal", async () => {
    server.passkeysEnabled = false;
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();
    expect(localStorage.getItem(passkeySuggestionDismissedKey("u-manager"))).toBeNull();
  });

  it("never shows when the user already has a passkey", async () => {
    server.passkeyCount = 1;
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();
    expect(server.passkeysListCalls).toBe(0);
  });

  it("never shows when the browser does not support creating passkeys", async () => {
    stubPublicKeyCredential(false);
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();
    expect(server.passkeysListCalls).toBe(0);
  });

  it("skips an unenrolled Owner seeing the Owner-requirement notice without calling GET /auth/passkeys or dismissing", async () => {
    server.role = "Admin";
    server.requiredBy = "2099-01-01T00:00:00Z";
    server.twoFactorEnabled = false;
    server.passkeyCount = 0;

    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();
    expect(server.passkeysListCalls).toBe(0);
    expect(localStorage.getItem(passkeySuggestionDismissedKey("u-manager"))).toBeNull();
  });

  it("still shows for an Owner who already has the authenticator app (not seeing the Owner notice)", async () => {
    server.role = "Admin";
    server.requiredBy = "2099-01-01T00:00:00Z";
    server.twoFactorEnabled = true;
    server.loginNeedsSecondFactor = true;

    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();
    fireEvent.change(await screen.findByLabelText(new RegExp(`^${i18n.t("auth:secondFactorCode")}`)), { target: { value: freshCode() } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:secondFactorSubmit") }));
    });

    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
  });

  it("runs after a forced password change (#283) and preserves the original destination", async () => {
    server.mustChangePassword = true;
    const temp = freshPassword();
    const next = freshPassword();
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword(temp);

    expect(await screen.findByRole("heading", { name: i18n.t("auth:setPasswordHeading") })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Temporary password/), { target: { value: temp } });
    fireEvent.change(screen.getByLabelText(/New password/), { target: { value: next } });
    fireEvent.change(screen.getByLabelText(/Confirm new password/), { target: { value: next } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:setPasswordButton") }));
    });

    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
    expect(destinationMounts).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySuggestionNotNow") }));
    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
  });

  it("preserves the /connect return target and query string without mounting ConnectPage first, focuses the heading, and restores document.title on exit", async () => {
    document.title = "Cluckwork";
    renderWithProviders(appTree(), { route: "/connect?client_id=app-1&scope=farm%3Aread", token: null });
    await signInWithPassword();

    const heading = await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") });
    expect(heading).toHaveFocus();
    expect(document.title).toBe(`${i18n.t("auth:passkeySuggestionTitle")}${i18n.t("nav:titleSuffix")}`);
    expect(connectMounts).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySuggestionNotNow") }));
    expect(await screen.findByText("connect ?client_id=app-1&scope=farm%3Aread")).toBeInTheDocument();
    expect(document.title).toBe("Cluckwork");
  });

  it("handles restricted localStorage safely without crashing and scopes dismissal per userId", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("Denied", "SecurityError"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Denied", "SecurityError"); });

    const view = renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();
    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySuggestionNotNow") }));
    expect(await screen.findByText("destination /reports")).toBeInTheDocument();

    // Restore storage and confirm dismissal is per user ID.
    view.unmount();
    vi.restoreAllMocks();
    localStorage.setItem(passkeySuggestionDismissedKey("u-other"), "1");
    server.userId = "u-second";
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();
    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
  });

  it("fails open to the destination without dismissing when /auth/two-factor fails", async () => {
    server.statusFails = true;
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();
    expect(localStorage.getItem(passkeySuggestionDismissedKey("u-manager"))).toBeNull();
  });

  it("shows for an Owner when the Owner requirement is off (no requiredBy)", async () => {
    server.role = "Admin";
    server.requiredBy = undefined;
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
  });

  it("exits cleanly to the destination when POST /auth/passkeys/options returns 404 Passkeys.Off mid-flow", async () => {
    const password = freshPassword();
    server.registrationOptionsOff = true;
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword(password);

    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySuggestionCreate") }));
    await screen.findByRole("dialog", { name: i18n.t("account:addPasskeyTitle") });
    fireEvent.change(screen.getByLabelText(new RegExp(`^${i18n.t("users:stepUpFieldLabel")}`)), { target: { value: password } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("account:continueButton") }));
    });
    await screen.findByRole("heading", { name: i18n.t("account:createPasskeyHeading") });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("account:createPasskeyButton") }));
    });
    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();
  });

  it("keeps Passkey created visible until Done even if passkeys turn off on post-registration list reload", async () => {
    const password = freshPassword();
    server.disablePasskeysAfterRegister = true;
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword(password);

    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySuggestionCreate") }));
    await screen.findByRole("dialog", { name: i18n.t("account:addPasskeyTitle") });
    fireEvent.change(screen.getByLabelText(new RegExp(`^${i18n.t("users:stepUpFieldLabel")}`)), { target: { value: password } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("account:continueButton") }));
    });
    await screen.findByRole("heading", { name: i18n.t("account:createPasskeyHeading") });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("account:createPasskeyButton") }));
    });
    expect(await screen.findByRole("heading", { name: i18n.t("account:passkeyCreatedHeading") })).toBeInTheDocument();
    await waitFor(() => expect(server.passkeysListCalls).toBeGreaterThanOrEqual(2));
    expect(screen.getByRole("heading", { name: i18n.t("account:passkeyCreatedHeading") })).toBeInTheDocument();
    expect(destinationMounts).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: i18n.t("account:doneButton") }));
    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
  });

  it("fails open to the destination without dismissing when GET /auth/passkeys returns 500", async () => {
    server.passkeysListFails = true;
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();
    expect(localStorage.getItem(passkeySuggestionDismissedKey("u-manager"))).toBeNull();
  });

  it("never shows after password + passkey second-step sign-in even without a passkey claim", async () => {
    server.loginNeedsSecondFactor = true;
    server.secondFactors = ["passkey"];
    server.secondFactorClaims = { sub: server.userId, role: server.role };
    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    const usePasskeyBtn = await screen.findByRole("button", { name: i18n.t("auth:passkeySecondSubmit") });
    await act(async () => {
      fireEvent.click(usePasskeyBtn);
    });

    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).not.toBeInTheDocument();
    expect(localStorage.getItem(passkeySuggestionDismissedKey("u-manager"))).toBeNull();
  });

  it("shows a loading indicator inside AuthShell while eligibility checks run, and skips /me and /account on Not now", async () => {
    let releaseTwoFactor!: () => void;
    let releasePasskeys!: () => void;
    server.twoFactorDelay = () => new Promise<void>((r) => { releaseTwoFactor = r; });
    server.passkeysListDelay = () => new Promise<void>((r) => { releasePasskeys = r; });

    renderWithProviders(appTree(), { route: "/reports", token: null });
    await signInWithPassword();

    // Waiting on GET /auth/two-factor: spinner inside AuthShell, zero passkey/me/account reads.
    const status1 = await screen.findByRole("status");
    expect(status1).toHaveTextContent(i18n.t("common:loading"));
    expect(screen.getByRole("heading", { name: i18n.t("auth:title") })).toBeInTheDocument();
    expect(server.passkeysListCalls).toBe(0);
    expect(server.meCalls).toBe(0);
    expect(server.accountCalls).toBe(0);

    // Release /auth/two-factor -> waiting on GET /auth/passkeys: spinner stays visible.
    await act(async () => { releaseTwoFactor(); });
    await waitFor(() => expect(server.passkeysListCalls).toBe(1));
    expect(screen.getByRole("status")).toHaveTextContent(i18n.t("common:loading"));
    expect(screen.getByRole("heading", { name: i18n.t("auth:title") })).toBeInTheDocument();

    // Release /auth/passkeys -> offer appears, still zero /me or /account calls.
    await act(async () => { releasePasskeys(); });
    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(server.meCalls).toBe(0);
    expect(server.accountCalls).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySuggestionNotNow") }));
    expect(await screen.findByText("destination /reports")).toBeInTheDocument();
    expect(server.meCalls).toBe(0);
    expect(server.accountCalls).toBe(0);
  });

  it("renders nothing (no loading spinner flash) when synchronously blocked by prior dismissal", async () => {
    localStorage.setItem(passkeySuggestionDismissedKey("u-manager"), "1");
    const clear = vi.fn();
    render(
      <MemoryRouter initialEntries={["/reports"]}>
        <AuthContext.Provider value={{
          isAuthenticated: true, isLoading: false, isAdmin: true, role: "Manager",
          userId: "u-manager", twoFactor: false, hasPasskey: false, credentialKey: "u-manager:1",
          mustChangePassword: false, mustEnrolTwoFactor: false, passkeySuggestionPending: true,
          unauthenticatedReason: null, login: vi.fn(), completeSecondFactor: vi.fn(),
          passkeyLogin: vi.fn(), logout: vi.fn(), setMustEnrolTwoFactor: vi.fn(),
          clearPasskeySuggestion: clear,
        }}>
          <PasskeysAvailabilityProvider>
            {appTree()}
          </PasskeysAvailabilityProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: i18n.t("auth:title") })).not.toBeInTheDocument();
    await waitFor(() => expect(clear).toHaveBeenCalledTimes(1));
  });

  it("aborts a stalled /auth/two-factor check after 3s and fails open without dismissing", async () => {
    vi.useFakeTimers();
    try {
      setStoredToken({ account_id: ACCOUNT_ID, role: "Manager", sub: "u-manager" });
      server.twoFactorDelay = () => new Promise<void>(() => {});
      const clear = vi.fn();
      render(
        <MemoryRouter initialEntries={["/reports"]}>
          <AuthContext.Provider value={{
            isAuthenticated: true, isLoading: false, isAdmin: true, role: "Manager",
            userId: "u-manager", twoFactor: false, hasPasskey: false, credentialKey: "u-manager:1",
            mustChangePassword: false, mustEnrolTwoFactor: false, passkeySuggestionPending: true,
            unauthenticatedReason: null, login: vi.fn(), completeSecondFactor: vi.fn(),
            passkeyLogin: vi.fn(), logout: vi.fn(), setMustEnrolTwoFactor: vi.fn(),
            clearPasskeySuggestion: clear,
          }}>
            <PasskeysAvailabilityProvider>
              {appTree()}
            </PasskeysAvailabilityProvider>
          </AuthContext.Provider>
        </MemoryRouter>,
      );

      expect(screen.getByRole("status")).toHaveTextContent(i18n.t("common:loading"));
      expect(clear).not.toHaveBeenCalled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(PASSKEYS_CHECK_TIMEOUT_MS);
      });

      expect(server.lastTwoFactorSignal?.aborted).toBe(true);
      expect(clear).toHaveBeenCalledTimes(1);
      expect(server.passkeysListCalls).toBe(0);
      expect(localStorage.getItem(passkeySuggestionDismissedKey("u-manager"))).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("loads /me and /account only on the embedded Create passkey step and shows the device-name caption", async () => {
    const password = freshPassword();
    renderWithProviders(appTree(), { route: "/reports", token: null, me: null });
    await signInWithPassword(password);

    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
    expect(server.meCalls).toBe(0);
    expect(server.accountCalls).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySuggestionCreate") }));
    await screen.findByRole("dialog", { name: i18n.t("account:addPasskeyTitle") });
    expect(server.meCalls).toBe(0);
    expect(server.accountCalls).toBe(0);

    fireEvent.change(screen.getByLabelText(new RegExp(`^${i18n.t("users:stepUpFieldLabel")}`)), { target: { value: password } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("account:continueButton") }));
    });
    await screen.findByRole("heading", { name: i18n.t("account:createPasskeyHeading") });

    expect(await screen.findByText(
      i18n.t("account:passkeyDeviceName", { email: "worker@farm.test", farm: "Meadowlark Farm" }),
    )).toBeInTheDocument();
    expect(server.meCalls).toBe(1);
    expect(server.accountCalls).toBe(1);
  });

  it("omits the device-name caption cleanly when /me or /account fails on the embedded create step", async () => {
    const password = freshPassword();
    server.meFails = true;
    renderWithProviders(appTree(), { route: "/reports", token: null, me: null });
    await signInWithPassword(password);

    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth:passkeySuggestionCreate") }));
    await screen.findByRole("dialog", { name: i18n.t("account:addPasskeyTitle") });
    fireEvent.change(screen.getByLabelText(new RegExp(`^${i18n.t("users:stepUpFieldLabel")}`)), { target: { value: password } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("account:continueButton") }));
    });
    await screen.findByRole("heading", { name: i18n.t("account:createPasskeyHeading") });
    await waitFor(() => expect(server.meCalls).toBe(1));
    await waitFor(() => expect(server.accountCalls).toBe(1));

    expect(screen.queryByText(/Saved on your device as/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: i18n.t("account:createPasskeyButton") })).toBeEnabled();
  });

  it("remounts PasskeySuggestionPage and evaluates/dismisses under the new userId when userId swaps in place", async () => {
    localStorage.setItem(passkeySuggestionDismissedKey("u-first"), "1");
    setStoredToken({ account_id: ACCOUNT_ID, role: "Manager", sub: "u-first" });
    const clear = vi.fn();
    const tree = (userId: string) => (
      <MemoryRouter initialEntries={["/reports"]}>
        <AuthContext.Provider value={{
          isAuthenticated: true, isLoading: false, isAdmin: true, role: "Manager",
          userId, twoFactor: false, hasPasskey: false, credentialKey: `${userId}:1`,
          mustChangePassword: false, mustEnrolTwoFactor: false, passkeySuggestionPending: true,
          unauthenticatedReason: null, login: vi.fn(), completeSecondFactor: vi.fn(),
          passkeyLogin: vi.fn(), logout: vi.fn(), setMustEnrolTwoFactor: vi.fn(),
          clearPasskeySuggestion: clear,
        }}>
          <PasskeysAvailabilityProvider>
            {appTree()}
          </PasskeysAvailabilityProvider>
        </AuthContext.Provider>
      </MemoryRouter>
    );

    const { rerender } = render(tree("u-first"));
    await waitFor(() => expect(clear).toHaveBeenCalledTimes(1));

    // Swap userId in place while passkeySuggestionPending stays true:
    // ProtectedRoute's key={userId ?? ""} must remount so u-second is evaluated and dismissed under u-second.
    server.userId = "u-second";
    setStoredToken({ account_id: ACCOUNT_ID, role: "Manager", sub: "u-second" });
    rerender(tree("u-second"));

    expect(await screen.findByRole("heading", { name: i18n.t("auth:passkeySuggestionTitle") })).toBeInTheDocument();
    expect(localStorage.getItem(passkeySuggestionDismissedKey("u-second"))).toBe("1");
  });
});
