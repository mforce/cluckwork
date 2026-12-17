// Rows for the structure rules in eslint.config.js, linted in memory with the real config.
// Run from web/: node --test lint/structure-rules.test.mjs (CI's Lint step runs every lint/*.test.mjs).
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { ESLint } from 'eslint';

const web = fileURLToPath(new URL('..', import.meta.url));
const eslint = new ESLint({ cwd: web });

// Paths name existing files, so the typed parser's project service accepts the in-memory text.
const endpoint = 'src/api/cluckwork/flocks.ts';
const outside = 'src/routes/Login.tsx';
const outsideTest = 'src/routes/Login.test.tsx';
const frozen = 'src/routes/Dashboard.tsx';
const bareHook = 'cluckwork/no-bare-use-translation';
const code = 'cluckwork/no-credentials-superseded-literal';

// [rule, path, source, expected count of that rule's messages]. A 0 under "not followed" pins a known gap.
const rows = [
  // An endpoint module imports only ../client, ./<sibling> and ../../lib/<helper>.
  ['no-restricted-imports', endpoint, 'import { apiGet } from "../client";', 0],
  ['no-restricted-imports', endpoint, 'import { apiGet } from "../client.ts";', 0],
  ['no-restricted-imports', endpoint, 'import type { Page } from "./shared";', 0],
  ['no-restricted-imports', endpoint, 'import { newId } from "../../lib/ids";', 0],
  ['no-restricted-imports', endpoint, 'import type { Page } from "./shared.types";', 0],
  ['no-restricted-imports', endpoint, 'import { newId } from "../../lib/ids.helpers";', 0],
  ['no-restricted-imports', endpoint, 'import { useState } from "react";', 0],
  ['no-restricted-imports', endpoint, 'import { FARM_SUSPENDED } from "../session";', 1],
  ['no-restricted-imports', endpoint, 'import type { AccessTokenResponse } from "../types";', 1],
  ['no-restricted-imports', endpoint, 'export { FARM_SUSPENDED } from "../session";', 1],
  ['no-restricted-imports', endpoint, 'export * from "../errors";', 1],
  ['no-restricted-imports', endpoint, 'import { FARM_SUSPENDED } from "../client/../session";', 1],
  ['no-restricted-imports', endpoint, 'import { FARM_SUSPENDED } from "./../session";', 1],
  ['no-restricted-imports', endpoint, 'import { FARM_SUSPENDED } from "../../lib/../api/session";', 1],
  ['no-restricted-imports', endpoint, 'import { FARM_SUSPENDED } from "../../api/session";', 1],
  ['no-restricted-imports', endpoint, 'import { listFlocks } from "../cluckwork";', 1],
  ['no-restricted-imports', endpoint, 'import session = require("../session");', 1],
  // not followed: a dynamic import() and a typeof import() type; a root-relative path, which tsc refuses (TS2307).
  ['no-restricted-imports', endpoint, 'export const load = () => import("../session");', 0],
  ['no-restricted-imports', endpoint, 'export type Session = typeof import("../session");', 0],
  ['no-restricted-imports', endpoint, 'import { FARM_SUSPENDED } from "/src/api/session";', 0],

  // An API entry module (oauth.ts, errorReport.ts, cluckwork.ts) imports only ./client, ./cluckwork/<module> and
  // ../lib/<helper>.
  ['no-restricted-imports', 'src/api/oauth.ts', 'import { apiFetch } from "./client";', 0],
  ['no-restricted-imports', 'src/api/errorReport.ts', 'import { newTraceparent } from "../lib/traceparent";', 0],
  ['no-restricted-imports', 'src/api/cluckwork.ts', 'export * from "./cluckwork/flocks";', 0],
  ['no-restricted-imports', 'src/api/oauth.ts', 'import { logout } from "./session";', 1],
  ['no-restricted-imports', 'src/api/errorReport.ts', 'import type { ApiError } from "./errors";', 1],
  ['no-restricted-imports', 'src/api/cluckwork.ts', 'export * from "./cluckwork/../session";', 1],

  // Outside web/src/api, non-test code imports only api/client, api/cluckwork, api/oauth and api/errorReport.
  ['no-restricted-imports', outside, 'import { stepUp } from "../api/client";', 0],
  ['no-restricted-imports', outside, 'import { stepUp } from "../api/client.ts";', 0],
  ['no-restricted-imports', outside, 'import type { ApiError } from "../api/client";', 0],
  ['no-restricted-imports', outside, 'import { listFlocks } from "../api/cluckwork";', 0],
  ['no-restricted-imports', outside, 'import { previewConsent } from "../api/oauth";', 0],
  ['no-restricted-imports', outside, 'import { reportClientError } from "../api/errorReport";', 0],
  ['no-restricted-imports', outside, 'import { newId } from "../lib/ids";', 0],
  ['no-restricted-imports', outside, 'import { thing } from "some-pkg/api/thing";', 0],
  ['no-restricted-imports', outside, 'import { freshCode } from "../test/codes";', 1],
  ['no-restricted-imports', 'src/routes/account/usePasskeys.ts', 'import { Widget } from "./tests/Widget";', 1],
  ['no-restricted-imports', outside, 'import { latest } from "../lib/testing";', 0],
  ['no-restricted-imports', outsideTest, 'import { freshCode } from "../test/codes";', 0],
  ['no-restricted-imports', outsideTest, 'import { logout } from "../api/session";', 0],
  ['no-restricted-imports', outside, 'import { FARM_SUSPENDED } from "../api/session";', 1],
  ['no-restricted-imports', outside, 'import { FARM_SUSPENDED } from "../api/session.ts";', 1],
  ['no-restricted-imports', outside, 'import { FARM_SUSPENDED } from "../api/session.js";', 1],
  ['no-restricted-imports', outside, 'import type { ApiError } from "../api/errors";', 1],
  ['no-restricted-imports', outside, 'export { FARM_SUSPENDED } from "../api/session";', 1],
  ['no-restricted-imports', outside, 'export * from "../api/types";', 1],
  ['no-restricted-imports', outside, 'import { FARM_SUSPENDED } from "../api/../api/session";', 1],
  ['no-restricted-imports', outside, 'import { FARM_SUSPENDED } from "../lib/../api/session";', 1],
  ['no-restricted-imports', outside, 'import { stepUp } from "../api/client/../session";', 1],
  ['no-restricted-imports', outside, 'import { FARM_SUSPENDED } from "/src/api/session";', 1],
  ['no-restricted-imports', outside, 'import { startTwoFactor } from "../api/cluckwork/twoFactor";', 1],
  ['no-restricted-imports', outside, 'import session = require("../api/session");', 1],
  ['no-restricted-imports', 'src/main.tsx', 'import { STEP_UP_HEADER } from "./api/request";', 1],
  ['no-restricted-imports', 'src/routes/account/usePasskeys.ts', 'import { apiFetch } from "../../api/refresh";', 1],
  // not followed: a dynamic import() and a typeof import() type.
  ['no-restricted-imports', outside, 'export const load = () => import("../api/session");', 0],
  ['no-restricted-imports', outside, 'export type Session = typeof import("../api/session");', 0],

  // No useTranslation call as a bare statement.
  [bareHook, frozen, 'export function A() { useTranslation(); return null; }', 1],
  [bareHook, frozen, 'export function A() { useTranslation("common"); return null; }', 1],
  [bareHook, frozen, 'export function A() { hooks.useTranslation(); return null; }', 1],
  [bareHook, outsideTest, 'it("throws", () => { expect(() => { useTranslation(); }).toThrow(); });', 0],
  [bareHook, frozen, 'export function A() { const { t } = useTranslation(); return t("x"); }', 0],
  // not followed: a call made an expression by `void`.
  [bareHook, frozen, 'export function A() { void useTranslation(); return null; }', 0],

  // No "Auth.CredentialsSuperseded" literal outside api/errors.ts, the locale catalogs and test code.
  [code, frozen, 'export const f = (e: { title: string }) => e.title === "Auth.CredentialsSuperseded";', 1],
  [code, outside, 'export const c = `Auth.CredentialsSuperseded`;', 1],
  [code, outside, 'export type Code = "Auth.CredentialsSuperseded";', 1],
  [code, outside, 'export const x = <i data-code="Auth.CredentialsSuperseded" />;', 1],
  [code, 'src/i18n/resolve.ts', 'export const c = "Auth.CredentialsSuperseded";', 1],
  [code, 'src/api/refresh.ts', 'export const c = "Auth.CredentialsSuperseded";', 1],
  [code, 'src/api/errors.ts', 'export const CREDENTIALS_SUPERSEDED = "Auth.CredentialsSuperseded";', 0],
  [code, 'src/i18n/en.ts', 'export const m = { "Auth.CredentialsSuperseded": "Your sign-in changed." };', 0],
  [code, outsideTest, 'it("x", () => { expect(title).toBe("Auth.CredentialsSuperseded"); });', 0],
  [code, 'src/test/stepUpCallers.ts', 'export const c = "Auth.CredentialsSuperseded";', 0],
  [code, outside, 'export const c = "Auth.CredentialsSupersededLater";', 0],
  [code, outside, '// a 401 "Auth.CredentialsSuperseded" is handled by the client\nexport const c = 1;', 0],
  // not followed: a code built from parts.
  [code, outside, 'export const c = "Auth." + "CredentialsSuperseded";', 0],
  [code, outside, 'export const c = `Auth.${"CredentialsSuperseded"}`;', 0],

  // react-hooks/refs: no ref reads or writes during render in prod or test files.
  ['react-hooks/refs', outside, 'import { useRef } from "react"; export function A({ x }: { x: number }) { const r = useRef(x); r.current = x; return null; }', 1],
  ['react-hooks/refs', outside, 'import { useRef } from "react"; export function A({ x }: { x: number }) { const r = useRef(x); return r.current; }', 1],
  ['react-hooks/refs', outside, 'import { useRef } from "react"; export function useA(x: number) { const r = useRef(x); r.current = x; return r; }', 1],
  ['react-hooks/refs', outsideTest, 'import { useRef } from "react"; export function A({ x }: { x: number }) { const r = useRef(x); r.current = x; return null; }', 1],
  ['react-hooks/refs', outside, 'import { useLayoutEffect, useRef } from "react"; export function A({ x }: { x: number }) { const r = useRef(x); useLayoutEffect(() => { r.current = x; }, [x]); return <button onClick={() => { void r.current; }} />; }', 0],
  // not followed: compiler bailout on a hoisted function declaration referenced before it is declared, or a ref access inside try/finally.
  ['react-hooks/refs', outside, 'import { useRef, useState } from "react"; export function useA(x: number) { const [, setN] = useState(0); const r = useRef(x); r.current = x; const a = () => { helper(); }; function helper() { setN(1); } return { a, helper }; }', 0],
  ['react-hooks/refs', outside, 'import { useRef } from "react"; export function A({ x }: { x: number }) { const r = useRef(x); try { r.current = x; } finally { void x; } return null; }', 0],

  // max-lines: 500 for source files, 1,500 for test code, none for the locale catalogs. A final newline adds no line.
  ['max-lines', outside, lines(500), 0],
  ['max-lines', outside, lines(501), 1],
  ['max-lines', outsideTest, lines(1500), 0],
  ['max-lines', outsideTest, lines(1501), 1],
  ['max-lines', 'src/test/stepUpCallers.ts', lines(600), 0],
  ['max-lines', 'src/test/stepUpCallers.ts', lines(1501), 1],
  ['max-lines', 'src/i18n/en.ts', lines(600), 0],
  ['max-lines', 'src/i18n/resolve.ts', lines(501), 1],
];

