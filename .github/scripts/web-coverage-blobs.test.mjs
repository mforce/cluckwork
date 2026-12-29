// Self-tests for .github/scripts/web-coverage-blobs.mjs (#1656).
// Run with `node --test .github/scripts/web-coverage-blobs.test.mjs`.

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { normalizeBlobTable, normalizeCoverageBlobs, parseArgs } from "./web-coverage-blobs.mjs";
import { extractSteps, extractStepTopLevelKeys, splitWorkflowJobs } from "./workflow-yaml.mjs";

const CLI = fileURLToPath(new URL("./web-coverage-blobs.mjs", import.meta.url));
const REPO_WEB = fileURLToPath(new URL("../../web", import.meta.url));
const VITEST_BIN = join(REPO_WEB, "node_modules", ".bin", "vitest");

// Builds a minimal Vitest 5.x flatted blob table matching BlobReporter's exact
// `[version, files, errors, coverage, executionTime, environmentModules]` tuple.
function makeFlattedBlob({
  version = "5.1.2",
  webRoot,
  sourceRelPaths = ["src/lib/languageHint.ts", "src/api/refresh.ts"],
  testRelPath = "src/lib/languageHint.test.ts",
  includeCoverage = true,
  emptyCoverage = false,
}) {
  const table = [];
  const push = (val) => {
    const idx = table.length;
    table.push(val);
    return String(idx);
  };
  // Reserve slot 0 for the root tuple
  table.push(null);
  const versionRef = push(version);
  const filepathRef = push(`${webRoot}/${testRelPath}`);
  const fileTaskRef = push({ filepath: filepathRef });
  const filesRef = push([fileTaskRef]);
  const errorsRef = push([]);

  let coverageRef = null;
  if (includeCoverage) {
    const covMap = {};
    if (!emptyCoverage) {
      for (const rel of sourceRelPaths) {
        const abs = `${webRoot}/${rel}`;
        const pathRef = push(abs);
        const sRef = push({ 0: 1 });
        const emptyObjRef = push({});
        const entryRef = push({
          path: pathRef,
          statementMap: emptyObjRef,
          fnMap: emptyObjRef,
          branchMap: emptyObjRef,
          s: sRef,
          f: emptyObjRef,
          b: emptyObjRef,
        });
        covMap[abs] = entryRef;
      }
    }
    coverageRef = push(covMap);
  }

  const extRef = push(`${webRoot}/node_modules/vitest/dist/index.js`);
  const envRef = push({ "": { external: [extRef] } });
  table[0] = [versionRef, filesRef, errorsRef, coverageRef, 1234.5, envRef];
  return table;
}

