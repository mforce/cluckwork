// Shared recursive sentinel scanner for publish-sign.test.mjs and its child stubs.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function scanDirsForSentinels(dirs, sentinels) {
  const active = sentinels.filter((s) => typeof s === "string" && s.length > 0);
  if (active.length === 0) return [];
  const hits = [];
  function walk(dir) {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const text = readFileSync(full, "utf8");
        for (const s of active) {
          if (text.includes(s)) hits.push(full);
        }
      }
    }
  }
  for (const d of dirs) walk(d);
  return hits;
}
