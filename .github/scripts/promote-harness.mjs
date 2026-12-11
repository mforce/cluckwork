// Shared test harness for release-please.yml's `Promote the commit image to the
// version tag` step, used by release-line.test.mjs and promote-verify.test.mjs.

import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { extractStepRunScript, extractSteps, splitWorkflowJobs } from "./workflow-yaml.mjs";

export const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const RELEASE_SHA = "11b4f5f44e2f83b77d1757b82527640dc1666436";
export const OTHER_SHA = "94b188f7a95c88c5903c242c630df39a99af2090";
export const REPO = "mforce/cluckwork";
export const REPO_ID = 1301193065;
export const FORK_REPO_ID = 9999999999;
export const VALID_DIGEST = `sha256:${"a".repeat(64)}`;
export const PINNED_COSIGN_VERSION = "v3.1.6";
export const PINNED_COSIGN_SHA256 = "318a99ade4156a0c4113aa983b46c0a0830fa7896a096c63121ee47b610a94c6";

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
  return {
    critical: {
      identity: { "docker-reference": `${image}@${digest}` },
      image: { "docker-manifest-digest": digest },
      type: "https://sigstore.dev/cosign/sign/v1",
    },
    optional: { commit, ref },
  };
}

export function loadPromoteStepScript() {
  const raw = readFileSync(new URL("../workflows/release-please.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 3, label: "release-please.yml" });
  const promoteLines = rawJobs.get("promote");
  assert.ok(promoteLines, "promote job missing");
  const steps = extractSteps(promoteLines, { preserveBlank: true });
  const promoteSteps = steps.filter((s) => s.some((l) => /^\s*-\s+name:\s*Promote the commit image to the version tag$/.test(l)));
  assert.equal(promoteSteps.length, 1, "expected exactly one Promote the commit image step");
  return extractStepRunScript(promoteSteps[0]);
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
  const curlImpl = join(dir, "curl-stub.mjs");
  const sha256Impl = join(dir, "sha256sum-stub.mjs");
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
    curlImpl,
    `
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
const state = JSON.parse(readFileSync(process.env.STUB_STATE, "utf8"));
const args = process.argv.slice(2);
const outIdx = args.indexOf("-o");
const outPath = outIdx >= 0 ? args[outIdx + 1] : "";
const url = args.find((a) => a.startsWith("https://")) ?? "";
appendFileSync(process.env.STUB_LOG, JSON.stringify({ cmd: "curl", url, outPath }) + "\\n");
if (state.curlExitCode !== 0) process.exit(state.curlExitCode);
writeFileSync(outPath, "#!/bin/sh\\nexec \\"" + process.execPath + "\\" \\"" + state.cosignImpl + "\\" \\"$@\\"\\n");
process.exit(0);
`,
  );

  writeFileSync(
    sha256Impl,
    `
import { appendFileSync, existsSync, readFileSync } from "node:fs";
const state = JSON.parse(readFileSync(process.env.STUB_STATE, "utf8"));
const stdin = readFileSync(0, "utf8");
const args = process.argv.slice(2);
const match = /^([0-9a-f]{64})  (.+)$/.exec(stdin.trim());
const targetExists = match ? existsSync(match[2]) : false;
appendFileSync(process.env.STUB_LOG, JSON.stringify({ cmd: "sha256sum", args, stdin: stdin.trim(), targetExists }) + "\\n");
if (!match || !targetExists) process.exit(1);
process.exit(state.sha256ExitCode);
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

  for (const [name, target] of [
    ["gh", ghImpl],
    ["docker", dockerImpl],
    ["curl", curlImpl],
    ["sha256sum", sha256Impl],
  ]) {
    const wrapper = join(binDir, name);
    writeFileSync(wrapper, `#!/bin/sh\nexec "${process.execPath}" "${target}" "$@"\n`);
    chmodSync(wrapper, 0o755);
  }
  const sleepWrapper = join(binDir, "sleep");
  writeFileSync(sleepWrapper, '#!/bin/sh\nprintf \'{"cmd":"sleep"}\\n\' >> "$STUB_LOG"\n');
  chmodSync(sleepWrapper, 0o755);

  if (scenario.jqStdout !== undefined) {
    const jqWrapper = join(binDir, "jq");
    writeFileSync(jqWrapper, `#!/bin/sh\nprintf '%s\\n' '${scenario.jqStdout}'\n`);
    chmodSync(jqWrapper, 0o755);
  }

  const script = loadPromoteStepScript();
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
