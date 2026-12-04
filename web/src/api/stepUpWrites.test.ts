import { readFileSync } from "node:fs";
import { relative, sep } from "node:path";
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
import { isNode, productionSources, SRC } from "../test/stepUpCallers";
import type { Node } from "../test/stepUpCallers";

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
// here until it is listed. Every production module is parsed, and each
// top-level statement that names the header is one of:
// - a sender: an exported function, listed in WITH_GRANT;
// - the header's declaration, its re-export under its own name, or a
//   module-private reader, each alone in its statement and listed in
//   OTHER_USES with its file;
// - anything else (a renamed re-export, an exported constant), a violation.
// A statement names the header through STEP_UP_HEADER by any import alias,
// as a member (api.STEP_UP_HEADER or api["STEP_UP_HEADER"]), or the header's
// own text in a string or a template, escapes read as written.
// Out of reach: a name built from pieces at run time, and a private reader
// reached through a value (an alias constant or a default object), such as a
// sender hung on the reader and exported as `export const x = reader.send`.
const HEADER_TEXT = /^x-cluckwork-step-up$/i;
const OTHER_USES = [
  "api/client.ts: re-exports STEP_UP_HEADER",
  "api/refresh.ts: reads it in isUnresendable",
  "api/request.ts: declares STEP_UP_HEADER",
];

const nameOf = (node: unknown) => (isNode(node) ? (node.name ?? node.value) : undefined) as string | undefined;

function namesHeader(node: unknown, header: Set<string>): boolean {
  if (!isNode(node)) return false;
  if (node.type === "Identifier" && header.has(node.name as string)) return true;
  const text = node.type === "StringLiteral" ? node.value as string
    : node.type === "TemplateElement" ? (node.value as { cooked?: string }).cooked : undefined;
  if (text !== undefined && (header.has(text) || HEADER_TEXT.test(text))) return true;
  return Object.entries(node).some(([key, child]) => key !== "loc" && [child].flat().some((c) => namesHeader(c, header)));
}

// What a top-level statement that names the header is, by what it declares.
function classify(statement: Node, file: string, listed: Set<string>, header: Set<string>): { sender: string } | { other: string } {
  const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
  const declarators = isNode(declaration) && declaration.type === "VariableDeclaration" ? declaration.declarations as Node[] : [];
  const declared = isNode(declaration) && declaration.type === "FunctionDeclaration" ? [nameOf(declaration.id)]
    : declarators.map((d) => nameOf(d.id));
  const functionValued = isNode(declaration) && (declaration.type === "FunctionDeclaration"
    || (declarators.length === 1 && /^(Arrow)?Function(Expression)?$/.test((declarators[0]!.init as Node | undefined)?.type ?? "")));
  // A re-export's specifiers that name the header, by its name or any import alias.
  const headerSpecifiers = ((statement.specifiers as Node[] | undefined) ?? []).filter((s) => namesHeader(s, header));

  if (declared.length === 1 && declared[0] === "STEP_UP_HEADER") return { other: `${file}: declares STEP_UP_HEADER` };
  if (statement.type === "ExportNamedDeclaration" && isNode(statement.declaration) && functionValued && declared.length === 1)
    return { sender: declared[0]! };
  if (statement.type === "ExportNamedDeclaration" && !statement.declaration && isNode(statement.source) && headerSpecifiers.length > 0
    && headerSpecifiers.every((s) => s.type === "ExportSpecifier" && nameOf(s.local) === "STEP_UP_HEADER" && nameOf(s.exported) === "STEP_UP_HEADER"))
    return { other: `${file}: re-exports STEP_UP_HEADER` };
  if (statement.type !== "ExportNamedDeclaration" && declared.length === 1 && declared[0] && !listed.has(declared[0]))
    return { other: `${file}: reads it in ${declared[0]}` };
  return { other: `${file}:${statement.loc?.start.line}: names the header` };
}

function headerUses(file: string, source: string) {
  const plugins = ["typescript" as const, ...(/x$/.test(file) ? ["jsx" as const] : [])];
  const body = parse(source, { sourceType: "module", plugins }).program.body as unknown as Node[];
  const header = new Set(["STEP_UP_HEADER"]);
  for (const statement of body)
    if (statement.type === "ImportDeclaration")
      for (const spec of statement.specifiers as Node[])
        if (spec.type === "ImportSpecifier" && namesHeader(spec.imported, header)) header.add(nameOf(spec.local)!);
  // Names exported by a list or as the default: a reader among them is not
  // module-private, so it is a violation.
  const listed = new Set(body.flatMap((statement) => statement.type === "ExportDefaultDeclaration" ? [nameOf(statement.declaration)]
    : statement.type === "ExportNamedDeclaration" && !statement.declaration && !statement.source
      ? (statement.specifiers as Node[]).map((spec) => nameOf(spec.local)) : []).filter((name) => name !== undefined));
  const senders: string[] = [];
  const others: string[] = [];
  for (const statement of body) {
    if (statement.type === "ImportDeclaration" || !namesHeader(statement, header)) continue;
    const use = classify(statement, file, listed, header);
    if ("sender" in use) senders.push(use.sender);
    else others.push(use.other);
  }
  return { senders, others };
}