function lines(count) {
  return `// ${count} lines\n` + 'export const a = 1;\n'.repeat(count - 1);
}

for (const [rule, path, source, expected] of rows) {
  test(`${rule} ${expected} at ${path}: ${source.split('\n')[0].slice(0, 70)}`, async () => {
    const [result] = await eslint.lintText(source, { filePath: `${web}${path}` });
    assert.deepEqual(result.messages.filter((m) => m.fatal), []);
    assert.equal(result.messages.filter((m) => m.ruleId === rule).length, expected, JSON.stringify(result.messages));
  });
}

// Each selector reports under exactly its own rule name, once, in a file of each block that carries it. A copy under
// the other local name or under no-restricted-syntax would report it twice, or let a frozen count absorb it.
const selectorRules = ['no-restricted-syntax', bareHook, code];
const ownName = [
  [bareHook, 'export function A() { useTranslation(); return null; }'],
  [code, 'export const c = "Auth.CredentialsSuperseded";'],
];
for (const path of [frozen, 'src/lib/secondFactorMessage.ts']) {
  for (const [rule, source] of ownName) {
    test(`${rule} alone reports its selector at ${path}`, async () => {
      const [result] = await eslint.lintText(source, { filePath: `${web}${path}` });
      assert.deepEqual(result.messages.filter((m) => selectorRules.includes(m.ruleId)).map((m) => m.ruleId), [rule]);
    });
  }
}

