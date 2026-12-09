// Self-tests for the release-line decisions. Run with
// `node --test .github/scripts/release-line.test.mjs`.

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  candidateRunIds,
  checkDigestArtifact,
  checkProposal,
  flattenArtifactPages,
  maintenanceBranch,
  maintenanceSourceRef,
  precheckDigestArtifact,
  selectDigestArtifact,
  trustedSourceBranch,
} from "./release-line.mjs";

const RULESET = ["deletion", "creation", "non_fast_forward", "pull_request"];

const CLI = fileURLToPath(new URL("./release-line.mjs", import.meta.url));

function runCli(args, stdin = "") {
  return spawnSync(process.execPath, [CLI, ...args], { input: stdin, encoding: "utf8" });
}

test("a version tag names its minor line's maintenance branch", () => {
  assert.equal(maintenanceBranch("v0.1.6"), "release/v0.1.x");
  assert.equal(maintenanceBranch("v12.30.0"), "release/v12.30.x");
});

test("anything but a plain vX.Y.Z tag names no branch", () => {
  for (const tag of ["0.1.6", "v0.1", "v0.1.6-rc.1", "v0.1.6 ", "release/v0.1.x", "", undefined]) {
    assert.equal(maintenanceBranch(tag), null, String(tag));
  }
});

test("a commit only on the ruled maintenance branch verifies against that branch", () => {
  for (const branchCompare of ["identical", "behind"]) {
    assert.deepEqual(
      maintenanceSourceRef({ tag: "v0.1.6", branchCompare, branchRules: RULESET }),
      { ref: "refs/heads/release/v0.1.x" },
    );
  }
});

test("a maintenance branch missing any required rule is refused, naming what is missing", () => {
  for (const [branchRules, missing] of [
    [["deletion", "non_fast_forward", "pull_request"], "creation"],
    [["deletion", "creation", "pull_request"], "non_fast_forward"],
    [["deletion", "creation", "non_fast_forward"], "pull_request"],
    [["deletion"], "creation, non_fast_forward, pull_request"],
    [[], "creation, non_fast_forward, pull_request"],
    [undefined, "creation, non_fast_forward, pull_request"],
    ["creation,non_fast_forward,pull_request", "creation, non_fast_forward, pull_request"],
  ]) {
    assert.deepEqual(
      maintenanceSourceRef({ tag: "v0.1.6", branchCompare: "behind", branchRules }),
      {
        error: `release/v0.1.x lacks the active ruleset rules ${missing}, so an attestation naming it proves nothing; add the release rulesets, then dispatch Release with v0.1.6`,
      },
      String(branchRules),
    );
  }
});

test("a commit off the maintenance branch is refused", () => {
  for (const branchCompare of ["diverged", "ahead", "missing"]) {
    assert.deepEqual(
      maintenanceSourceRef({ tag: "v0.1.6", branchCompare, branchRules: RULESET }),
      { error: "the commit released as v0.1.6 is on neither main nor release/v0.1.x" },
    );
  }
});

test("a commit off main with a non-version tag is refused", () => {
  assert.deepEqual(
    maintenanceSourceRef({ tag: "hotfix", branchCompare: "behind", branchRules: RULESET }),
    { error: "'hotfix' is not a vX.Y.Z tag, so it names no maintenance branch, and its commit is not on main" },
  );
});

test("each line may release its own next version", () => {
  assert.equal(checkProposal({ branch: "main", proposed: "1.0.0", takenTags: ["v0.1.5", "v0.1.4"] }), null);
  assert.equal(checkProposal({ branch: "main", proposed: "1.2.0", takenTags: ["v1.0.0", "v1.1.0", "v1.1.1"] }), null);
  assert.equal(checkProposal({ branch: "release/v0.1.x", proposed: "0.1.6", takenTags: ["v0.1.5", "v1.0.0"] }), null);
  assert.equal(checkProposal({ branch: "release/v1.1.x", proposed: "1.1.1", takenTags: ["v1.1.0", "v1.2.0"] }), null);
});

