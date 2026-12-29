#!/usr/bin/env node
// Validates Vitest 5.x shard blob reports and rewrites foreign checkout paths
// to the current merge job's web root (#1656).
//
// Why this exists: Vitest's BlobReporter serializes V8 CoverageMaps keyed by
// absolute filesystem paths from whichever runner executed each shard. When
// shards run on distinct self-hosted runner directories (or PR shards run on
// self-hosted runners while the `web` summary/merge job runs on ubuntu-26.04),
// differing path prefixes split one source file into duplicate CoverageMap keys
// and cause scoped glob/file thresholds (e.g. `src/auth/**`, `src/lib/**`,
// `src/api/refresh.ts`) to resolve relative paths outside `web/` and silently
// miss coverage checks. This script fails closed on missing/extra/empty blobs,
// missing/empty coverage data, or unmappable paths, and normalizes every path
// prefix onto `--web-root` before `vitest run --merge-reports` executes.
//
// Usage:
//   node .github/scripts/web-coverage-blobs.mjs \
//     --dir web/.vitest/blob --expected-shards 2 --web-root web

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isFlattedIndex(ref, tableLength) {
  if (typeof ref !== "string" || !/^(?:0|[1-9][0-9]*)$/.test(ref)) return false;
  const idx = Number(ref);
  return Number.isInteger(idx) && idx >= 0 && idx < tableLength;
}

function normalizePosixRoot(dirPath) {
  const resolved = resolve(dirPath).replaceAll("\\", "/").replace(/\/+$/, "");
  if (!resolved.startsWith("/")) {
    throw new Error(`web root must resolve to an absolute POSIX path, got '${resolved}'`);
  }
  return resolved;
}

function hasPathTraversal(relPath) {
  if (!relPath || relPath.includes("\0") || relPath.includes("\\")) return true;
  return relPath.split("/").some((seg) => seg === "" || seg === "." || seg === "..");
}

