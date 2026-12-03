import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { AccountPage } from "../AccountPage";
import { renderWithProviders } from "../../test/renderWithProviders";
import { farmState } from "../../test/fixtures";
import { freshCode } from "../../test/codes";
import { AuthContext } from "../../auth/AuthContext";
import { FarmContext } from "../../farm/FarmContext";
import { MeContext } from "../../session/SessionContext";
import { RecoveryCodesProvider, SECURITY_SUMMARY_ID } from "./recoveryCodes";
import { PasskeysAvailabilityProvider } from "../../components/PasskeysAvailability";
import { confirmTwoFactor, getTwoFactorStatus, listMyConnectedApps, listPasskeys, regenerateRecoveryCodes, startTwoFactor, turnOffTwoFactor } from "../../api/cluckwork";
import type { TwoFactorStatus } from "../../api/cluckwork";
import { ApiError, stepUp } from "../../api/client";
import { parseError } from "../../api/errors";
import i18n from "../../i18n";
import { freshPassword } from "../../test/passwords";
import { passkeyAnswer, stubPublicKeyCredential } from "../../test/passkeys";
import { assertStepUpPasskey } from "../../auth/passkey";
import { responsiveStyle } from "../../test/renderedStyle";

// #1277 — the Account page's Security section. The network is mocked at the
// API seam; ApiError stays real, because the section branches on it.
vi.mock("../../api/cluckwork", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../api/cluckwork")>(),
  getTwoFactorStatus: vi.fn(),
  startTwoFactor: vi.fn(),
  regenerateRecoveryCodes: vi.fn(),
  listMyConnectedApps: vi.fn(),
  listPasskeys: vi.fn(),
  confirmTwoFactor: vi.fn(),
  turnOffTwoFactor: vi.fn(),
}));
vi.mock("../../api/client", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../api/client")>(),
  stepUp: vi.fn(),
  changePassword: vi.fn(),
  logout: vi.fn(),
  setOnTokensChanged: vi.fn(),
  setOnUnauthenticated: vi.fn(),
}));
vi.mock("../../auth/passkey", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../auth/passkey")>(),
  assertStepUpPasskey: vi.fn(),
}));

const mockStatus = vi.mocked(getTwoFactorStatus);
const mockStart = vi.mocked(startTwoFactor);
const mockRegenerate = vi.mocked(regenerateRecoveryCodes);
const mockStepUp = vi.mocked(stepUp);
const mockConfirm = vi.mocked(confirmTwoFactor);
const mockTurnOff = vi.mocked(turnOffTwoFactor);

const EMAIL = "test@farm.local";
const OFF: TwoFactorStatus = { enabled: false, recoveryCodesLeft: 0, passkeys: 0 };
const ON: TwoFactorStatus = { enabled: true, recoveryCodesLeft: 10, passkeys: 0 };
const UNENROLLED = { sub: "u1", role: "Worker" };
const ENROLLED = { ...UNENROLLED, two_factor: "true" };
// Every key, URI, grant and code is made at run time; none is a literal.
const freshKey = () => crypto.randomUUID().replace(/-/g, "").toUpperCase().slice(0, 32);
const enrolmentFor = (key = freshKey()) => ({ key, otpauthUri: `otpauth://totp/Cluckwork:${EMAIL}?secret=${key}&issuer=Cluckwork` });
const freshCodes = () => Array.from({ length: 10 }, () => crypto.randomUUID().slice(0, 19));
const grant = () => ({ token: crypto.randomUUID(), expiresAt: "2099-01-01T00:00:00Z" });

const t = (key: string, options: Record<string, unknown> = {}): string => i18n.t(`account:${key}` as "account:heading", options);
const dialog = () => screen.getByRole("dialog");
const press = async (name: string | RegExp, within_: HTMLElement = document.body) => {
  await act(async () => { fireEvent.click(within(within_).getByRole("button", { name })); });
};
const passwordField = () => within(dialog()).getByLabelText(/Your current password/);
const codeField = () => within(dialog()).queryByLabelText(/Authenticator or recovery code/);
const prove = (enrolled: boolean) => {
  const proof = { password: freshPassword(), ...(enrolled && { code: freshCode() }) };
  fireEvent.change(passwordField(), { target: { value: proof.password } });
  if (proof.code) fireEvent.change(codeField()!, { target: { value: proof.code } });
  return proof;
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listMyConnectedApps).mockResolvedValue([]);
  vi.mocked(listPasskeys).mockResolvedValue({ enabled: true, passkeys: [] });
  mockStepUp.mockImplementation(async () => grant());
});

async function renderAccount(status: TwoFactorStatus, token: Record<string, unknown> = status.enabled ? ENROLLED : UNENROLLED) {
  mockStatus.mockResolvedValue(status);
  const view = renderWithProviders(<AccountPage />, { token });
  await screen.findByRole("heading", { name: t("twoFactorHeading") });
  return view;
}

async function enrol(enrolment = enrolmentFor()) {
  mockStart.mockResolvedValueOnce(enrolment);
  await press(t("setUpButton"));
  prove(false);
  await press(t("continueButton"), dialog());
  await screen.findByRole("heading", { name: t("enrolHeading") });
  return enrolment;
}

const typeCode = (code = freshCode()) => {
  fireEvent.change(screen.getByLabelText(new RegExp(t("codeLabel"))), { target: { value: code } });
  return code;
};