test("a hotfix line proposing a version outside its line is refused with its next patch", () => {
  assert.deepEqual(
    checkProposal({ branch: "release/v0.1.x", proposed: "1.0.0", takenTags: ["v0.1.4", "v0.1.5", "v0.0.9", "v1.0.0"] }),
    {
      error:
        "release/v0.1.x proposes 1.0.0, outside its 0.1.x line. Set \"versioning\": \"always-bump-patch\" in this branch's release-please-config.json; if a Release-As reached the branch, squash-merge the next PR into this branch with 'gh pr merge <N> --squash --body \"Release-As: 0.1.6\"' (or put that line in the squash dialog's extended description; a plain footer in a branch commit or the PR body is dropped). With nothing waiting, merge a PR holding one empty chore: commit that way.",
    },
  );
  for (const proposed of ["1.2.0", "0.2.0", "2.1.3"]) {
    assert.match(
      checkProposal({ branch: "release/v1.1.x", proposed, takenTags: ["v1.1.0", "v1.1.1"] }).error,
      /^release\/v1\.1\.x proposes .* outside its 1\.1\.x line\. .*"Release-As: 1\.1\.2"/,
      proposed,
    );
  }
  assert.match(
    checkProposal({ branch: "release/v2.0.x", proposed: "3.0.0", takenTags: [] }).error,
    /"Release-As: 2\.0\.0"/,
  );
});

test("a branch that is not a vX.Y.x line is not held to one", () => {
  for (const branch of ["main", "release/foo", "release/v1.1.x/x", "feature/release/v1.1.x"]) {
    assert.equal(checkProposal({ branch, proposed: "3.0.0", takenTags: ["v1.1.0"] }), null, branch);
  }
});

test("a taken version is refused with the next version for that branch", () => {
  assert.deepEqual(checkProposal({ branch: "main", proposed: "1.1.0", takenTags: ["v1.0.0", "v1.1.0", "v1.3.0", "v2.0.0", "v0.9.0"] }), {
    error:
      "v1.1.0 is already tagged or released, so a Release-As named a taken version or this branch's versioning is wrong. To release, squash-merge the next PR into this branch with 'gh pr merge <N> --squash --body \"Release-As: 1.4.0\"' (or put that line in the squash dialog's extended description; a plain footer in a branch commit or the PR body is dropped). With nothing waiting, merge a PR holding one empty chore: commit that way. Then merge the release PR it proposes.",
  });
  assert.match(
    checkProposal({ branch: "release/v0.1.x", proposed: "0.1.5", takenTags: ["v0.1.5", "v0.1.7", "v0.2.0"] }).error,
    /"Release-As: 0\.1\.8"/,
  );
});

test("a proposal that is not a version is refused rather than passed", () => {
  for (const proposed of ["", "null", "v0.1.6", undefined]) {
    assert.deepEqual(checkProposal({ branch: "main", proposed, takenTags: [] }), {
      error: `'${proposed}' is not a version release-please could have proposed`,
    });
  }
});

test("the CLI prints the branch and the source ref on stdout", () => {
  const branch = runCli(["branch", "v0.1.6"]);
  assert.equal(branch.status, 0);
  assert.equal(branch.stdout, "release/v0.1.x\n");

  const ref = runCli(["source-ref", "v0.1.6", "behind", "pull_request,creation,non_fast_forward"]);
  assert.equal(ref.status, 0);
  assert.equal(ref.stdout, "refs/heads/release/v0.1.x\n");
});

test("the CLI refuses a rule list missing a required type, including none at all", () => {
  for (const rules of ["creation,non_fast_forward", "true", "", "missing", "pull_request non_fast_forward creation"]) {
    const result = runCli(["source-ref", "v0.1.6", "behind", rules]);
    assert.equal(result.status, 1, rules);
    assert.equal(result.stdout, "");
  }
  assert.equal(runCli(["source-ref", "v0.1.6", "behind"]).status, 1);
});