function isRegularFile(filePath) {
  try {
    return statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function detectShardWebRoot(firstKey, targetWebRoot) {
  if (typeof firstKey !== "string" || !firstKey.startsWith("/") || firstKey.includes("\\") || firstKey.includes("\0")) {
    throw new Error(`coverage map key is not a clean absolute POSIX path: ${JSON.stringify(firstKey)}`);
  }
  const matches = [];
  let searchFrom = 0;
  while (true) {
    const idx = firstKey.indexOf("/src/", searchFrom);
    if (idx < 0) break;
    const prefix = firstKey.slice(0, idx);
    const rel = firstKey.slice(idx + 1);
    if (prefix.length > 0 && !hasPathTraversal(rel) && isRegularFile(join(targetWebRoot, rel))) {
      matches.push(prefix);
    }
    searchFrom = idx + 1;
  }
  if (matches.length !== 1) {
    throw new Error(
      `cannot map coverage path '${firstKey}' uniquely under '${targetWebRoot}' (matched ${matches.length} candidates)`,
    );
  }
  return matches[0];
}

export function normalizeBlobTable(table, webRoot, label = "blob") {
  const targetWebRoot = normalizePosixRoot(webRoot);
  if (!existsSync(join(targetWebRoot, "src"))) {
    throw new Error(`web root '${targetWebRoot}' does not contain a 'src/' directory`);
  }
  if (!Array.isArray(table) || table.length < 2 || !Array.isArray(table[0]) || table[0].length !== 6) {
    throw new Error(`${label}: invalid Vitest flatted blob structure`);
  }

  const [versionRef, filesRef, , coverageRef] = table[0];
  if (!isFlattedIndex(versionRef, table.length) || typeof table[Number(versionRef)] !== "string" || !table[Number(versionRef)]) {
    throw new Error(`${label}: missing Vitest version in blob`);
  }
  const version = table[Number(versionRef)];

  if (!isFlattedIndex(filesRef, table.length) || !Array.isArray(table[Number(filesRef)]) || table[Number(filesRef)].length === 0) {
    throw new Error(`${label}: blob contains no test file records`);
  }

  if (!isFlattedIndex(coverageRef, table.length)) {
    throw new Error(`${label}: blob has no coverage data (was --coverage omitted?)`);
  }
  const covIdx = Number(coverageRef);
  const coverageMap = table[covIdx];
  if (!isPlainObject(coverageMap)) {
    throw new Error(`${label}: blob coverage payload is not an object`);
  }
  const keys = Object.keys(coverageMap);
  if (keys.length === 0) {
    throw new Error(`${label}: blob coverage map is empty (0 source files)`);
  }

  const shardWebRoot = detectShardWebRoot(keys[0], targetWebRoot);
  const requiredPrefix = `${shardWebRoot}/src/`;
  const rewrittenCoverage = {};
  const rewrittenKeys = new Set();

  for (const key of keys) {
    if (!key.startsWith(requiredPrefix)) {
      throw new Error(`${label}: coverage key '${key}' does not share shard root '${shardWebRoot}'`);
    }
    const rel = key.slice(shardWebRoot.length + 1);
    if (hasPathTraversal(rel) || !isRegularFile(join(targetWebRoot, rel))) {
      throw new Error(`${label}: coverage path '${key}' cannot be mapped to an existing regular file under '${targetWebRoot}'`);
    }
    const entryRef = coverageMap[key];
    if (!isFlattedIndex(entryRef, table.length)) {
      throw new Error(`${label}: coverage entry ref for '${key}' is invalid`);
    }
    const entry = table[Number(entryRef)];
    if (!isPlainObject(entry) || !isFlattedIndex(entry.path, table.length) || table[Number(entry.path)] !== key) {
      throw new Error(`${label}: coverage entry for '${key}' has missing or mismatched path`);
    }
    if (!isFlattedIndex(entry.s, table.length) || !isPlainObject(table[Number(entry.s)])) {
      throw new Error(`${label}: coverage entry for '${key}' is missing statement counts`);
    }
    const newKey = `${targetWebRoot}/${rel}`;
    if (rewrittenKeys.has(newKey)) {
      throw new Error(`${label}: duplicate normalized coverage key '${newKey}'`);
    }
    rewrittenKeys.add(newKey);
    rewrittenCoverage[newKey] = entryRef;
  }

  const changed = shardWebRoot !== targetWebRoot;
  if (changed) {
    table[covIdx] = rewrittenCoverage;
    const prefixSlash = `${shardWebRoot}/`;
    for (let i = 1; i < table.length; i++) {
      const value = table[i];
      if (typeof value !== "string") continue;
      if (value === shardWebRoot) {
        table[i] = targetWebRoot;
      } else if (value.startsWith(prefixSlash)) {
        table[i] = `${targetWebRoot}${value.slice(shardWebRoot.length)}`;
      }
    }
  }

  return { version, shardWebRoot, targetWebRoot, coverageFiles: keys.length, changed };
}

export function normalizeCoverageBlobs({ dir, expectedShards, webRoot }) {
  if (!Number.isInteger(expectedShards) || expectedShards < 1) {
    throw new Error(`--expected-shards must be a positive integer, got ${expectedShards}`);
  }
  const blobDir = resolve(dir);
  const targetWebRoot = normalizePosixRoot(webRoot);
  if (!existsSync(blobDir) || !statSync(blobDir).isDirectory()) {
    throw new Error(`blob directory does not exist: ${blobDir}`);
  }

  const expectedNames = Array.from({ length: expectedShards }, (_, i) => `blob-${i + 1}-${expectedShards}.json`);
  const expectedSet = new Set(expectedNames);
  const actualNames = readdirSync(blobDir).sort();

  const missing = expectedNames.filter((name) => !actualNames.includes(name));
  const extra = actualNames.filter((name) => !expectedSet.has(name));
  if (missing.length > 0 || extra.length > 0) {
    throw new Error(
      `expected exact shard blobs [${expectedNames.join(", ")}] in ${blobDir}; missing=[${missing.join(", ")}] extra=[${extra.join(", ")}]`,
    );
  }

  const versions = new Set();
  const shards = [];
  for (const name of expectedNames) {
    const fullPath = join(blobDir, name);
    const stat = statSync(fullPath);
    if (!stat.isFile() || stat.size === 0) {
      throw new Error(`${name}: shard blob must be a non-empty regular file`);
    }
    let table;
    try {
      table = JSON.parse(readFileSync(fullPath, "utf8"));
    } catch (err) {
      throw new Error(`${name}: failed to parse JSON: ${err.message}`);
    }
    const result = normalizeBlobTable(table, targetWebRoot, name);
    versions.add(result.version);
    if (result.changed) {
      writeFileSync(fullPath, JSON.stringify(table), "utf8");
    }
    shards.push({ file: name, ...result });
  }

  if (versions.size !== 1) {
    throw new Error(`shard blobs were generated by mismatched Vitest versions: ${[...versions].join(", ")}`);
  }

  return { targetWebRoot, expectedShards, version: [...versions][0], shards };
}

export function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dir" || arg === "--web-root") {
      if (i + 1 >= argv.length) throw new Error(`missing value for ${arg}`);
      opts[arg === "--dir" ? "dir" : "webRoot"] = argv[++i];
    } else if (arg === "--expected-shards") {
      if (i + 1 >= argv.length) throw new Error("missing value for --expected-shards");
      const raw = argv[++i];
      if (!/^[1-9][0-9]*$/.test(raw)) throw new Error(`--expected-shards must be a positive integer, got '${raw}'`);
      opts.expectedShards = Number(raw);
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  if (!opts.dir || !opts.webRoot || opts.expectedShards === undefined) {
    throw new Error("usage: web-coverage-blobs.mjs --dir <blob-dir> --expected-shards <N> --web-root <web-dir>");
  }
  return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const summary = normalizeCoverageBlobs(parseArgs(process.argv.slice(2)));
    for (const s of summary.shards) {
      const action = s.changed ? `normalized '${s.shardWebRoot}' -> '${s.targetWebRoot}'` : "already rooted";
      console.log(`${s.file}: ${s.coverageFiles} coverage files (${action})`);
    }
  } catch (err) {
    console.error(`::error::web-coverage-blobs: ${err.message}`);
    process.exit(1);
  }
}
