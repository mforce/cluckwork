import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Route, Routes, useLocation, useNavigate } from "react-router";
import { ProtectedRoute } from "./ProtectedRoute";
import { AppLayout } from "./AppLayout";
import { Dashboard } from "./Dashboard";
import { AccountPage } from "./AccountPage";
import { WaterPage } from "./WaterPage";
import { renderWithProviders } from "../test/renderWithProviders";
import { makeToken } from "../test/jwt";
import { freshCode } from "../test/codes";
import { apiGet } from "../api/client";
import i18n from "../i18n";
import { freshPassword } from "../test/passwords";
import { stubPublicKeyCredential } from "../test/passkeys";
import { PASSKEYS_CHECK_TIMEOUT_MS } from "../components/PasskeysAvailability";
import { SECURITY_SUMMARY_ID } from "../auth/RecoveryCodesProvider";

// #1281 — the Owner's grace deadline, from requiredBy on the status route,
// in the browser's time zone and the user's language. The maintainer chose
// "Dashboard and Account only (Recommended)" (2026-11-10): the banner is on
// those two screens and on no other. The real screens run inside the real
// AppLayout; the network is mocked at fetch, so the request layer and
// AuthContext run too.
const ZONE = "Asia/Kathmandu";
const DAY = 86_400_000;
const ACCOUNT = crypto.randomUUID();
const OWNER = { sub: "u1", role: "Admin", account_id: ACCOUNT, credential_epoch: "1" };
const t = (key: string, options: Record<string, unknown> = {}) => i18n.t(`account:${key}` as "account:heading", options);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const inZone = (iso: string, language = "en") =>
  new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short", timeZone: ZONE }).format(new Date(iso));

let refreshClaimsOverride: Record<string, unknown> | null = null;
let status: Record<string, unknown>;
let passkeysEnabled: boolean;
let passkeysFail: boolean;
let passkeysOffOnStart: boolean;
let requests: string[];
// Requests whose answers the test hands out itself, by key.
let held: Map<string, ((res: Response) => void)[]>;
let holding: Set<string>;
// The next request answers 401 once, and an ordinary refresh follows.
let tokenExpired: boolean;

function answer(key: string): Response {
  if (tokenExpired && key !== "POST /auth/refresh") {
    tokenExpired = false;
    return json({ title: "Unauthorized" }, 401);
  }
  if (key === "POST /auth/refresh")
    return json({ accessToken: makeToken(refreshClaimsOverride ? { ...OWNER, ...refreshClaimsOverride } : OWNER), accessTokenExpiry: "2099-01-01T00:00:00Z" });
  if (key === "GET /auth/two-factor") return json(status);
  if (key === "GET /auth/passkeys") {
    return passkeysFail
      ? json({ title: "Internal Error", status: 500 }, 500)
      : json({ enabled: passkeysEnabled, passkeys: [] });
  }
  if (key === "POST /auth/passkeys/options" && passkeysOffOnStart) {
    return json({ title: "Passkeys.Off", status: 404, detail: "Passkeys are off." }, 404);
  }
  if (key.startsWith("GET /reports/production")) return json({ days: [], totalEggs: 0, totalSellable: 0, totalFromCounts: 0 });
  if (key === "POST /auth/step-up") return json({ token: crypto.randomUUID(), expiresAt: "2099-01-01T00:00:00Z" });
  if (key === "POST /auth/two-factor/start") {
    const secret = crypto.randomUUID().replace(/-/g, "").toUpperCase();
    return json({ key: secret, otpauthUri: `otpauth://totp/Cluckwork:owner?secret=${secret}&issuer=Cluckwork` });
  }
  if (key === "POST /auth/two-factor/confirm") {
    status = { enabled: true, recoveryCodesLeft: 10, requiredBy: status.requiredBy };
    return json({
      accessToken: makeToken({ ...OWNER, two_factor: "true" }),
      accessTokenExpiry: "2099-01-01T00:00:00Z",
      recoveryCodes: Array.from({ length: 10 }, () => crypto.randomUUID().slice(0, 19)),
    });
  }
  return json([]);
}