test("every CLI refusal exits 1 with an annotation on stderr and nothing on stdout", () => {
  for (const [args, stdin] of [
    [["branch", "latest"], ""],
    [["source-ref", "v0.1.6", "missing", "creation,non_fast_forward,pull_request"], ""],
    [["proposal", "main", "0.1.6"], "v0.1.5\nv0.1.6\n"],
    [["proposal", "release/v0.1.x", "1.0.0"], ""],
    [["proposal", "main", "null"], ""],
    [["nonsense"], ""],
  ]) {
    const result = runCli(args, stdin);
    assert.equal(result.status, 1, args.join(" "));
    assert.equal(result.stdout, "", args.join(" "));
    assert.match(result.stderr, /^::error::/, args.join(" "));
  }
});

test("the CLI reads taken tags from stdin, one per line", () => {
  const free = runCli(["proposal", "release/v0.1.x", "0.1.7"], "v0.1.5\r\nv0.1.6\n\n");
  assert.equal(free.status, 0);
  assert.equal(free.stdout, "release/v0.1.x may release v0.1.7\n");

  const taken = runCli(["proposal", "release/v0.1.x", "0.1.6"], "v0.1.5\r\nv0.1.6\r\n");
  assert.equal(taken.status, 1);
  assert.match(taken.stderr, /--body "Release-As: 0\.1\.7"/);
});

// Artifact-origin selection tests (#1531).
const RELEASE_SHA = "11b4f5f44e2f83b77d1757b82527640dc1666436";
const OTHER_SHA = "94b188f7a95c88c5903c242c630df39a99af2090";
const REPO = "mforce/cluckwork";
const REPO_ID = 1301193065;
const FORK_REPO_ID = 9999999999;

const baseCtx = (over = {}) => ({
  releaseSha: RELEASE_SHA,
  sourceRef: "refs/heads/main",
  repo: REPO,
  repoId: REPO_ID,
  ...over,
});

