import { relative, resolve, sep } from "node:path";
import * as ts from "typescript/unstable/ast";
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
import { productionSources } from "../test/stepUpCallers";
import { line, openReferences, productionReferences, SRC, walk } from "../test/references";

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

const requestFile = resolve(SRC, "api/request.ts");
function headerUses(file: string, tree: ts.SourceFile, refs: Set<ts.Node>) {
  const listed = new Set<string>();
  for (const statement of tree.statements) {
    if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && statement.exportClause && ts.isNamedExports(statement.exportClause))
      for (const spec of statement.exportClause.elements) listed.add((spec.propertyName ?? spec.name).text);
    if (ts.isExportAssignment(statement) && ts.isIdentifier(statement.expression)) listed.add(statement.expression.text);
  }

  function namesHeader(node: ts.Node) {
    let found = false;
    walk(node, (child) => {
      if (refs.has(child) || ((ts.isStringLiteralLikeNode(child) || ts.isTemplateLiteralToken(child))
        && (HEADER_TEXT.test(child.text) || child.text === "STEP_UP_HEADER"))) found = true;
    });
    return found;
  }

  const senders: string[] = [];
  const others: string[] = [];
  for (const statement of tree.statements) {
    if (ts.isImportDeclaration(statement) || !namesHeader(statement)) continue;
    if (ts.isFunctionDeclaration(statement) || ts.isVariableStatement(statement)) {
      const declaration = ts.isFunctionDeclaration(statement) ? statement
        : statement.declarationList.declarations.length === 1 ? statement.declarationList.declarations[0] : undefined;
      const name = declaration?.name;
      if (declaration && name && ts.isIdentifier(name)) {
        const exported = statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
        if (name.text === "STEP_UP_HEADER") {
          others.push(`${file}: declares STEP_UP_HEADER`);
          continue;
        }
        if (exported && (ts.isFunctionDeclaration(declaration) || (declaration.initializer
          && (ts.isArrowFunction(declaration.initializer) || ts.isFunctionExpression(declaration.initializer))))) {
          senders.push(name.text);
          continue;
        }
        if (!exported && !listed.has(name.text)) {
          others.push(`${file}: reads it in ${name.text}`);
          continue;
        }
      }
    }
    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      const relevant = statement.exportClause.elements.filter(namesHeader);
      if (relevant.length && relevant.every((s) => (s.propertyName ?? s.name).text === "STEP_UP_HEADER" && s.name.text === "STEP_UP_HEADER")) {
        others.push(`${file}: re-exports STEP_UP_HEADER`);
        continue;
      }
    }
    others.push(`${file}:${line(statement)}: names the header`);
  }
  return { senders, others };
}

describe("the step-up header's senders", () => {
  it("are exactly WITH_GRANT, and the header has no other use", () => {
    const project = productionReferences();
    const { nodes } = project.references(requestFile, "STEP_UP_HEADER");
    const uses = productionSources().map((path) =>
      headerUses(relative(SRC, path).split(sep).join("/"), project.source(path), nodes));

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
    const path = file === "x.ts" ? resolve(SRC, "api/cluckwork/x.ts") : resolve(SRC, file);
    const project = openReferences({
      [requestFile]: 'export const STEP_UP_HEADER = "X-Cluckwork-Step-Up";',
      [resolve(SRC, "api/client.ts")]: 'export { STEP_UP_HEADER } from "./request";',
      [path]: source,
    });
    try {
      expect(headerUses(file, project.source(path), project.references(requestFile, "STEP_UP_HEADER").nodes)).toEqual({ senders, others });
    } finally {
      project.close();
    }
  });
});
