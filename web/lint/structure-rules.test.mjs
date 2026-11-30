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

// [rule, path, source, expected count of that rule's messages]. A 0 under "not followed" pins a known gap.
const rows = [
  // 8a: an endpoint module imports only ../client, ./<sibling> and ../../lib/<helper>.
  ['no-restricted-imports', endpoint, 'import { apiGet } from "../client";', 0],
  ['no-restricted-imports', endpoint, 'import { apiGet } from "../client.ts";', 0],
  ['no-restricted-imports', endpoint, 'import type { Page } from "./shared";', 0],
  ['no-restricted-imports', endpoint, 'import { newId } from "../../lib/ids";', 0],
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
  // not followed: a dynamic import and an import type.
  ['no-restricted-imports', endpoint, 'export const load = () => import("../session");', 0],
  ['no-restricted-imports', endpoint, 'export type Session = typeof import("../session");', 0],
];

for (const [rule, path, code, expected] of rows) {
  test(`${rule} ${expected} at ${path}: ${code.split('\n')[0].slice(0, 70)}`, async () => {
    const [result] = await eslint.lintText(code, { filePath: `${web}${path}` });
    assert.deepEqual(result.messages.filter((m) => m.fatal), []);
    assert.equal(result.messages.filter((m) => m.ruleId === rule).length, expected, JSON.stringify(result.messages));
  });
}