const baseArtifact = (over = {}, wrOver = {}) => ({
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

const baseRun = (over = {}) => ({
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

test("trustedSourceBranch accepts main and release/vX.Y.x refs only", () => {
  assert.equal(trustedSourceBranch("refs/heads/main"), "main");
  assert.equal(trustedSourceBranch("refs/heads/release/v1.0.x"), "release/v1.0.x");
  assert.equal(trustedSourceBranch("refs/heads/release/v12.34.x"), "release/v12.34.x");
  for (const bad of [
    "main",
    "release/v1.0.x",
    "refs/tags/v1.0.0",
    "refs/heads/feat/x",
    "refs/heads/release/v1.x",
    "refs/heads/release/v1.0.x/extra",
    "",
    null,
    undefined,
  ]) {
    assert.equal(trustedSourceBranch(bad), null, String(bad));
  }
});

test("checkDigestArtifact accepts trusted push and same-tip workflow_dispatch runs on main and release lines", () => {
  for (const event of ["push", "workflow_dispatch"]) {
    const mainRes = checkDigestArtifact({
      ...baseCtx(),
      artifact: baseArtifact(),
      run: baseRun({ event, head_repository: { id: REPO_ID, full_name: "MForce/Cluckwork" } }),
    });
    assert.equal(mainRes.ok, true, event);
    assert.equal(mainRes.runId, 48202066476);

    const lineRes = checkDigestArtifact({
      ...baseCtx({ sourceRef: "refs/heads/release/v1.0.x" }),
      artifact: baseArtifact({}, { head_branch: "release/v1.0.x" }),
      run: baseRun({ event, head_branch: "release/v1.0.x" }),
    });
    assert.equal(lineRes.ok, true, `release line ${event}`);
    assert.equal(lineRes.runId, 48202066476);
  }
});

test("checkDigestArtifact refuses a fork pull_request artifact even when name, path, branch and sha match", () => {
  const forkArtifact = baseArtifact(
    { id: 1 },
    { id: 77, head_repository_id: FORK_REPO_ID, head_branch: "main", head_sha: RELEASE_SHA },
  );
  const forkRun = baseRun({
    id: 77,
    name: "CI",
    path: ".github/workflows/ci.yml",
    event: "pull_request",
    head_branch: "main",
    head_sha: RELEASE_SHA,
    head_repository: { id: FORK_REPO_ID, full_name: "attacker/cluckwork" },
  });
  assert.equal(precheckDigestArtifact(forkArtifact, baseCtx()).ok, false);
  assert.equal(checkDigestArtifact({ ...baseCtx(), artifact: forkArtifact, run: forkRun }).ok, false);
});

test("checkDigestArtifact refuses every single-field violation independently", () => {
  const cases = [
    ["expired true", { artifact: baseArtifact({ expired: true }), run: baseRun() }],
    ["expired missing", { artifact: baseArtifact({ expired: undefined }), run: baseRun() }],
    ["wrong artifact name", { artifact: baseArtifact({ name: `published-digest-${OTHER_SHA}` }), run: baseRun() }],
    ["missing workflow_run", { artifact: baseArtifact({ workflow_run: null }), run: baseRun() }],
    ["invalid workflow_run.id", { artifact: baseArtifact({}, { id: 0 }), run: baseRun({ id: 0 }) }],
    ["wrong artifact repository_id", { artifact: baseArtifact({}, { repository_id: FORK_REPO_ID }), run: baseRun() }],
    ["wrong artifact head_repository_id", { artifact: baseArtifact({}, { head_repository_id: FORK_REPO_ID }), run: baseRun() }],
    ["null artifact head_repository_id", { artifact: baseArtifact({}, { head_repository_id: null }), run: baseRun() }],
    ["wrong artifact head_branch", { artifact: baseArtifact({}, { head_branch: "feat/x" }), run: baseRun() }],
    ["wrong artifact head_sha (push)", { artifact: baseArtifact({}, { head_sha: OTHER_SHA }), run: baseRun({ event: "push" }) }],
    ["wrong artifact head_sha (dispatch)", { artifact: baseArtifact({}, { head_sha: OTHER_SHA }), run: baseRun({ event: "workflow_dispatch" }) }],
    ["missing run (404)", { artifact: baseArtifact(), run: null }],
    ["mismatched run.id", { artifact: baseArtifact(), run: baseRun({ id: 999 }) }],
    ["wrong run repository.id", { artifact: baseArtifact(), run: baseRun({ repository: { id: FORK_REPO_ID, full_name: REPO } }) }],
    ["wrong run head_repository.id", { artifact: baseArtifact(), run: baseRun({ head_repository: { id: FORK_REPO_ID, full_name: REPO } }) }],
    ["deleted fork head_repository null", { artifact: baseArtifact(), run: baseRun({ head_repository: null }) }],
    ["wrong run repository.full_name", { artifact: baseArtifact(), run: baseRun({ repository: { id: REPO_ID, full_name: "attacker/cluckwork" } }) }],
    ["wrong run head_repository.full_name", { artifact: baseArtifact(), run: baseRun({ head_repository: { id: REPO_ID, full_name: "attacker/cluckwork" } }) }],
    ["pull_request event", { artifact: baseArtifact(), run: baseRun({ event: "pull_request" }) }],
    ["pull_request_target event", { artifact: baseArtifact(), run: baseRun({ event: "pull_request_target" }) }],
    ["schedule event", { artifact: baseArtifact(), run: baseRun({ event: "schedule" }) }],
    ["workflow_run event", { artifact: baseArtifact(), run: baseRun({ event: "workflow_run" }) }],
    ["empty event", { artifact: baseArtifact(), run: baseRun({ event: "" }) }],
    ["spoofed workflow path named CI", { artifact: baseArtifact(), run: baseRun({ name: "CI", path: ".github/workflows/evil.yml" }) }],
    ["other repo workflow path", { artifact: baseArtifact(), run: baseRun({ path: ".github/workflows/release-please.yml" }) }],
    ["empty path", { artifact: baseArtifact(), run: baseRun({ path: "" }) }],
    ["wrong run head_branch", { artifact: baseArtifact(), run: baseRun({ head_branch: "feat/x" }) }],
    [
      "cross-line head_branch",
      {
        ctx: baseCtx({ sourceRef: "refs/heads/release/v1.0.x" }),
        artifact: baseArtifact({}, { head_branch: "release/v1.0.x" }),
        run: baseRun({ head_branch: "release/v2.0.x" }),
      },
    ],
    [
      "main run for release-line release",
      {
        ctx: baseCtx({ sourceRef: "refs/heads/release/v1.0.x" }),
        artifact: baseArtifact({}, { head_branch: "main" }),
        run: baseRun({ head_branch: "main" }),
      },
    ],
    ["push run head_sha mismatch", { artifact: baseArtifact(), run: baseRun({ event: "push", head_sha: OTHER_SHA }) }],
    ["behind-tip dispatch run head_sha mismatch", { artifact: baseArtifact(), run: baseRun({ event: "workflow_dispatch", head_sha: OTHER_SHA }) }],
    ["invalid sourceRef", { ctx: baseCtx({ sourceRef: "refs/heads/feat/x" }), artifact: baseArtifact(), run: baseRun() }],
    ["invalid releaseSha", { ctx: baseCtx({ releaseSha: "not-a-sha" }), artifact: baseArtifact(), run: baseRun() }],
    ["invalid repoId", { ctx: baseCtx({ repoId: 0 }), artifact: baseArtifact(), run: baseRun() }],
    ["string repoId", { ctx: baseCtx({ repoId: String(REPO_ID) }), artifact: baseArtifact(), run: baseRun() }],
  ];

  for (const [label, c] of cases) {
    const res = checkDigestArtifact({ ...(c.ctx ?? baseCtx()), artifact: c.artifact, run: c.run });
    assert.equal(res.ok, false, label);
    assert.ok(typeof res.reason === "string" && res.reason.length > 0, label);
  }
});

test("selectDigestArtifact skips planted untrusted artifacts and finds the real CI artifact across pages", () => {
  const plantedPage1 = Array.from({ length: 100 }, (_, i) =>
    baseArtifact({ id: 5000 + i }, { id: 9000 + i, head_repository_id: FORK_REPO_ID }),
  );
  const expiredArt = baseArtifact({ id: 4999, expired: true }, { id: 8999 });
  const spoofedWorkflowArt = baseArtifact({ id: 4998 }, { id: 8998 });
  const realArt = baseArtifact({ id: 4997 }, { id: 48202066476 });
  const pages = [{ total_count: 103, artifacts: plantedPage1 }, { total_count: 103, artifacts: [expiredArt, spoofedWorkflowArt, realArt] }];

  // Fork artifacts are pre-filtered before any per-run fetch.
  assert.deepEqual(candidateRunIds({ ...baseCtx(), pages }), [8998, 48202066476]);

  const runsById = new Map([
    [8998, baseRun({ id: 8998, path: ".github/workflows/evil.yml" })],
    [48202066476, baseRun({ id: 48202066476 })],
  ]);
  const selected = selectDigestArtifact({ ...baseCtx(), pages, runsById });
  assert.equal(selected.ok, true);
  assert.equal(selected.runId, 48202066476);
  assert.equal(selected.artifactId, 4997);
  assert.equal(selected.expiredCount, 1);
  assert.equal(selected.rejected.length, 101);
});

test("selectDigestArtifact returns ok=false with refusal details when no artifact passes", () => {
  const pages = [
    {
      total_count: 2,
      artifacts: [
        baseArtifact({ id: 10 }, { id: 100, head_repository_id: FORK_REPO_ID }),
        baseArtifact({ id: 11 }, { id: 101 }),
      ],
    },
  ];
  const runsById = new Map([[101, baseRun({ id: 101, event: "pull_request" })]]);
  const res = selectDigestArtifact({ ...baseCtx(), pages, runsById });
  assert.equal(res.ok, false);
  assert.equal(res.rejected.length, 2);

  const empty = selectDigestArtifact({ ...baseCtx(), pages: [{ total_count: 0, artifacts: [] }], runsById: new Map() });
  assert.equal(empty.ok, false);
  assert.equal(empty.rejected.length, 0);
});

test("flattenArtifactPages rejects malformed payloads", () => {
  assert.throws(() => flattenArtifactPages(null));
  assert.throws(() => flattenArtifactPages({ artifacts: [] }));
  assert.throws(() => flattenArtifactPages([{}]));
});

test("CLI candidate-runs and select-artifact exit 0 on match, 2 when none match, and 1 fail-closed on bad input", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "release-line-cli-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const runsFile = join(dir, "runs.json");

  const forkArt = baseArtifact({ id: 1 }, { id: 11, head_repository_id: FORK_REPO_ID });
  const realArt = baseArtifact({ id: 2 }, { id: 22 });
  const pagesJson = JSON.stringify([{ total_count: 2, artifacts: [forkArt, realArt] }]);

  const cands = runCli(["candidate-runs", RELEASE_SHA, "refs/heads/main", REPO, String(REPO_ID)], pagesJson);
  assert.equal(cands.status, 0);
  assert.equal(cands.stdout, "22\n");

  writeFileSync(runsFile, JSON.stringify([baseRun({ id: 22 })]));
  const ok = runCli(["select-artifact", RELEASE_SHA, "refs/heads/main", REPO, String(REPO_ID), runsFile], pagesJson);
  assert.equal(ok.status, 0);
  assert.equal(ok.stdout, "22\n");

  // Run rejected -> exit 2 with refusal details on stderr and empty stdout.
  writeFileSync(runsFile, JSON.stringify([baseRun({ id: 22, event: "pull_request" })]));
  const rejected = runCli(["select-artifact", RELEASE_SHA, "refs/heads/main", REPO, String(REPO_ID), runsFile], pagesJson);
  assert.equal(rejected.status, 2);
  assert.equal(rejected.stdout, "");
  assert.ok(rejected.stderr.trim().length > 0);

  // Invalid inputs -> exit 1 with ::error:: and empty stdout.
  for (const [args, stdin] of [
    [["candidate-runs", RELEASE_SHA, "refs/heads/main", REPO, "not-a-number"], pagesJson],
    [["candidate-runs", RELEASE_SHA, "refs/heads/feat/x", REPO, String(REPO_ID)], pagesJson],
    [["candidate-runs", RELEASE_SHA, "refs/heads/main", REPO, String(REPO_ID)], "not json"],
    [["select-artifact", RELEASE_SHA, "refs/heads/main", REPO, String(REPO_ID), runsFile], "{}"],
    [["select-artifact", RELEASE_SHA, "refs/heads/main", REPO, String(REPO_ID)], pagesJson],
  ]) {
    const fail = runCli(args, stdin);
    assert.equal(fail.status, 1, args.join(" "));
    assert.equal(fail.stdout, "", args.join(" "));
    assert.match(fail.stderr, /^::error::/, args.join(" "));
  }
});

// Bounded structural guard for release-please.yml and ci-scripts-tests.yml (#1531).
function splitWorkflowJobs(raw) {
  const lines = raw.split(/\r?\n/);
  const jobsIdx = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  assert.ok(jobsIdx >= 0, "workflow missing top-level jobs: key");
  const jobs = new Map();
  let current = null;
  for (let i = jobsIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    const match = /^  ([a-zA-Z0-9_-]+):\s*$/.exec(line);
    if (match) {
      current = [line];
      jobs.set(match[1], current);
      continue;
    }
    if (current) current.push(line);
  }
  return jobs;
}

function extractJobSteps(jobLines) {
  const stepsIdx = jobLines.findIndex((line) => /^    steps:\s*$/.test(line));
  assert.ok(stepsIdx >= 0, "job missing steps: key");
  const steps = [];
  let current = null;
  for (let i = stepsIdx + 1; i < jobLines.length; i++) {
    const line = jobLines[i];
    if (/^    \S/.test(line)) break;
    if (/^      - /.test(line)) {
      current = [line];
      steps.push(current);
      continue;
    }
    if (current) current.push(line);
  }
  return steps;
}

test("release-please.yml wires paginated origin-checked artifact selection, --source-digest, and minimal promote permissions", () => {
  const raw = readFileSync(new URL("../workflows/release-please.yml", import.meta.url), "utf8");
  const jobs = splitWorkflowJobs(raw);
  assert.ok(jobs.size >= 3, `expected at least 3 jobs in release-please.yml, found ${jobs.size}`);

  const promoteLines = jobs.get("promote");
  assert.ok(promoteLines, "promote job missing");

  // Permissions block on promote stays exact: contents: write, packages: write, actions: read.
  const permsIdx = promoteLines.findIndex((line) => /^    permissions:\s*$/.test(line));
  assert.ok(permsIdx >= 0, "promote job missing permissions block");
  const permEntries = [];
  for (let i = permsIdx + 1; i < promoteLines.length; i++) {
    const line = promoteLines[i];
    if (/^    \S/.test(line)) break;
    const m = /^      ([a-z-]+):\s*(\S+)/.exec(line);
    if (m) permEntries.push(`${m[1]}:${m[2]}`);
  }
  assert.deepEqual(permEntries.sort(), ["actions:read", "contents:write", "packages:write"]);

  const steps = extractJobSteps(promoteLines);
  assert.ok(steps.length >= 6, `expected at least 6 steps in promote, found ${steps.length}`);

  const promoteSteps = steps.filter((s) => s.some((l) => /^\s*-\s+name:\s*Promote the commit image to the version tag$/.test(l)));
  assert.equal(promoteSteps.length, 1, "expected exactly one Promote the commit image step");
  const promoteStep = promoteSteps[0].join("\n").replace(/[ \t]*\\\r?\n[ \t]*/g, " ");

  assert.match(promoteStep, /REPO_ID:\s*\$\{\{\s*github\.repository_id\s*\}\}/);
  assert.match(promoteStep, /set -euo pipefail/);
  assert.match(promoteStep, /gh api --paginate --slurp\s+"repos\/\$GITHUB_REPOSITORY\/actions\/artifacts\?name=\$artifact&per_page=100"/);
  assert.match(promoteStep, /node \.github\/scripts\/release-line\.mjs candidate-runs "\$RELEASE_SHA" "\$SOURCE_REF" "\$GITHUB_REPOSITORY" "\$REPO_ID"/);
  assert.match(promoteStep, /node \.github\/scripts\/release-line\.mjs select-artifact "\$RELEASE_SHA" "\$SOURCE_REF" "\$GITHUB_REPOSITORY" "\$REPO_ID" "\$runs_file"/);
  assert.doesNotMatch(promoteStep, /\|\s*first\s*\|/);
  assert.doesNotMatch(promoteStep, /run_workflow/);
  assert.match(promoteStep, /seq 1 80/);
  assert.match(promoteStep, /\[skip ci\]/);
  assert.match(promoteStep, /\^sha256:\[0-9a-f\]\{64\}\$/);
  assert.match(promoteStep, /gh attestation verify "oci:\/\/\$image@\$digest"[^\n]*--signer-workflow "\$GITHUB_REPOSITORY\/\.github\/workflows\/ci\.yml"[^\n]*--source-ref "\$SOURCE_REF"[^\n]*--source-digest "\$RELEASE_SHA"[^\n]*--bundle-from-oci/);

  const publishSteps = steps.filter((s) => s.some((l) => /^\s*-\s+name:\s*Record the digest and publish the release$/.test(l)));
  assert.equal(publishSteps.length, 1, "expected exactly one Record the digest and publish step");
  const publishStep = publishSteps[0].join("\n");
  assert.match(publishStep, /--source-digest \$RELEASE_SHA/);
});

test("ci-scripts-tests.yml triggers on release-please.yml for both pull_request and push and runs release-line.test.mjs", () => {
  const raw = readFileSync(new URL("../workflows/ci-scripts-tests.yml", import.meta.url), "utf8");
  const pathBlocks = [...raw.matchAll(/^    paths:\r?\n((?:      - .+\r?\n)+)/gm)];
  assert.equal(pathBlocks.length, 2, `expected 2 paths blocks in ci-scripts-tests.yml, found ${pathBlocks.length}`);
  for (const block of pathBlocks) {
    assert.match(block[1], /^\s+-\s+"\.github\/workflows\/release-please\.yml"$/m);
  }
  assert.match(raw, /node --test \.github\/scripts\/release-line\.test\.mjs/);
});
