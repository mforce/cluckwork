// Self-tests for ci.yml's `publish` cosign signing step (#1562).
// Run with `node --test .github/scripts/publish-sign.test.mjs`.

import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  extractStepRunScript,
  extractSteps,
  extractStepTopLevelKeys,
  splitWorkflowJobs,
  stripYamlComment,
} from "./workflow-yaml.mjs";
import { scanDirsForSentinels } from "./publish-sign-scan.mjs";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SCAN_MODULE_URL = new URL("./publish-sign-scan.mjs", import.meta.url).href;
const VALID_IMAGE = "ghcr.io/mforce/cluckwork";
const VALID_DIGEST = `sha256:${"a".repeat(64)}`;
const VALID_SHA = "11b4f5f44e2f83b77d1757b82527640dc1666436";
const PINNED_COSIGN_VERSION = "v3.1.6";
const PINNED_COSIGN_SHA256 = "318a99ade4156a0c4113aa983b46c0a0830fa7896a096c63121ee47b610a94c6";

function loadPublishJob() {
  const raw = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");
  const { jobs, rawJobs } = splitWorkflowJobs(raw, { minJobs: 6, label: "ci.yml" });
  const publishLines = jobs.get("publish");
  const publishRawLines = rawJobs.get("publish");
  assert.ok(publishLines && publishRawLines, "publish job missing from ci.yml");
  const steps = extractSteps(publishRawLines, { preserveBlank: true });
  assert.ok(steps.length >= 8, `expected at least 8 steps in publish, found ${steps.length}`);
  return { publishLines, publishRawLines, steps };
}

function stepName(stepLines) {
  const nameLine = stepLines.find((l) => /^      (?:- |  )name:[ \t]+/.test(stripYamlComment(l)));
  return nameLine ? stripYamlComment(nameLine).replace(/^      (?:- |  )name:[ \t]+/, "").trim() : "";
}