// The browser's history buttons, a link home, a history state this tab did
// not make, and the current history entry, which in-place work keeps.
function History() {
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="entry">{useLocation().key}</output>
      <button type="button" onClick={() => void navigate("/")}>go dashboard</button>
      <button type="button" onClick={() => void navigate("/water")}>go water</button>
      <button type="button" onClick={() => void navigate("/account")}>go account</button>
      <button type="button" onClick={() => void navigate(-1)}>back</button>
      <button type="button" onClick={() => void navigate(1)}>forward</button>
      <button type="button" onClick={() => void navigate("/account", { state: { setUpTwoFactor: crypto.randomUUID() } })}>
        stale setup
      </button>
    </>
  );
}

const tree = () => (
  <>
    <History />
    <Routes>
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="account" element={<AccountPage />} />
          <Route path="water" element={<WaterPage />} />
        </Route>
      </Route>
    </Routes>
  </>
);
const render = (route = "/account", token: Record<string, unknown> = OWNER) => renderWithProviders(tree(), { route, token });
const [prefix] = t("deadlineBanner", { deadline: "\u0000" }).split("\u0000");
// hidden: a modal dialog marks the page aria-hidden, and the banner is still there.
const banner = () => screen.queryAllByRole("note", { hidden: true }).find((note) => note.textContent?.startsWith(prefix!)) ?? null;
const press = async (name: string, scope: HTMLElement = document.body) => {
  await act(async () => { fireEvent.click(within(scope).getByRole("button", { name })); });
};
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));
// The status read has answered, so a banner that is coming is on screen.
const statusRead = async () => {
  await waitFor(() => expect(requests).toContain("GET /auth/two-factor"));
  await settle();
};
const sent = (key: string) => waitFor(() => expect(held.get(key)).toBeDefined());
const answerHeld = (key: string) => act(async () => {
  holding.delete(key);
  for (const resolve of held.get(key)!) resolve(answer(key));
});
const openSetUp = async () => {
  await waitFor(() => expect(banner()).not.toBeNull());
  await press(t("setUpButton"), banner()!);
  return screen.findByRole("dialog", { name: t("setUpTitle") });
};

let zone: string | undefined;
beforeAll(() => {
  zone = process.env.TZ;
  process.env.TZ = ZONE;
});
afterAll(() => {
  process.env.TZ = zone;
});