// Each local rule reports the message configured for it: fed one violation each, the two report two messages.
test('the two local rules report their own messages', async () => {
  const source = 'export function A() { useTranslation(); return "Auth.CredentialsSuperseded"; }';
  const [result] = await eslint.lintText(source, { filePath: `${web}${outside}` });
  const messageOf = (rule) => result.messages.filter((m) => m.ruleId === rule).map((m) => m.message);
  assert.equal(messageOf(bareHook).length, 1);
  assert.equal(messageOf(code).length, 1);
  assert.notEqual(messageOf(bareHook)[0], messageOf(code)[0]);
});

// The local rule refuses a configuration that would check nothing or drop a selector without a word. Linted as a test
// file, which the configured rule leaves out, because a severity-only setting keeps the options an earlier block set.
const misconfigured = {
  'an empty selector list': [],
  'a selector listed twice': [{ selector: 'Literal', message: 'a' }, { selector: 'Literal', message: 'b' }],
  'an empty selector': [{ selector: '', message: 'a' }],
  'an empty message': [{ selector: 'Literal', message: '' }],
};
for (const [shape, options] of Object.entries(misconfigured)) {
  test(`${bareHook} refuses ${shape}`, async () => {
    const strict = new ESLint({ cwd: web, overrideConfig: { files: ['src/**/*.{ts,tsx}'], rules: { [bareHook]: ['error', ...options] } } });
    // A text no selector matches, so only the configuration can be refused.
    await assert.rejects(strict.lintText('export {};', { filePath: `${web}${outsideTest}` }));
  });
}

