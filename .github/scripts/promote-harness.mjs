// Shared test harness for release-please.yml's `promote` job steps, used by
// release-line.test.mjs and promote-verify.test.mjs.

import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { extractStepRunScript, extractSteps, extractStepTopLevelKeys, splitWorkflowJobs } from "./workflow-yaml.mjs";
import {
  installStubWrappers,
  PINNED_COSIGN_SHA256,
  PINNED_COSIGN_VERSION,
  writeCosignDownloadStubs,
} from "./cosign-test-stubs.mjs";

export const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const RELEASE_SHA = "11b4f5f44e2f83b77d1757b82527640dc1666436";
export const OTHER_SHA = "94b188f7a95c88c5903c242c630df39a99af2090";
export const REPO = "mforce/cluckwork";
export const REPO_ID = 1301193065;
export const FORK_REPO_ID = 9999999999;
export const VALID_DIGEST = `sha256:${"a".repeat(64)}`;

export const baseArtifact = (over = {}, wrOver = {}) => ({
  id: 16236788723,
  name: `published-digest-${RELEASE_SHA}`,
  expired: false,
  ...over,
  workflow_run:
    over.workflow_run === null
      ? null
      : {
          id: 48202066476,
          repository_id: REPO_ID,
          head_repository_id: REPO_ID,
          head_branch: "main",
          head_sha: RELEASE_SHA,
          ...wrOver,
        },
});

export const baseRun = (over = {}) => ({
  id: 48202066476,
  name: "CI",
  path: ".github/workflows/ci.yml",
  event: "push",
  head_branch: "main",
  head_sha: RELEASE_SHA,
  repository: { id: REPO_ID, full_name: REPO },
  head_repository: { id: REPO_ID, full_name: REPO },
  ...over,
});

export function validCosignPayload({
  image = `ghcr.io/${REPO}`,
  digest = VALID_DIGEST,
  commit = RELEASE_SHA,
  ref = "refs/heads/main",
} = {}) {
  const critical = {
    identity: { "docker-reference": `${image}@${digest}` },
    type: "https://sigstore.dev/cosign/sign/v1",
  };
  critical.image = { "docker-manifest-digest": digest };
  return {
    critical,
    optional: { commit, ref },
  };
}