describe("the step-up header's senders", () => {
  it("are exactly WITH_GRANT, and the header has no other use", () => {
    const uses = productionSources().map((path) =>
      headerUses(relative(SRC, path).split(sep).join("/"), readFileSync(path, "utf8")));

    const senders = uses.flatMap((u) => u.senders).sort();
    expect(uses.flatMap((u) => u.others).sort()).toEqual(OTHER_USES);
    expect(senders.length).toBeGreaterThanOrEqual(16);
    // As lists, not sets: two senders of one name would each need a row.
    expect(senders).toEqual(WITH_GRANT.map((c) => c.name.split(" ")[0]).sort());
  }, 20_000);

  it.each([
    ["an alias", "x.ts", `import { STEP_UP_HEADER as H } from "../client";\nexport const f = (t: string) => ({ [H]: t });`, ["f"], []],
    ["a string-named import", "x.ts", `import { "STEP_UP_HEADER" as H } from "../client";\nexport const f = (t: string) => ({ [H]: t });`, ["f"], []],
    ["a member", "x.ts", `import * as api from "../client";\nexport function f(t: string) { return { [api.STEP_UP_HEADER]: t }; }`, ["f"], []],
    ["a computed member", "x.ts", `import * as api from "../client";\nexport const f = (t: string) => ({ [api["STEP_UP_HEADER"]]: t });`, ["f"], []],
    ["the header's text", "x.ts", `export const f = (t: string) => ({ "X-Cluckwork-Step-Up": t });`, ["f"], []],
    ["the header's text with an escape", "x.ts", `export const f = (t: string) => ({ "\\x58-Cluckwork-Step-Up": t });`, ["f"], []],
    ["the header's text in a template", "x.ts", "export const f = (t: string) => ({ [`\\x58-cluckwork-step-up`]: t });", ["f"], []],
    ["a renamed re-export", "api/client.ts", `export { STEP_UP_HEADER as GRANT_HEADER } from "./request";`, [], ["api/client.ts:1: names the header"]],
    ["a sender added to refresh.ts", "api/refresh.ts",
      `import { STEP_UP_HEADER } from "./request";\nexport const apiPostGranted = (path: string, grant: string) => apiPost(path, undefined, undefined, { [STEP_UP_HEADER]: grant });`,
      ["apiPostGranted"], []],
    ["a helper", "x.ts", `import { STEP_UP_HEADER } from "../client";\nconst h = (t: string) => ({ [STEP_UP_HEADER]: t });\nexport const f = () => h("t");`, [], ["x.ts: reads it in h"]],
    ["an exported constant", "x.ts", `import { STEP_UP_HEADER } from "../client";\nexport const GRANT = { name: STEP_UP_HEADER };`, [], ["x.ts:2: names the header"]],
    // #1466 r2 (Gemini P2-1, Opus P3-2) — one OTHER_USES row covers one use.
    ["a second declarator beside the declaration", "api/request.ts",
      `export const STEP_UP_HEADER = "X-Cluckwork-Step-Up", grantHeaders = (t: string) => ({ [STEP_UP_HEADER]: t });`,
      [], ["api/request.ts:1: names the header"]],
    // #1466 r3 (Gemini P3-2) — only the specifiers that name the header count.
    ["a re-export beside another name", "api/client.ts",
      `export { STEP_UP_HEADER, CSRF_HEADER } from "./request";`, [], ["api/client.ts: re-exports STEP_UP_HEADER"]],
    ["a re-export beside another name renamed", "api/client.ts",
      `export { STEP_UP_HEADER, CSRF_HEADER as CSRF } from "./request";`, [], ["api/client.ts: re-exports STEP_UP_HEADER"]],
    ["a re-export that also passes an alias", "api/client.ts",
      `export { STEP_UP_HEADER, STEP_UP_HEADER as GRANT } from "./request";`, [], ["api/client.ts:1: names the header"]],
    // #1466 r4 (Opus P2-1, Gemini P2-1, the reporter's P2-1) — an import alias
    // names the header too, so a re-export of it is no plain re-export.
    ["a re-export of an import alias beside the plain one", "api/client.ts",
      `import { STEP_UP_HEADER, STEP_UP_HEADER as H } from "./request";\nexport { STEP_UP_HEADER, H as GRANT };`,
      [], ["api/client.ts:2: names the header"]],
    ["a re-export of an import alias alone", "api/client.ts",
      `import { STEP_UP_HEADER as H } from "./request";\nexport { H as GRANT };`, [], ["api/client.ts:2: names the header"]],
    ["a reader exported by a list", "api/refresh.ts",
      `import { STEP_UP_HEADER } from "./request";\nconst isUnresendable = (h: Headers) => h.has(STEP_UP_HEADER);\nexport { isUnresendable };`,
      [], ["api/refresh.ts:2: names the header"]],
  ])("finds the sender, or the other use, through %s", (_, file, source, senders, others) => {
    expect(headerUses(file, source)).toEqual({ senders, others });
  });
});
