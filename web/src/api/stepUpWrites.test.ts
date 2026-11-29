import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parse } from "@babel/parser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setOnTokensChanged, setOnUnauthenticated, STEP_UP_HEADER } from "./client";
import {
  assignFlock, changeUserEmail, changeUserRole, confirmTwoFactor, createUser, disableUser, enableUser, regenerateRecoveryCodes,
  registerPasskey, removePasskey, removeUserPasskeys, resetUserTwoFactor, setUserPassword, startTwoFactor, turnOffTwoFactor, unassignFlock,
} from "./cluckwork";
import { approveConsent } from "./oauth";
import { clearAccessToken, clearBoundAccount, getAccessToken, setAccessToken } from "../auth/tokenStore";
import i18n from "../i18n";
import { freshCode } from "../test/codes";
import { freshPassword } from "../test/passwords";

// #1284 (r1 Opus, r2 Opus and Fable) — every request that carries a step-up
// grant spends it, so a 401 Auth.CredentialsSuperseded on it goes back to the
// caller unsent again, with the session kept; so does a two-factor write,
// which has no grant. An ordinary expired-token 401 still refreshes and resends.
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const superseded = () => json({ title: "Auth.CredentialsSuperseded", detail: "Your credentials changed." }, 401);
const b64url = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const token = () => `hdr.${b64url(JSON.stringify({ sub: "u1", account_id: "acct-A", exp: 9999999999 }))}.sig`;
const grant = () => crypto.randomUUID();
const credential = () => ({ id: crypto.randomUUID(), rawId: crypto.randomUUID(), type: "public-key" }) as unknown as RegistrationResponseJSON;

// The grant-carrying requests: the Users writes, consent (a GET), the
// two-factor writes and the passkey writes. plainResend marks the requests
// the shared expired-token case below runs. Three are not marked, each a
// token writer under the auth-cookie lock: turnOffTwoFactor, which adopts a
// pair, and registerPasskey and removePasskey, whose answers the case's
// generic reply cannot stand in for (no passkey, no access token).
type Caller = { name: string; send: () => Promise<unknown>; plainResend: boolean };
const WITH_GRANT: Caller[] = [
  { name: "createUser", send: () => createUser({ email: "a@farm.test", password: freshPassword(), role: "Worker" }, "k", grant()), plainResend: true },
  { name: "setUserPassword", send: () => setUserPassword("u2", { newPassword: freshPassword() }, "k", grant()), plainResend: true },
  { name: "changeUserRole", send: () => changeUserRole("u2", { role: "Admin" }, "k", grant()), plainResend: true },
  { name: "changeUserEmail", send: () => changeUserEmail("u2", { email: "n@farm.test" }, "k", grant()), plainResend: true },
  { name: "disableUser", send: () => disableUser("u2", { reason: null }, "k", grant()), plainResend: true },
  { name: "enableUser", send: () => enableUser("u2", "k", grant()), plainResend: true },
  { name: "assignFlock", send: () => assignFlock("u2", "f1", "k", grant()), plainResend: true },
  { name: "unassignFlock", send: () => unassignFlock("u2", "a1", "k", grant()), plainResend: true },
  { name: "resetUserTwoFactor", send: () => resetUserTwoFactor("u2", "k", grant()), plainResend: true },
  { name: "removeUserPasskeys", send: () => removeUserPasskeys("u2", "k", grant()), plainResend: true },
  { name: "approveConsent (a GET)", send: () => approveConsent("?client_id=x", grant(), ["read"]), plainResend: true },
  { name: "startTwoFactor", send: () => startTwoFactor(grant()), plainResend: true },
  { name: "regenerateRecoveryCodes", send: () => regenerateRecoveryCodes(grant()), plainResend: true },
  { name: "turnOffTwoFactor", send: () => turnOffTwoFactor(grant()), plainResend: false },
  { name: "registerPasskey", send: () => registerPasskey({ ceremony: crypto.randomUUID(), credential: credential(), name: "Passkey" }, grant()), plainResend: false },
  { name: "removePasskey", send: () => removePasskey("id", grant()), plainResend: false },
];

let fetchMock: ReturnType<typeof vi.fn>;
let onUnauth: ReturnType<typeof vi.fn<() => void>>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  setOnTokensChanged(vi.fn());
  onUnauth = vi.fn();
  setOnUnauthenticated(onUnauth);
  setAccessToken("at1");
  clearBoundAccount();
});
afterEach(() => {
  vi.unstubAllGlobals();
  setOnTokensChanged(null);
  setOnUnauthenticated(null);
  clearAccessToken();
  clearBoundAccount();
});