export function loadPromoteJobStepScript(stepName) {
  const raw = readFileSync(new URL("../workflows/release-please.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 3, label: "release-please.yml" });
  const promoteLines = rawJobs.get("promote");
  assert.ok(promoteLines, "promote job missing");
  const steps = extractSteps(promoteLines, { preserveBlank: true });
  const matching = steps.filter((s) => extractStepTopLevelKeys(s).get("name") === stepName);
  assert.equal(matching.length, 1, `expected exactly one '${stepName}' step in promote`);
  return extractStepRunScript(matching[0]);
}

export function runWorkflowRefStep(workflowRef) {
  const script = loadPromoteJobStepScript("Refuse a dispatch from an unsupported ref");
  const res = spawnSync("bash", ["-c", script], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH ?? "/usr/bin:/bin",
      WORKFLOW_REF: workflowRef,
    },
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

function installFailingGitStub(dir, binDir) {
  const gitImpl = join(dir, "git-stub.mjs");
  writeFileSync(
    gitImpl,
    `
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
if (process.env.STUB_LOG) {
  appendFileSync(process.env.STUB_LOG, JSON.stringify({ cmd: "git", args }) + "\\n");
}
process.stderr.write("unexpected git call: " + args.join(" ") + "\\n");
process.exit(1);
`,
  );
  installStubWrappers(binDir, [["git", gitImpl]]);
}

export function runRecordStep(t, { sourceRef, tag = "v1.2.0", releaseSha = RELEASE_SHA, digest = VALID_DIGEST } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "record-step-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const binDir = join(dir, "bin");
  const runnerTemp = join(dir, "runner-temp");
  const summaryPath = join(dir, "step-summary.md");
  const capturedNotes = join(dir, "captured-notes.md");
  const capturedAsset = join(dir, "captured-image.json");
  const ghImpl = join(dir, "gh-stub.mjs");
  mkdirSync(binDir);
  mkdirSync(runnerTemp);
  writeFileSync(summaryPath, "");

  writeFileSync(
    ghImpl,
    `
import { copyFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
if (args[0] === "release" && args[1] === "view") {
  process.stdout.write("## Changelog\\n\\n- feat: sample change\\n");
  process.exit(0);
}
if (args[0] === "release" && args[1] === "upload") {
  copyFileSync(args[3], process.env.CAPTURED_ASSET);
  process.exit(0);
}
if (args[0] === "release" && args[1] === "edit") {
  const notesIdx = args.indexOf("--notes-file");
  if (notesIdx < 0 || !args[notesIdx + 1]) process.exit(1);
  copyFileSync(args[notesIdx + 1], process.env.CAPTURED_NOTES);
  process.exit(0);
}
process.stderr.write("unexpected gh call: " + args.join(" ") + "\\n");
process.exit(1);
`,
  );
  installStubWrappers(binDir, [["gh", ghImpl]]);
  installFailingGitStub(dir, binDir);

  const script = loadPromoteJobStepScript("Record the digest and publish the release");
  const recordEnv = {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH}`,
    GITHUB_REPOSITORY: REPO,
    TAG: tag,
    RELEASE_SHA: releaseSha,
    DIGEST: digest,
    SOURCE_REF: sourceRef,
    RUNNER_TEMP: runnerTemp,
    GITHUB_STEP_SUMMARY: summaryPath,
    CAPTURED_NOTES: capturedNotes,
    CAPTURED_ASSET: capturedAsset,
  };
  recordEnv.IMAGE = `ghcr.io/${REPO}`;
  const res = spawnSync("bash", ["-c", script], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: recordEnv,
  });

  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
    notes: existsSync(capturedNotes) ? readFileSync(capturedNotes, "utf8") : "",
    imageJson: existsSync(capturedAsset) ? JSON.parse(readFileSync(capturedAsset, "utf8")) : null,
    summary: readFileSync(summaryPath, "utf8"),
  };
}

export function runPromoteStep(t, scenario = {}) {
  const dir = mkdtempSync(join(tmpdir(), "promote-step-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const binDir = join(dir, "bin");
  const runnerTemp = join(dir, "runner-temp");
  const githubOutput = join(dir, "github-output.txt");
  const statePath = join(dir, "state.json");
  const logPath = join(dir, "log.ndjson");
  const ghImpl = join(dir, "gh-stub.mjs");
  const dockerImpl = join(dir, "docker-stub.mjs");
  const cosignImpl = join(dir, "cosign-stub.mjs");
  mkdirSync(binDir);
  mkdirSync(runnerTemp);
  writeFileSync(githubOutput, "");
  writeFileSync(logPath, "");

  let cwd = REPO_ROOT;
  if (scenario.missingKey) {
    cwd = join(dir, "checkout");
    mkdirSync(join(cwd, ".github", "scripts"), { recursive: true });
    copyFileSync(
      join(REPO_ROOT, ".github", "scripts", "release-line.mjs"),
      join(cwd, ".github", "scripts", "release-line.mjs"),
    );
  }

  const sourceRef = scenario.sourceRef ?? "refs/heads/main";
  const digest = scenario.digest ?? VALID_DIGEST;
  const defaultStdout = JSON.stringify([validCosignPayload({ digest, commit: RELEASE_SHA, ref: sourceRef })]);

  writeFileSync(
    statePath,
    JSON.stringify({
      pollCount: 0,
      pagesByAttempt: scenario.pagesByAttempt ?? [scenario.pages ?? [{ total_count: 0, artifacts: [] }]],
      runs: scenario.runs ?? {},
      digest,
      inspectDigest: scenario.inspectDigest ?? digest,
      curlExitCode: scenario.curlExitCode ?? 0,
      sha256ExitCode: scenario.sha256ExitCode ?? 0,
      cosignExitCode: scenario.cosignExitCode ?? 0,
      cosignStdout: scenario.cosignStdout !== undefined ? scenario.cosignStdout : defaultStdout,
      cosignStderr: scenario.cosignStderr ?? "",
      cosignImpl,
      dockerCreateExitCode: scenario.dockerCreateExitCode ?? 0,
    }),
  );

  writeFileSync(
    ghImpl,
    `
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const statePath = process.env.STUB_STATE;
const logPath = process.env.STUB_LOG;
const args = process.argv.slice(2);
const state = JSON.parse(readFileSync(statePath, "utf8"));
const log = (entry) => appendFileSync(logPath, JSON.stringify(entry) + "\\n");

if (args[0] === "api") {
  const url = args.find((a) => a.startsWith("repos/")) ?? "";
  if (url.includes("/actions/artifacts?")) {
    const idx = Math.min(state.pollCount, state.pagesByAttempt.length - 1);
    state.pollCount++;
    writeFileSync(statePath, JSON.stringify(state));
    log({ cmd: "gh-artifacts", args });
    process.stdout.write(JSON.stringify(state.pagesByAttempt[idx]));
    process.exit(0);
  }
  const runMatch = /\\/actions\\/runs\\/(\\d+)$/.exec(url);
  if (runMatch) {
    const runId = runMatch[1];
    log({ cmd: "gh-run", runId, args });
    const entry = state.runs[runId];
    if (!entry) {
      process.stderr.write("gh: Not Found (HTTP 404)\\n");
      process.exit(1);
    }
    if (entry.error) {
      process.stderr.write(entry.error + "\\n");
      process.exit(entry.code ?? 1);
    }
    process.stdout.write(JSON.stringify(entry));
    process.exit(0);
  }
  process.stderr.write("unexpected gh api call: " + args.join(" ") + "\\n");
  process.exit(1);
}

if (args[0] === "run" && args[1] === "download") {
  const runId = args[2];
  const dirIdx = args.indexOf("--dir");
  const outDir = dirIdx >= 0 ? args[dirIdx + 1] : "";
  log({ cmd: "gh-download", runId, args });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "published-digest.txt"), state.digest + "\\n");
  process.exit(0);
}

process.stderr.write("unexpected gh call: " + args.join(" ") + "\\n");
process.exit(1);
`,
  );

  writeFileSync(
    cosignImpl,
    `
import { appendFileSync, readFileSync } from "node:fs";
const state = JSON.parse(readFileSync(process.env.STUB_STATE, "utf8"));
const args = process.argv.slice(2);
if (args[0] === "verify") {
  appendFileSync(process.env.STUB_LOG, JSON.stringify({ cmd: "cosign-verify", args }) + "\\n");
  if (state.cosignStderr) process.stderr.write(state.cosignStderr);
  if (state.cosignStdout) process.stdout.write(state.cosignStdout);
  process.exit(state.cosignExitCode);
}
process.stderr.write("unexpected cosign call: " + args.join(" ") + "\\n");
process.exit(1);
`,
  );

  writeFileSync(
    dockerImpl,
    `
import { appendFileSync, readFileSync } from "node:fs";
const state = JSON.parse(readFileSync(process.env.STUB_STATE, "utf8"));
const args = process.argv.slice(2);
appendFileSync(process.env.STUB_LOG, JSON.stringify({ cmd: "docker", args }) + "\\n");
if (args.includes("create")) process.exit(state.dockerCreateExitCode);
if (args.includes("inspect")) process.stdout.write(JSON.stringify(state.inspectDigest) + "\\n");
process.exit(0);
`,
  );

  writeCosignDownloadStubs({ dir, binDir });
  installFailingGitStub(dir, binDir);
  installStubWrappers(binDir, [
    ["gh", ghImpl],
    ["docker", dockerImpl],
  ]);
  const sleepWrapper = join(binDir, "sleep");
  writeFileSync(sleepWrapper, '#!/bin/sh\nprintf \'{"cmd":"sleep"}\\n\' >> "$STUB_LOG"\n');
  chmodSync(sleepWrapper, 0o755);

  if (scenario.jqStdout !== undefined) {
    const jqWrapper = join(binDir, "jq");
    writeFileSync(jqWrapper, `#!/bin/sh\nprintf '%s\\n' '${scenario.jqStdout}'\n`);
    chmodSync(jqWrapper, 0o755);
  }

  const script = loadPromoteJobStepScript("Promote the commit image to the version tag");
  const res = spawnSync("bash", ["-c", script], {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: REPO,
      TAG: scenario.tag ?? "v1.0.1",
      RELEASE_SHA,
      SOURCE_REF: sourceRef,
      REPO_ID: String(REPO_ID),
      RUNNER_TEMP: runnerTemp,
      GITHUB_OUTPUT: githubOutput,
      STUB_STATE: statePath,
      STUB_LOG: logPath,
    },
  });
  const events = readFileSync(logPath, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
    events,
    outputs: readFileSync(githubOutput, "utf8"),
    cosignBinPath: join(runnerTemp, "cosign"),
    verifyOutPath: join(runnerTemp, "cosign-verify.json"),
  };
}