describe("the status drives the Security section", () => {
  it("offers Set up, and nothing else, while two-factor is off", async () => {
    await renderAccount(OFF);

    expect(screen.getByText(t("twoFactorOff"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("setUpButton") })).toBeInTheDocument();
    for (const name of [t("regenerateButton"), t("replaceButton"), t("turnOffButton")])
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });

  it("shows the codes left with Regenerate, Replace and Turn off once it is on", async () => {
    await renderAccount(ON);

    expect(screen.getByText(t("twoFactorOn"))).toBeInTheDocument();
    expect(screen.getByText(t("recoveryCodesLeft", { count: 10 }))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("setUpButton") })).not.toBeInTheDocument();
    for (const name of [t("regenerateButton"), t("replaceButton"), t("turnOffButton")])
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
  });

  it.each([[3, false], [2, true], [1, true], [0, true]])("with %i codes left, warns: %s", async (left, warns) => {
    await renderAccount({ enabled: true, recoveryCodesLeft: left, passkeys: 0 });

    expect(screen.queryByText(t("recoveryCodesLow", { count: left })) !== null).toBe(warns);
    expect(screen.getByRole("button", { name: t("regenerateButton") })).toBeInTheDocument();
  });

  it("says when the status could not load, and loads it again on Try again", async () => {
    mockStatus.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(ON);
    renderWithProviders(<AccountPage />, { token: ENROLLED });

    await screen.findByText(t("statusLoadFailed"));
    await press(t("statusRetry"));

    expect(await screen.findByText(t("twoFactorOn"))).toBeInTheDocument();
  });
});

describe("enrolment", () => {
  it("steps up with the password, shows the QR code, the key and the phone link, and warns before confirm", async () => {
    await renderAccount(OFF);
    const grantToken = crypto.randomUUID();
    mockStepUp.mockResolvedValueOnce({ token: grantToken, expiresAt: "2099-01-01T00:00:00Z" });
    mockStart.mockResolvedValueOnce(enrolmentFor());

    await press(t("setUpButton"));
    expect(within(dialog()).getByRole("heading", { name: i18n.t("users:confirmItsYouHeading") })).toBeInTheDocument();
    expect(within(dialog()).getByText(t("proofHintPassword"))).toBeInTheDocument();
    expect(within(dialog()).getByText(i18n.t("users:signedInAsCaption", { email: EMAIL }))).toBeInTheDocument();
    expect(codeField()).toBeNull();
    const proof = prove(false);
    await press(t("continueButton"), dialog());

    expect(mockStepUp).toHaveBeenCalledWith(proof);
    expect(mockStart).toHaveBeenCalledWith(grantToken);
    const { key: shownKey, otpauthUri: shownUri } = await mockStart.mock.results[0]!.value;
    const qr = screen.getByRole("img", { name: t("qrLabel") });
    expect(qr.querySelector("path")!.getAttribute("d")).toMatch(/^M\d+ \d+h1v1h-1z/);
    expect(screen.getByText(shownKey.match(/.{4}/g)!.join(" "))).toBeInTheDocument();
    // Phone-only link: jsdom 31 applies media at a fixed 1024px, so pin the
    // phone rule, then apply it inline to find the link as a phone reader would.
    const openInApp = screen.getByText(t("openInAppLink")).closest("a")!;
    expect(responsiveStyle(openInApp, "(min-width:0px)", "display")).toBe("inline");
    expect(responsiveStyle(openInApp, "(min-width:900px)", "display")).toBe("none");
    expect(openInApp.style.display).toBe("");
    openInApp.style.display = "inline";
    expect(screen.getByRole("link", { name: t("openInAppLink") })).toHaveAttribute("href", shownUri);
    expect(screen.getByText(t("signOutWarning"))).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("confirms the typed code, then shows the recovery codes once and never asks for them again", async () => {
    await renderAccount(OFF);
    await enrol();
    const codes = freshCodes();
    mockConfirm.mockResolvedValueOnce({ recoveryCodes: codes });
    mockStatus.mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 0 });

    const code = typeCode();
    await press(t("confirmButton"));

    expect(mockConfirm).toHaveBeenCalledWith(code);
    const list = await screen.findByRole("list", { name: t("codesListLabel") });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(codes);
    expect(screen.queryByText(t("codesReplaced"))).not.toBeInTheDocument();

    const done = screen.getByRole("button", { name: t("doneButton") });
    expect(done).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: t("savedCheckbox") }));
    await press(t("doneButton"));

    expect(await screen.findByText(t("twoFactorOn"))).toBeInTheDocument();
    for (const c of codes) expect(screen.queryByText(c)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: t("securityHeading") })).toHaveFocus());
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    expect(mockRegenerate).not.toHaveBeenCalled();
  });

  // Maintainer, 2026-11-05: "Codes in a locked dialog". A modal dialog blocks
  // the sidebar, the bottom nav and Help, and nothing dismisses it before the
  // codes are saved.
  it("shows the codes in a dialog nothing dismisses until they are saved", async () => {
    await renderAccount(OFF);
    await enrol();
    mockConfirm.mockResolvedValueOnce({ recoveryCodes: freshCodes() });
    typeCode();
    await press(t("confirmButton"));

    const codes = await screen.findByRole("dialog", { name: t("codesHeading") });
    expect(within(codes).getByRole("button", { name: i18n.t("common:close") })).toBeDisabled();
    // Why it does not close, without reading out the codes.
    expect(codes).toHaveAccessibleDescription(t("codesLockedHint"));
    fireEvent.keyDown(codes, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: t("codesHeading") })).toBeInTheDocument();

    fireEvent.click(within(codes).getByRole("checkbox", { name: t("savedCheckbox") }));
    expect(within(codes).getByRole("button", { name: i18n.t("common:close") })).toBeEnabled();
    fireEvent.keyDown(codes, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("list", { name: t("codesListLabel") })).not.toBeInTheDocument();
  });

  it.each([
    ["with attemptsLeft", { attemptsLeft: 3 }, () => t("codeIncorrectAttempts", { count: 3 })],
    ["malformed, with no attemptsLeft", {}, () => t("codeIncorrect")],
  ])("reports a wrong code %s, clears the field and stays on the QR code", async (_, extensions, text) => {
    await renderAccount(OFF);
    await enrol();
    mockConfirm.mockRejectedValueOnce(new ApiError(400, "Auth.EnrolmentCodeIncorrect", "Wrong.", { extensions }));

    typeCode();
    await press(t("confirmButton"));

    expect(await screen.findByRole("alert")).toHaveTextContent(text());
    expect(screen.getByLabelText(new RegExp(t("codeLabel")))).toHaveValue("");
    expect(screen.getByRole("img", { name: t("qrLabel") })).toBeInTheDocument();
  });

  it.each([
    ["an expired enrolment", new ApiError(409, "Auth.EnrolmentExpired", "Expired."), () => t("setUpExpired")],
    ["the fifth wrong code", new ApiError(400, "Auth.EnrolmentCodeIncorrect", "Wrong.", { extensions: { attemptsLeft: 0 } }), () => t("setUpTooManyAttempts")],
    // The pending enrolment is bound to the old epoch, so Try again could never work.
    ["a stale session", new ApiError(401, "Auth.CredentialsSuperseded", "Your credentials changed."), () => t("setUpSessionChanged")],
  ])("after %s, drops the QR code and starts again from a fresh step-up", async (_, err, text) => {
    await renderAccount(OFF);
    const { key } = await enrol();
    mockConfirm.mockRejectedValueOnce(err);

    typeCode();
    await press(t("confirmButton"));

    expect(await screen.findByText(text())).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: t("qrLabel") })).not.toBeInTheDocument();
    expect(screen.queryByText(key.match(/.{4}/g)!.join(" "))).not.toBeInTheDocument();

    mockStart.mockResolvedValueOnce(enrolmentFor());
    await press(t("startAgainButton"));
    prove(false);
    await press(t("continueButton"), dialog());
    expect(await screen.findByRole("img", { name: t("qrLabel") })).toBeInTheDocument();
    expect(mockStart).toHaveBeenCalledTimes(2);
  });
});

