import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { AccountPage } from "../AccountPage";
import { renderWithProviders } from "../../test/renderWithProviders";
import { account, farmState } from "../../test/fixtures";
import { AuthContext } from "../../auth/AuthContext";
import { FarmContext } from "../../farm/FarmContext";
import { MeContext } from "../../session/SessionContext";
import { RecoveryCodesProvider, SECURITY_SUMMARY_ID } from "./recoveryCodes";
import { PasskeysAvailabilityProvider } from "../../components/PasskeysAvailability";
import { getTwoFactorStatus, listMyConnectedApps, listPasskeys, registerPasskey, removePasskey, renamePasskey, startPasskeyRegistration, turnOffTwoFactor } from "../../api/cluckwork";
import type { Passkey, PasskeyList } from "../../api/cluckwork";
import { ApiError, changePassword, refreshTokens, stepUp } from "../../api/client";
import { assertStepUpPasskey } from "../../auth/passkey";
import { parseError } from "../../api/errors";
import i18n from "../../i18n";
import { freshCode } from "../../test/codes";
import { passkeyAnswer, stubPublicKeyCredential } from "../../test/passkeys";
import { freshPassword } from "../../test/passwords";

// #1284 — Account → Security's passkeys (record 1282, #1283 "Account /
// Security A" and "Registration A"). The network is mocked at the API seam and
// the browser's WebAuthn at window.PublicKeyCredential and
// navigator.credentials; no real authenticator runs.
vi.mock("../../api/cluckwork", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../api/cluckwork")>(),
  getTwoFactorStatus: vi.fn(),
  listMyConnectedApps: vi.fn(),
  listPasskeys: vi.fn(),
  renamePasskey: vi.fn(),
  startPasskeyRegistration: vi.fn(),
  registerPasskey: vi.fn(),
  removePasskey: vi.fn(),
  turnOffTwoFactor: vi.fn(),
}));
vi.mock("../../api/client", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../api/client")>(),
  changePassword: vi.fn(),
  stepUp: vi.fn(),
  refreshTokens: vi.fn(),
  logout: vi.fn(),
  setOnTokensChanged: vi.fn(),
  setOnUnauthenticated: vi.fn(),
}));
vi.mock("../../auth/passkey", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../auth/passkey")>(),
  assertStepUpPasskey: vi.fn(),
}));

const mockList = vi.mocked(listPasskeys);
const mockStepUp = vi.mocked(stepUp);
const mockStart = vi.mocked(startPasskeyRegistration);
const mockRegister = vi.mocked(registerPasskey);
const mockRemove = vi.mocked(removePasskey);
const mockRename = vi.mocked(renamePasskey);
const create = vi.fn();
const parse = vi.fn((options: unknown) => ({ parsed: options }));

const t = (key: string, options: Record<string, unknown> = {}): string => i18n.t(`account:${key}` as "account:heading", options);
const tc = (key: string): string => i18n.t(`common:${key}` as "common:cancel");
const UNENROLLED = { sub: "u1", role: "Worker" };
const ENROLLED = { ...UNENROLLED, two_factor: "true" };
const FARM = account({ name: "Sunrise Farm" });
const grant = () => ({ token: crypto.randomUUID(), expiresAt: "2099-01-01T00:00:00Z" });
const passkey = (over: Partial<Passkey> = {}): Passkey => ({
  id: crypto.randomUUID(), name: "Laptop", createdAt: "2026-11-12T10:00:00Z", synced: false, address: null, ...over,
});
const dialog = () => screen.getByRole("dialog");
const press = async (name: string | RegExp, scope: HTMLElement = document.body) => {
  await act(async () => { fireEvent.click(within(scope).getByRole("button", { name })); });
};
const section = () => screen.getByRole("region", { name: t("passkeysHeading") });
// What the browser hands back: an object whose toJSON() is the registration JSON.
const credential = () => {
  const json = { id: crypto.randomUUID(), rawId: crypto.randomUUID(), type: "public-key", response: {} };
  return { json, value: { toJSON: () => json } };
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: false, recoveryCodesLeft: 0, passkeys: 0 });
  vi.mocked(listMyConnectedApps).mockResolvedValue([]);
  mockStepUp.mockImplementation(async () => grant());
  parse.mockImplementation((options: unknown) => ({ parsed: options }));
  stubPublicKeyCredential(true, parse);
  Object.defineProperty(navigator, "credentials", { value: { create }, configurable: true });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderAccount(list: PasskeyList, token: Record<string, unknown> = UNENROLLED) {
  mockList.mockResolvedValue(list);
  renderWithProviders(<AccountPage />, { token, farm: FARM });
  await screen.findByRole("heading", { name: t("twoFactorHeading") });
  await waitFor(() => expect(mockList).toHaveBeenCalled());
}

// Add, then the step-up with the password, landing on the create step.
async function toCreateStep() {
  await press(t("addPasskeyButton"), section());
  fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
  await press(t("continueButton"), dialog());
  await screen.findByRole("heading", { name: t("createPasskeyHeading") });
}

describe("the list", () => {
  it("shows each passkey's name, creation date and synced state, and no address with one origin", async () => {
    const synced = passkey({ name: "Phone", synced: true });
    await renderAccount({ enabled: true, passkeys: [synced, passkey()] });

    const rows = within(section()).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByRole("heading", { name: "Phone" })).toBeInTheDocument();
    expect(rows[0]!.querySelector("time")).toHaveAttribute("dateTime", "2026-11-12");
    expect(rows[0]).toHaveTextContent(t("passkeySynced"));
    expect(rows[1]).not.toHaveTextContent(t("passkeySynced"));
    expect(within(section()).getByText(t("passkeysCount", { count: 2, max: 5 }))).toBeInTheDocument();
    expect(within(section()).queryByText(t("passkeysMultiAddress"))).not.toBeInTheDocument();
  });

  it("shows each passkey's address under its name when the server sends it", async () => {
    await renderAccount({ enabled: true, passkeys: [passkey({ address: "https://farm.example.test" }), passkey({ address: "https://office.example.test" })] });

    const rows = within(section()).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("https://farm.example.test");
    expect(rows[1]).toHaveTextContent("https://office.example.test");
    expect(within(section()).getByText(t("passkeysMultiAddress"))).toBeInTheDocument();
  });

  it("offers Add, Rename and Remove while passkeys are on", async () => {
    await renderAccount({ enabled: true, passkeys: [passkey()] });

    expect(within(section()).getByRole("button", { name: t("addPasskeyButton") })).toBeEnabled();
    expect(within(section()).getByRole("button", { name: t("renameButton") })).toBeInTheDocument();
    expect(within(section()).getByRole("button", { name: t("removeButton") })).toBeInTheDocument();
  });

  it("keeps Remove only while passkeys are off at this address", async () => {
    await renderAccount({ enabled: false, passkeys: [passkey()] });

    expect(within(section()).getByRole("button", { name: t("removeButton") })).toBeInTheDocument();
    expect(within(section()).queryByRole("button", { name: t("addPasskeyButton") })).not.toBeInTheDocument();
    expect(within(section()).queryByRole("button", { name: t("renameButton") })).not.toBeInTheDocument();
    expect(within(section()).getByText(t("passkeysOffHint"))).toBeInTheDocument();
  });

  it("shows no passkey section while passkeys are off and there are none", async () => {
    await renderAccount({ enabled: false, passkeys: [] });

    expect(screen.queryByRole("region", { name: t("passkeysHeading") })).not.toBeInTheDocument();
  });

  it("says there are none, and offers Add, while passkeys are on", async () => {
    await renderAccount({ enabled: true, passkeys: [] });

    expect(within(section()).getByText(t("passkeysEmpty"))).toBeInTheDocument();
    expect(within(section()).getByRole("button", { name: t("addPasskeyButton") })).toBeEnabled();
  });

  it("disables Add at five passkeys and says why", async () => {
    await renderAccount({ enabled: true, passkeys: Array.from({ length: 5 }, () => passkey()) });

    expect(within(section()).getByRole("button", { name: t("addPasskeyButton") })).toBeDisabled();
    expect(within(section()).getByText(t("passkeysLimit", { max: 5 }))).toBeInTheDocument();
  });
});