function withScratchWeb(files, fn) {
  const root = mkdtempSync(join(tmpdir(), "web-cov-blobs-"));
  const webRoot = join(root, "home", "runner", "work", "cluckwork", "cluckwork", "web");
  const blobDir = join(webRoot, ".vitest", "blob");
  mkdirSync(blobDir, { recursive: true });
  for (const rel of files) {
    const full = join(webRoot, rel);
    mkdirSync(resolve(full, ".."), { recursive: true });
    writeFileSync(full, "export const x = 1;\n", "utf8");
  }
  try {
    return fn({ root, webRoot, blobDir });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("normalizes two shard blobs from distinct foreign runner roots onto the merge web root", () => {
  const rels = ["src/lib/languageHint.ts", "src/api/refresh.ts"];
  withScratchWeb(rels, ({ webRoot, blobDir }) => {
    const foreign1 = "/runner-1/_work/cluckwork/cluckwork/web";
    const foreign2 = "/runner-2/_work/cluckwork/cluckwork/web";
    writeFileSync(
      join(blobDir, "blob-1-2.json"),
      JSON.stringify(makeFlattedBlob({ webRoot: foreign1, sourceRelPaths: rels, testRelPath: "src/lib/languageHint.test.ts" })),
    );
    writeFileSync(
      join(blobDir, "blob-2-2.json"),
      JSON.stringify(makeFlattedBlob({ webRoot: foreign2, sourceRelPaths: rels, testRelPath: "src/api/refresh.test.ts" })),
    );

    const summary = normalizeCoverageBlobs({ dir: blobDir, expectedShards: 2, webRoot });
    assert.equal(summary.expectedShards, 2);
    assert.equal(summary.shards[0].shardWebRoot, foreign1);
    assert.equal(summary.shards[1].shardWebRoot, foreign2);
    assert.equal(summary.shards[0].changed, true);
    assert.equal(summary.shards[1].changed, true);

    const expectedKeys = rels.map((r) => `${webRoot}/${r}`).sort();
    for (const file of ["blob-1-2.json", "blob-2-2.json"]) {
      const table = JSON.parse(readFileSync(join(blobDir, file), "utf8"));
      const covMap = table[Number(table[0][3])];
      assert.deepEqual(Object.keys(covMap).sort(), expectedKeys);
      for (const [k, ref] of Object.entries(covMap)) {
        const entry = table[Number(ref)];
        assert.equal(table[Number(entry.path)], k);
      }
      const serialized = JSON.stringify(table);
      assert.ok(!serialized.includes(foreign1), `${file} still contains ${foreign1}`);
      assert.ok(!serialized.includes(foreign2), `${file} still contains ${foreign2}`);
    }
  });
});

test("rejects blobs produced without --coverage or with an empty coverage map", () => {
  withScratchWeb(["src/lib/languageHint.ts"], ({ webRoot, blobDir }) => {
    writeFileSync(
      join(blobDir, "blob-1-2.json"),
      JSON.stringify(makeFlattedBlob({ webRoot, includeCoverage: false })),
    );
    writeFileSync(
      join(blobDir, "blob-2-2.json"),
      JSON.stringify(makeFlattedBlob({ webRoot, sourceRelPaths: ["src/lib/languageHint.ts"] })),
    );
    assert.throws(
      () => normalizeCoverageBlobs({ dir: blobDir, expectedShards: 2, webRoot }),
      /no coverage data/,
    );

    writeFileSync(
      join(blobDir, "blob-1-2.json"),
      JSON.stringify(makeFlattedBlob({ webRoot, includeCoverage: true, emptyCoverage: true })),
    );
    assert.throws(
      () => normalizeCoverageBlobs({ dir: blobDir, expectedShards: 2, webRoot }),
      /coverage map is empty/,
    );
  });
});

test("rejects missing, extra, or empty shard blob files", () => {
  const rels = ["src/lib/languageHint.ts"];
  withScratchWeb(rels, ({ webRoot, blobDir }) => {
    const valid = JSON.stringify(makeFlattedBlob({ webRoot, sourceRelPaths: rels }));
    writeFileSync(join(blobDir, "blob-1-2.json"), valid);
    assert.throws(
      () => normalizeCoverageBlobs({ dir: blobDir, expectedShards: 2, webRoot }),
      /missing=\[blob-2-2\.json\]/,
    );

    writeFileSync(join(blobDir, "blob-2-2.json"), "");
    assert.throws(
      () => normalizeCoverageBlobs({ dir: blobDir, expectedShards: 2, webRoot }),
      /non-empty regular file/,
    );

    writeFileSync(join(blobDir, "blob-2-2.json"), valid);
    writeFileSync(join(blobDir, "blob-3-2.json"), valid);
    assert.throws(
      () => normalizeCoverageBlobs({ dir: blobDir, expectedShards: 2, webRoot }),
      /extra=\[blob-3-2\.json\]/,
    );
  });
});

test("fails closed on unmappable source paths, directory-valued paths, mixed shard roots, or mismatched entry.path", () => {
  withScratchWeb(["src/lib/languageHint.ts", "src/api/refresh.ts"], ({ webRoot }) => {
    const unmapped = makeFlattedBlob({
      webRoot: "/runner-1/_work/cluckwork/cluckwork/web",
      sourceRelPaths: ["src/lib/doesNotExist.ts"],
    });
    assert.throws(() => normalizeBlobTable(unmapped, webRoot, "blob-1-2.json"), /cannot map coverage path/);

    const dirOnly = makeFlattedBlob({
      webRoot: "/runner-1/_work/cluckwork/cluckwork/web",
      sourceRelPaths: ["src/api"],
    });
    assert.throws(() => normalizeBlobTable(dirOnly, webRoot, "blob-1-2.json"), /cannot map coverage path/);

    const dirSecond = makeFlattedBlob({
      webRoot: "/runner-1/_work/cluckwork/cluckwork/web",
      sourceRelPaths: ["src/lib/languageHint.ts", "src/api"],
    });
    assert.throws(() => normalizeBlobTable(dirSecond, webRoot, "blob-1-2.json"), /existing regular file/);

    const mixed = makeFlattedBlob({
      webRoot: "/runner-1/_work/cluckwork/cluckwork/web",
      sourceRelPaths: ["src/lib/languageHint.ts"],
    });
    const covMap = mixed[Number(mixed[0][3])];
    const extraPath = "/runner-2/_work/cluckwork/cluckwork/web/src/lib/languageHint.ts";
    covMap[extraPath] = covMap[Object.keys(covMap)[0]];
    assert.throws(() => normalizeBlobTable(mixed, webRoot, "blob-1-2.json"), /does not share shard root/);

    const mismatched = makeFlattedBlob({
      webRoot: "/runner-1/_work/cluckwork/cluckwork/web",
      sourceRelPaths: ["src/lib/languageHint.ts"],
    });
    const mCov = mismatched[Number(mismatched[0][3])];
    const mEntry = mismatched[Number(mCov[Object.keys(mCov)[0]])];
    mismatched[Number(mEntry.path)] = "/runner-1/_work/cluckwork/cluckwork/web/src/lib/other.ts";
    assert.throws(() => normalizeBlobTable(mismatched, webRoot, "blob-1-2.json"), /mismatched path/);
  });
});

test("CLI parses flags strictly and exits non-zero on error", () => {
  assert.deepEqual(
    parseArgs(["--dir", ".vitest/blob", "--expected-shards", "2", "--web-root", "/tmp/web"]),
    { dir: ".vitest/blob", expectedShards: 2, webRoot: "/tmp/web" },
  );
  assert.throws(() => parseArgs(["--dir", ".vitest/blob", "--expected-shards", "0", "--web-root", "/tmp/web"]));
  assert.throws(() => parseArgs(["--unknown", "1"]));

  const res = spawnSync(process.execPath, [CLI, "--dir", "/nonexistent", "--expected-shards", "2", "--web-root", REPO_WEB], {
    encoding: "utf8",
  });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /::error::web-coverage-blobs:/);
});

test("ci-scripts-tests.yml runs web-coverage-blobs.test.mjs", () => {
  const raw = readFileSync(new URL("../workflows/ci-scripts-tests.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 1, label: "ci-scripts-tests.yml" });
  const steps = extractSteps(rawJobs.get("scripts-tests"), { preserveBlank: true, expandParallel: true })
    .map(extractStepTopLevelKeys)
    .filter((m) => m.get("name") === "Run the web coverage blob normalizer self-tests");
  assert.equal(steps.length, 1, "expected exactly one web-coverage-blobs self-test step");
  assert.equal(steps[0].get("run"), "node --test .github/scripts/web-coverage-blobs.test.mjs");
});

// Live Vitest 5.1.2 integration proof: runs when web/node_modules/.bin/vitest
// is installed (locally and in web-checks with WEB_COVERAGE_BLOBS_VITEST=1).
// Never silently skips when WEB_COVERAGE_BLOBS_VITEST=1 is set.
const requireVitest = process.env.WEB_COVERAGE_BLOBS_VITEST === "1";
const hasVitest = existsSync(VITEST_BIN);

test(
  "real Vitest --merge-reports enforces scoped thresholds on normalized foreign-root blobs and fails closed when breached",
  { skip: !requireVitest && !hasVitest },
  () => {
    assert.ok(hasVitest, `WEB_COVERAGE_BLOBS_VITEST=1 set but ${VITEST_BIN} is missing`);
    const work = mkdtempSync(join(tmpdir(), "vitest-foreign-merge-"));
    const blobsDir = join(work, "blobs");
    mkdirSync(blobsDir, { recursive: true });
    try {
      const shard1File = join(blobsDir, "blob-1-2.json");
      const shard2File = join(blobsDir, "blob-2-2.json");

      for (const [spec, out] of [
        ["src/lib/languageHint.test.ts", shard1File],
        ["src/lib/ids.test.ts", shard2File],
      ]) {
        const run = spawnSync(
          VITEST_BIN,
          [
            "run",
            "--config", "vitest.shard.config.ts",
            "--reporter=blob",
            `--outputFile=${out}`,
            "--coverage",
            "--coverage.include=src/lib/languageHint.ts",
            "--coverage.include=src/lib/ids.ts",
            spec,
          ],
          { cwd: REPO_WEB, encoding: "utf8" },
        );
        assert.equal(run.status, 0, `shard run for ${spec} failed:\n${run.stdout}\n${run.stderr}`);
      }

      // Rewrite each real blob as if it had come from two distinct foreign self-hosted runner roots.
      const realRoot = resolve(REPO_WEB).replaceAll("\\", "/").replace(/\/+$/, "");
      const foreignRoots = [
        "/runner-1/_work/cluckwork/cluckwork/web",
        "/runner-2/_work/cluckwork/cluckwork/web",
      ];
      for (const [file, foreign] of [[shard1File, foreignRoots[0]], [shard2File, foreignRoots[1]]]) {
        const raw = readFileSync(file, "utf8");
        assert.ok(raw.includes(realRoot), `expected ${file} to contain ${realRoot}`);
        writeFileSync(file, raw.replaceAll(realRoot, foreign), "utf8");
      }

      // Normalize both foreign-root blobs onto the real merge checkout root via CLI.
      const norm = spawnSync(
        process.execPath,
        [CLI, "--dir", blobsDir, "--expected-shards", "2", "--web-root", REPO_WEB],
        { encoding: "utf8" },
      );
      assert.equal(norm.status, 0, `normalizer failed:\n${norm.stdout}\n${norm.stderr}`);

      // Passing case: both src/lib/languageHint.ts and src/lib/ids.ts meet 100% scoped floor.
      const mergeConfigPass = join(work, "merge-pass.config.mjs");
      writeFileSync(
        mergeConfigPass,
        `export default { test: { coverage: { provider: "v8", reporter: ["text"], thresholds: { "src/lib/languageHint.ts": { lines: 100, statements: 100, functions: 100, branches: 100 }, "src/lib/ids.ts": { lines: 100, statements: 100, functions: 100, branches: 100 } } } } };\n`,
      );
      const passRun = spawnSync(
        VITEST_BIN,
        ["run", "--config", mergeConfigPass, `--merge-reports=${blobsDir}`, "--coverage"],
        { cwd: REPO_WEB, encoding: "utf8" },
      );
      assert.equal(passRun.status, 0, `normalized merge should pass 100% scoped floor:\n${passRun.stdout}\n${passRun.stderr}`);

      // Failing case: zero out statement 0 in src/lib/languageHint.ts inside shard 1 blob so coverage drops below 100%.
      const t1 = JSON.parse(readFileSync(shard1File, "utf8"));
      const cov1 = t1[Number(t1[0][3])];
      const hintKey = `${realRoot}/src/lib/languageHint.ts`;
      const hintEntry = t1[Number(cov1[hintKey])];
      const stmtCounts = t1[Number(hintEntry.s)];
      for (const k of Object.keys(stmtCounts)) stmtCounts[k] = 0;
      writeFileSync(shard1File, JSON.stringify(t1), "utf8");

      const failRun = spawnSync(
        VITEST_BIN,
        ["run", "--config", mergeConfigPass, `--merge-reports=${blobsDir}`, "--coverage"],
        { cwd: REPO_WEB, encoding: "utf8" },
      );
      assert.notEqual(failRun.status, 0, "breached scoped threshold on normalized foreign-root blob must fail closed");
      assert.match(failRun.stdout + failRun.stderr, /does not meet "src\/lib\/languageHint\.ts" threshold/);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  },
);
