import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, fireEvent, act, render, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { ProtectedRoute } from "./ProtectedRoute";
import { UsersPage } from "./UsersPage";
import { renderWithProviders } from "../test/renderWithProviders";
import { listUsers, removeUserPasskeys, resetUserTwoFactor } from "../api/cluckwork";
import type { Me, User } from "../api/cluckwork";
import { ApiError, login, logout, stepUp } from "../api/client";
import { parseError } from "../api/errors";
import i18n from "../i18n";
import { AuthContext } from "../auth/AuthContext";
import { PasskeysAvailabilityProvider } from "../components/PasskeysAvailability";
import { FarmContext } from "../farm/FarmContext";
import { MeContext } from "../session/SessionContext";
import { farmState } from "../test/fixtures";
import { clearAccessToken, setAccessToken } from "../auth/tokenStore";
import { makeToken } from "../test/jwt";

// #1280 — an Owner resets another user's two-factor (#1274 decision 17, G5.2's
// SPA part). #1284 — and removes their passkeys, a separate action (record 1282
// decision 10). The step-up proof cases shared by every Users dialog run for
// both too, in UsersPage.test.tsx's #1279 caller table.

// Only the resets' paths run here; the other exports the page imports stay stubs.
vi.mock("../api/cluckwork", () => ({
  listUsers: vi.fn(),
  resetUserTwoFactor: vi.fn(),
  removeUserPasskeys: vi.fn(),
  listFlockAssignments: vi.fn(),
  listFlocks: vi.fn(),
  getFlock: vi.fn(),
}));
vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return { ...actual, stepUp: vi.fn() };
});

const mockListUsers = vi.mocked(listUsers);
const mockStepUp = vi.mocked(stepUp);

const PASSWORD = crypto.randomUUID();
const user = (id: string, email: string, twoFactorEnabled: boolean, passkeyCount = 0): User =>
  ({ id, email, displayName: null, role: "Worker", disabledAt: null, twoFactorEnabled, passkeyCount });
// The ADMIN token's sub is "u1", so SELF is the actor's own row. ENROLLED has
// both factors, so every kind is offered for it.
const ENROLLED = { ...user("u-e", "enrolled@farm.test", true, 2), displayName: "Ben" };
const UNENROLLED = user("u-n", "plain@farm.test", false);
const SELF = user("u1", "self@farm.test", true, 1);
const ADMIN = { sub: "u1", role: "Admin" };
const OWNER_ME: Me = {
  id: "u1", email: "owner@farm.test", name: null, role: "Admin", language: null, preferredStepperUnit: null,
};
const t = (key: string, options: Record<string, unknown> = {}) => i18n.t(key as "users:heading", options);

// Each kind as the page shows it: the inspector action, the dialog's title,
// warning and submit, the request, and the target once the factor is gone.
const KINDS = [
  {
    kind: "two-factor reset (#1280)",
    action: "reset two-factor",
    submit: "Reset two-factor",
    title: () => t("users:resetTwoFactorTitle"),
    warning: () => t("users:resetTwoFactorWarningBody"),
    note: false,
    send: () => vi.mocked(resetUserTwoFactor),
    done: "users:twoFactorResetMessage",
    notFound: "users:userNotFoundError",
    own: "Users.CannotResetOwnTwoFactor",
    cleared: { ...ENROLLED, twoFactorEnabled: false },
  },
  {
    kind: "passkey removal (#1284)",
    action: t("users:removePasskeysButton"),
    submit: t("users:removePasskeysSubmitButton"),
    title: () => t("users:removePasskeysTitle", { name: "Ben" }),
    warning: () => t("users:removePasskeysWarningBody", { count: 2 }),
    note: true,
    send: () => vi.mocked(removeUserPasskeys),
    done: "users:passkeysRemovedMessage",
    notFound: "users:userNotFoundError",
    own: "Users.CannotRemoveOwnPasskeys",
    cleared: { ...ENROLLED, passkeyCount: 0 },
  },
] as const;

const inspector = (email: string) => {
  fireEvent.click(screen.getByRole("row", { name: new RegExp(email) }));
  return within(screen.getByRole("region", { name: "User details" }));
};
const dialog = () => screen.getByRole("dialog");