// Paths the tree has no file at yet; the config each one gets stands in for a lint. [path, rule, expected setting],
// where 0 means the rule is off or not configured there.
const configRows = [
  ['src/routes/Login.spec.ts', 'max-lines', [2, { max: 1500 }]],
  ['src/routes/tests/helpers.ts', 'max-lines', [2, { max: 1500 }]],
  ['src/lib/test/fake.tsx', 'max-lines', [2, { max: 1500 }]],
  ['src/api/cluckwork/flocks.test.ts', 'no-restricted-imports', 0],
  ['src/test/fixture.js', 'max-lines', 0],
];
for (const [path, rule, expected] of configRows) {
  test(`${rule} at ${path} is ${JSON.stringify(expected)}`, async () => {
    const setting = (await eslint.calculateConfigForFile(`${web}${path}`))?.rules?.[rule];
    assert.deepEqual(expected === 0 ? (setting?.[0] ?? 0) : setting, expected);
  });
}

// A comment can switch a rule off, and no ESLint setting refuses one. With inline configuration off, ESLint ignores
// every directive, so the tree must still pass the structure rules that have no other backstop. max-lines is left out:
// its 12 legacy files are suppressed, and FileSizeLimitTests holds every file's cap whatever a comment says. These
// rules need no type information, so the pass skips the type-aware parser setup. It first checks its own options: one
// violation per rule behind a bare disable comment must still be reported.
test('web/src passes the structure rules with inline configuration off', async () => {
  const inlineOff = new ESLint({
    cwd: web,
    allowInlineConfig: false,
    ruleFilter: ({ ruleId }) => ruleId === 'no-restricted-imports' || ruleId.startsWith('cluckwork/') || ruleId === 'react-hooks/refs',
    overrideConfig: { languageOptions: { parserOptions: { projectService: false } } },
  });
  const hidden = '/* eslint-disable */\nimport { useRef } from "react";\nimport { a } from "../api/session";\n'
    + 'export function A() { const r = useRef(0); r.current = 1; useTranslation(); return a ?? "Auth.CredentialsSuperseded"; }\n';
  const [check] = await inlineOff.lintText(hidden, { filePath: `${web}${outside}` });
  assert.deepEqual(check.messages.map((m) => m.ruleId ?? m.message).sort(), [bareHook, code, 'no-restricted-imports', 'react-hooks/refs']);
  const results = await inlineOff.lintFiles(['src']);
  assert.ok(results.length > 400, `linted only ${results.length} files`);
  assert.deepEqual(results.flatMap((r) => r.messages.map((m) => `${r.filePath}:${m.line} ${m.ruleId ?? m.message}`)), []);
});