describe("an enrolled user's step-up actions", () => {
  it("replaces the authenticator app with the password and a code, and confirm returns no codes", async () => {
    await renderAccount(ON);
    mockStart.mockResolvedValueOnce(enrolmentFor());

    await press(t("replaceButton"));
    expect(within(dialog()).getByRole("heading", { name: t("replaceTitle") })).toBeInTheDocument();
    expect(within(dialog()).getByText(t("proofHint"))).toBeInTheDocument();
    const proof = prove(true);
    await press(t("continueButton"), dialog());

    expect(mockStepUp).toHaveBeenCalledWith(proof);
    expect(await screen.findByRole("heading", { name: t("replaceHeading") })).toBeInTheDocument();
    mockConfirm.mockResolvedValueOnce({ recoveryCodes: undefined });
    typeCode();
    await press(t("confirmButton"));

    expect(await screen.findByText(t("replacedMessage"))).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: t("codesListLabel") })).not.toBeInTheDocument();
  });

  it("regenerates the recovery codes and shows the new set as replacing the old", async () => {
    await renderAccount({ enabled: true, recoveryCodesLeft: 1, passkeys: 0 });
    const codes = freshCodes();
    mockRegenerate.mockResolvedValueOnce({ recoveryCodes: codes });

    await press(t("regenerateButton"));
    const proof = prove(true);
    await press(t("regenerateButton"), dialog());

    expect(mockStepUp).toHaveBeenCalledWith(proof);
    expect(await screen.findByText(t("codesReplaced"))).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: t("codesListLabel") })).getAllByRole("listitem")).toHaveLength(10);
  });

  // #1277 contract item 8: the status was stale.
  it("says Regenerate found two-factor off, and loads the status again", async () => {
    await renderAccount(ON);
    mockRegenerate.mockRejectedValueOnce(new ApiError(409, "Auth.TwoFactorNotEnabled", "Not enabled."));
    mockStatus.mockResolvedValue(OFF);

    await press(t("regenerateButton"));
    prove(true);
    await press(t("regenerateButton"), dialog());

    expect(await within(dialog()).findByRole("alert")).toHaveTextContent(t("regenerateNotEnabled"));
    // The section behind the dialog now reads the fresh status.
    expect(await screen.findByText(t("twoFactorOff"))).toBeInTheDocument();
  });

  it("turns two-factor off and reports it", async () => {
    await renderAccount(ON);
    const grantToken = crypto.randomUUID();
    mockStepUp.mockResolvedValueOnce({ token: grantToken, expiresAt: "2099-01-01T00:00:00Z" });
    mockTurnOff.mockResolvedValueOnce(undefined);
    mockStatus.mockResolvedValue(OFF);

    await press(t("turnOffButton"));
    expect(within(dialog()).getByText(t("turnOffBody"))).toBeInTheDocument();
    prove(true);
    await press(t("turnOffButton"), dialog());

    expect(mockTurnOff).toHaveBeenCalledWith(grantToken);
    expect(await screen.findByText(t("turnedOffMessage"))).toBeInTheDocument();
    expect(await screen.findByText(t("twoFactorOff"))).toBeInTheDocument();
  });

  it("reports a stale session's turn-off once, as nothing changed", async () => {
    await renderAccount(ON);
    mockTurnOff.mockRejectedValueOnce(await parseError(new Response(
      JSON.stringify({ title: "Auth.CredentialsSuperseded", detail: "Your credentials changed." }), { status: 401 })));

    await press(t("turnOffButton"));
    prove(true);
    await press(t("turnOffButton"), dialog());

    expect(await within(dialog()).findByRole("alert")).toHaveTextContent(i18n.t("errors:Auth.CredentialsSuperseded"));
    expect(mockTurnOff).toHaveBeenCalledTimes(1);
  });

  // #1466 r2 (Opus P3-3, Gemini P3-4) — the closing step-up keeps its form
  // through the fade, but only an open one acts: a submit from it sends nothing.
  it("sends nothing from a Turn off dialog that is closing", async () => {
    await renderAccount(ON);
    await press(t("turnOffButton"));
    await press(i18n.t("common:cancel"), dialog());

    const closing = screen.getByRole("dialog", { hidden: true });
    fireEvent.change(within(closing).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
    fireEvent.change(within(closing).getByLabelText(/Authenticator or recovery code/), { target: { value: freshCode() } });
    await act(async () => { fireEvent.submit(closing.querySelector("form") ?? closing.closest("form")!); });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(mockStepUp).not.toHaveBeenCalled();
    expect(mockTurnOff).not.toHaveBeenCalled();
  });
});