describe("a 401 Auth.CredentialsSuperseded", () => {
  it.each([...WITH_GRANT, { name: "confirmTwoFactor (no grant)", send: () => confirmTwoFactor(freshCode()), plainResend: false }])(
    "on $name goes back to the caller, sent once, with the session kept", async ({ send }) => {
      fetchMock.mockResolvedValueOnce(superseded());

      await expect(send()).rejects.toMatchObject({
        status: 401, title: "Auth.CredentialsSuperseded", message: i18n.t("errors:Auth.CredentialsSuperseded"),
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(onUnauth).not.toHaveBeenCalled();
      expect(getAccessToken()).toBe("at1");
    });
});

it("leaves out of the resend case only the three token writers", () => {
  expect(WITH_GRANT.filter((c) => !c.plainResend).map((c) => c.name))
    .toEqual(["turnOffTwoFactor", "registerPasskey", "removePasskey"]);
});

describe("an expired token's plain 401", () => {
  it.each(WITH_GRANT.filter((c) => c.plainResend))("on $name still refreshes and resends with the same grant", async ({ send }) => {
    fetchMock
      .mockResolvedValueOnce(json({ title: "Unauthorized" }, 401))
      .mockResolvedValueOnce(json({ accessToken: token(), accessTokenExpiry: "2099-01-01T00:00:00Z" }))
      .mockResolvedValueOnce(json({ id: "x", redirectUri: "https://app.example.test/cb" }));

    await send();

    const calls = fetchMock.mock.calls as [string, RequestInit][];
    expect(calls).toHaveLength(3);
    const sent = new Headers(calls[0]![1].headers).get(STEP_UP_HEADER);
    expect(sent).toBeTruthy();
    expect(new Headers(calls[2]![1].headers).get(STEP_UP_HEADER)).toBe(sent);
  });
});

// 407 "walk everything": WITH_GRANT must name every production function that
// puts the step-up header on a request, so a new grant-carrying call fails
// here until it is listed. A top-level statement is a sender when it is an
// exported function that names the header: STEP_UP_HEADER by any import alias
// or as a member (api.STEP_UP_HEADER), or the header's own text. Any other
// statement that names it (a helper, a re-export, a constant) is a violation,
// so a use the walk cannot attribute fails instead of escaping.
// Out of reach: a header name built from pieces at run time.
const SRC = resolve(process.cwd(), "src");
// request.ts declares the header, client.ts re-exports it to the API modules,
// and refresh.ts reads it to refuse a resend; none sends a grant.
const NOT_SENDERS = new Set(["api/request.ts", "api/client.ts", "api/refresh.ts"]);
const HEADER_TEXT = /x-cluckwork-step-up/i;

type Node = { type: string; loc?: { start: { line: number } } } & Record<string, unknown>;
const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && typeof (value as Node).type === "string";

function namesHeader(node: unknown, header: Set<string>): boolean {
  if (!isNode(node)) return false;
  if (node.type === "Identifier" && header.has(node.name as string)) return true;
  if (node.type === "StringLiteral" && HEADER_TEXT.test(node.value as string)) return true;
  if (node.type === "TemplateElement" && HEADER_TEXT.test((node.value as { raw: string }).raw)) return true;
  return Object.entries(node).some(([key, child]) => key !== "loc" && [child].flat().some((c) => namesHeader(c, header)));
}

// The exported function a top-level statement declares, if it is one.
function exportedFunction(statement: Node): string | null {
  const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : null;
  if (!isNode(declaration)) return null;
  if (declaration.type === "FunctionDeclaration") return (declaration.id as { name: string }).name;
  const [only, ...more] = declaration.type === "VariableDeclaration" ? declaration.declarations as Node[] : [];
  const init = only?.init;
  return only && more.length === 0 && isNode(init) && /^(Arrow)?Function(Expression)?$/.test(init.type)
    ? (only.id as { name: string }).name : null;
}

function headerUses(file: string, source: string) {
  const body = parse(source, { sourceType: "module", plugins: ["typescript", "jsx"] }).program.body as unknown as Node[];
  const header = new Set(["STEP_UP_HEADER"]);
  for (const statement of body)
    if (statement.type === "ImportDeclaration")
      for (const spec of statement.specifiers as Node[])
        if (spec.type === "ImportSpecifier" && namesHeader(spec.imported, header)) header.add((spec.local as { name: string }).name);
  const senders: string[] = [];
  const violations: string[] = [];
  for (const statement of body) {
    if (statement.type === "ImportDeclaration" || !namesHeader(statement, header)) continue;
    const sender = exportedFunction(statement);
    if (sender) senders.push(sender);
    else violations.push(`${file}:${statement.loc!.start.line}`);
  }
  return { senders, violations };
}

const productionFiles = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  if (entry.isDirectory()) return path === join(SRC, "test") ? [] : productionFiles(path);
  return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
});

describe("the step-up header's senders", () => {
  it("are exactly WITH_GRANT, and nothing else in the SPA names the header", () => {
    const uses = productionFiles(SRC)
      .map((path) => ({ file: relative(SRC, path), source: readFileSync(path, "utf8") }))
      .filter(({ file, source }) => !NOT_SENDERS.has(file) && (source.includes("STEP_UP_HEADER") || HEADER_TEXT.test(source)))
      .map(({ file, source }) => headerUses(file, source));

    const senders = uses.flatMap((u) => u.senders).sort();
    expect(uses.flatMap((u) => u.violations)).toEqual([]);
    expect(senders.length).toBeGreaterThanOrEqual(16);
    // As lists, not sets: two senders of one name would each need a row.
    expect(senders).toEqual(WITH_GRANT.map((c) => c.name.split(" ")[0]).sort());
  });

  it.each([
    ["an alias", `import { STEP_UP_HEADER as H } from "../client";\nexport const f = (t: string) => ({ [H]: t });`, ["f"], []],
    ["a member", `import * as api from "../client";\nexport function f(t: string) { return { [api.STEP_UP_HEADER]: t }; }`, ["f"], []],
    ["the header's text", `export const f = (t: string) => ({ "X-Cluckwork-Step-Up": t });`, ["f"], []],
    ["a re-export", `export { STEP_UP_HEADER as H } from "../client";`, [], ["x.ts:1"]],
    ["a helper", `import { STEP_UP_HEADER } from "../client";\nconst h = (t: string) => ({ [STEP_UP_HEADER]: t });\nexport const f = () => h("t");`, [], ["x.ts:2"]],
  ])("finds the sender, or the violation, through %s", (_, source, senders, violations) => {
    expect(headerUses("x.ts", source)).toEqual({ senders, violations });
  });
});
