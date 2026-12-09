// Shared recursive sentinel scanner for publish-sign.test.mjs and its child stubs.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export function scanDirsForSentinels(dirs, sentinels) {
  assert.ok(Array.isArray(dirs) && dirs.length > 0, "sentinel scan requires at least one root directory");
  const active = Array.isArray(sentinels)
    ? sentinels.filter((s) => typeof s === "string" && s.length > 0)
    : [];
  assert.ok(active.some((s) => /\S/.test(s)), "sentinel scan requires at least one non-whitespace sentinel");

  const hits = [];
  let filesRead = 0;

  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const text = readFileSync(full, "utf8");
        filesRead++;
        for (const s of active) {
          if (text.includes(s)) hits.push(full);
        }
      }
    }
  }

  for (const d of dirs) {
    assert.ok(existsSync(d) && statSync(d).isDirectory(), `sentinel scan root does not exist: ${d}`);
    walk(d);
  }

  assert.ok(filesRead > 0, "sentinel scan read 0 files across all roots");
  return hits;
}