// The useDialogSession rules (#1280): every path clears the proof, and a grant
// that lands after the dialog or the page is gone sends nothing.
describe("the step-up proof", () => {
  const actions = [
    ["Set up", OFF, () => t("setUpButton"), () => t("continueButton")],
    ["Replace", ON, () => t("replaceButton"), () => t("continueButton")],
    ["Regenerate", ON, () => t("regenerateButton"), () => t("regenerateButton")],
    ["Turn off", ON, () => t("turnOffButton"), () => t("turnOffButton")],
  ] as const;

  it.each(actions)("%s clears it on cancel, so the reopened dialog is empty", async (_, status, open) => {
    await renderAccount(status);
    await press(open());
    prove(status.enabled);

    await press(i18n.t("common:cancel"), dialog());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await press(open());

    expect(passwordField()).toHaveValue("");
    if (status.enabled) expect(codeField()).toHaveValue("");
  });

  it.each(actions)("%s clears it the moment the proof is sent, and after a refusal", async (_, status, open, submit) => {
    await renderAccount(status);
    mockStepUp.mockRejectedValueOnce(new ApiError(400, "Users.CurrentPasswordIncorrect", "Wrong password."));
    await press(open());
    prove(status.enabled);

    await press(submit(), dialog());

    expect(await within(dialog()).findByRole("alert")).toBeInTheDocument();
    expect(passwordField()).toHaveValue("");
    if (status.enabled) expect(codeField()).toHaveValue("");
  });

  it.each(actions)("%s sends nothing when its grant lands after the page is gone", async (_, status, open, submit) => {
    const view = await renderAccount(status);
    let release!: (value: ReturnType<typeof grant>) => void;
    mockStepUp.mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));
    await press(open());
    prove(status.enabled);
    await press(submit(), dialog());

    view.unmount();
    await act(async () => { release(grant()); });

    expect(mockStart).not.toHaveBeenCalled();
    expect(mockRegenerate).not.toHaveBeenCalled();
    expect(mockTurnOff).not.toHaveBeenCalled();
  });

  it("drops the key and clears a typed proof the instant the session ends", async () => {
    mockStatus.mockResolvedValue(ON);
    const tree = (isAuthenticated: boolean) => (
      <MemoryRouter>
        <AuthContext.Provider value={{
          isAuthenticated, isLoading: false, isAdmin: false, role: "Worker", userId: "u1",
          mustChangePassword: false, twoFactor: true, hasPasskey: false, mustEnrolTwoFactor: false, setMustEnrolTwoFactor: () => {}, passkeySuggestionPending: false, clearPasskeySuggestion: () => {}, credentialKey: null, unauthenticatedReason: null,
          login: vi.fn(), completeSecondFactor: vi.fn(), passkeyLogin: vi.fn(), logout: vi.fn(),
        }}>
          <RecoveryCodesProvider>
            <PasskeysAvailabilityProvider>
              <MeContext.Provider value={{ id: "u1", email: EMAIL, name: null, role: "Worker", language: null, preferredStepperUnit: null }}>
                <FarmContext.Provider value={farmState({ farm: null })}><AccountPage /></FarmContext.Provider>
              </MeContext.Provider>
            </PasskeysAvailabilityProvider>
          </RecoveryCodesProvider>
        </AuthContext.Provider>
      </MemoryRouter>
    );
    const view = render(tree(true));
    await screen.findByRole("heading", { name: t("twoFactorHeading") });
    mockStart.mockResolvedValueOnce(enrolmentFor());
    await press(t("replaceButton"));
    prove(true);
    await press(t("continueButton"), dialog());
    const { key } = await mockStart.mock.results[0]!.value;
    await screen.findByRole("img", { name: t("qrLabel") });

    view.rerender(tree(false));

    expect(screen.queryByRole("img", { name: t("qrLabel") })).not.toBeInTheDocument();
    expect(screen.queryByText(key.match(/.{4}/g)!.join(" "))).not.toBeInTheDocument();
    view.rerender(tree(true));
    await press(t("turnOffButton"));
    prove(true);

    view.rerender(tree(false));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    view.rerender(tree(true));
    await press(t("turnOffButton"));
    expect(passwordField()).toHaveValue("");
    expect(codeField()).toHaveValue("");
  });
});