export function assertVerifyAndRetag(res, { sourceRef, tag, digest = VALID_DIGEST }) {
  const expectedKey =
    sourceRef === "refs/heads/main" ? ".github/keys/cosign-main.pub" : ".github/keys/cosign-release.pub";
  const curls = res.events.filter((e) => e.cmd === "curl");
  assert.equal(curls.length, 1);
  assert.equal(
    curls[0].url,
    `https://github.com/sigstore/cosign/releases/download/${PINNED_COSIGN_VERSION}/cosign-linux-amd64`,
  );
  assert.equal(curls[0].outPath, res.cosignBinPath);

  const shas = res.events.filter((e) => e.cmd === "sha256sum");
  assert.equal(shas.length, 1);
  assert.deepEqual(shas[0].args, ["-c", "-"]);
  assert.equal(shas[0].stdin, `${PINNED_COSIGN_SHA256}  ${res.cosignBinPath}`);
  assert.equal(shas[0].targetExists, true);

  const verifies = res.events.filter((e) => e.cmd === "cosign-verify");
  assert.equal(verifies.length, 1);
  assert.deepEqual(verifies[0].args, [
    "verify",
    "--key",
    expectedKey,
    "--insecure-ignore-tlog",
    "-a",
    `commit=${RELEASE_SHA}`,
    "-a",
    `ref=${sourceRef}`,
    `ghcr.io/${REPO}@${digest}`,
  ]);

  const dockerCalls = res.events.filter((e) => e.cmd === "docker");
  assert.equal(dockerCalls.length, 2);
  assert.deepEqual(dockerCalls[0].args, [
    "buildx",
    "imagetools",
    "create",
    "--prefer-index=false",
    "--tag",
    `ghcr.io/${REPO}:${tag}`,
    `ghcr.io/${REPO}@${digest}`,
  ]);
  assert.deepEqual(dockerCalls[1].args, [
    "buildx",
    "imagetools",
    "inspect",
    `ghcr.io/${REPO}:${tag}`,
    "--format",
    "{{json .Manifest.Digest}}",
  ]);

  assert.equal(existsSync(res.cosignBinPath), false, "cosign binary must be removed on exit");
  assert.equal(existsSync(res.verifyOutPath), false, "cosign verify output file must be removed on exit");
}
