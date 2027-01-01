import { defineConfig } from "vitest/config";
import baseConfig from "./vite.config.ts";

// #1656 — shard collection config used by CI's 2-way Vitest matrix.
// Each shard executes half the suite and emits a blob report containing its
// V8 CoverageMap. Vitest evaluates coverage.thresholds on every run, even with
// --shard, which would fail partial shards before merge. Clearing thresholds
// and reporters here keeps collection fast while leaving vite.config.ts
// untouched for local `npm run test:coverage` and CI's `--merge-reports` gate.
export default defineConfig((env) => {
  const resolved = baseConfig(env);
  return {
    ...resolved,
    test: {
      ...resolved.test,
      coverage: {
        ...resolved.test?.coverage,
        reporter: [],
        thresholds: undefined,
      },
    },
  };
});
