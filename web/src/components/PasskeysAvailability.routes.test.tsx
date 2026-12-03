import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { getTwoFactorStatus, listMyConnectedApps, listPasskeys } from "../api/cluckwork";
import type { PasskeyList } from "../api/cluckwork";
import { AuthContext } from "../auth/AuthContext";
import { FarmContext } from "../farm/FarmContext";
import { MeContext } from "../session/SessionContext";
import { RecoveryCodesProvider } from "../routes/account/recoveryCodes";
import { AccountPage } from "../routes/AccountPage";
import { TwoFactorDeadlineBanner } from "../routes/TwoFactorDeadlineBanner";
import { PasskeysAvailabilityProvider, usePasskeysAvailability } from "./PasskeysAvailability";
import { usePasskeysEnabled } from "./usePasskeysEnabled";
import { farmState } from "../test/fixtures";
import { stubPublicKeyCredential } from "../test/passkeys";
import i18n from "../i18n";

vi.mock("../api/cluckwork", async (importOriginal) => ({
  ...await importOriginal<typeof import("../api/cluckwork")>(),
  getTwoFactorStatus: vi.fn(),
  listMyConnectedApps: vi.fn(),
  listPasskeys: vi.fn(),
}));

const mockListPasskeys = vi.mocked(listPasskeys);
const mockStatus = vi.mocked(getTwoFactorStatus);

function makeAuthValue(overrides: Record<string, unknown> = {}) {
  return {
    isAuthenticated: true,
    isLoading: false,
    isAdmin: true,
    role: "Admin",
    userId: "u1",
    twoFactor: false,
    hasPasskey: false,
    credentialKey: "u1:1",
    mustChangePassword: false,
    mustEnrolTwoFactor: false,
    passkeySuggestionPending: false,
    unauthenticatedReason: null,
    login: vi.fn(),
    completeSecondFactor: vi.fn(),
    passkeyLogin: vi.fn(),
    logout: vi.fn(),
    setMustEnrolTwoFactor: vi.fn(),
    clearPasskeySuggestion: vi.fn(),
    ...overrides,
  } as React.ComponentProps<typeof AuthContext.Provider>["value"];
}