beforeEach(() => {
  vi.clearAllMocks();
  mockListUsers.mockResolvedValue([ENROLLED, UNENROLLED, SELF]);
  mockStepUp.mockResolvedValue({ token: "grant-1280", expiresAt: "2026-01-01T00:05:00Z" });
  vi.mocked(resetUserTwoFactor).mockResolvedValue(undefined);
  vi.mocked(removeUserPasskeys).mockResolvedValue(undefined);
});

describe("UsersPage two-factor reset (#1280)", () => {
  const resetAction = (email: string) => inspector(email).queryByRole("button", { name: "reset two-factor" });

  it("offers the reset and enable, but not disable, for a disabled user with two-factor on", async () => {
    const disabled = { ...user("u-d", "disabled@farm.test", true), disabledAt: "2026-08-01T00:00:00Z" };
    mockListUsers.mockResolvedValue([ENROLLED, disabled, SELF]);
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(disabled.email);

    const actions = inspector(disabled.email);
    expect(actions.getByRole("button", { name: "reset two-factor" })).toBeInTheDocument();
    expect(actions.getByRole("button", { name: "enable" })).toBeInTheDocument();
    expect(actions.queryByRole("button", { name: "disable" })).not.toBeInTheDocument();
  });

  it("shows whether two-factor is on in the inspector", async () => {
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);

    expect(inspector(ENROLLED.email).getByText("On")).toBeInTheDocument();
    expect(inspector(UNENROLLED.email).getByText("Off")).toBeInTheDocument();
    expect(resetAction(ENROLLED.email)).toBeInTheDocument();
  });
});

describe("UsersPage passkey removal (#1284)", () => {
  it("shows the passkey count in the inspector, and sends the actor to Account for their own", async () => {
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);

    expect(inspector(ENROLLED.email).getByText(t("users:passkeysRegistered", { count: 2 }))).toBeInTheDocument();
    expect(inspector(UNENROLLED.email).getByText(t("users:passkeysNone"))).toBeInTheDocument();
    expect(inspector(ENROLLED.email).queryByText(t("users:ownPasskeysHint"))).not.toBeInTheDocument();
    expect(inspector(SELF.email).getByText(t("users:ownPasskeysHint"))).toBeInTheDocument();
  });

  it("names the one passkey in the singular", async () => {
    mockListUsers.mockResolvedValue([{ ...ENROLLED, passkeyCount: 1 }, UNENROLLED, SELF]);
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);
    fireEvent.click(inspector(ENROLLED.email).getByRole("button", { name: t("users:removePasskeysButton") }));

    expect(within(dialog()).getByText(t("users:removePasskeysWarningBody", { count: 1 }))).toBeInTheDocument();
  });
});

// r2 (Opus F02, Fable F3) — each kind is its own run scope and idempotency
// key, so a failed two-factor reset's kept key never reaches the passkey
// removal of the same user.
it("gives each kind its own idempotency key for the same user", async () => {
  vi.mocked(resetUserTwoFactor).mockRejectedValueOnce(new ApiError(500, "Server error", "boom"));
  renderWithProviders(<UsersPage />, { token: ADMIN });
  await screen.findByText(ENROLLED.email);
  const run = async (k: (typeof KINDS)[number]) => {
    fireEvent.click(inspector(ENROLLED.email).getByRole("button", { name: k.action }));
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: PASSWORD } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: k.submit })); });
  };

  await run(KINDS[0]);
  expect(await within(dialog()).findByText("boom")).toBeInTheDocument();
  fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await run(KINDS[1]);

  const twoFactorKey = vi.mocked(resetUserTwoFactor).mock.calls[0]![1];
  const passkeysKey = vi.mocked(removeUserPasskeys).mock.calls[0]![1];
  expect(passkeysKey).not.toBe(twoFactorKey);
});