beforeEach(() => {
  requests = [];
  held = new Map();
  holding = new Set();
  tokenExpired = false;
  refreshClaimsOverride = null;
  passkeysEnabled = false;
  passkeysFail = false;
  passkeysOffOnStart = false;
  status = { enabled: false, recoveryCodesLeft: 0, passkeys: 0, requiredBy: new Date(Date.now() + 5 * DAY).toISOString() };
  vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? "GET"} ${url.replace(/^\/api\/v1/, "")}`;
    requests.push(key);
    if (!holding.has(key)) return Promise.resolve(answer(key));
    return new Promise<Response>((resolve) => { held.set(key, [...(held.get(key) ?? []), resolve]); });
  }));
});

describe("the two-factor deadline banner", () => {
  it.each([["the Dashboard", "/"], ["Account", "/account"]])("shows on %s, with the deadline in the browser's time zone", async (_, route) => {
    render(route);
    await waitFor(() => expect(banner()).toHaveTextContent(t("deadlineBanner", { deadline: inZone(status.requiredBy as string) })));
    expect(inZone(status.requiredBy as string)).not.toBe(
      new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(status.requiredBy as string)));
  });

  it.each([{ credential_epoch: "2" }, { two_factor: "true" }])("refreshes dashboard status on %j", async (claims) => {
    render("/");
    await waitFor(() => expect(banner()).not.toBeNull());
    const reads = requests.filter(r => r === "GET /auth/two-factor").length;
    status = { ...status, enabled: true };
    refreshClaimsOverride = claims;
    tokenExpired = true;
    await act(async () => { await apiGet("/flocks"); });
    await waitFor(() => expect(requests.filter(r => r === "GET /auth/two-factor")).toHaveLength(reads + 1));
    expect(banner()).toBeNull();
  });

  it("hands over to mandatory setup when a displayed deadline expires", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    try {
      status.requiredBy = new Date(Date.now() + 10_000).toISOString();
      render("/account");
      await waitFor(() => expect(banner()).not.toBeNull());
      await act(() => vi.advanceTimersByTimeAsync(2_000));
      await act(() => vi.advanceTimersByTimeAsync(8_000));
      expect(await screen.findByRole("button", { name: t("ownerSetUpAppButton") })).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not show on a ledger screen", async () => {
    render("/water");
    await screen.findByRole("heading", { name: i18n.t("water:title") });
    await waitFor(() => expect(requests.some((r) => r.startsWith("GET /water"))).toBe(true));
    await settle();
    expect(banner()).toBeNull();
  });

  it("shows the deadline in the user's language", async () => {
    await act(() => i18n.changeLanguage("es"));
    try {
      render();
      await waitFor(() => expect(screen.getAllByRole("note").some((n) => n.textContent?.includes(inZone(status.requiredBy as string, "es")))).toBe(true));
    } finally {
      await act(() => i18n.changeLanguage("en"));
    }
  });

  it("is not shown without requiredBy, so not to a Manager or while the requirement is off", async () => {
    delete status.requiredBy;
    render();
    await statusRead();
    expect(banner()).toBeNull();
  });

  it("is not shown once two-factor is on", async () => {
    status = { ...status, enabled: true, recoveryCodesLeft: 10 };
    render();
    await statusRead();
    expect(banner()).toBeNull();
  });

  it.each([["the Dashboard", "/"], ["Account", "/account"]])("is not shown on %s once a passkey is registered (G9.7)", async (_, route) => {
    status = { ...status, enabled: false, passkeys: 1 };
    render(route);
    await statusRead();
    expect(banner()).toBeNull();
  });

  it.each([["the Dashboard", "/"], ["Account", "/account"]])("does not send the user from %s to the setup screen past the deadline when a passkey is registered (G9.7)", async (_, route) => {
    status = { ...status, enabled: false, passkeys: 1, requiredBy: new Date(Date.now() - DAY).toISOString() };
    render(route);
    await statusRead();
    expect(screen.queryByRole("heading", { level: 1, name: t("ownerProtectHeading") })).not.toBeInTheDocument();
  });

  // #1274 decision 18: routing reads requiredBy, never the role or the
  // two_factor claim.
  it.each([["the Dashboard", "/"], ["Account", "/account"]])("follows the status route on %s whatever the role and the two_factor claim say", async (_, route) => {
    render(route, { ...OWNER, role: "Manager", two_factor: "true" });
    await waitFor(() => expect(banner()).toHaveTextContent(inZone(status.requiredBy as string)));
  });

  it.each([["the Dashboard", "/"], ["Account", "/account"]])("sends the user from %s to the setup screen once the deadline has passed", async (_, route) => {
    status.requiredBy = new Date(Date.now() - DAY).toISOString();
    render(route);
    expect(await screen.findByRole("heading", { level: 1, name: t("ownerProtectHeading") })).toBeInTheDocument();
  });

  it("opens the setup in place on Account with no navigation while passkeys are off", async () => {
    render("/account");
    await waitFor(() => expect(banner()).not.toBeNull());
    const entry = screen.getByTestId("entry").textContent;
    await openSetUp();
    expect(screen.getByTestId("entry")).toHaveTextContent(entry!);
  });

  it("focuses and scrolls the Security section on Account without opening a dialog when passkeys are on", async () => {
    passkeysEnabled = true;
    render("/account");
    await waitFor(() => expect(banner()).not.toBeNull());
    await waitFor(() => expect(requests).toContain("GET /auth/passkeys"));
    const summary = document.getElementById(SECURITY_SUMMARY_ID)!;
    const scrollIntoView = vi.fn();
    summary.scrollIntoView = scrollIntoView;
    const entry = screen.getByTestId("entry").textContent;

    await press(t("setUpButton"), banner()!);
    await settle();

    expect(screen.getByTestId("entry")).toHaveTextContent(entry!);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(summary).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("navigates from Dashboard and focuses Security with no dialog when passkeys are on (skipping a Dashboard passkeys read when WebAuthn is unsupported)", async () => {
    passkeysEnabled = true;
    const scrollIntoView = vi.fn();
    const originalScroll = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      render("/");
      await waitFor(() => expect(banner()).not.toBeNull());
      await settle();
      expect(requests).not.toContain("GET /auth/passkeys");

      await press(t("setUpButton"), banner()!);
      await screen.findByRole("heading", { name: t("twoFactorHeading") });
      await waitFor(() => expect(document.getElementById(SECURITY_SUMMARY_ID)).toHaveFocus());
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(scrollIntoView).toHaveBeenCalled();

      await press("back");
      await screen.findByRole("heading", { name: i18n.t("dashboard:title") });
      await press("forward");
      await screen.findByRole("heading", { name: t("twoFactorHeading") });
      await settle();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      Element.prototype.scrollIntoView = originalScroll;
    }
  });

  it("waits for Account's passkey list before deciding whether to open the app dialog from Dashboard", async () => {
    holding.add("GET /auth/passkeys");
    passkeysEnabled = false;
    render("/");
    await waitFor(() => expect(banner()).not.toBeNull());

    await press(t("setUpButton"), banner()!);
    await sent("GET /auth/passkeys");
    await settle();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await answerHeld("GET /auth/passkeys");
    expect(await screen.findByRole("dialog", { name: t("setUpTitle") })).toBeInTheDocument();
  });

  it("does not hold up the Dashboard while the status read is out", async () => {
    holding.add("GET /auth/two-factor");
    render("/");
    await sent("GET /auth/two-factor");
    await waitFor(() => expect(screen.queryByText(i18n.t("common:loading"))).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: i18n.t("dashboard:title") })).toBeInTheDocument();

    await answerHeld("GET /auth/two-factor");
    await waitFor(() => expect(banner()).not.toBeNull());
  });

  it("opens the setup on Account from the Dashboard, and Back then Forward does not open it again", async () => {
    render("/");
    await press(i18n.t("common:cancel"), await openSetUp());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await press("back");
    await screen.findByRole("heading", { name: i18n.t("dashboard:title") });
    await press("forward");
    await screen.findByRole("heading", { name: t("twoFactorHeading") });
    await settle();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  // A reload keeps the history entry's state but starts the module afresh.
  it("does not open the setup for a request it did not make", async () => {
    render("/");
    await press("stale setup");
    await screen.findByRole("heading", { name: t("twoFactorHeading") });
    await settle();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("goes from the Dashboard when a confirm sent from Account lands after the user went there", async () => {
    render("/account");
    const proof = await openSetUp();
    fireEvent.change(within(proof).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
    await press(t("continueButton"), proof);
    await screen.findByRole("heading", { name: t("scanHeading") });
    fireEvent.change(screen.getByLabelText(new RegExp(t("codeLabel"))), { target: { value: freshCode() } });
    holding.add("POST /auth/two-factor/confirm");
    await press(t("confirmButton"));
    await sent("POST /auth/two-factor/confirm");

    await press("go dashboard");
    await screen.findByRole("heading", { name: i18n.t("dashboard:title") });
    await waitFor(() => expect(banner()).not.toBeNull());

    await answerHeld("POST /auth/two-factor/confirm");
    const codes = await screen.findByRole("dialog", { name: t("codesHeading") });
    fireEvent.click(within(codes).getByRole("checkbox"));
    await press(t("doneButton"), codes);
    await waitFor(() => expect(banner()).toBeNull());
  });

  it.each([["the Dashboard", "/"], ["Account", "/account"]])("reads no status again on %s when the token refreshes", async (_, route) => {
    render(route);
    await waitFor(() => expect(banner()).not.toBeNull());
    await settle();
    const reads = requests.filter((r) => r === "GET /auth/two-factor").length;

    tokenExpired = true;
    await act(async () => { await apiGet("/flocks").catch(() => undefined); });
    await settle();

    expect(requests).toContain("POST /auth/refresh");
    expect(requests.filter((r) => r === "GET /auth/two-factor")).toHaveLength(reads);
  });

  it("goes once the user turns two-factor on through Account in the same session", async () => {
    render("/account");
    const proof = await openSetUp();
    fireEvent.change(within(proof).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
    await press(t("continueButton"), proof);
    await screen.findByRole("heading", { name: t("scanHeading") });
    fireEvent.change(screen.getByLabelText(new RegExp(t("codeLabel"))), { target: { value: freshCode() } });
    await press(t("confirmButton"));

    await screen.findByRole("dialog", { name: t("codesHeading") });
    await waitFor(() => expect(banner()).toBeNull());
  });

  it("waits for the passkey list when Set up is pressed on Account while GET /auth/passkeys is still loading", async () => {
    passkeysEnabled = true;
    holding.add("GET /auth/passkeys");
    const scrollSpy = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scrollSpy });

    render("/account");
    await waitFor(() => expect(banner()).not.toBeNull());
    await press(t("setUpButton"), banner()!);
    await settle();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    holding.delete("GET /auth/passkeys");
    await answerHeld("GET /auth/passkeys");
    await waitFor(() => expect(document.getElementById(SECURITY_SUMMARY_ID)).toHaveFocus());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(scrollSpy).toHaveBeenCalled();
  });
});

describe("the two-factor deadline banner passkey wording (#1443)", () => {
  const EXPECTED_TWO_FACTOR_ONLY = {
    en: (d: string) => `Every Owner must use two-factor authentication. Set it up by ${d}.`,
    es: (d: string) => `Todo propietario debe usar la autenticación en dos pasos. Configúrela a más tardar el ${d}.`,
    tl: (d: string) => `Kailangang gumamit ng two-factor authentication ang bawat Owner. I-set up ito hanggang ${d}.`,
  } as const;
  const EXPECTED_WITH_PASSKEY = {
    en: (d: string) => `Every Owner must set up a passkey or two-factor authentication. Set it up by ${d}.`,
    es: (d: string) => `Todo propietario debe configurar una llave de acceso o la autenticación en dos pasos. Configúrela a más tardar el ${d}.`,
    tl: (d: string) => `Kailangang mag-set up ng passkey o two-factor authentication ang bawat Owner. I-set up ito hanggang ${d}.`,
  } as const;

  const deadlineNote = () =>
    screen.queryAllByRole("note", { hidden: true }).find((n) => within(n).queryByRole("button") !== null) ?? null;

  it.each([["Dashboard", "/"], ["Account", "/account"]])(
    "shows two-factor-only on %s while passkeys are off, on an IP host, or in an unsupported browser, and names a passkey only when passkeys can be used",
    async (_, route) => {
      const when = inZone(status.requiredBy as string);
      stubPublicKeyCredential(true);
      try {
        // 1. Server enabled: true + supported browser + non-IP host -> names a passkey.
        passkeysEnabled = true;
        const onView = render(route);
        await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
        onView.unmount();

        // 2. Server enabled: false on a normal host -> two-factor-only.
        passkeysEnabled = false;
        const offView = render(route);
        await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when)));
        await waitFor(() => expect(requests).toContain("GET /auth/passkeys"));
        await settle();
        expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when));
        offView.unmount();

        // 3. IP host (even if server returned enabled: true) -> two-factor-only.
        passkeysEnabled = true;
        requests = [];
        vi.stubGlobal("location", { hostname: "127.0.0.1" });
        const ipView = render(route);
        await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when)));
        await settle();
        expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when));
        if (route === "/") expect(requests).not.toContain("GET /auth/passkeys");
        ipView.unmount();
        vi.unstubAllGlobals();
        // Re-install fetch stub after unstubAllGlobals.
        vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit = {}) => {
          const key = `${init.method ?? "GET"} ${url.replace(/^\/api\/v1/, "")}`;
          requests.push(key);
          return Promise.resolve(answer(key));
        }));

        // 4. Unsupported browser -> two-factor-only.
        stubPublicKeyCredential(false);
        passkeysEnabled = true;
        requests = [];
        const browserView = render(route);
        await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when)));
        await settle();
        expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when));
        if (route === "/") expect(requests).not.toContain("GET /auth/passkeys");
        browserView.unmount();
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it("hides the Dashboard banner while its GET /auth/passkeys read is pending, then shows it once on answered on, answered off, failed, or timed out", async () => {
    const when = inZone(status.requiredBy as string);
    stubPublicKeyCredential(true);
    try {
      // 1. Pending -> hidden until answered enabled: true, then renders once with passkey wording.
      passkeysEnabled = true;
      holding.add("GET /auth/passkeys");
      const onPending = render("/");
      await sent("GET /auth/passkeys");
      await settle();
      expect(deadlineNote()).toBeNull();
      expect(requests.filter((r) => r === "GET /auth/passkeys")).toHaveLength(1);

      await answerHeld("GET /auth/passkeys");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
      onPending.unmount();

      // 2. Pending -> hidden until answered enabled: false, then renders once with two-factor-only wording.
      requests = [];
      held = new Map();
      passkeysEnabled = false;
      holding.add("GET /auth/passkeys");
      const offPending = render("/");
      await sent("GET /auth/passkeys");
      await settle();
      expect(deadlineNote()).toBeNull();

      await answerHeld("GET /auth/passkeys");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when)));
      offPending.unmount();

      // 3. Failed GET /auth/passkeys -> shows two-factor-only banner.
      requests = [];
      held = new Map();
      holding.clear();
      passkeysFail = true;
      const failedView = render("/");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when)));
      await settle();
      expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when));
      failedView.unmount();

      // 4. Hung / timed-out GET /auth/passkeys -> never stays hidden; falls back to two-factor-only once the bound expires.
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        requests = [];
        held = new Map();
        passkeysFail = false;
        passkeysEnabled = true;
        holding.add("GET /auth/passkeys");
        const timedOutView = render("/");
        await sent("GET /auth/passkeys");
        expect(deadlineNote()).toBeNull();

        await act(async () => { await vi.advanceTimersByTimeAsync(3_100); });
        expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when));
        timedOutView.unmount();
      } finally {
        vi.useRealTimers();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("hides the Account banner while its GET /auth/passkeys read is pending, then shows it once on answer or failure", async () => {
    const when = inZone(status.requiredBy as string);
    stubPublicKeyCredential(true);
    try {
      passkeysEnabled = true;
      holding.add("GET /auth/passkeys");
      const pendingView = render("/account");
      await sent("GET /auth/passkeys");
      await statusRead();
      expect(deadlineNote()).toBeNull();
      expect(requests.filter((r) => r === "GET /auth/passkeys")).toHaveLength(1);

      await answerHeld("GET /auth/passkeys");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
      expect(requests.filter((r) => r === "GET /auth/passkeys")).toHaveLength(1);
      pendingView.unmount();

      holding.delete("GET /auth/passkeys");
      passkeysFail = true;
      const failedView = render("/account");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when)));
      await settle();
      expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when));
      failedView.unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("at 3 s on a slow cold /account load, shows two-factor-only without aborting Account's list; at 4 s the list loads without swapping the mounted banner; remounting uses the session answer", async () => {
    const when = inZone(status.requiredBy as string);
    stubPublicKeyCredential(true);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      passkeysEnabled = true;
      let capturedSignal: AbortSignal | null | undefined;
      let resolveSlowList!: (res: Response) => void;
      vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit = {}) => {
        const key = `${init.method ?? "GET"} ${url.replace(/^\/api\/v1/, "")}`;
        requests.push(key);
        if (key === "GET /auth/passkeys" && !capturedSignal) {
          capturedSignal = init.signal ?? null;
          return new Promise<Response>((resolve) => { resolveSlowList = resolve; });
        }
        return Promise.resolve(answer(key));
      }));

      const view = render("/account");
      await waitFor(() => expect(requests).toContain("GET /auth/two-factor"));
      await waitFor(() => expect(requests).toContain("GET /auth/passkeys"));
      expect(deadlineNote()).toBeNull();

      // At 3 s, the banner settles to two-factor-only while Account's list read stays alive.
      await act(async () => { await vi.advanceTimersByTimeAsync(PASSKEYS_CHECK_TIMEOUT_MS); });
      expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when));
      expect(capturedSignal?.aborted).toBe(false);

      // At 4 s, the slow list arrives: PasskeysSection is usable, and the mounted banner's text stays put.
      await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
      await act(async () => {
        resolveSlowList(json({
          enabled: true,
          passkeys: [{ id: "pk-1", name: "YubiKey", createdAt: "2026-01-01T00:00:00Z", lastUsedAt: null }],
        }));
      });
      await waitFor(() => expect(screen.getByText("YubiKey")).toBeInTheDocument());
      expect(screen.getByRole("button", { name: t("addPasskeyButton") })).toBeEnabled();
      expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when));

      // Moving away and back remounts the banner, which now shows the session's settled passkey sentence.
      await press("go water");
      await screen.findByRole("heading", { name: i18n.t("water:title") });
      await press("go account");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
      view.unmount();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("keeps the banner shown with its sentence across a credential change on Account without hiding or re-rendering", async () => {
    const when = inZone(status.requiredBy as string);
    stubPublicKeyCredential(true);
    try {
      passkeysEnabled = true;
      const view = render("/account");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
      await settle();

      const timeline: string[] = [];
      const snapshot = () => deadlineNote()?.textContent?.trim() ?? "hidden";
      timeline.push(snapshot());
      const obs = new MutationObserver(() => {
        const next = snapshot();
        if (timeline[timeline.length - 1] !== next) timeline.push(next);
      });
      obs.observe(document.body, { subtree: true, childList: true, characterData: true });

      holding.add("GET /auth/passkeys");
      holding.add("GET /auth/two-factor");
      refreshClaimsOverride = { credential_epoch: "2" };
      tokenExpired = true;
      await act(async () => { await apiGet("/flocks").catch(() => undefined); });
      await settle();
      await settle();

      if (held.has("GET /auth/passkeys")) await answerHeld("GET /auth/passkeys");
      await settle();
      if (held.has("GET /auth/two-factor")) await answerHeld("GET /auth/two-factor");
      await settle();
      obs.disconnect();

      expect(timeline).toEqual([`${EXPECTED_WITH_PASSKEY.en(when)}${t("setUpButton")}`]);
      view.unmount();
    } finally {
      refreshClaimsOverride = null;
      vi.unstubAllGlobals();
    }
  });

  it("restarts the banner wait on an in-place user change and never carries the previous user's latch", async () => {
    const when = inZone(status.requiredBy as string);
    stubPublicKeyCredential(true);
    try {
      // Half A: u1 saw passkey wording; u2 is adopted in place and u2's check is held then fails (500).
      // Banner must hide while u2's read is pending and show two-factor-only (not passkey) on failure.
      passkeysEnabled = true;
      const viewA = render("/account");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
      await settle();

      holding.add("GET /auth/passkeys");
      passkeysFail = true;
      refreshClaimsOverride = { sub: "u2", credential_epoch: "7" };
      tokenExpired = true;
      await act(async () => { await apiGet("/flocks").catch(() => undefined); });
      await sent("GET /auth/passkeys");
      await settle();

      expect(deadlineNote()).toBeNull();
      await answerHeld("GET /auth/passkeys");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when)));
      viewA.unmount();

      // Half B: u1 saw two-factor-only (enabled: false); u2 is adopted in place and u2's check answers enabled: true.
      // Banner must hide while u2's read is pending and show passkey wording once u2 settles.
      requests = [];
      held.clear();
      holding.clear();
      passkeysFail = false;
      refreshClaimsOverride = null;
      passkeysEnabled = false;
      const viewB = render("/");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when)));
      await settle();

      holding.add("GET /auth/passkeys");
      passkeysEnabled = true;
      refreshClaimsOverride = { sub: "u2", credential_epoch: "7" };
      tokenExpired = true;
      await act(async () => { await apiGet("/flocks").catch(() => undefined); });
      await sent("GET /auth/passkeys");
      await settle();

      expect(deadlineNote()).toBeNull();
      await answerHeld("GET /auth/passkeys");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
      viewB.unmount();
    } finally {
      passkeysFail = false;
      refreshClaimsOverride = null;
      vi.unstubAllGlobals();
    }
  });

  it("shares one GET /auth/passkeys read across Account -> Dashboard and Dashboard -> Account while the read is in flight", async () => {
    const when = inZone(status.requiredBy as string);
    stubPublicKeyCredential(true);
    try {
      // Account -> Dashboard while Account's read is still pending: 1 read total.
      passkeysEnabled = true;
      holding.add("GET /auth/passkeys");
      const fromAccount = render("/account");
      await sent("GET /auth/passkeys");
      await statusRead();
      await press("go dashboard");
      await settle();
      expect(requests.filter((r) => r === "GET /auth/passkeys")).toHaveLength(1);
      await answerHeld("GET /auth/passkeys");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
      expect(requests.filter((r) => r === "GET /auth/passkeys")).toHaveLength(1);
      fromAccount.unmount();

      // Dashboard -> Account while Dashboard's read is still pending: 1 read total.
      requests = [];
      held.clear();
      holding.add("GET /auth/passkeys");
      const fromDashboard = render("/");
      await sent("GET /auth/passkeys");
      await statusRead();
      await press("go account");
      await settle();
      expect(requests.filter((r) => r === "GET /auth/passkeys")).toHaveLength(1);
      await answerHeld("GET /auth/passkeys");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
      expect(screen.getByRole("button", { name: t("addPasskeyButton") })).toBeEnabled();
      expect(requests.filter((r) => r === "GET /auth/passkeys")).toHaveLength(1);
      fromDashboard.unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reads GET /auth/passkeys once per sign-in across Dashboard <-> Water <-> Dashboard and Account -> Dashboard, and switches to two-factor-only after a live 404 Passkeys.Off", async () => {
    const when = inZone(status.requiredBy as string);
    stubPublicKeyCredential(true);
    try {
      passkeysEnabled = true;
      const view = render("/");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
      expect(requests.filter((r) => r === "GET /auth/passkeys")).toHaveLength(1);

      // Navigating Dashboard -> Water -> Dashboard reuses the session cache (no second read).
      await press("go water");
      await screen.findByRole("heading", { name: i18n.t("water:title") });
      await press("go dashboard");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
      await settle();
      expect(requests.filter((r) => r === "GET /auth/passkeys")).toHaveLength(1);

      // Ordinary refresh keeps the same credentialKey and does not re-read passkeys.
      tokenExpired = true;
      await act(async () => { await apiGet("/flocks").catch(() => undefined); });
      await settle();
      expect(requests).toContain("POST /auth/refresh");
      expect(requests.filter((r) => r === "GET /auth/passkeys")).toHaveLength(1);

      // Go to Account and hit live 404 Passkeys.Off during Add passkey registration-options.
      passkeysOffOnStart = true;
      await press("go account");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
      await press(t("addPasskeyButton"));
      const stepUpDlg = await screen.findByRole("dialog");
      fireEvent.change(within(stepUpDlg).getByLabelText(/Your current password/), { target: { value: freshPassword() } });
      await press(t("continueButton"), stepUpDlg);
      await screen.findByRole("heading", { name: t("createPasskeyHeading") });
      fireEvent.change(screen.getByLabelText(new RegExp(t("passkeyNameLabel"))), { target: { value: "Laptop" } });
      await press(t("createPasskeyButton"));

      // Account banner and Dashboard banner both switch to two-factor-only with no extra passkeys read.
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when)));
      const readsAfterOff = requests.filter((r) => r === "GET /auth/passkeys").length;
      await press("go dashboard");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY.en(when)));
      await settle();
      expect(requests.filter((r) => r === "GET /auth/passkeys")).toHaveLength(readsAfterOff);
      view.unmount();

      // Visiting Account first primes the cache so Dashboard makes 0 extra GET /auth/passkeys calls.
      requests = [];
      passkeysOffOnStart = false;
      passkeysEnabled = true;
      const acctFirst = render("/account");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
      expect(requests.filter((r) => r === "GET /auth/passkeys")).toHaveLength(1);
      await press("go dashboard");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY.en(when)));
      await settle();
      expect(requests.filter((r) => r === "GET /auth/passkeys")).toHaveLength(1);
      acctFirst.unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(["en", "es", "tl"] as const)("renders exact passkey-on and passkey-off banner strings in %s", async (lang) => {
    const when = inZone(status.requiredBy as string, lang);
    stubPublicKeyCredential(true);
    await act(() => i18n.changeLanguage(lang));
    try {
      passkeysEnabled = false;
      const offView = render("/");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_TWO_FACTOR_ONLY[lang](when)));
      offView.unmount();

      passkeysEnabled = true;
      const onView = render("/");
      await waitFor(() => expect(deadlineNote()).toHaveTextContent(EXPECTED_WITH_PASSKEY[lang](when)));
      onView.unmount();
    } finally {
      await act(() => i18n.changeLanguage("en"));
      vi.unstubAllGlobals();
    }
  });
});