// #1281 — while the status route sends requiredBy (an Owner, with the
// requirement on), Turn off is not offered. The role is not read: this user
// is a Worker by token.
describe("Turn off while two-factor is required", () => {
  const REQUIRED = { ...ON, requiredBy: new Date(Date.now() - 86_400_000).toISOString() };

  it("is not offered while the status route sends requiredBy, and says why", async () => {
    await renderAccount(REQUIRED);
    expect(screen.queryByRole("button", { name: t("turnOffButton") })).not.toBeInTheDocument();
    expect(screen.getByText(t("turnOffRequired"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("regenerateButton") })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("replaceButton") })).toBeInTheDocument();
  });

  it("shows the Owner refusal, not a generic error, when the screen was stale, without passkey wording when passkeys are off", async () => {
    await renderAccount(ON);
    mockTurnOff.mockRejectedValueOnce(await parseError(new Response(
      JSON.stringify({ title: "Auth.OwnerCannotTurnOffTwoFactor", detail: crypto.randomUUID() }),
      { status: 403, headers: { "Content-Type": "application/problem+json" } },
    )));
    await press(t("turnOffButton"));
    prove(true);
    await press(t("turnOffButton"), dialog());
    expect(await within(dialog()).findByText(t("turnOffRequired"))).toBeInTheDocument();
    cleanup();

    vi.mocked(listPasskeys).mockResolvedValue({ enabled: false, passkeys: [] });
    await renderAccount(ON);
    mockTurnOff.mockRejectedValueOnce(await parseError(new Response(
      JSON.stringify({ title: "Auth.OwnerCannotTurnOffTwoFactor", detail: crypto.randomUUID() }),
      { status: 403, headers: { "Content-Type": "application/problem+json" } },
    )));
    await press(t("turnOffButton"));
    prove(true);
    await press(t("turnOffButton"), dialog());
    expect(await within(dialog()).findByText(t("turnOffRequiredNoPasskey"))).toBeInTheDocument();
    expect(within(dialog()).queryByText(/passkey/i)).not.toBeInTheDocument();
  });

  it("omits the passkey suggestion on a stale 403 Owner refusal while the passkey list is loading or failed, without blocking passkey step-up", async () => {
    const ownerRefusal = () => parseError(new Response(
      JSON.stringify({ title: "Auth.OwnerCannotTurnOffTwoFactor", detail: crypto.randomUUID() }),
      { status: 403, headers: { "Content-Type": "application/problem+json" } },
    ));

    vi.mocked(listPasskeys).mockImplementationOnce(() => new Promise(() => {}));
    await renderAccount(ON);
    mockTurnOff.mockRejectedValueOnce(await ownerRefusal());
    await press(t("turnOffButton"));
    prove(true);
    await press(t("turnOffButton"), dialog());
    expect(await within(dialog()).findByText(t("turnOffRequiredNoPasskey"))).toBeInTheDocument();
    expect(within(dialog()).queryByText(/passkey/i)).not.toBeInTheDocument();
    cleanup();

    vi.mocked(listPasskeys).mockRejectedValueOnce(new Error("network"));
    await renderAccount(ON);
    expect(await screen.findByText(t("passkeysLoadFailed"))).toBeInTheDocument();
    mockTurnOff.mockRejectedValueOnce(await ownerRefusal());
    await press(t("turnOffButton"));
    prove(true);
    await press(t("turnOffButton"), dialog());
    expect(await within(dialog()).findByText(t("turnOffRequiredNoPasskey"))).toBeInTheDocument();
    expect(within(dialog()).queryByText(/passkey/i)).not.toBeInTheDocument();
    cleanup();

    // Passkey step-up must stay usable while GET /auth/passkeys is still loading
    // (Regenerate stays enabled while Turn off waits for passkeys to settle).
    stubPublicKeyCredential(true);
    vi.mocked(listPasskeys).mockImplementationOnce(() => new Promise(() => {}));
    vi.mocked(assertStepUpPasskey).mockResolvedValueOnce(passkeyAnswer());
    mockRegenerate.mockClear();
    mockRegenerate.mockResolvedValueOnce({ recoveryCodes: freshCodes() });
    await renderAccount({ ...ON, passkeys: 1 }, { ...ENROLLED, passkey: "true" });
    await press(t("regenerateButton"));
    await press(t("regenerateButton"), dialog());
    await waitFor(() => expect(assertStepUpPasskey).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockRegenerate).toHaveBeenCalledTimes(1));
  });

  // #1443 — an Owner who also has a passkey can turn off the authenticator app.
  it("offers Turn off while requiredBy is set when the Owner has a passkey, and notes passkeys stay available", async () => {
    await renderAccount({ ...REQUIRED, passkeys: 1 });
    expect(screen.getByRole("button", { name: t("turnOffButton") })).toBeEnabled();
    expect(screen.getByText(t("turnOffHintWithPasskeys"))).toBeInTheDocument();
    expect(screen.queryByText(t("turnOffRequired"))).not.toBeInTheDocument();

    await press(t("turnOffButton"));
    expect(within(dialog()).getByText(t("turnOffBodyWithPasskeys"))).toBeInTheDocument();
    expect(within(dialog()).queryByText(t("turnOffBody"))).not.toBeInTheDocument();
  });

  it("does not suggest setting up a passkey in the locked Turn off hint when passkeys are off", async () => {
    vi.mocked(listPasskeys).mockResolvedValue({ enabled: false, passkeys: [] });
    await renderAccount(REQUIRED);
    expect(screen.queryByRole("button", { name: t("turnOffButton") })).not.toBeInTheDocument();
    expect(screen.getByText(t("turnOffRequiredNoPasskey"))).toBeInTheDocument();
  });

  it("does not say password-only when the app is off but a passkey is registered", async () => {
    await renderAccount({ ...OFF, passkeys: 1 });
    expect(screen.queryByText(t("twoFactorOffHint"))).not.toBeInTheDocument();
  });

  // #1443 (the maintainer, 2026-12-01 & 2026-12-02) — one rule for every user
  // with a stored passkey, whatever their role and whether or not requiredBy is
  // set: hide Turn off and explain why where passkeys cannot be used; disable
  // Turn off while the passkey list is loading or failed; show Turn off with
  // the passkeys-keep-working hint and dialog body where passkeys can be used.
  it("hides Turn off and explains why for an Owner under requirement whenever the server reports passkeys off", async () => {
    vi.mocked(listPasskeys).mockResolvedValue({ enabled: false, passkeys: [] });
    await renderAccount({ ...REQUIRED, passkeys: 1 });

    expect(screen.queryByRole("button", { name: t("turnOffButton") })).not.toBeInTheDocument();
    expect(screen.getByText(t("turnOffRequiredPasskeysOff"))).toBeInTheDocument();
    expect(screen.queryByText(t("turnOffHintWithPasskeys"))).not.toBeInTheDocument();
  });

  it("applies the same three Turn off states to a Manager and an Owner outside the requirement who have a stored passkey", async () => {
    for (const role of ["Manager", "Admin"] as const) {
      const token = { sub: "u1", role, two_factor: "true", passkey: "true" };

      // 1. Passkeys off (enabled: false) -> Turn off hidden, reason shown (never 'password only').
      vi.mocked(listPasskeys).mockResolvedValueOnce({ enabled: false, passkeys: [] });
      await renderAccount({ ...ON, passkeys: 1 }, token);
      expect(screen.queryByRole("button", { name: t("turnOffButton") })).not.toBeInTheDocument();
      expect(screen.getByText(t("turnOffRequiredPasskeysOff"))).toBeInTheDocument();
      expect(screen.queryByText(t("turnOffHintWithPasskeys"))).not.toBeInTheDocument();
      cleanup();

      // 2. Passkey list loading -> Turn off disabled, no line promises passkeys.
      let resolvePasskeys!: (v: { enabled: boolean; passkeys: [] }) => void;
      vi.mocked(listPasskeys).mockImplementationOnce(() => new Promise((r) => { resolvePasskeys = r; }));
      await renderAccount({ ...ON, passkeys: 1 }, token);
      expect(screen.getByRole("button", { name: t("turnOffButton") })).toBeDisabled();
      expect(screen.queryByText(t("turnOffHintWithPasskeys"))).not.toBeInTheDocument();
      await act(async () => { resolvePasskeys({ enabled: false, passkeys: [] }); });
      await waitFor(() => expect(screen.queryByRole("button", { name: t("turnOffButton") })).not.toBeInTheDocument());
      expect(screen.getByText(t("turnOffRequiredPasskeysOff"))).toBeInTheDocument();
      cleanup();

      // 2b. Passkey list load failed -> Turn off disabled, retry recovers.
      stubPublicKeyCredential(true);
      vi.mocked(listPasskeys)
        .mockRejectedValueOnce(new Error("network"))
        .mockResolvedValueOnce({ enabled: true, passkeys: [] });
      await renderAccount({ ...ON, passkeys: 1 }, token);
      expect(await screen.findByText(t("passkeysLoadFailed"))).toBeInTheDocument();
      expect(screen.getByRole("button", { name: t("turnOffButton") })).toBeDisabled();
      expect(screen.queryByText(t("turnOffHintWithPasskeys"))).not.toBeInTheDocument();
      await press(t("statusRetry"));
      await waitFor(() => expect(screen.getByRole("button", { name: t("turnOffButton") })).toBeEnabled());
      expect(screen.getByText(t("turnOffHintWithPasskeys"))).toBeInTheDocument();

      // 3. Passkeys on -> Turn off enabled with passkeys-keep-working hint and dialog body.
      await press(t("turnOffButton"));
      expect(within(dialog()).getByText(t("turnOffBodyWithPasskeys"))).toBeInTheDocument();
      expect(within(dialog()).queryByText(t("turnOffBody"))).not.toBeInTheDocument();

      // 3b. Live 404 Passkeys.Off during step-up closes the open Turn off dialog,
      // hides Turn off on the page, and never sends turn-off.
      vi.mocked(assertStepUpPasskey).mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));
      await press(t("turnOffButton"), dialog());
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.getByText(t("turnOffRequiredPasskeysOff"))).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: t("turnOffButton") })).not.toBeInTheDocument();
      expect(mockTurnOff).not.toHaveBeenCalled();
      vi.unstubAllGlobals();
      cleanup();
    }
  });

  // Mounts five fresh AccountPage instances and opens eight MUI dialogs in one test (measured 5,058 ms under full-suite V8 coverage); 20s gives headroom on slower CI runners.
  it("closes an open Turn off dialog on live 404 Passkeys.Off for Owner under requirement, Owner outside it, and Manager, while keeping other ProofDialog actions working with password and code", async () => {
    stubPublicKeyCredential(true);
    for (const [, role, requiredBy] of [
      ["Owner under requirement", "Admin", "2026-12-31T00:00:00Z"],
      ["Owner outside requirement", "Admin", undefined],
      ["Manager", "Manager", undefined],
    ] as const) {
      vi.mocked(listPasskeys).mockResolvedValueOnce({
        enabled: true,
        passkeys: [{ id: "pk-1", name: "Phone", createdAt: "2026-11-01T00:00:00Z", synced: false, address: null }],
      });
      mockTurnOff.mockResolvedValue(undefined);
      await renderAccount({ ...ON, passkeys: 1, ...(requiredBy ? { requiredBy } : {}) }, { sub: "u1", role, two_factor: "true", passkey: "true" });

      const pageTurnOff = screen.getByRole("button", { name: t("turnOffButton") });
      await waitFor(() => expect(pageTurnOff).toBeEnabled());
      await press(t("turnOffButton"));
      expect(within(dialog()).getByText(t("turnOffBodyWithPasskeys"))).toBeInTheDocument();

      vi.mocked(assertStepUpPasskey).mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));
      await press(t("turnOffButton"), dialog());

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.getByText(t("turnOffRequiredPasskeysOff"))).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: t("turnOffButton") })).not.toBeInTheDocument();
      expect(mockTurnOff).not.toHaveBeenCalled();
      expect(document.getElementById(SECURITY_SUMMARY_ID)).toHaveFocus();
      // Cancelling a later unrelated dialog must still return focus to its own button, not #account-security.
      const regenBtn = screen.getByRole("button", { name: t("regenerateButton") });
      await act(async () => { regenBtn.focus(); fireEvent.click(regenBtn); });
      await press(i18n.t("common:cancel"), dialog());
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(regenBtn).toHaveFocus();
      cleanup();
    }

    // Regenerate and Replace share ProofDialog and still work with password + code after live 404 Passkeys.Off.
    vi.mocked(listPasskeys).mockResolvedValueOnce({
      enabled: true,
      passkeys: [{ id: "pk-1", name: "Phone", createdAt: "2026-11-01T00:00:00Z", synced: false, address: null }],
    });
    mockRegenerate.mockResolvedValueOnce({ recoveryCodes: freshCodes() });
    await renderAccount({ ...ON, passkeys: 1, requiredBy: "2026-12-31T00:00:00Z" }, { sub: "u1", role: "Admin", two_factor: "true", passkey: "true" });

    await press(t("regenerateButton"));
    vi.mocked(assertStepUpPasskey).mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));
    await press(t("regenerateButton"), dialog());
    await waitFor(() => expect(passwordField()).toBeInTheDocument());
    prove(true);
    await press(t("regenerateButton"), dialog());
    await waitFor(() => expect(mockRegenerate).toHaveBeenCalledOnce());
    cleanup();

    // Replace also stays open and completes via password + code on live 404 Passkeys.Off.
    vi.mocked(listPasskeys).mockResolvedValueOnce({
      enabled: true,
      passkeys: [{ id: "pk-1", name: "Phone", createdAt: "2026-11-01T00:00:00Z", synced: false, address: null }],
    });
    mockStart.mockResolvedValueOnce(enrolmentFor());
    await renderAccount({ ...ON, passkeys: 1 }, { sub: "u1", role: "Manager", two_factor: "true", passkey: "true" });
    await press(t("replaceButton"));
    vi.mocked(assertStepUpPasskey).mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));
    await press(t("continueButton"), dialog());
    await waitFor(() => expect(passwordField()).toBeInTheDocument());
    prove(true);
    await press(t("continueButton"), dialog());
    await screen.findByRole("heading", { name: t("replaceHeading") });
    expect(mockStart).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  }, 20_000);

  it("disables Turn off and omits passkeys-available hint for an Owner under requirement while passkey list is loading", async () => {
    let resolvePasskeys!: (v: { enabled: boolean; passkeys: [] }) => void;
    vi.mocked(listPasskeys).mockImplementationOnce(() => new Promise((r) => { resolvePasskeys = r; }));
    await renderAccount({ ...REQUIRED, passkeys: 1 });

    const turnOffBtn = screen.getByRole("button", { name: t("turnOffButton") });
    expect(turnOffBtn).toBeDisabled();
    expect(screen.queryByText(t("turnOffHintWithPasskeys"))).not.toBeInTheDocument();

    await act(async () => { resolvePasskeys({ enabled: false, passkeys: [] }); });
    await waitFor(() => expect(screen.queryByRole("button", { name: t("turnOffButton") })).not.toBeInTheDocument());
  });

  it("omits the passkey suggestion while the passkey list is loading or failed for an Owner with no passkey, and shows it once enabled: true arrives", async () => {
    let resolvePasskeys!: (v: { enabled: boolean; passkeys: [] }) => void;
    vi.mocked(listPasskeys).mockImplementationOnce(() => new Promise((r) => { resolvePasskeys = r; }));
    await renderAccount(REQUIRED);

    expect(screen.queryByRole("button", { name: t("turnOffButton") })).not.toBeInTheDocument();
    expect(screen.getByText(t("turnOffRequiredNoPasskey"))).toBeInTheDocument();
    expect(screen.queryByText(t("turnOffRequired"))).not.toBeInTheDocument();

    await act(async () => { resolvePasskeys({ enabled: true, passkeys: [] }); });
    expect(await screen.findByText(t("turnOffRequired"))).toBeInTheDocument();
    cleanup();

    vi.mocked(listPasskeys).mockRejectedValueOnce(new Error("network"));
    await renderAccount(REQUIRED);
    expect(await screen.findByText(t("passkeysLoadFailed"))).toBeInTheDocument();
    expect(screen.getByText(t("turnOffRequiredNoPasskey"))).toBeInTheDocument();
    expect(screen.queryByText(t("turnOffRequired"))).not.toBeInTheDocument();
  });

  it("keeps Turn off disabled with retry when the passkey list fails to load for an Owner under requirement", async () => {
    vi.mocked(listPasskeys)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ enabled: true, passkeys: [] });
    await renderAccount({ ...REQUIRED, passkeys: 1 });

    expect(await screen.findByText(t("passkeysLoadFailed"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("turnOffButton") })).toBeDisabled();
    expect(screen.queryByText(t("turnOffHintWithPasskeys"))).not.toBeInTheDocument();

    await press(t("statusRetry"));
    await waitFor(() => expect(screen.getByRole("button", { name: t("turnOffButton") })).toBeEnabled());
    expect(screen.getByText(t("turnOffHintWithPasskeys"))).toBeInTheDocument();
  });

  it("sends no turnOffTwoFactor write when prove() returns null on live 404 Passkeys.Off", async () => {
    stubPublicKeyCredential(true);
    vi.mocked(listPasskeys).mockResolvedValue({ enabled: true, passkeys: [] });
    vi.mocked(assertStepUpPasskey).mockResolvedValueOnce(passkeyAnswer());
    vi.mocked(stepUp).mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));

    await renderAccount({ ...REQUIRED, passkeys: 1 }, { sub: "u1", role: "Admin", two_factor: "true", passkey: "true" });
    await press(t("turnOffButton"));
    await press(t("turnOffButton"), dialog());

    expect(turnOffTwoFactor).not.toHaveBeenCalled();
  });

  it("keeps Turn off for an Owner under requirement when passkeys are on at this address even in an unsupported browser", async () => {
    vi.mocked(listPasskeys).mockResolvedValue({ enabled: true, passkeys: [] });
    stubPublicKeyCredential(false);
    await renderAccount({ ...REQUIRED, passkeys: 1 });
    expect(screen.getByRole("button", { name: t("turnOffButton") })).toBeEnabled();
    expect(screen.getByText(t("turnOffHintWithPasskeys"))).toBeInTheDocument();
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// #1281 — the scan step replaces the page, so the control that opened it is
// gone. Focus goes to the step's heading, and on Cancel to the Security
// section's heading (the maintainer, 2026-11-10: "Fix both here (Recommended)").
describe("focus around the scan step", () => {
  it("moves to the scan step's heading when the proof dialog closes into it", async () => {
    await renderAccount(OFF);
    await enrol();
    await waitFor(() => expect(screen.getByRole("heading", { name: t("enrolHeading") })).toHaveFocus());
  });

  it("moves to the Security section's heading when the user cancels the scan step", async () => {
    await renderAccount(OFF);
    await enrol();
    await press(i18n.t("common:cancel"));
    await waitFor(() => expect(document.getElementById(SECURITY_SUMMARY_ID)).toHaveFocus());

    // Only the Cancel moves it: typing afterwards keeps focus where it is.
    const current = screen.getByLabelText(new RegExp(t("currentPasswordLabel")));
    act(() => current.focus());
    fireEvent.change(current, { target: { value: freshPassword() } });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(current).toHaveFocus();
  });

  it("moves no focus when the page first renders", async () => {
    await renderAccount(OFF);
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(document.getElementById(SECURITY_SUMMARY_ID)).not.toHaveFocus();
  });

  it("moves to the Security section's heading after a Replace that issues no codes", async () => {
    await renderAccount(ON);
    mockStart.mockResolvedValueOnce(enrolmentFor());
    await press(t("replaceButton"));
    prove(true);
    await press(t("continueButton"), dialog());
    await screen.findByRole("heading", { name: t("replaceHeading") });
    mockConfirm.mockResolvedValueOnce({ recoveryCodes: undefined });
    typeCode();
    await press(t("confirmButton"));

    await screen.findByText(t("replacedMessage"));
    await waitFor(() => expect(document.getElementById(SECURITY_SUMMARY_ID)).toHaveFocus());
  });
});