function Providers({ auth, children }: { auth: ReturnType<typeof makeAuthValue>; children: ReactNode }) {
  return (
    <MemoryRouter initialEntries={["/account"]}>
      <AuthContext.Provider value={auth}>
        <RecoveryCodesProvider>
          <PasskeysAvailabilityProvider>
            <MeContext.Provider value={{
              id: "u1", email: "owner@farm.test", name: "Owner", role: "Admin", language: null, preferredStepperUnit: null,
            }}>
              <FarmContext.Provider value={farmState()}>{children}</FarmContext.Provider>
            </MeContext.Provider>
          </PasskeysAvailabilityProvider>
        </RecoveryCodesProvider>
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  stubPublicKeyCredential(true);
  vi.mocked(listMyConnectedApps).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PasskeysAvailability cross-route single-owner invariants (#1443)", () => {
  it("applies a live 404 Passkeys.Off recorded on another route immediately on AccountPage even when listPasskeys fails", async () => {
    const auth = makeAuthValue({ twoFactor: true, hasPasskey: true });
    mockStatus.mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 1, requiredBy: "2099-01-01T00:00:00Z" });
    mockListPasskeys
      .mockResolvedValueOnce({ enabled: true, passkeys: [] })
      .mockRejectedValueOnce(new Error("500"));

    let triggerOff!: () => void;
    function UsersSim() {
      const { markPasskeysOff } = usePasskeysEnabled();
      triggerOff = markPasskeysOff;
      return <div>users-route</div>;
    }

    function AppSim({ route }: { route: "users" | "account" }) {
      return route === "users" ? <UsersSim /> : <AccountPage />;
    }

    const view = render(<Providers auth={auth}><AppSim route="users" /></Providers>);
    await waitFor(() => expect(mockListPasskeys).toHaveBeenCalledTimes(1));
    act(() => triggerOff());

    view.rerender(<Providers auth={auth}><AppSim route="account" /></Providers>);
    await screen.findByText(i18n.t("account:passkeysLoadFailed"));

    expect(screen.queryByText(i18n.t("account:changePasswordPasskeyHint"))).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: i18n.t("account:turnOffButton") })).not.toBeInTheDocument();
    expect(screen.getByText(i18n.t("account:turnOffRequiredPasskeysOff"))).toBeInTheDocument();
  });

  it("keeps passkeys off on AccountPage after a live 404 while listPasskeys loads, if it resolves enabled: true, and back on Dashboard", async () => {
    const auth = makeAuthValue({ twoFactor: false, hasPasskey: true });
    const deadlineStatus = {
      enabled: false,
      recoveryCodesLeft: 0,
      passkeys: 0,
      requiredBy: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    };
    mockStatus.mockResolvedValue(deadlineStatus);

    let resolveAccountList!: (v: PasskeyList) => void;
    mockListPasskeys
      .mockResolvedValueOnce({ enabled: true, passkeys: [] })
      .mockImplementationOnce(() => new Promise((r) => { resolveAccountList = r; }));

    let triggerOff!: () => void;
    function UsersSim() {
      const { markPasskeysOff } = usePasskeysEnabled();
      triggerOff = markPasskeysOff;
      return <div>users-route</div>;
    }

    function AppSim({ route }: { route: "users" | "account" | "dashboard" }) {
      if (route === "users") return <UsersSim />;
      if (route === "account") return <AccountPage />;
      return <TwoFactorDeadlineBanner status={deadlineStatus} />;
    }

    const view = render(<Providers auth={auth}><AppSim route="users" /></Providers>);
    await waitFor(() => expect(mockListPasskeys).toHaveBeenCalledTimes(1));
    act(() => triggerOff());

    // Navigate to Account while listPasskeys is still pending.
    view.rerender(<Providers auth={auth}><AppSim route="account" /></Providers>);
    await waitFor(() => expect(mockListPasskeys).toHaveBeenCalledTimes(2));
    const deadlineNote = () =>
      screen.queryAllByRole("note").find((n) => within(n).queryByRole("button") !== null) ?? null;
    await waitFor(() =>
      expect(deadlineNote()).toHaveTextContent("Every Owner must use two-factor authentication."),
    );
    expect(screen.queryByText(i18n.t("account:changePasswordPasskeyHint"))).not.toBeInTheDocument();

    // Even if Account's listPasskeys answers enabled: true, live 404 still wins for this session.
    await act(async () => { resolveAccountList({ enabled: true, passkeys: [] }); });
    expect(deadlineNote()).toHaveTextContent("Every Owner must use two-factor authentication.");
    expect(screen.queryByRole("button", { name: i18n.t("account:addPasskeyButton") })).not.toBeInTheDocument();
    expect(screen.queryByText(i18n.t("account:changePasswordPasskeyHint"))).not.toBeInTheDocument();

    // Back on Dashboard in the same session, banner still agrees (two-factor-only).
    view.rerender(<Providers auth={auth}><AppSim route="dashboard" /></Providers>);
    expect(deadlineNote()).toHaveTextContent("Every Owner must use two-factor authentication.");
  });

  it("applies a live 404 Passkeys.Off recorded on Account immediately to usePasskeysEnabled on Users/Connect with 0 extra reads", async () => {
    const auth = makeAuthValue({ twoFactor: true, hasPasskey: true });
    let triggerOff!: () => void;
    let usersPasskeysOff: boolean | undefined;

    function AccountSim() {
      const { recordOff } = usePasskeysAvailability();
      triggerOff = recordOff;
      return null;
    }
    function UsersSim() {
      usersPasskeysOff = usePasskeysEnabled().passkeysOff;
      return null;
    }
    function Switcher({ route }: { route: "account" | "users" }) {
      return route === "account" ? <AccountSim /> : <UsersSim />;
    }

    const view = render(<Providers auth={auth}><Switcher route="account" /></Providers>);
    act(() => triggerOff());
    view.rerender(<Providers auth={auth}><Switcher route="users" /></Providers>);
    await Promise.resolve();

    expect(usersPasskeysOff).toBe(true);
    expect(mockListPasskeys).not.toHaveBeenCalled();
  });

  it("reuses Dashboard's cached enabled: false on Users/Connect with 0 second reads and immediate passkeysOff: true", async () => {
    const auth = makeAuthValue({ twoFactor: false, hasPasskey: true });
    const deadlineStatus = {
      enabled: false,
      recoveryCodesLeft: 0,
      passkeys: 0,
      requiredBy: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    };
    mockListPasskeys.mockResolvedValueOnce({ enabled: false, passkeys: [] });

    let usersPasskeysOff: boolean | undefined;
    function UsersSim() {
      usersPasskeysOff = usePasskeysEnabled().passkeysOff;
      return null;
    }
    function Switcher({ route }: { route: "dashboard" | "users" }) {
      return route === "dashboard" ? <TwoFactorDeadlineBanner status={deadlineStatus} /> : <UsersSim />;
    }

    const view = render(<Providers auth={auth}><Switcher route="dashboard" /></Providers>);
    await screen.findByRole("note");
    expect(mockListPasskeys).toHaveBeenCalledTimes(1);

    view.rerender(<Providers auth={auth}><Switcher route="users" /></Providers>);
    await Promise.resolve();

    expect(usersPasskeysOff).toBe(true);
    expect(mockListPasskeys).toHaveBeenCalledTimes(1);
  });

  it("keeps passkeys off when an in-flight listPasskeys started before a live 404 resolves enabled: true afterwards", async () => {
    const auth = makeAuthValue({ twoFactor: true, hasPasskey: true });
    let resolveInFlight!: (v: PasskeyList) => void;
    mockListPasskeys.mockImplementationOnce(() => new Promise((r) => { resolveInFlight = r; }));

    let enabled: boolean | null | undefined;
    let passkeysOff: boolean | undefined;
    let markOff!: () => void;

    function Probe() {
      enabled = usePasskeysAvailability().enabled;
      const u = usePasskeysEnabled();
      passkeysOff = u.passkeysOff;
      markOff = u.markPasskeysOff;
      return null;
    }

    render(<Providers auth={auth}><Probe /></Providers>);
    await waitFor(() => expect(mockListPasskeys).toHaveBeenCalledTimes(1));

    act(() => markOff());
    expect(enabled).toBe(false);
    expect(passkeysOff).toBe(true);

    await act(async () => { resolveInFlight({ enabled: true, passkeys: [] }); });
    expect(enabled).toBe(false);
    expect(passkeysOff).toBe(true);
  });

  it("keeps Add passkey and Rename hidden through a credential change after a live 404 while Account's passkey list reloads, and starts fresh after sign-out/sign-in", async () => {
    const pk1 = { id: "pk-1", name: "Laptop", createdAt: "2026-01-01T00:00:00Z", lastUsedAt: null, synced: false, address: null };
    const pk2 = { id: "pk-2", name: "Phone", createdAt: "2026-01-02T00:00:00Z", lastUsedAt: null, synced: false, address: null };
    mockStatus.mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 2 });
    let resolveReload!: (v: PasskeyList) => void;
    mockListPasskeys
      .mockResolvedValueOnce({ enabled: true, passkeys: [pk1, pk2] })
      .mockImplementationOnce(() => new Promise((r) => { resolveReload = r; }));

    let triggerOff!: () => void;
    function AccountWithTrigger() {
      triggerOff = usePasskeysAvailability().recordOff;
      return <AccountPage />;
    }

    const auth1 = makeAuthValue({ twoFactor: true, hasPasskey: true, userId: "u1", credentialKey: "u1:1" });
    const view = render(<Providers auth={auth1}><AccountWithTrigger /></Providers>);
    await screen.findByText("Laptop");
    expect(screen.getByRole("button", { name: i18n.t("account:addPasskeyButton") })).toBeEnabled();

    act(() => triggerOff());
    expect(screen.queryByRole("button", { name: i18n.t("account:addPasskeyButton") })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: i18n.t("account:renameButton") })).not.toBeInTheDocument();
    expect(screen.getByText(i18n.t("account:passkeysOffHint"))).toBeInTheDocument();

    // Credential change (e.g. password change or passkey removal) reloads the list; PasskeysSection must stay off.
    const auth2 = makeAuthValue({ twoFactor: true, hasPasskey: true, userId: "u1", credentialKey: "u1:2" });
    view.rerender(<Providers auth={auth2}><AccountWithTrigger /></Providers>);
    await waitFor(() => expect(mockListPasskeys).toHaveBeenCalledTimes(2));

    expect(screen.queryByRole("button", { name: i18n.t("account:addPasskeyButton") })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: i18n.t("account:renameButton") })).not.toBeInTheDocument();
    expect(screen.getByText(i18n.t("account:passkeysOffHint"))).toBeInTheDocument();

    await act(async () => { resolveReload({ enabled: true, passkeys: [pk1] }); });
    expect(screen.queryByRole("button", { name: i18n.t("account:addPasskeyButton") })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: i18n.t("account:renameButton") })).not.toBeInTheDocument();

    // Sign-out and sign-in as another user starts with no kept 404.
    mockListPasskeys.mockResolvedValueOnce({ enabled: true, passkeys: [] });
    view.rerender(<Providers auth={makeAuthValue({ isAuthenticated: false, userId: null, credentialKey: null })}><AccountWithTrigger /></Providers>);
    view.rerender(<Providers auth={makeAuthValue({ isAuthenticated: true, userId: "u2", credentialKey: "u2:1" })}><AccountWithTrigger /></Providers>);
    await waitFor(() => expect(screen.getByRole("button", { name: i18n.t("account:addPasskeyButton") })).toBeEnabled());
  });

  it("keeps Add passkey and Rename visible without flicker across an ordinary credential change when passkeys are on", async () => {
    const pk1 = { id: "pk-1", name: "Laptop", createdAt: "2026-01-01T00:00:00Z", lastUsedAt: null, synced: false, address: null };
    mockStatus.mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 1 });
    let resolveReload!: (v: PasskeyList) => void;
    mockListPasskeys
      .mockResolvedValueOnce({ enabled: true, passkeys: [pk1] })
      .mockImplementationOnce(() => new Promise((r) => { resolveReload = r; }));

    const view = render(<Providers auth={makeAuthValue({ twoFactor: true, hasPasskey: true, userId: "u1", credentialKey: "u1:1" })}><AccountPage /></Providers>);
    await screen.findByText("Laptop");
    expect(screen.getByRole("button", { name: i18n.t("account:addPasskeyButton") })).toBeEnabled();

    view.rerender(<Providers auth={makeAuthValue({ twoFactor: true, hasPasskey: true, userId: "u1", credentialKey: "u1:2" })}><AccountPage /></Providers>);
    await waitFor(() => expect(mockListPasskeys).toHaveBeenCalledTimes(2));

    expect(screen.getByRole("button", { name: i18n.t("account:addPasskeyButton") })).toBeEnabled();
    expect(screen.getByRole("button", { name: i18n.t("account:renameButton") })).toBeEnabled();
    expect(screen.getByText(i18n.t("account:passkeysHint"))).toBeInTheDocument();

    await act(async () => { resolveReload({ enabled: true, passkeys: [pk1] }); });
    expect(screen.getByRole("button", { name: i18n.t("account:addPasskeyButton") })).toBeEnabled();
  });

  it("hides user one's passkey rows immediately during an in-place user change while user two's list loads", async () => {
    const pkU1 = { id: "pk-u1", name: "Alice Laptop", createdAt: "2026-01-01T00:00:00Z", lastUsedAt: null, synced: false, address: null };
    const pkU2 = { id: "pk-u2", name: "Bob Key", createdAt: "2026-01-02T00:00:00Z", lastUsedAt: null, synced: false, address: null };
    mockStatus.mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 1 });
    let resolveU2!: (v: PasskeyList) => void;
    mockListPasskeys
      .mockResolvedValueOnce({ enabled: true, passkeys: [pkU1] })
      .mockImplementationOnce(() => new Promise((r) => { resolveU2 = r; }));

    const view = render(<Providers auth={makeAuthValue({ twoFactor: true, hasPasskey: true, userId: "u1", credentialKey: "u1:1" })}><AccountPage /></Providers>);
    await screen.findByText("Alice Laptop");
    expect(screen.getByRole("button", { name: i18n.t("account:renameButton") })).toBeEnabled();
    expect(screen.getByRole("button", { name: i18n.t("account:removeButton") })).toBeEnabled();

    view.rerender(<Providers auth={makeAuthValue({ twoFactor: false, hasPasskey: false, userId: "u2", credentialKey: "u2:1" })}><AccountPage /></Providers>);
    await waitFor(() => expect(mockListPasskeys).toHaveBeenCalledTimes(2));

    expect(screen.queryByText("Alice Laptop")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: i18n.t("account:renameButton") })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: i18n.t("account:removeButton") })).not.toBeInTheDocument();
    expect(screen.queryByText(i18n.t("account:passkeysOffHint"))).not.toBeInTheDocument();

    await act(async () => { resolveU2({ enabled: true, passkeys: [pkU2] }); });
    await screen.findByText("Bob Key");
    expect(screen.queryByText("Alice Laptop")).not.toBeInTheDocument();
  });

  it("hides user one's passkey rows immediately across a synchronous sign-out and sign-in as another user in one tick", async () => {
    const pkU1 = { id: "pk-u1", name: "Alice Laptop", createdAt: "2026-01-01T00:00:00Z", lastUsedAt: null, synced: false, address: null };
    mockStatus.mockResolvedValue({ enabled: true, recoveryCodesLeft: 10, passkeys: 1 });
    let resolveU2!: (v: PasskeyList) => void;
    mockListPasskeys
      .mockResolvedValueOnce({ enabled: true, passkeys: [pkU1] })
      .mockImplementationOnce(() => new Promise((r) => { resolveU2 = r; }));

    const view = render(<Providers auth={makeAuthValue({ twoFactor: true, hasPasskey: true, userId: "u1", credentialKey: "u1:1" })}><AccountPage /></Providers>);
    await screen.findByText("Alice Laptop");

    // Sign out without awaiting a microtask (AuthContext.onUnauthenticated flips
    // isAuthenticated false while keeping userId/credentialKey until next login):
    // user one's row must be gone on the signed-out render.
    view.rerender(<Providers auth={makeAuthValue({ isAuthenticated: false, userId: "u1", credentialKey: "u1:1" })}><AccountPage /></Providers>);
    expect(screen.queryByText("Alice Laptop")).not.toBeInTheDocument();

    // Immediately sign in as user two before any microtask settles: user one's row stays hidden while user two's list loads.
    view.rerender(<Providers auth={makeAuthValue({ isAuthenticated: true, userId: "u2", credentialKey: "u2:1" })}><AccountPage /></Providers>);
    await waitFor(() => expect(mockListPasskeys).toHaveBeenCalledTimes(2));

    expect(screen.queryByText("Alice Laptop")).not.toBeInTheDocument();
    expect(screen.queryByText(i18n.t("account:passkeysOffHint"))).not.toBeInTheDocument();

    await act(async () => { resolveU2({ enabled: true, passkeys: [] }); });
    await screen.findByText(i18n.t("account:passkeysEmpty"));
    expect(screen.queryByText("Alice Laptop")).not.toBeInTheDocument();
  });
});