describe.each(KINDS)("UsersPage $kind", (k) => {
  const action = (email: string) => inspector(email).queryByRole("button", { name: k.action });
  async function submit() {
    fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: PASSWORD } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: k.submit })); });
  }
  async function openAndSubmit() {
    fireEvent.click(action(ENROLLED.email)!);
    await submit();
  }
  const keyOf = (call: number) => k.send().mock.calls[call]![1];
  const successMessage = () => t(k.done, { email: ENROLLED.email });

  it("is offered only for a user with that factor who is not the actor", async () => {
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);

    expect(action(ENROLLED.email)).toBeInTheDocument();
    expect(action(UNENROLLED.email)).not.toBeInTheDocument();
    expect(action(SELF.email)).not.toBeInTheDocument();
  });

  it("describes the confirmation by its target, then what it ends, and only the passkey removal adds its note", async () => {
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);
    fireEvent.click(action(ENROLLED.email)!);

    const confirm = screen.getByRole("dialog", { name: k.title() });
    expect(confirm).toHaveAccessibleDescription(`Ben · ${ENROLLED.email} ${k.warning()}`);
    expect(within(confirm).queryByText(t("users:removePasskeysNote")) !== null).toBe(k.note);
  });

  // r3 (Fable H1), #1466 review — every word stays while the dialog fades
  // out after Cancel.
  it("keeps its words while the dialog closes", async () => {
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);
    fireEvent.click(action(ENROLLED.email)!);
    const closing = dialog();

    fireEvent.click(within(closing).getByRole("button", { name: "Cancel" }));

    expect(within(closing).getByRole("button", { name: k.submit, hidden: true })).toBeInTheDocument();
    expect(within(closing).queryByText(t("users:removePasskeysNote")) !== null).toBe(k.note);
    for (const words of [k.title(), `Ben · ${ENROLLED.email}`, k.warning()]) expect(closing).toHaveTextContent(words);
  });

  // #1466 r1 (Opus P3-1) — only an open dialog acts: a submit from the
  // closing one, its form still there through the fade, sends nothing.
  it("sends nothing from a dialog that is closing", async () => {
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);
    fireEvent.click(action(ENROLLED.email)!);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    const closing = screen.getByRole("dialog", { hidden: true });
    fireEvent.change(closing.querySelector("input[type=password]")!, { target: { value: PASSWORD } });
    await act(async () => { fireEvent.submit(closing.querySelector("form") ?? closing.closest("form")!); });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(mockStepUp).not.toHaveBeenCalled();
    expect(k.send()).not.toHaveBeenCalled();
  });

  // #1466 r5 (Gemini P3-1) — a dialog cancelled while its step-up is out
  // fades with its proof field still on screen, and input can reach it then.
  // The next dialog opens with no proof.
  it("opens with no proof that was typed into the last dialog while it closed", async () => {
    let grant!: (value: { token: string; expiresAt: string }) => void;
    mockStepUp.mockReturnValueOnce(new Promise((resolve) => { grant = resolve; }));
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);
    await openAndSubmit();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    const closing = screen.getByRole("dialog", { hidden: true });
    fireEvent.change(closing.querySelector("input[type=password]")!, { target: { value: crypto.randomUUID() } });
    await act(async () => { grant({ token: "late-grant", expiresAt: "2026-01-01T00:05:00Z" }); });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(action(ENROLLED.email)!);

    expect(within(dialog()).getByLabelText(/Your current password/)).toHaveValue("");
  });

  // #1466 review — the screen ends the dialog with the session, as it does
  // its other dialogs: it closes, its proof is gone, and a grant that lands
  // afterwards sends nothing.
  describe("when the session ends", () => {
    const auth = (isAuthenticated: boolean) => ({
      isAuthenticated, isLoading: false, isAdmin: true, role: "Admin" as const, userId: "u1",
      mustChangePassword: false, twoFactor: false, hasPasskey: false, mustEnrolTwoFactor: false, setMustEnrolTwoFactor: () => {}, passkeySuggestionPending: false, clearPasskeySuggestion: () => {},
      credentialKey: null, unauthenticatedReason: null,
      login: vi.fn(), completeSecondFactor: vi.fn(), passkeyLogin: vi.fn(), logout: vi.fn(),
    });
    const tree = (isAuthenticated: boolean) => (
      <MemoryRouter>
        <AuthContext.Provider value={auth(isAuthenticated)}>
          <PasskeysAvailabilityProvider>
            <MeContext.Provider value={OWNER_ME}>
              <FarmContext.Provider value={farmState({ farm: null })}><UsersPage /></FarmContext.Provider>
            </MeContext.Provider>
          </PasskeysAvailabilityProvider>
        </AuthContext.Provider>
      </MemoryRouter>
    );

    it("closes the dialog and clears its proof", async () => {
      const view = render(tree(true));
      await screen.findByText(ENROLLED.email);
      fireEvent.click(action(ENROLLED.email)!);
      fireEvent.change(within(dialog()).getByLabelText(/Your current password/), { target: { value: PASSWORD } });

      view.rerender(tree(false));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      view.rerender(tree(true));
      fireEvent.click(action(ENROLLED.email)!);

      expect(within(dialog()).getByLabelText(/Your current password/)).toHaveValue("");
    });

    it("sends nothing for a grant that lands after it", async () => {
      let grant!: (value: { token: string; expiresAt: string }) => void;
      mockStepUp.mockReturnValue(new Promise((resolve) => { grant = resolve; }));
      const view = render(tree(true));
      await screen.findByText(ENROLLED.email);
      await openAndSubmit();

      view.rerender(tree(false));
      await act(async () => { grant({ token: "late-grant", expiresAt: "2026-01-01T00:05:00Z" }); });

      expect(k.send()).not.toHaveBeenCalled();
    });

    // #1466 r1 (Gemini P3-5), r2 (Gemini P2-3, Opus P3-1), r3 (Opus P3-1) — a
    // request already sent still finishes, but reads no Users list once the
    // session is over: after a logout, or after a refused refresh, which
    // clears the token and leaves the session generation as it was. Either
    // way ProtectedRoute unmounts the page with no render that sees it, so
    // the check reads the session at settle time.
    it.each([
      ["a logout", () => logout()],
      ["a refused refresh", async () => { clearAccessToken(); }],
      // #1466 r4 (Opus P3-1) — the new session has a token, so only the
      // generation tells the reset it belongs to the old one.
      ["a logout and a sign-in as another user", async () => {
        await logout();
        const pair = { accessToken: makeToken({ sub: "u2", account_id: "acct-1", exp: 9999999999 }), accessTokenExpiry: "2099-01-01T00:00:00Z" };
        vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(pair), { status: 200, headers: { "Content-Type": "application/json" } })));
        await login({ farmCode: "farm", email: "other@farm.test", password: crypto.randomUUID() });
      }],
    ])("reads no list for a request that answers after %s", async (_, end) => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
      setAccessToken(crypto.randomUUID());
      let answer!: () => void;
      k.send().mockReturnValue(new Promise<void>((resolve) => { answer = resolve; }));
      const routed = (isAuthenticated: boolean) => (
        <MemoryRouter initialEntries={["/users"]}>
          <AuthContext.Provider value={auth(isAuthenticated)}>
            <PasskeysAvailabilityProvider>
              <MeContext.Provider value={OWNER_ME}>
                <FarmContext.Provider value={farmState({ farm: null })}>
                  <Routes>
                    <Route element={<ProtectedRoute />}><Route path="users" element={<UsersPage />} /></Route>
                    <Route path="login" element={<p>login page</p>} />
                  </Routes>
                </FarmContext.Provider>
              </MeContext.Provider>
            </PasskeysAvailabilityProvider>
          </AuthContext.Provider>
        </MemoryRouter>
      );
      const view = render(routed(true));
      await screen.findByText(ENROLLED.email);
      await openAndSubmit();
      await waitFor(() => expect(k.send()).toHaveBeenCalled());
      const reads = mockListUsers.mock.calls.length;

      await act(async () => { await end(); });
      view.rerender(routed(false));
      await screen.findByText("login page");
      await act(async () => { answer(); });
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

      expect(mockListUsers).toHaveBeenCalledTimes(reads);
    });

    // #1466 r3 (trail flag 5) — a logout while the list read is out: the list
    // it returns is not written to the page.
    it("writes no list that a read started before a logout returns", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
      setAccessToken(crypto.randomUUID());
      const view = render(tree(true));
      await screen.findByText(ENROLLED.email);
      let list!: (users: User[]) => void;
      mockListUsers.mockReturnValueOnce(new Promise<User[]>((resolve) => { list = resolve; }));
      const reads = mockListUsers.mock.calls.length;
      await openAndSubmit();
      await waitFor(() => expect(mockListUsers.mock.calls.length).toBeGreaterThan(reads));

      await act(async () => { await logout(); });
      await act(async () => { list([ENROLLED, UNENROLLED, SELF, user("u-late", "late@farm.test", false)]); });
      view.rerender(tree(true));

      expect(screen.queryByText("late@farm.test")).not.toBeInTheDocument();
    });
  });

  it("names the target and the signed-in Owner who confirms it", async () => {
    renderWithProviders(<UsersPage />, { token: ADMIN, me: OWNER_ME });
    await screen.findByText(ENROLLED.email);
    fireEvent.click(action(ENROLLED.email)!);

    expect(within(dialog()).getByText(`Ben · ${ENROLLED.email}`)).toBeInTheDocument();
    expect(within(dialog()).getByRole("heading", { name: t("users:confirmItsYouHeading") })).toBeInTheDocument();
    expect(within(dialog()).getByText(t("users:signedInAsCaption", { email: "owner@farm.test" }))).toBeInTheDocument();
  });

  it("still offers the proof, with no signed-in caption, when /me failed", async () => {
    renderWithProviders(<UsersPage />, { token: ADMIN, me: null });
    await screen.findByText(ENROLLED.email);
    fireEvent.click(action(ENROLLED.email)!);

    expect(within(dialog()).getByRole("heading", { name: t("users:confirmItsYouHeading") })).toBeInTheDocument();
    expect(within(dialog()).getByLabelText(/Your current password/)).toBeInTheDocument();
    const caption = t("users:signedInAsCaption", { email: "" }).trim();
    expect(within(dialog()).queryByText(caption, { exact: false })).not.toBeInTheDocument();
  });

  it("wraps the identity line and the signed-in caption anywhere", async () => {
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);
    fireEvent.click(action(ENROLLED.email)!);

    expect(within(dialog()).getByText(`Ben · ${ENROLLED.email}`)).toHaveStyle({ overflowWrap: "anywhere" });
    expect(within(dialog()).getByText(t("users:signedInAsCaption", { email: "test@farm.local" })))
      .toHaveStyle({ overflowWrap: "anywhere" });
  });

  it("names only the email of a target with no display name", async () => {
    mockListUsers.mockResolvedValue([{ ...ENROLLED, displayName: null }, UNENROLLED, SELF]);
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);
    fireEvent.click(action(ENROLLED.email)!);

    expect(within(dialog()).getByText(ENROLLED.email, { selector: "p" })).toBeInTheDocument();
  });

  it("steps up, sends the request with the grant, then refreshes the list", async () => {
    mockListUsers
      .mockResolvedValueOnce([ENROLLED, UNENROLLED, SELF])
      .mockResolvedValueOnce([k.cleared, UNENROLLED, SELF]);
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);

    await openAndSubmit();

    expect(mockStepUp).toHaveBeenCalledWith({ password: PASSWORD });
    expect(k.send()).toHaveBeenCalledTimes(1);
    const [id, key, token] = k.send().mock.calls[0]!;
    expect([id, token]).toEqual([ENROLLED.id, "grant-1280"]);
    expect(key).toEqual(expect.any(String));
    expect(mockStepUp.mock.invocationCallOrder[0]).toBeLessThan(k.send().mock.invocationCallOrder[0]!);
    expect(mockListUsers).toHaveBeenCalledTimes(2);
    expect(await screen.findByText(successMessage())).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(action(ENROLLED.email)).not.toBeInTheDocument();
  });

  it("shows a step-up refusal in the dialog and sends nothing", async () => {
    mockStepUp.mockRejectedValue(new ApiError(400, "Users.CurrentPasswordIncorrect", "The current password is incorrect."));
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);

    await openAndSubmit();

    expect(await within(dialog()).findByText("The current password is incorrect.")).toBeInTheDocument();
    expect(k.send()).not.toHaveBeenCalled();
    expect(mockListUsers).toHaveBeenCalledTimes(1);
  });

  // Built by the real parseError, so the catalog lookup it does is the one
  // under test. A 404 has no problem body.
  it.each([
    [k.own, 400, `errors:${k.own}`],
    ["Auth.Forbidden", 403, "errors:Auth.Forbidden"],
    ["Identity.StepUpRequired", 403, "errors:Identity.StepUpRequired"],
    ["", 404, k.notFound],
  ] as const)("words a %s %s answer and keeps the dialog open", async (title, status, key) => {
    const body = title ? JSON.stringify({ title, status, detail: "server English" }) : null;
    k.send().mockRejectedValue(await parseError(new Response(body, { status, statusText: "server English" })));
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);

    await openAndSubmit();

    expect(await within(dialog()).findByText(t(key))).toBeInTheDocument();
    expect(within(dialog()).queryByText("server English")).not.toBeInTheDocument();
    expect(mockListUsers).toHaveBeenCalledTimes(1);
  });

  it("keeps the server's text for an answer it does not word", async () => {
    k.send().mockRejectedValue(new ApiError(422, "Users.Something", "server English"));
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);

    await openAndSubmit();

    expect(await within(dialog()).findByText("server English")).toBeInTheDocument();
  });

  it("sends nothing when the dialog is dismissed while the grant is issued", async () => {
    let grant!: (value: { token: string; expiresAt: string }) => void;
    mockStepUp.mockReturnValue(new Promise((resolve) => { grant = resolve; }));
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);

    await openAndSubmit();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await act(async () => { grant({ token: "late-grant", expiresAt: "2026-01-01T00:05:00Z" }); });

    expect(k.send()).not.toHaveBeenCalled();
    expect(mockListUsers).toHaveBeenCalledTimes(1);
  });

  // The refresh below keeps listing the target with the factor, so a second
  // request for the same user runs under the same key scope.
  it("replays the same key after a failure, and rotates it after success", async () => {
    k.send().mockRejectedValueOnce(new ApiError(500, "Server error", "boom"));
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);

    await openAndSubmit();
    expect(await within(dialog()).findByText("boom")).toBeInTheDocument();
    await submit();
    expect(await screen.findByText(successMessage())).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await openAndSubmit();

    expect(k.send()).toHaveBeenCalledTimes(3);
    expect(keyOf(1)).toBe(keyOf(0));
    expect(keyOf(2)).not.toBe(keyOf(1));
  });

  it("rotates the key and refreshes, but reports nothing, when the dialog is dismissed during the request", async () => {
    let answer!: () => void;
    k.send().mockReturnValueOnce(new Promise((resolve) => { answer = () => resolve(undefined); }));
    renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);

    await openAndSubmit();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await act(async () => { answer(); });

    expect(screen.queryByText(successMessage())).not.toBeInTheDocument();
    expect(mockListUsers).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await openAndSubmit();
    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it("sends nothing when the Users page unmounts while the grant is issued", async () => {
    let grant!: (value: { token: string; expiresAt: string }) => void;
    mockStepUp.mockReturnValue(new Promise((resolve) => { grant = resolve; }));
    const view = renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);

    await openAndSubmit();
    view.unmount();
    await act(async () => { grant({ token: "late-grant", expiresAt: "2026-01-01T00:05:00Z" }); });

    expect(k.send()).not.toHaveBeenCalled();
  });

  it("still finishes a request already sent when the Users page unmounts", async () => {
    let answer!: () => void;
    k.send().mockReturnValue(new Promise((resolve) => { answer = () => resolve(undefined); }));
    const view = renderWithProviders(<UsersPage />, { token: ADMIN });
    await screen.findByText(ENROLLED.email);

    await openAndSubmit();
    expect(k.send()).toHaveBeenCalledTimes(1);
    view.unmount();
    await act(async () => { answer(); });

    expect(mockListUsers).toHaveBeenCalledTimes(2);
  });
});