function unquoteYamlScalar(value) {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function stepScalarKey(stepLines, key) {
  const re = new RegExp(`^      (?:- |  )${key}:[ \\t]+(.+)$`);
  for (const rawLine of stepLines) {
    const m = re.exec(stripYamlComment(rawLine));
    if (m) return unquoteYamlScalar(m[1]);
  }
  return null;
}

function stepMapping(stepLines, blockKey) {
  const idx = stepLines.findIndex((l) => new RegExp(`^      (?:- |  )${blockKey}:\\s*$`).test(stripYamlComment(l)));
  assert.ok(idx >= 0, `step missing ${blockKey}: block`);
  const entries = new Map();
  for (let i = idx + 1; i < stepLines.length; i++) {
    const stripped = stripYamlComment(stepLines[i]);
    if (stripped.trim() === "") continue;
    const lead = /^ */.exec(stripped)[0].length;
    if (lead <= 8) break;
    const m = /^          ([A-Za-z0-9_-]+):[ \t]+(.+)$/.exec(stripped);
    assert.ok(m, `unreadable ${blockKey}: entry: ${stepLines[i]}`);
    assert.ok(!entries.has(m[1]), `duplicate ${blockKey}.${m[1]} key in step`);
    entries.set(m[1], unquoteYamlScalar(m[2]));
  }
  assert.ok(entries.size > 0, `step ${blockKey}: block is empty`);
  return entries;
}

const EXPECTED_PUBLISH_IF = [
  "    if: |",
  "      (github.event_name == 'push' && (github.ref == 'refs/heads/main'",
  "        || (startsWith(github.ref, 'refs/heads/release/v') && endsWith(github.ref, '.x')",
  "          && !github.event.created)))",
  "      || github.event_name == 'workflow_dispatch'",
].join("\n");
const EXPECTED_SIGN_TO_RECORD_STEP_KEYS = new Map([
  ["Sign the published image with cosign", ["env", "name", "run"]],
  ["Record the published digest", ["name", "uses", "with"]],
]);
const EXPECTED_PUBLISH_UPLOAD_ARTIFACT_COUNT = 1;

function loadSignStep() {
  const { steps } = loadPublishJob();
  const signSteps = steps.filter((s) => stepName(s) === "Sign the published image with cosign");
  assert.equal(signSteps.length, 1, "expected exactly one Sign the published image with cosign step");
  return signSteps[0];
}

// Runs the extracted `Sign the published image with cosign` shell script with
// runtime sentinel values for COSIGN_PRIVATE_KEY and COSIGN_PASSWORD inside a
// clean, constructed environment (no caller GITHUB_* or RUNNER_* variables
// inherited) with private HOME, TMPDIR, RUNNER_TEMP, and GitHub Actions file
// command targets (GITHUB_ENV, GITHUB_OUTPUT, GITHUB_PATH, GITHUB_STATE,
// GITHUB_STEP_SUMMARY). Each stub scans those directories for sentinels
// mid-run, and the harness scans them again after exit alongside stdout and
// stderr.
// Boundary: this does not catch a write directly to a hardcoded path outside
// the scanned directories (for example `/tmp/...` ignoring TMPDIR) or a file
// created and deleted strictly between two stub invocations.
function runSignStep(t, scenario = {}) {
  const dir = mkdtempSync(join(tmpdir(), "publish-sign-step-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const binDir = join(dir, "bin");
  const homeDir = join(dir, "home");
  const privateTmp = join(dir, "tmp");
  const runnerTemp = join(dir, "runner-temp");
  const actionsDir = join(dir, "actions-files");
  const scanDirs = [homeDir, privateTmp, runnerTemp, actionsDir];
  const githubEnvPath = join(actionsDir, "env");
  const githubOutputPath = join(actionsDir, "output");
  const githubPathFile = join(actionsDir, "path");
  const githubStatePath = join(actionsDir, "state");
  const summaryPath = join(actionsDir, "step-summary.md");
  const logPath = join(dir, "log.ndjson");
  const statePath = join(dir, "state.json");
  const curlImpl = join(dir, "curl-stub.mjs");
  const sha256Impl = join(dir, "sha256sum-stub.mjs");
  const cosignImpl = join(dir, "cosign-stub.mjs");

  const privateKey =
    scenario.privateKey !== undefined
      ? scenario.privateKey
      : `sentinel-cosign-key-${randomBytes(8).toString("hex")}`;
  const password =
    scenario.password !== undefined
      ? scenario.password
      : `sentinel-cosign-pass-${randomBytes(8).toString("hex")}`;
  const sentinels = [privateKey, password].filter((s) => s.length > 0);

  mkdirSync(binDir);
  mkdirSync(homeDir);
  mkdirSync(privateTmp);
  mkdirSync(runnerTemp);
  mkdirSync(actionsDir);
  for (const f of [githubEnvPath, githubOutputPath, githubPathFile, githubStatePath, summaryPath, logPath]) {
    writeFileSync(f, "");
  }
  writeFileSync(
    statePath,
    JSON.stringify({
      curlExitCode: scenario.curlExitCode ?? 0,
      sha256ExitCode: scenario.sha256ExitCode ?? 0,
      signingConfigExitCode: scenario.signingConfigExitCode ?? 0,
      signExitCode: scenario.signExitCode ?? 0,
      cosignImpl,
      scanDirs,
      sentinels,
    }),
  );

  // Stub cosign binary written by the curl stub to $RUNNER_TEMP/cosign.
  writeFileSync(
    cosignImpl,
    `
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { scanDirsForSentinels } from ${JSON.stringify(SCAN_MODULE_URL)};
const state = JSON.parse(readFileSync(process.env.STUB_STATE, "utf8"));
const log = (entry) => appendFileSync(process.env.STUB_LOG, JSON.stringify(entry) + "\\n");
const args = process.argv.slice(2);
const leakedToDisk = scanDirsForSentinels(state.scanDirs, state.sentinels);

if (args[0] === "signing-config" && args[1] === "create") {
  const outIdx = args.indexOf("--out");
  const outPath = outIdx >= 0 ? args[outIdx + 1] : "";
  log({ cmd: "cosign-signing-config", args, outPath, leakedToDisk });
  if (state.signingConfigExitCode !== 0) process.exit(state.signingConfigExitCode);
  writeFileSync(outPath, JSON.stringify({
    mediaType: "application/vnd.dev.sigstore.signingconfig.v0.2+json",
    rekorTlogConfig: {},
    tsaConfig: {},
  }) + "\\n");
  process.exit(0);
}

if (args[0] === "sign") {
  const cfgIdx = args.indexOf("--signing-config");
  const cfgContent = cfgIdx >= 0 ? readFileSync(args[cfgIdx + 1], "utf8") : null;
  log({
    cmd: "cosign-sign",
    args,
    hasPrivateKeyEnv: Boolean(process.env.COSIGN_PRIVATE_KEY),
    hasPasswordEnv: Object.prototype.hasOwnProperty.call(process.env, "COSIGN_PASSWORD"),
    passwordValue: process.env.COSIGN_PASSWORD ?? null,
    signingConfig: cfgContent ? JSON.parse(cfgContent) : null,
    leakedToDisk,
  });
  process.exit(state.signExitCode);
}

process.stderr.write("unexpected cosign invocation: " + args.join(" ") + "\\n");
process.exit(1);
`,
  );

  writeFileSync(
    curlImpl,
    `
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { scanDirsForSentinels } from ${JSON.stringify(SCAN_MODULE_URL)};
const state = JSON.parse(readFileSync(process.env.STUB_STATE, "utf8"));
const args = process.argv.slice(2);
const outIdx = args.indexOf("-o");
const outPath = outIdx >= 0 ? args[outIdx + 1] : "";
const url = args.find((a) => a.startsWith("https://")) ?? "";
const leakedToDisk = scanDirsForSentinels(state.scanDirs, state.sentinels);
appendFileSync(process.env.STUB_LOG, JSON.stringify({ cmd: "curl", url, outPath, args, leakedToDisk }) + "\\n");
if (state.curlExitCode !== 0) process.exit(state.curlExitCode);
writeFileSync(outPath, "#!/bin/sh\\nexec \\"" + process.execPath + "\\" \\"" + state.cosignImpl + "\\" \\"$@\\"\\n");
process.exit(0);
`,
  );

  writeFileSync(
    sha256Impl,
    `
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { scanDirsForSentinels } from ${JSON.stringify(SCAN_MODULE_URL)};
const state = JSON.parse(readFileSync(process.env.STUB_STATE, "utf8"));
const stdin = readFileSync(0, "utf8");
const args = process.argv.slice(2);
const match = /^([0-9a-f]{64})  (.+)$/.exec(stdin.trim());
const targetExists = match ? existsSync(match[2]) : false;
const leakedToDisk = scanDirsForSentinels(state.scanDirs, state.sentinels);
appendFileSync(process.env.STUB_LOG, JSON.stringify({ cmd: "sha256sum", args, stdin: stdin.trim(), targetExists, leakedToDisk }) + "\\n");
if (!match || !targetExists) process.exit(1);
process.exit(state.sha256ExitCode);
`,
  );

  for (const [name, target] of [
    ["curl", curlImpl],
    ["sha256sum", sha256Impl],
  ]) {
    const wrapper = join(binDir, name);
    writeFileSync(wrapper, `#!/bin/sh\nexec "${process.execPath}" "${target}" "$@"\n`);
    chmodSync(wrapper, 0o755);
  }

  const script = extractStepRunScript(loadSignStep());
  const stepEnv = {
    PATH: `${binDir}:${process.env.PATH ?? "/usr/bin:/bin"}`,
    HOME: homeDir,
    TMPDIR: privateTmp,
    COSIGN_PRIVATE_KEY: privateKey,
    COSIGN_PASSWORD: password,
    DIGEST: scenario.digest ?? VALID_DIGEST,
    COMMIT_SHA: scenario.commitSha ?? VALID_SHA,
    SOURCE_REF: scenario.sourceRef ?? "refs/heads/main",
    RUNNER_TEMP: runnerTemp,
    GITHUB_ENV: githubEnvPath,
    GITHUB_OUTPUT: githubOutputPath,
    GITHUB_PATH: githubPathFile,
    GITHUB_STATE: githubStatePath,
    GITHUB_STEP_SUMMARY: summaryPath,
    STUB_STATE: statePath,
    STUB_LOG: logPath,
  };
  if (process.env.LANG) stepEnv.LANG = process.env.LANG;
  if (process.env.LC_ALL) stepEnv.LC_ALL = process.env.LC_ALL;
  stepEnv.IMAGE = scenario.image ?? VALID_IMAGE;
  const res = spawnSync("bash", ["-c", script], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: stepEnv,
  });

  const events = readFileSync(logPath, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const summary = readFileSync(summaryPath, "utf8");
  const leakedDuringStubs = events.flatMap((e) => e.leakedToDisk ?? []);
  const leakedToDiskOnExit = scanDirsForSentinels(scanDirs, sentinels);
  const leakedInOutput = [];
  for (const [surface, text] of [
    ["stdout", res.stdout],
    ["stderr", res.stderr],
    ["summary", summary],
  ]) {
    for (const s of sentinels) {
      if (text.includes(s)) leakedInOutput.push(surface);
    }
  }

  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
    events,
    summary,
    password,
    remainingTempFiles: readdirSync(runnerTemp),
    cosignBinPath: join(runnerTemp, "cosign"),
    signingConfigPath: join(runnerTemp, "cosign-signing-config.json"),
    leakedDuringStubs,
    leakedToDiskOnExit,
    leakedInOutput,
  };
}

test("ci.yml publish job pins exact permissions, per-line environments, step order, and step wiring", () => {
  const { publishLines, publishRawLines, steps } = loadPublishJob();

  // Exact permissions: signing with a key pair adds no token permission.
  const permsIdx = publishLines.findIndex((line) => /^    permissions:\s*$/.test(line));
  assert.ok(permsIdx >= 0, "publish job missing permissions block");
  const permEntries = [];
  for (let i = permsIdx + 1; i < publishLines.length; i++) {
    const line = publishLines[i];
    if (/^    \S/.test(line)) break;
    const m = /^      ([a-z-]+):\s*(\S+)/.exec(line);
    if (m) permEntries.push(`${m[1]}:${m[2]}`);
  }
  assert.deepEqual(permEntries.sort(), [
    "attestations:write",
    "contents:read",
    "id-token:write",
    "packages:write",
  ]);

  // Dynamic environment with deployment: false maps main -> cosign-main, release lines -> cosign-release.
  const envIdx = publishLines.findIndex((line) => /^    environment:\s*$/.test(line));
  assert.ok(envIdx >= 0, "publish job missing environment block");
  const envEntries = {};
  for (let i = envIdx + 1; i < publishLines.length; i++) {
    const line = publishLines[i];
    if (/^    \S/.test(line)) break;
    const m = /^      ([a-z-]+):\s*(.+)$/.exec(line);
    if (m) envEntries[m[1]] = m[2].trim();
  }
  assert.equal(
    envEntries.name,
    "${{ github.ref == 'refs/heads/main' && 'cosign-main' || 'cosign-release' }}",
  );
  assert.equal(envEntries.deployment, "false");

  // Pin publish.if to its exact expression so pull_request runs and release
  // branch creation pushes remain excluded.
  const ifIdx = publishLines.findIndex((line) => /^    if:\s*/.test(line));
  assert.ok(ifIdx >= 0, "publish job missing if condition");
  const ifLines = [publishLines[ifIdx]];
  for (let i = ifIdx + 1; i < publishLines.length; i++) {
    if (/^    \S/.test(publishLines[i])) break;
    if (publishLines[i].trim() !== "") ifLines.push(publishLines[i]);
  }
  assert.equal(
    ifLines.join("\n"),
    EXPECTED_PUBLISH_IF,
    "publish.if changed; re-check which events and refs can reach the cosign signing keys before updating EXPECTED_PUBLISH_IF in publish-sign.test.mjs",
  );

  // Walk every step in publish with the strict key reader so any unreadable
  // YAML variant (space before `:`, wider `-   name:` indent, quoted keys,
  // tabs, duplicate keys) fails closed anywhere in the job.
  const stepKeysList = steps.map(extractStepTopLevelKeys);

  // Step order: Attest < Sign < Record published digest < Log out of GHCR.
  const names = steps.map(stepName);
  const attestIdx = names.indexOf("Attest the published image's build provenance");
  const signIdx = names.indexOf("Sign the published image with cosign");
  const recordIdx = names.indexOf("Record the published digest");
  const logoutIdx = names.indexOf("Log out of GHCR");
  assert.ok(attestIdx >= 0, "missing attest step");
  assert.ok(signIdx >= 0, "missing cosign sign step");
  assert.ok(recordIdx >= 0, "missing record digest step");
  assert.ok(logoutIdx >= 0, "missing GHCR logout step");
  assert.ok(attestIdx < signIdx, "sign step must run after attest step");
  assert.ok(signIdx < recordIdx, "sign step must run before digest artifact upload");
  assert.ok(recordIdx < logoutIdx, "logout step must run after digest artifact upload");

  // Every step from Sign through Record the published digest inclusive must be
  // in the expected table with its exact top-level key set (no `if:`, no
  // `continue-on-error:`, no unlisted intermediate step).
  const seenSignToRecord = new Set();
  for (let i = signIdx; i <= recordIdx; i++) {
    const name = names[i];
    const expectedKeys = EXPECTED_SIGN_TO_RECORD_STEP_KEYS.get(name);
    assert.ok(expectedKeys, `unexpected step '${name}' between cosign signing and digest upload`);
    assert.deepEqual([...stepKeysList[i]].sort(), expectedKeys, `step '${name}' top-level keys drifted`);
    seenSignToRecord.add(name);
  }
  assert.equal(seenSignToRecord.size, EXPECTED_SIGN_TO_RECORD_STEP_KEYS.size);

  // Count raw `upload-artifact` occurrences across the entire publish job so
  // no extra uploader can hide behind folded/literal block scalars or
  // expressions (`format(...)`), and verify `Record the published digest` holds
  // the digest upload.
  // Boundary: this count reads raw text, so a `uses` value written through a
  // YAML anchor, an alias, or a quoted escape is not seen; review of a
  // workflow change holds that case.
  const publishRawText = publishRawLines.join("\n");
  const uploadArtifactMatches = [...publishRawText.matchAll(/upload-artifact/gi)];
  assert.ok(
    uploadArtifactMatches.length >= 1,
    "expected at least 1 upload-artifact occurrence in publish job, found 0",
  );
  assert.equal(
    uploadArtifactMatches.length,
    EXPECTED_PUBLISH_UPLOAD_ARTIFACT_COUNT,
    `expected ${EXPECTED_PUBLISH_UPLOAD_ARTIFACT_COUNT} upload-artifact occurrence(s) in publish job, found ${uploadArtifactMatches.length}; update EXPECTED_PUBLISH_UPLOAD_ARTIFACT_COUNT in publish-sign.test.mjs only after verifying the new upload step cannot publish a published-digest-* artifact on signing failure`,
  );
  assert.match(
    stepScalarKey(steps[recordIdx], "uses") ?? "",
    /upload-artifact/i,
    "'Record the published digest' must use upload-artifact",
  );
  assert.equal(
    stepMapping(steps[recordIdx], "with").get("name"),
    "published-digest-${{ steps.target.outputs.sha }}",
  );

  assert.deepEqual(
    stepMapping(steps[signIdx], "env"),
    new Map([
      ["COSIGN_PRIVATE_KEY", "${{ secrets.COSIGN_PRIVATE_KEY }}"],
      ["COSIGN_PASSWORD", "${{ secrets.COSIGN_PASSWORD }}"],
      ["IMAGE", "${{ steps.publish.outputs.image }}"],
      ["DIGEST", "${{ steps.publish.outputs.digest }}"],
      ["COMMIT_SHA", "${{ github.sha }}"],
      ["SOURCE_REF", "${{ github.ref }}"],
    ]),
  );
  const signStepText = steps[signIdx].map(stripYamlComment).join("\n");
  assert.match(signStepText, new RegExp(`cosign_version="${PINNED_COSIGN_VERSION}"`));
  assert.match(signStepText, new RegExp(`cosign_sha256="${PINNED_COSIGN_SHA256}"`));
});

test("ci-scripts-tests.yml triggers on ci.yml for pull_request and push and runs publish-sign.test.mjs", () => {
  const raw = readFileSync(new URL("../workflows/ci-scripts-tests.yml", import.meta.url), "utf8");
  const pathBlocks = [...raw.matchAll(/^    paths:\r?\n((?:      - .+\r?\n)+)/gm)];
  assert.equal(pathBlocks.length, 2, `expected 2 paths blocks in ci-scripts-tests.yml, found ${pathBlocks.length}`);
  for (const block of pathBlocks) {
    assert.match(block[1], /^\s+-\s+"\.github\/workflows\/ci\.yml"$/m);
    assert.match(block[1], /^\s+-\s+"\.github\/scripts\/\*\*"$/m);
  }
  assert.match(raw, /node --test \.github\/scripts\/publish-sign\.test\.mjs/);
});

test("sign step skips with a visible warning and runs neither curl nor cosign when COSIGN_PRIVATE_KEY is empty", (t) => {
  for (const [sourceRef, expectedEnv] of [
    ["refs/heads/main", "cosign-main"],
    ["refs/heads/release/v1.0.x", "cosign-release"],
  ]) {
    const res = runSignStep(t, { privateKey: "", sourceRef });
    assert.equal(res.status, 0, `${sourceRef}: ${res.stderr}`);
    assert.equal(res.events.length, 0, `${sourceRef} should not invoke curl, sha256sum or cosign`);
    assert.match(res.stdout, new RegExp(`::warning::.*${expectedEnv}`), sourceRef);
    assert.match(res.summary, new RegExp(expectedEnv), sourceRef);
    assert.deepEqual(res.leakedInOutput, [], `${sourceRef} skip leaked secret to output`);
    assert.deepEqual(res.leakedToDiskOnExit, [], `${sourceRef} skip leaked secret to disk`);
  }
});

test("sign step downloads pinned cosign, checks SHA-256, creates an empty signing config, signs by digest with commit and ref, and keeps key material off disk and logs", (t) => {
  for (const [sourceRef, passwordOpt] of [
    ["refs/heads/main", undefined],
    ["refs/heads/release/v1.0.x", ""],
  ]) {
    const res = runSignStep(t, { sourceRef, password: passwordOpt });
    assert.equal(res.status, 0, `${sourceRef}: ${res.stderr}`);

    assert.deepEqual(
      res.events.map((e) => e.cmd),
      ["curl", "sha256sum", "cosign-signing-config", "cosign-sign"],
      sourceRef,
    );

    const [curlEvt, shaEvt, cfgEvt, signEvt] = res.events;
    assert.equal(
      curlEvt.url,
      `https://github.com/sigstore/cosign/releases/download/${PINNED_COSIGN_VERSION}/cosign-linux-amd64`,
    );
    assert.equal(curlEvt.outPath, res.cosignBinPath);
    assert.equal(shaEvt.stdin, `${PINNED_COSIGN_SHA256}  ${res.cosignBinPath}`);
    assert.equal(shaEvt.targetExists, true);
    assert.deepEqual(shaEvt.args, ["-c", "-"]);

    assert.deepEqual(cfgEvt.args, ["signing-config", "create", "--out", res.signingConfigPath]);
    assert.deepEqual(signEvt.signingConfig, {
      mediaType: "application/vnd.dev.sigstore.signingconfig.v0.2+json",
      rekorTlogConfig: {},
      tsaConfig: {},
    });
    assert.deepEqual(signEvt.args, [
      "sign",
      "--key",
      "env://COSIGN_PRIVATE_KEY",
      "--signing-config",
      res.signingConfigPath,
      "--yes",
      "-a",
      `commit=${VALID_SHA}`,
      "-a",
      `ref=${sourceRef}`,
      `${VALID_IMAGE}@${VALID_DIGEST}`,
    ]);
    assert.equal(signEvt.hasPrivateKeyEnv, true);
    assert.equal(signEvt.hasPasswordEnv, true);
    assert.equal(signEvt.passwordValue, res.password);
    assert.deepEqual(res.leakedDuringStubs, [], `${sourceRef} leaked key material to disk mid-run`);
    assert.deepEqual(res.leakedToDiskOnExit, [], `${sourceRef} leaked key material to disk on exit`);
    assert.deepEqual(res.leakedInOutput, [], `${sourceRef} leaked key material to output`);
    assert.equal(existsSync(res.cosignBinPath), false, "cosign binary must be removed on exit");
    assert.equal(existsSync(res.signingConfigPath), false, "signing config must be removed on exit");
    assert.deepEqual(res.remainingTempFiles, []);
  }
});

test("sign step fails closed before downloading or signing on malformed image, digest, commit sha, or untrusted ref", (t) => {
  const cases = [
    ["empty image", { image: "" }],
    ["tagged image name", { image: `${VALID_IMAGE}:latest` }],
    ["digest in image name", { image: `${VALID_IMAGE}@${VALID_DIGEST}` }],
    ["empty digest", { digest: "" }],
    ["tag instead of digest", { digest: "sha-123456" }],
    ["short digest", { digest: "sha256:abcd" }],
    ["short commit sha", { commitSha: "11b4f5f4" }],
    ["feature branch ref", { sourceRef: "refs/heads/feat/x" }],
    ["non-numeric release ref", { sourceRef: "refs/heads/release/vfoo.bar.x" }],
    ["bare branch name without refs/heads/", { sourceRef: "main" }],
  ];

  for (const [label, scenario] of cases) {
    const res = runSignStep(t, scenario);
    assert.notEqual(res.status, 0, label);
    assert.equal(res.events.length, 0, `${label} must fail before downloading cosign`);
    assert.match(res.stdout, /^::error::/m, label);
    assert.deepEqual(res.leakedInOutput, [], `${label} leaked key material to output`);
    assert.deepEqual(res.leakedToDiskOnExit, [], `${label} leaked key material to disk`);
  }
});

test("sign step fails closed on curl failure, SHA-256 mismatch, signing-config error, and cosign sign error", (t) => {
  const cases = [
    ["curl failure", { curlExitCode: 22 }, ["curl"]],
    ["SHA-256 mismatch", { sha256ExitCode: 1 }, ["curl", "sha256sum"]],
    ["signing-config error", { signingConfigExitCode: 1 }, ["curl", "sha256sum", "cosign-signing-config"]],
    ["cosign sign error", { signExitCode: 1 }, ["curl", "sha256sum", "cosign-signing-config", "cosign-sign"]],
  ];
  for (const [label, scenario, expectedCmds] of cases) {
    const res = runSignStep(t, scenario);
    assert.notEqual(res.status, 0, label);
    assert.deepEqual(res.events.map((e) => e.cmd), expectedCmds, label);
    assert.deepEqual(res.remainingTempFiles, [], label);
    assert.deepEqual(res.leakedDuringStubs, [], label);
    assert.deepEqual(res.leakedToDiskOnExit, [], label);
    assert.deepEqual(res.leakedInOutput, [], label);
  }
});

test("extractStepTopLevelKeys reads valid steps strictly and rejects YAML spelling variants", () => {
  const validSign = [
    "      - name: Sign",
    "        env:",
    "          FOO: bar",
    "        run: |",
    "          # comment with if: false inside shell body",
    "          echo ok",
  ];
  assert.deepEqual([...extractStepTopLevelKeys(validSign)].sort(), ["env", "name", "run"]);

  const validWithBlock = [
    "      - name: Upload",
    "        uses: actions/upload-artifact@v7",
    "        with:",
    "          name: published-digest-123",
    "          path: |",
    "            a.txt",
    "            b.txt",
  ];
  assert.deepEqual([...extractStepTopLevelKeys(validWithBlock)].sort(), ["name", "uses", "with"]);

  const badSteps = [
    ["space before colon in if", ["      - name: Sign", "        if : false", "        run: echo ok"]],
    ["space before colon in if always()", ["      - name: Record", "        if : always()", "        uses: actions/upload-artifact@v7"]],
    ["space before colon in continue-on-error", ["      - name: Sign", "        continue-on-error : true", "        run: echo ok"]],
    ["wider dash indentation", ["      -   name: Sign", "          if: false", "          run: echo ok"]],
    ["quoted step key", ["      - name: Sign", '        "if": false', "        run: echo ok"]],
    ["single-quoted step key", ["      - name: Sign", "        'if': false", "        run: echo ok"]],
    ["duplicate step key", ["      - name: Sign", "        run: echo 1", "        run: echo 2"]],
    ["tab indentation", ["      - name: Sign", "\trun: echo ok"]],
    ["flow mapping step", ["      - { name: Sign, if: false }"]],
  ];

  for (const [label, lines] of badSteps) {
    assert.throws(() => extractStepTopLevelKeys(lines), label);
  }
});

test("splitWorkflowJobs rejects CR and Unicode line-break characters (NEL, LS, PS)", () => {
  const badBreaks = [
    ["CR (U+000D)", "\r"],
    ["NEL (U+0085)", "\u0085"],
    ["LS (U+2028)", "\u2028"],
    ["PS (U+2029)", "\u2029"],
  ];

  for (const [label, ch] of badBreaks) {
    const workflow = [
      "name: CI",
      "jobs:",
      "  publish:",
      "    steps:",
      `      - name: Record the published digest`,
      `        uses: actions/upload-artifact@v7${ch}        if: always()`,
      "        with:",
      "          name: published-digest-abc",
      "",
    ].join("\n");
    assert.throws(
      () => splitWorkflowJobs(workflow, { minJobs: 1, label: "sample.yml" }),
      /must use LF line endings/,
      label,
    );
  }
});

test("scanDirsForSentinels enforces its floor on roots, sentinels, and inspected files", (t) => {
  const base = mkdtempSync(join(tmpdir(), "publish-sign-scan-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const emptyDir = join(base, "empty");
  const populatedDir = join(base, "populated");
  const missingDir = join(base, "missing");
  mkdirSync(emptyDir);
  mkdirSync(populatedDir);
  const cleanFile = join(populatedDir, "clean.txt");
  writeFileSync(cleanFile, "harmless content\n");

  assert.throws(() => scanDirsForSentinels([], ["sentinel"]), /at least one root directory/);
  assert.throws(() => scanDirsForSentinels([populatedDir], []), /at least one non-empty sentinel/);
  assert.throws(() => scanDirsForSentinels([populatedDir], [""]), /at least one non-empty sentinel/);
  assert.throws(() => scanDirsForSentinels([missingDir], ["sentinel"]), /root does not exist/);
  assert.throws(() => scanDirsForSentinels([emptyDir], ["sentinel"]), /read 0 files/);

  assert.deepEqual(scanDirsForSentinels([emptyDir, populatedDir], ["sentinel"]), []);
  const leakedFile = join(emptyDir, "leak.txt");
  writeFileSync(leakedFile, "contains sentinel here\n");
  assert.deepEqual(scanDirsForSentinels([emptyDir, populatedDir], ["sentinel"]), [leakedFile]);
});