describe("adding a passkey", () => {
  it("steps up, then creates the passkey from the options and sends the credential, the name and the grant", async () => {
    await renderAccount({ enabled: true, passkeys: [] });
    const proof = grant();
    mockStepUp.mockResolvedValueOnce(proof);
    const ceremony = crypto.randomUUID();
    const options = { challenge: crypto.randomUUID() };
    mockStart.mockResolvedValueOnce({ ceremony, options: options as unknown as PublicKeyCredentialCreationOptionsJSON });
    const made = credential();
    create.mockResolvedValueOnce(made.value);
    mockRegister.mockResolvedValueOnce(passkey({ name: "Barn tablet" }));

    await toCreateStep();
    expect(mockStart).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(new RegExp(t("passkeyNameLabel"))), { target: { value: "  Barn tablet " } });
    await press(t("createPasskeyButton"));

    expect(parse).toHaveBeenCalledWith(options);
    expect(create).toHaveBeenCalledWith({ publicKey: { parsed: options }, signal: expect.any(AbortSignal) });
    expect(mockRegister).toHaveBeenCalledWith({ ceremony, credential: made.json, name: "Barn tablet" }, proof.token);
    expect(await screen.findByRole("heading", { name: t("passkeyCreatedHeading") })).toBeInTheDocument();
    expect(screen.getByText(t("passkeyReady", { name: "Barn tablet" }))).toBeInTheDocument();
  });

  // Maintainer, 2026-11-24: "One neutral name (Recommended)", whatever the device.
  it.each([
    ["a computer", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36"],
    ["a phone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"],
  ])("proposes the one neutral name on %s and says how the device will label the passkey", async (_, agent) => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent);
    await renderAccount({ enabled: true, passkeys: [] });

    await toCreateStep();

    expect(screen.getByLabelText(new RegExp(t("passkeyNameLabel")))).toHaveValue(t("passkeyDefaultName"));
    expect(screen.getByText(t("passkeyDeviceName", { email: "test@farm.local", farm: "Sunrise Farm" }))).toBeInTheDocument();
  });

  it.each([
    ["a first passkey with no app", { enabled: true, passkeys: [] }, UNENROLLED, true],
    ["a later passkey", { enabled: true, passkeys: [passkey()] }, UNENROLLED, false],
    ["a first passkey beside the app", { enabled: true, passkeys: [] }, ENROLLED, false],
  ] as const)("warns that other sessions end only for %s", async (_, list, token, warns) => {
    if (token === ENROLLED) vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 0 });
    await renderAccount({ ...list, passkeys: [...list.passkeys] }, token);

    await press(t("addPasskeyButton"), section());
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
    if (token === ENROLLED)
      fireEvent.change(within(dialog()).getByLabelText(/Authenticator or recovery code/), { target: { value: freshCode() } });
    await press(t("continueButton"), dialog());
    await screen.findByRole("heading", { name: t("createPasskeyHeading") });

    expect(screen.queryByText(t("passkeySessionWarning")) !== null).toBe(warns);
  });

  // r3 (Fable) — the warning is about the finish, so it stays while it can happen.
  it("keeps the first passkey's warning after a browser cancel", async () => {
    await renderAccount({ enabled: true, passkeys: [] });
    mockStart.mockResolvedValue({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockRejectedValueOnce(new DOMException("cancelled", "NotAllowedError"));

    await toCreateStep();
    await press(t("createPasskeyButton"));
    await screen.findByText(t("passkeyCancelled"));

    expect(screen.getByText(t("passkeySessionWarning"))).toBeInTheDocument();
  });

  it("keeps the grant after a browser cancel and offers Try again", async () => {
    await renderAccount({ enabled: true, passkeys: [] });
    const proof = grant();
    mockStepUp.mockResolvedValueOnce(proof);
    mockStart.mockImplementation(async () => ({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON }));
    create.mockRejectedValueOnce(new DOMException("The operation either timed out or was not allowed.", "NotAllowedError"));

    await toCreateStep();
    await press(t("createPasskeyButton"));

    expect(await screen.findByText(t("passkeyCancelled"))).toBeInTheDocument();
    expect(mockRegister).not.toHaveBeenCalled();

    create.mockResolvedValueOnce(credential().value);
    mockRegister.mockResolvedValueOnce(passkey());
    await press(t("tryAgainButton"));

    expect(mockStepUp).toHaveBeenCalledTimes(1);
    expect(mockRegister).toHaveBeenCalledWith(expect.anything(), proof.token);
  });

  it("asks for a new step-up after a refused finish, which spent the grant", async () => {
    await renderAccount({ enabled: true, passkeys: [] });
    mockStart.mockResolvedValue({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockResolvedValue(credential().value);
    mockRegister.mockRejectedValueOnce(new ApiError(400, "Auth.PasskeyRefused", i18n.t("errors:Auth.PasskeyRefused")));

    await toCreateStep();
    await press(t("createPasskeyButton"));

    expect(await screen.findByText(i18n.t("errors:Auth.PasskeyRefused"))).toBeInTheDocument();
    // r4 (Fable N3) — the spent step still warns about the finish it retries.
    expect(screen.getByText(t("passkeySessionWarning"))).toBeInTheDocument();
    await press(t("startAgainButton"));

    expect(dialog()).toHaveTextContent(t("addPasskeyBody"));
    expect(mockRegister).toHaveBeenCalledTimes(1);
  });

  it("says when this device already holds a passkey for the account", async () => {
    await renderAccount({ enabled: true, passkeys: [passkey()] });
    mockStart.mockResolvedValue({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockRejectedValueOnce(new DOMException("excluded", "InvalidStateError"));

    await toCreateStep();
    await press(t("createPasskeyButton"));

    expect(await screen.findByText(t("passkeyExists"))).toBeInTheDocument();
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it("shows the unsupported screen, with no step-up, where the browser has no WebAuthn JSON helpers", async () => {
    vi.stubGlobal("PublicKeyCredential", undefined);
    await renderAccount({ enabled: true, passkeys: [] });

    await press(t("addPasskeyButton"), section());

    expect(await screen.findByRole("heading", { name: t("passkeyUnsupportedHeading") })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mockStepUp).not.toHaveBeenCalled();
  });

  it("returns to the list on Done and reads it again", async () => {
    await renderAccount({ enabled: true, passkeys: [] });
    mockStart.mockResolvedValue({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockResolvedValue(credential().value);
    const added = passkey({ name: "Phone" });
    mockRegister.mockResolvedValueOnce(added);
    mockList.mockResolvedValue({ enabled: true, passkeys: [added] });

    await toCreateStep();
    await press(t("createPasskeyButton"));
    await press(t("doneButton"));

    expect(await within(section()).findByRole("heading", { name: "Phone" })).toBeInTheDocument();
  });
});

describe("names", () => {
  it("refuses a create step name of only spaces, with no browser call and the grant kept", async () => {
    await renderAccount({ enabled: true, passkeys: [] });
    mockStart.mockResolvedValue({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockResolvedValue(credential().value);

    await toCreateStep();
    fireEvent.change(screen.getByLabelText(new RegExp(t("passkeyNameLabel"))), { target: { value: "   " } });
    expect(screen.getByRole("button", { name: t("createPasskeyButton") })).toBeDisabled();
    fireEvent.submit(screen.getByRole("button", { name: t("createPasskeyButton") }).closest("form")!);
    await act(async () => {});

    expect(mockStart).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByText(t("passkeyNameRequired"))).toBeInTheDocument();
  });

  it("refuses a new name of only spaces", async () => {
    await renderAccount({ enabled: true, passkeys: [passkey()] });

    await press(t("renameButton"), section());
    fireEvent.change(within(dialog()).getByLabelText(new RegExp(t("passkeyNameLabel"))), { target: { value: "   " } });
    expect(within(dialog()).getByRole("button", { name: t("saveNameButton") })).toBeDisabled();
    fireEvent.submit(dialog().querySelector("form")!);
    await act(async () => {});

    expect(mockRename).not.toHaveBeenCalled();
    expect(within(dialog()).getByText(t("passkeyNameRequired"))).toBeInTheDocument();
  });

  it("keeps the typed name when Start again steps up after a refused finish", async () => {
    await renderAccount({ enabled: true, passkeys: [] });
    mockStart.mockResolvedValue({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockResolvedValue(credential().value);
    mockRegister.mockRejectedValueOnce(new ApiError(400, "Auth.PasskeyRefused", i18n.t("errors:Auth.PasskeyRefused")));

    await toCreateStep();
    fireEvent.change(screen.getByLabelText(new RegExp(t("passkeyNameLabel"))), { target: { value: "Barn tablet" } });
    await press(t("createPasskeyButton"));
    await press(t("startAgainButton"));
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
    await press(t("continueButton"), dialog());

    expect(screen.getByLabelText(new RegExp(t("passkeyNameLabel")))).toHaveValue("Barn tablet");
  });
});

describe("browser errors", () => {
  it.each([
    ["a DOMException other than the two it words", new DOMException("blocked", "SecurityError")],
    ["an error that is not a DOMException", new TypeError("options are malformed")],
  ])("says the passkey could not be created for %s", async (_, err) => {
    await renderAccount({ enabled: true, passkeys: [] });
    mockStart.mockResolvedValue({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockRejectedValueOnce(err);

    await toCreateStep();
    await press(t("createPasskeyButton"));

    expect(await screen.findByText(t("passkeyFailed"))).toBeInTheDocument();
    expect(screen.queryByText(err.message)).not.toBeInTheDocument();
    expect(mockRegister).not.toHaveBeenCalled();
  });
});

describe("renaming and removing", () => {
  it("describes the Rename dialog by its body text", async () => {
    await renderAccount({ enabled: true, passkeys: [passkey()] });

    await press(t("renameButton"), section());

    expect(screen.getByRole("dialog", { name: t("renamePasskeyTitle") })).toHaveAccessibleDescription(t("renamePasskeyBody"));
  });

  // #1466 review — the typed name lives in the dialog; each open starts from
  // the passkey's own name, never from a name typed into an earlier one.
  it("opens Rename with the passkey's own name each time", async () => {
    await renderAccount({ enabled: true, passkeys: [passkey({ name: "Laptop" }), passkey({ name: "Phone" })] });
    const row = (name: string) => within(section()).getByText(name).closest("li")!;
    const field = () => within(dialog()).getByLabelText(new RegExp(t("passkeyNameLabel")));
    await press(t("renameButton"), row("Laptop"));
    expect(field()).toHaveValue("Laptop");
    fireEvent.change(field(), { target: { value: "Barn tablet" } });
    await press(tc("cancel"), dialog());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await press(t("renameButton"), row("Laptop"));
    expect(field()).toHaveValue("Laptop");
    await press(tc("cancel"), dialog());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await press(t("renameButton"), row("Phone"));
    expect(field()).toHaveValue("Phone");
  });

  it("renames with the trimmed name and no step-up", async () => {
    const key = passkey();
    await renderAccount({ enabled: true, passkeys: [key] });
    mockRename.mockResolvedValueOnce(undefined);

    await press(t("renameButton"), section());
    fireEvent.change(within(dialog()).getByLabelText(new RegExp(t("passkeyNameLabel"))), { target: { value: " Office laptop  " } });
    await press(t("saveNameButton"), dialog());

    expect(mockRename).toHaveBeenCalledWith(key.id, "Office laptop");
    expect(mockStepUp).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("removes with a step-up, warns about other sessions, and says it is done", async () => {
    const key = passkey();
    await renderAccount({ enabled: true, passkeys: [key] });
    const proof = grant();
    mockStepUp.mockResolvedValueOnce(proof);
    mockRemove.mockResolvedValueOnce(undefined);

    await press(t("removeButton"), section());
    expect(within(dialog()).getByText(t("passkeySessionWarning"))).toBeInTheDocument();
    const password = freshPassword();
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: password } });
    await press(t("removePasskeyButton"), dialog());

    expect(mockStepUp).toHaveBeenCalledWith({ password });
    expect(mockRemove).toHaveBeenCalledWith(key.id, proof.token);
    expect(await screen.findByText(t("passkeyRemovedMessage"))).toBeInTheDocument();
  });

  it("removes while passkeys are off", async () => {
    const key = passkey();
    await renderAccount({ enabled: false, passkeys: [key] });
    mockRemove.mockResolvedValueOnce(undefined);

    await press(t("removeButton"), section());
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
    await press(t("removePasskeyButton"), dialog());

    expect(mockRemove).toHaveBeenCalledWith(key.id, expect.any(String));
  });

  it("says the sign-in changed when the removal was refused as superseded", async () => {
    await renderAccount({ enabled: true, passkeys: [passkey()] });
    mockRemove.mockRejectedValueOnce(await parseError(new Response(
      JSON.stringify({ title: "Auth.CredentialsSuperseded", detail: "Your credentials changed." }), { status: 401 })));

    await press(t("removeButton"), section());
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
    await press(t("removePasskeyButton"), dialog());

    expect(await within(dialog()).findByText(i18n.t("errors:Auth.CredentialsSuperseded"))).toBeInTheDocument();
  });
});

// #308 — the grant, the typed proof and the create step never outlive the
// dialog or the session (r1, Opus O04 and O05, Fable X1 to X4).
describe("the grant and the proof", () => {
  const tree = (isAuthenticated: boolean, credentialKey: string | null = null, twoFactor = false) => (
    <MemoryRouter>
      <AuthContext.Provider value={{
        isAuthenticated, isLoading: false, isAdmin: false, role: "Worker", userId: "u1",
        mustChangePassword: false, twoFactor, hasPasskey: false, mustEnrolTwoFactor: false, setMustEnrolTwoFactor: () => {}, passkeySuggestionPending: false, clearPasskeySuggestion: () => {}, credentialKey, unauthenticatedReason: null,
        login: vi.fn(), completeSecondFactor: vi.fn(), passkeyLogin: vi.fn(), logout: vi.fn(),
      }}>
        <RecoveryCodesProvider>
          <PasskeysAvailabilityProvider>
            <MeContext.Provider value={{ id: "u1", email: "test@farm.local", name: null, role: "Worker", language: null, preferredStepperUnit: null }}>
              <FarmContext.Provider value={farmState({ farm: FARM })}><AccountPage /></FarmContext.Provider>
            </MeContext.Provider>
          </PasskeysAvailabilityProvider>
        </RecoveryCodesProvider>
      </AuthContext.Provider>
    </MemoryRouter>
  );
  const passwordField = () => within(dialog()).getByLabelText(/Your current password/);
  const stepUpWithProof = async () => {
    fireEvent.change(passwordField(), { target: { value: freshPassword() } });
    const code = within(dialog()).queryByLabelText(/Authenticator or recovery code/);
    if (code) fireEvent.change(code, { target: { value: freshCode() } });
    await press(t("continueButton"), dialog());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  };

  // #1466 r2 (Opus P2-1, Gemini P2-2), r3 (Opus P3-2) — Start again after a
  // superseded finish. The user's factors changed in another tab meanwhile,
  // so the warning follows the current session and list, and shows while the
  // list is not known.
  it.each([
    ["warns after two-factor was turned off elsewhere", true, false, true, true],
    ["does not warn after two-factor was turned on elsewhere", false, true, false, true],
    ["warns after two-factor was turned off elsewhere and the reload failed", true, false, true, false],
  ])("on Start again %s", async (_, enrolledBefore, enrolledAfter, warned, reloads) => {
    mockList.mockResolvedValue({ enabled: true, passkeys: [] });
    const view = render(tree(true, "u1:1", enrolledBefore));
    await screen.findByRole("region", { name: t("passkeysHeading") });
    await press(t("addPasskeyButton"), section());
    await stepUpWithProof();
    expect(screen.queryByText(t("passkeySessionWarning")) !== null).toBe(!enrolledBefore);
    mockStart.mockResolvedValue({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockResolvedValue(credential().value);
    mockRegister.mockRejectedValueOnce(await parseError(new Response(
      JSON.stringify({ title: "Auth.CredentialsSuperseded", detail: "Your credentials changed." }), { status: 401 })));
    await press(t("createPasskeyButton"));
    await screen.findByRole("button", { name: t("startAgainButton") });

    const reads = mockList.mock.calls.length;
    if (!reloads) mockList.mockRejectedValueOnce(new TypeError("offline"));
    view.rerender(tree(true, "u1:2", enrolledAfter));
    await waitFor(() => expect(mockList.mock.calls.length).toBeGreaterThan(reads));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    await press(t("startAgainButton"));
    await stepUpWithProof();

    expect(screen.queryByText(t("passkeySessionWarning")) !== null).toBe(warned);
  });

  // #1466 r3 (Gemini P3-1) — the step-up that Start again sends can itself
  // refresh the session, and the list reloads while the proof is out. The
  // warning follows the list that arrives, not the one read before it.
  it("warns on Start again when the step-up's own refresh empties the list", async () => {
    mockList.mockResolvedValue({ enabled: true, passkeys: [passkey({ name: "Laptop" })] });
    const view = render(tree(true, "u1:1"));
    await screen.findByRole("region", { name: t("passkeysHeading") });
    await press(t("addPasskeyButton"), section());
    await stepUpWithProof();
    expect(screen.queryByText(t("passkeySessionWarning"))).not.toBeInTheDocument();
    mockStart.mockResolvedValue({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockResolvedValue(credential().value);
    mockRegister.mockRejectedValueOnce(await parseError(new Response(
      JSON.stringify({ title: "Auth.CredentialsSuperseded", detail: "Your credentials changed." }), { status: 401 })));
    await press(t("createPasskeyButton"));
    await screen.findByRole("button", { name: t("startAgainButton") });

    let prove!: () => void;
    mockStepUp.mockReturnValueOnce(new Promise((resolve) => { prove = () => resolve(grant()); }));
    await press(t("startAgainButton"));
    fireEvent.change(passwordField(), { target: { value: freshPassword() } });
    await press(t("continueButton"), dialog());
    const reads = mockList.mock.calls.length;
    mockList.mockResolvedValue({ enabled: true, passkeys: [] });
    view.rerender(tree(true, "u1:2"));
    await waitFor(() => expect(mockList.mock.calls.length).toBeGreaterThan(reads));
    await act(async () => { prove(); });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(screen.getByText(t("passkeySessionWarning"))).toBeInTheDocument();
  });

  it("leaves the create step, and its grant, the instant the session ends", async () => {
    mockList.mockResolvedValue({ enabled: true, passkeys: [] });
    const view = render(tree(true));
    await screen.findByRole("region", { name: t("passkeysHeading") });
    await toCreateStep();

    view.rerender(tree(false));
    expect(screen.queryByRole("heading", { name: t("createPasskeyHeading") })).not.toBeInTheDocument();
    view.rerender(tree(true));
    await screen.findByRole("region", { name: t("passkeysHeading") });
    await press(t("addPasskeyButton"), section());

    expect(dialog()).toHaveTextContent(t("addPasskeyBody"));
    expect(mockStepUp).toHaveBeenCalledTimes(1);
  });

  it("closes the dialog and clears a typed proof the instant the session ends", async () => {
    mockList.mockResolvedValue({ enabled: true, passkeys: [passkey()] });
    const view = render(tree(true));
    await screen.findByRole("region", { name: t("passkeysHeading") });
    await press(t("removeButton"), section());
    fireEvent.change(passwordField(), { target: { value: freshPassword() } });

    view.rerender(tree(false));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    view.rerender(tree(true));
    await screen.findByRole("region", { name: t("passkeysHeading") });
    await press(t("removeButton"), section());

    expect(passwordField()).toHaveValue("");
  });

  it("closes the Rename dialog the instant the session ends", async () => {
    mockList.mockResolvedValue({ enabled: true, passkeys: [passkey()] });
    const view = render(tree(true));
    await screen.findByRole("region", { name: t("passkeysHeading") });
    await press(t("renameButton"), section());

    view.rerender(tree(false));
    view.rerender(tree(true));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  // #1466 review — a removal that answers after the session ended reads
  // nothing for it.
  it("reads no list for a removal that answers after the session ended", async () => {
    mockList.mockResolvedValue({ enabled: true, passkeys: [passkey()] });
    const view = render(tree(true));
    await screen.findByRole("region", { name: t("passkeysHeading") });
    let answer!: () => void;
    mockRemove.mockReturnValueOnce(new Promise<void>((resolve) => { answer = resolve; }));
    await press(t("removeButton"), section());
    fireEvent.change(passwordField(), { target: { value: freshPassword() } });
    await press(t("removePasskeyButton"), dialog());
    await waitFor(() => expect(mockRemove).toHaveBeenCalled());
    const reads = mockList.mock.calls.length;

    view.rerender(tree(false));
    await act(async () => { answer(); });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(mockList).toHaveBeenCalledTimes(reads);
  });

  // #1466 r1 (Gemini P2-2) — a superseded finish changes the credential key,
  // and a failed list reload then leaves no list; Start again still knows
  // this is the first factor, so the warning stays.
  it("keeps the first passkey's warning when Start again follows a failed list reload", async () => {
    mockList.mockResolvedValue({ enabled: true, passkeys: [] });
    const view = render(tree(true, "u1:1"));
    await screen.findByRole("region", { name: t("passkeysHeading") });
    await toCreateStep();
    expect(screen.getByText(t("passkeySessionWarning"))).toBeInTheDocument();
    mockStart.mockResolvedValue({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockResolvedValue(credential().value);
    mockRegister.mockRejectedValueOnce(await parseError(new Response(
      JSON.stringify({ title: "Auth.CredentialsSuperseded", detail: "Your credentials changed." }), { status: 401 })));
    await press(t("createPasskeyButton"));
    await screen.findByRole("button", { name: t("startAgainButton") });

    const reads = mockList.mock.calls.length;
    mockList.mockRejectedValueOnce(new TypeError("offline"));
    view.rerender(tree(true, "u1:2"));
    await waitFor(() => expect(mockList.mock.calls.length).toBeGreaterThan(reads));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    await press(t("startAgainButton"));
    fireEvent.change(passwordField(), { target: { value: freshPassword() } });
    await press(t("continueButton"), dialog());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(screen.getByText(t("passkeySessionWarning"))).toBeInTheDocument();
  });

  it("drops the create step's grant on Cancel, so Add steps up again", async () => {
    await renderAccount({ enabled: true, passkeys: [] });
    await toCreateStep();

    await press(tc("cancel"));
    expect(screen.queryByRole("heading", { name: t("createPasskeyHeading") })).not.toBeInTheDocument();
    await press(t("addPasskeyButton"), section());

    expect(dialog()).toHaveTextContent(t("addPasskeyBody"));
  });

  it("clears a typed proof when the dialog is cancelled", async () => {
    await renderAccount({ enabled: true, passkeys: [passkey()] });
    await press(t("removeButton"), section());
    fireEvent.change(passwordField(), { target: { value: freshPassword() } });

    await press(tc("cancel"), dialog());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await press(t("removeButton"), section());

    expect(passwordField()).toHaveValue("");
  });

  // #1466 review — a Remove left by Cancel, X or Escape must leave no target
  // behind for the next step-up: Add names no passkey and removes nothing, and
  // the next Remove acts on the passkey it was opened on.
  it.each([
    ["Cancel", () => press(tc("cancel"), dialog())],
    ["X", () => press(tc("close"), dialog())],
    ["Escape", async () => { await act(async () => { fireEvent.keyDown(dialog(), { key: "Escape" }); }); }],
  ])("leaves no Remove target behind after %s", async (_, leave) => {
    const laptop = passkey({ name: "Laptop" });
    const phone = passkey({ name: "Phone" });
    await renderAccount({ enabled: true, passkeys: [laptop, phone] });
    const row = (name: string) => within(section()).getByText(name).closest("li")!;
    await press(t("removeButton"), row("Laptop"));
    await leave();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await press(t("removeButton"), row("Phone"));
    expect(dialog()).toHaveTextContent("Phone");
    expect(dialog()).not.toHaveTextContent("Laptop");
    await press(tc("cancel"), dialog());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await press(t("addPasskeyButton"), section());
    expect(dialog()).not.toHaveTextContent("Laptop");
    expect(within(dialog()).queryByText(t("passkeySessionWarning"))).not.toBeInTheDocument();
    fireEvent.change(passwordField(), { target: { value: freshPassword() } });
    await press(t("continueButton"), dialog());
    await screen.findByRole("heading", { name: t("createPasskeyHeading") });
    expect(mockRemove).not.toHaveBeenCalled();

    await press(tc("cancel"));
    await press(t("removeButton"), row("Phone"));
    expect(dialog()).toHaveTextContent("Phone");
    expect(dialog()).not.toHaveTextContent("Laptop");
    fireEvent.change(passwordField(), { target: { value: freshPassword() } });
    await press(t("removePasskeyButton"), dialog());
    expect(mockRemove).toHaveBeenCalledExactlyOnceWith(phone.id, expect.any(String));
  });

  it("clears the typed proof as the step-up is sent, so a refused one is typed again", async () => {
    await renderAccount({ enabled: true, passkeys: [passkey()] });
    mockStepUp.mockRejectedValueOnce(new ApiError(400, "Users.CurrentPasswordIncorrect", "The current password is incorrect."));
    await press(t("removeButton"), section());
    fireEvent.change(passwordField(), { target: { value: freshPassword() } });

    await press(t("removePasskeyButton"), dialog());

    expect(await within(dialog()).findByText("The current password is incorrect.")).toBeInTheDocument();
    expect(passwordField()).toHaveValue("");
  });
});

// #1466 review — the page's flow takes over the Security section, so the
// control that started it is gone when the user comes back; focus goes to
// the section's heading, as it does after the two-factor flow.
describe("focus after the passkey flow", () => {
  const toCreated = async () => {
    mockStart.mockResolvedValue({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockResolvedValue(credential().value);
    mockRegister.mockResolvedValueOnce(passkey({ name: "Phone" }));
    await toCreateStep();
    await press(t("createPasskeyButton"));
    await screen.findByRole("button", { name: t("doneButton") });
  };
  it.each([
    ["Cancel on the create step", async () => { await toCreateStep(); await press(tc("cancel")); }],
    ["Done on the created step", async () => { await toCreated(); await press(t("doneButton")); }],
    ["Back to Security on the unsupported step", async () => {
      vi.stubGlobal("PublicKeyCredential", undefined);
      await press(t("addPasskeyButton"), section());
      await press(t("backToSecurityButton"));
    }],
  ])("moves to the Security section's heading after %s", async (_, leave) => {
    await renderAccount({ enabled: true, passkeys: [] });
    await leave();
    await waitFor(() => expect(document.getElementById(SECURITY_SUMMARY_ID)).toHaveFocus());
  });

  // #1466 r1 (Gemini P2-3) — Set up leaves the flow and opens the step-up in
  // one click. Focus goes to the heading first, so the step-up returns it
  // there, and never back behind the open dialog.
  it("returns focus to the Security heading after Cancel on the step-up the unsupported step opened", async () => {
    vi.stubGlobal("PublicKeyCredential", undefined);
    await renderAccount({ enabled: true, passkeys: [] });
    await press(t("addPasskeyButton"), section());
    const heading = () => document.getElementById(SECURITY_SUMMARY_ID);
    const order: string[] = [];
    const record = (e: FocusEvent) => {
      const target = e.target as Element;
      order.push(target === heading() ? "heading" : target.closest("[role=dialog]") ? "dialog" : "other");
    };
    document.addEventListener("focusin", record);
    try {
      await press(t("setUpTitle"));
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(order).toContain("dialog");
      expect(order.slice(order.indexOf("dialog"))).not.toContain("heading");

      await press(tc("cancel"), dialog());
      await waitFor(() => expect(heading()).toHaveFocus());
    } finally {
      document.removeEventListener("focusin", record);
    }
  });

  it("leaves focus in the step-up when the unsupported step sets up the app", async () => {
    vi.stubGlobal("PublicKeyCredential", undefined);
    await renderAccount({ enabled: true, passkeys: [] });
    await press(t("addPasskeyButton"), section());
    await press(t("setUpTitle"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(dialog()).toContainElement(document.activeElement as HTMLElement);
  });
});

// #1466 r1 (Opus P3-1) — the closing dialog keeps its form through the fade,
// but only an open one acts: a submit from it sends nothing.
it("sends nothing from a Remove dialog that is closing", async () => {
  await renderAccount({ enabled: true, passkeys: [passkey({ name: "Laptop" })] });
  await press(t("removeButton"), section());
  await press(tc("cancel"), dialog());

  const closing = screen.getByRole("dialog", { hidden: true });
  fireEvent.change(closing.querySelector("input[type=password]")!, { target: { value: freshPassword() } });
  await act(async () => { fireEvent.submit(closing.querySelector("form") ?? closing.closest("form")!); });
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

  expect(mockStepUp).not.toHaveBeenCalled();
  expect(mockRemove).not.toHaveBeenCalled();
});

// #1466 review — a closing dialog keeps its words through the exit fade.
it("keeps the Remove dialog's words while it closes", async () => {
  await renderAccount({ enabled: true, passkeys: [passkey({ name: "Laptop" })] });
  await press(t("removeButton"), section());
  await press(tc("cancel"), dialog());

  const closing = screen.getByRole("dialog", { hidden: true });
  for (const words of [t("removePasskeyTitle"), "Laptop", t("removePasskeyBody"), t("passkeySessionWarning"), t("removePasskeyButton")])
    expect(closing).toHaveTextContent(words);
});

describe("more of what the screens say", () => {
  it("says the sign-in changed when the registration was refused as superseded", async () => {
    await renderAccount({ enabled: true, passkeys: [] });
    mockStart.mockResolvedValue({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockResolvedValue(credential().value);
    mockRegister.mockRejectedValueOnce(await parseError(new Response(
      JSON.stringify({ title: "Auth.CredentialsSuperseded", detail: "Your credentials changed." }), { status: 401 })));

    await toCreateStep();
    await press(t("createPasskeyButton"));

    expect(await screen.findByText(i18n.t("errors:Auth.CredentialsSuperseded"))).toBeInTheDocument();
  });

  it.each([[UNENROLLED, true], [ENROLLED, false]] as const)(
    "offers the app's set-up on the unsupported screen only without the app (%o)", async (token, offered) => {
      vi.stubGlobal("PublicKeyCredential", undefined);
      if (token === ENROLLED) vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 0 });
      await renderAccount({ enabled: true, passkeys: [] }, token);

      await press(t("addPasskeyButton"), section());
      await screen.findByRole("heading", { name: t("passkeyUnsupportedHeading") });

      expect(screen.queryByRole("button", { name: t("setUpTitle") }) !== null).toBe(offered);
    });

  it("reads the list again after a rename", async () => {
    const key = passkey({ name: "Laptop" });
    await renderAccount({ enabled: true, passkeys: [key] });
    mockRename.mockResolvedValueOnce(undefined);
    mockList.mockResolvedValue({ enabled: true, passkeys: [{ ...key, name: "Office laptop" }] });

    await press(t("renameButton"), section());
    fireEvent.change(within(dialog()).getByLabelText(new RegExp(t("passkeyNameLabel"))), { target: { value: "Office laptop" } });
    await press(t("saveNameButton"), dialog());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(await within(section()).findByRole("heading", { name: "Office laptop" })).toBeInTheDocument();
  });
});

// r2 (Fable G4 and X7).
describe("after a refusal", () => {
  it("keeps the grant after a browser error other than a cancel", async () => {
    await renderAccount({ enabled: true, passkeys: [] });
    const proof = grant();
    mockStepUp.mockResolvedValueOnce(proof);
    mockStart.mockImplementation(async () => ({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON }));
    create.mockRejectedValueOnce(new DOMException("blocked", "SecurityError"));

    await toCreateStep();
    await press(t("createPasskeyButton"));
    expect(await screen.findByText(t("passkeyFailed"))).toBeInTheDocument();
    create.mockResolvedValueOnce(credential().value);
    mockRegister.mockResolvedValueOnce(passkey());
    await press(t("createPasskeyButton"));

    expect(mockStepUp).toHaveBeenCalledTimes(1);
    expect(mockRegister).toHaveBeenCalledWith(expect.anything(), proof.token);
  });

  it("clears the old refusal when Start again returns to the create step", async () => {
    await renderAccount({ enabled: true, passkeys: [] });
    mockStart.mockResolvedValue({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockResolvedValue(credential().value);
    mockRegister.mockRejectedValueOnce(new ApiError(400, "Auth.PasskeyRefused", i18n.t("errors:Auth.PasskeyRefused")));

    await toCreateStep();
    await press(t("createPasskeyButton"));
    expect(await screen.findByText(i18n.t("errors:Auth.PasskeyRefused"))).toBeInTheDocument();
    await press(t("startAgainButton"));
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
    await press(t("continueButton"), dialog());
    await screen.findByRole("button", { name: t("createPasskeyButton") });

    expect(screen.queryByText(i18n.t("errors:Auth.PasskeyRefused"))).not.toBeInTheDocument();
  });

  it("reads the list again after a removal", async () => {
    const key = passkey({ name: "Laptop" });
    await renderAccount({ enabled: true, passkeys: [key] });
    mockRemove.mockResolvedValueOnce(undefined);
    mockList.mockResolvedValue({ enabled: true, passkeys: [] });

    await press(t("removeButton"), section());
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
    await press(t("removePasskeyButton"), dialog());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(await within(section()).findByText(t("passkeysEmpty"))).toBeInTheDocument();
  });
});

describe("Owner last passkey, one-passkey suggestion and passkey step-up (#1443)", () => {
  const OWNER = { sub: "u1", role: "Admin" };
  const OWNER_PASSKEY = { ...OWNER, passkey: "true" };
  const DEADLINE = new Date(Date.now() + 86_400_000).toISOString();

  it("hides Remove and shows the explanation on an Owner's last passkey while requiredBy is set", async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: false, recoveryCodesLeft: 0, requiredBy: DEADLINE, passkeys: 1 });
    await renderAccount({ enabled: true, passkeys: [passkey({ name: "Phone" })] }, OWNER_PASSKEY);

    expect(within(section()).queryByRole("button", { name: t("removeButton") })).not.toBeInTheDocument();
    expect(within(section()).getByText(t("passkeyLastFactor"))).toBeInTheDocument();
    expect(within(section()).getByRole("button", { name: t("renameButton") })).toBeEnabled();
  });

  it("does not advise setting up the authenticator app at this address when passkeys are off for a passkey-only Owner", async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: false, recoveryCodesLeft: 0, requiredBy: DEADLINE, passkeys: 1 });
    await renderAccount({ enabled: false, passkeys: [passkey({ name: "Phone" })] }, OWNER_PASSKEY);

    expect(within(section()).queryByRole("button", { name: t("removeButton") })).not.toBeInTheDocument();
    expect(within(section()).getByText(t("passkeyLastFactorOff"))).toBeInTheDocument();
    expect(within(section()).queryByText(/set up the authenticator app/i)).not.toBeInTheDocument();
    expect(within(section()).queryByRole("note")).not.toBeInTheDocument();

    // Clicking Set up confirms step-up is unavailable at this address (button disabled).
    await press(t("setUpButton"));
    expect(within(dialog()).getByRole("note")).toHaveTextContent(i18n.t("auth:passkeyStepUpOff"));
    expect(within(dialog()).getByRole("button", { name: t("continueButton") })).toBeDisabled();
  });

  it("keeps Remove available when the Owner has 2 passkeys, or has the app on, or when requiredBy is absent", async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: false, recoveryCodesLeft: 0, requiredBy: DEADLINE, passkeys: 2 });
    await renderAccount({ enabled: true, passkeys: [passkey({ name: "A" }), passkey({ name: "B" })] }, OWNER_PASSKEY);
    expect(within(section()).getAllByRole("button", { name: t("removeButton") })).toHaveLength(2);
    cleanup();

    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, requiredBy: DEADLINE, passkeys: 1 });
    await renderAccount({ enabled: true, passkeys: [passkey({ name: "A" })] }, { ...OWNER_PASSKEY, two_factor: "true" });
    expect(within(section()).getByRole("button", { name: t("removeButton") })).toBeEnabled();
    cleanup();

    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: false, recoveryCodesLeft: 0, passkeys: 1 });
    await renderAccount({ enabled: true, passkeys: [passkey({ name: "A" })] }, OWNER_PASSKEY);
    expect(within(section()).getByRole("button", { name: t("removeButton") })).toBeEnabled();
  });

  it("maps stale 409 Auth.LastFactor to passkeyLastFactor when on and passkeyLastFactorOff when off", async () => {
    const lastFactorError = async () => parseError(new Response(
      JSON.stringify({ title: "Auth.LastFactor", detail: "Last factor." }),
      { status: 409, headers: { "Content-Type": "application/problem+json" } },
    ));
    const key = passkey({ name: "Phone" });
    await renderAccount({ enabled: true, passkeys: [key] }, OWNER);
    mockRemove.mockRejectedValueOnce(await lastFactorError());

    await press(t("removeButton"), section());
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
    await press(t("removePasskeyButton"), dialog());

    expect(await within(dialog()).findByText(t("passkeyLastFactor"))).toBeInTheDocument();
    cleanup();

    await renderAccount({ enabled: false, passkeys: [key] }, OWNER);
    mockRemove.mockRejectedValueOnce(await lastFactorError());

    await press(t("removeButton"), section());
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
    await press(t("removePasskeyButton"), dialog());

    expect(await within(dialog()).findByText(t("passkeyLastFactorOff"))).toBeInTheDocument();
    expect(within(dialog()).queryByText(/another passkey/i)).not.toBeInTheDocument();
    expect(within(dialog()).queryByText(/set up the authenticator app/i)).not.toBeInTheDocument();
  });

  it("shows the backup suggestion for an Owner with 1 passkey and no app when passkeys are on, and omits it when passkeys are off", async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: false, recoveryCodesLeft: 0, passkeys: 1 });
    await renderAccount({ enabled: true, passkeys: [passkey({ name: "Phone" })] }, OWNER_PASSKEY);
    expect(within(section()).getByText(t("passkeyBackupSuggestion"))).toBeInTheDocument();
    cleanup();

    await renderAccount({ enabled: false, passkeys: [passkey({ name: "Phone" })] }, OWNER_PASSKEY);
    expect(within(section()).queryByText(t("passkeyBackupSuggestion"))).not.toBeInTheDocument();
    expect(within(section()).queryByRole("note")).not.toBeInTheDocument();
    cleanup();

    // Not shown for a non-Owner (Manager or Worker)
    await renderAccount({ enabled: true, passkeys: [passkey({ name: "Phone" })] }, { sub: "u1", role: "Manager", passkey: "true" });
    expect(within(section()).queryByText(t("passkeyBackupSuggestion"))).not.toBeInTheDocument();
    cleanup();

    // Not shown when the Owner has 2 passkeys
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: false, recoveryCodesLeft: 0, passkeys: 2 });
    await renderAccount({ enabled: true, passkeys: [passkey({ name: "A" }), passkey({ name: "B" })] }, OWNER_PASSKEY);
    expect(within(section()).queryByText(t("passkeyBackupSuggestion"))).not.toBeInTheDocument();
  });

  it("Add passkey confirms in one step with a passkey keeping Continue label", async () => {
    const answer = passkeyAnswer();
    vi.mocked(assertStepUpPasskey).mockResolvedValueOnce(answer);
    await renderAccount({ enabled: true, passkeys: [passkey({ name: "Phone" })] }, OWNER_PASSKEY);

    await press(t("addPasskeyButton"), section());
    expect(within(dialog()).getByText(i18n.t("auth:passkeyStepUpIntro"))).toBeInTheDocument();
    await press(t("continueButton"), dialog());

    expect(mockStepUp).toHaveBeenCalledWith({ passkey: answer });
    expect(await screen.findByRole("heading", { name: t("createPasskeyHeading") })).toBeInTheDocument();
  });

  it("refreshes session tokens after registering a first passkey beside an existing authenticator app", async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 0 });
    vi.mocked(refreshTokens).mockResolvedValue("fresh-at");
    mockStart.mockResolvedValueOnce({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
    create.mockResolvedValueOnce(credential().value);
    mockRegister.mockResolvedValueOnce(passkey({ name: "Phone" }));

    await renderAccount({ enabled: true, passkeys: [] }, ENROLLED);
    await press(t("addPasskeyButton"), section());
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
    fireEvent.change(within(dialog()).getByLabelText(/Authenticator or recovery code/), { target: { value: freshCode() } });
    await press(t("continueButton"), dialog());
    await press(t("createPasskeyButton"));

    expect(await screen.findByRole("heading", { name: t("passkeyCreatedHeading") })).toBeInTheDocument();
    expect(refreshTokens).toHaveBeenCalledTimes(1);
  });

  it("disables Remove on an Owner's last passkey while two-factor status is loading or reloading after Turn off", async () => {
    vi.mocked(getTwoFactorStatus).mockImplementationOnce(() => new Promise(() => {}));
    mockList.mockResolvedValue({ enabled: true, passkeys: [passkey({ name: "Phone" })] });
    renderWithProviders(<AccountPage />, { token: OWNER_PASSKEY, farm: FARM });
    await screen.findByText("Phone");
    expect(within(section()).getByRole("button", { name: t("removeButton") })).toBeDisabled();
    cleanup();

    // After turning the authenticator app off, Remove stays disabled while status reloads.
    let resolveReload!: (v: { enabled: boolean; recoveryCodesLeft: number; passkeys: number; requiredBy: string }) => void;
    vi.mocked(getTwoFactorStatus)
      .mockResolvedValueOnce({ enabled: true, recoveryCodesLeft: 5, passkeys: 1, requiredBy: "2099-01-01T00:00:00Z" })
      .mockImplementationOnce(() => new Promise((r) => { resolveReload = r; }));
    vi.mocked(assertStepUpPasskey).mockResolvedValueOnce(passkeyAnswer());
    vi.mocked(turnOffTwoFactor).mockResolvedValueOnce(undefined);

    await renderAccount({ enabled: true, passkeys: [passkey({ name: "Phone" })] }, { ...OWNER_PASSKEY, two_factor: "true" });
    await press(t("turnOffButton"));
    await press(t("turnOffButton"), dialog());
    await waitFor(() => expect(turnOffTwoFactor).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(within(section()).getByRole("button", { name: t("removeButton") })).toBeDisabled();

    await act(async () => { resolveReload({ enabled: false, recoveryCodesLeft: 0, passkeys: 1, requiredBy: "2099-01-01T00:00:00Z" }); });
    await waitFor(() => expect(within(section()).queryByRole("button", { name: t("removeButton") })).not.toBeInTheDocument());
  });

  it("keeps Remove disabled on an Owner's last passkey when GET /auth/two-factor fails to load", async () => {
    vi.mocked(getTwoFactorStatus).mockRejectedValueOnce(new Error("network"));
    mockList.mockResolvedValue({ enabled: true, passkeys: [passkey({ name: "Phone" })] });
    renderWithProviders(<AccountPage />, { token: OWNER_PASSKEY, farm: FARM });

    await screen.findByText("Phone");
    expect(await screen.findByText(t("statusLoadFailed"))).toBeInTheDocument();
    expect(within(section()).getByRole("button", { name: t("removeButton") })).toBeDisabled();
  });

  it("sends no removePasskey write when prove() returns null on live 404 Passkeys.Off", async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: true, recoveryCodesLeft: 5, passkeys: 1 });
    vi.mocked(assertStepUpPasskey).mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));

    await renderAccount({ enabled: true, passkeys: [passkey({ name: "Phone" })] }, { ...OWNER_PASSKEY, two_factor: "true" });
    await press(t("removeButton"), section());
    await press(t("removePasskeyButton"), dialog());

    expect(mockRemove).not.toHaveBeenCalled();
  });

  it("hides Add passkey and Rename and switches to off wording after a live 404 Passkeys.Off on Account", async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({
      enabled: true, recoveryCodesLeft: 5, passkeys: 1, requiredBy: "2099-01-01T00:00:00Z",
    });
    vi.mocked(assertStepUpPasskey).mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));

    await renderAccount({ enabled: true, passkeys: [passkey({ name: "Phone" })] }, { ...OWNER_PASSKEY, two_factor: "true" });
    expect(within(section()).getByRole("button", { name: t("addPasskeyButton") })).toBeEnabled();
    expect(within(section()).getByRole("button", { name: t("renameButton") })).toBeEnabled();

    await press(t("turnOffButton"));
    await press(t("turnOffButton"), dialog());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(screen.queryByRole("button", { name: t("turnOffButton") })).not.toBeInTheDocument();
    expect(within(section()).queryByRole("button", { name: t("addPasskeyButton") })).not.toBeInTheDocument();
    expect(within(section()).queryByRole("button", { name: t("renameButton") })).not.toBeInTheDocument();
    expect(within(section()).getByText(t("passkeysOffHint"))).toBeInTheDocument();
  });

  it.each(["start", "register"] as const)(
    "ends the passkey flow and turns every passkey offer off on Account after a live 404 Passkeys.Off from %s registration",
    async (stage) => {
      vi.mocked(getTwoFactorStatus).mockResolvedValue({
        enabled: true, recoveryCodesLeft: 5, passkeys: 1,
      });
      vi.mocked(assertStepUpPasskey).mockResolvedValueOnce(passkeyAnswer());
      if (stage === "start") {
        mockStart.mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));
      } else {
        mockStart.mockResolvedValueOnce({ ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialCreationOptionsJSON });
        create.mockResolvedValueOnce(credential().value);
        mockRegister.mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));
      }

      await renderAccount({ enabled: true, passkeys: [passkey({ name: "Phone" })] }, { ...OWNER_PASSKEY, two_factor: "true" });
      await press(t("addPasskeyButton"), section());
      await press(t("continueButton"), dialog());
      await screen.findByRole("heading", { name: t("createPasskeyHeading") });

      await press(t("createPasskeyButton"));
      await waitFor(() => expect(screen.queryByRole("heading", { name: t("createPasskeyHeading") })).not.toBeInTheDocument());
      expect(screen.queryByRole("button", { name: t("startAgainButton") })).not.toBeInTheDocument();
      expect(within(section()).queryByRole("button", { name: t("addPasskeyButton") })).not.toBeInTheDocument();
      expect(within(section()).queryByRole("button", { name: t("renameButton") })).not.toBeInTheDocument();
      expect(within(section()).getByText(t("passkeysOffHint"))).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: t("turnOffButton") })).not.toBeInTheDocument();
    },
  );

  it("closes an open Add passkey dialog on live 404 Passkeys.Off while keeping Remove working with password and code", async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({
      enabled: true, recoveryCodesLeft: 5, passkeys: 1,
    });
    vi.mocked(assertStepUpPasskey).mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));

    await renderAccount({ enabled: true, passkeys: [passkey({ name: "Phone" })] }, { ...OWNER_PASSKEY, two_factor: "true" });
    await press(t("addPasskeyButton"), section());
    await press(t("continueButton"), dialog());

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: t("createPasskeyHeading") })).not.toBeInTheDocument();
    expect(document.getElementById(SECURITY_SUMMARY_ID)).toHaveFocus();
    expect(within(section()).queryByRole("button", { name: t("addPasskeyButton") })).not.toBeInTheDocument();
    expect(within(section()).queryByRole("button", { name: t("renameButton") })).not.toBeInTheDocument();
    expect(within(section()).getByText(t("passkeysOffHint"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("turnOffButton") })).not.toBeInTheDocument();

    // Remove still works with password + code even when passkeys are off.
    mockRemove.mockResolvedValueOnce(undefined);
    await press(t("removeButton"), section());
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
    fireEvent.change(within(dialog()).getByLabelText(/Authenticator or recovery code/), { target: { value: freshCode() } });
    await press(t("removePasskeyButton"), dialog());
    await waitFor(() => expect(mockRemove).toHaveBeenCalledOnce());
  });

  it("latches Change password and the Security section off on Account when change-password hits live 404 Passkeys.Off", async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({
      enabled: true, recoveryCodesLeft: 5, passkeys: 1, requiredBy: "2099-01-01T00:00:00Z",
    });
    vi.mocked(assertStepUpPasskey).mockResolvedValueOnce(passkeyAnswer());
    vi.mocked(changePassword).mockRejectedValueOnce(new ApiError(404, "Passkeys.Off", "Passkeys are off."));

    await renderAccount({ enabled: true, passkeys: [passkey({ name: "Phone" })] }, { ...OWNER_PASSKEY, two_factor: "true" });
    expect(screen.getByText(t("changePasswordPasskeyHint"))).toBeInTheDocument();
    expect(screen.queryByLabelText(/Authenticator code or recovery code/)).not.toBeInTheDocument();

    const next = freshPassword();
    fireEvent.change(screen.getByLabelText(/Current password/), { target: { value: freshPassword() } });
    fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: next } });
    fireEvent.change(screen.getByLabelText(/Confirm new password/), { target: { value: next } });
    const submitButton = screen.getAllByRole("button", { name: t("changePasswordHeading") })
      .find((b) => !b.hasAttribute("aria-expanded"))!;
    await act(async () => { fireEvent.click(submitButton); });

    await waitFor(() => expect(screen.queryByText(t("changePasswordPasskeyHint"))).not.toBeInTheDocument());
    expect(screen.getByLabelText(/Authenticator code or recovery code/)).toBeInTheDocument();
    expect(within(section()).queryByRole("button", { name: t("addPasskeyButton") })).not.toBeInTheDocument();
    expect(within(section()).queryByRole("button", { name: t("renameButton") })).not.toBeInTheDocument();
    expect(within(section()).getByText(t("passkeysOffHint"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("turnOffButton") })).not.toBeInTheDocument();
    expect(screen.getByText(t("turnOffRequiredPasskeysOff"))).toBeInTheDocument();
  });
});
