// Self-tests for the release-line decisions. Run with
// `node --test .github/scripts/release-line.test.mjs`.

import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  candidateRunIds,
  checkProposal,
  flattenArtifactPages,
  maintenanceBranch,
  maintenanceSourceRef,
  selectDigestArtifact,
  trustedSourceBranch,
} from "./release-line.mjs";
import { extractStepRunScript, extractSteps, splitWorkflowJobs } from "./workflow-yaml.mjs";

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

test("selectDigestArtifact accepts trusted push and same-tip workflow_dispatch runs on main and release lines", () => {
  for (const event of ["push", "workflow_dispatch"]) {
    const mainRun = baseRun({ event, head_repository: { id: REPO_ID, full_name: "MForce/Cluckwork" } });
    const mainRes = selectDigestArtifact({
      ...baseCtx(),
      pages: [{ total_count: 1, artifacts: [baseArtifact()] }],
      runsById: new Map([[mainRun.id, mainRun]]),
    });
    assert.equal(mainRes.ok, true, event);
    assert.equal(mainRes.runId, 48202066476);

    const lineRun = baseRun({ event, head_branch: "release/v1.0.x" });
    const lineRes = selectDigestArtifact({
      ...baseCtx({ sourceRef: "refs/heads/release/v1.0.x" }),
      pages: [{ total_count: 1, artifacts: [baseArtifact({}, { head_branch: "release/v1.0.x" })] }],
      runsById: new Map([[lineRun.id, lineRun]]),
    });
    assert.equal(lineRes.ok, true, `release line ${event}`);
    assert.equal(lineRes.runId, 48202066476);
  }
});

test("candidateRunIds and selectDigestArtifact refuse a fork pull_request artifact even when name, path, branch and sha match", () => {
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
  const pages = [{ total_count: 1, artifacts: [forkArtifact] }];
  assert.deepEqual(candidateRunIds({ ...baseCtx(), pages }), []);
  assert.equal(selectDigestArtifact({ ...baseCtx(), pages, runsById: new Map([[77, forkRun]]) }).ok, false);
});

test("selectDigestArtifact refuses every single-field violation independently and rejects invalid contexts", () => {
  const cases = [
    ["expired true", { artifact: baseArtifact({ expired: true }), run: baseRun(), expired: true }],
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
    ["mismatched run.id", { artifact: baseArtifact(), runKey: 48202066476, run: baseRun({ id: 999 }) }],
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
  ];

  for (const [label, c] of cases) {
    const pages = [{ total_count: 1, artifacts: [c.artifact] }];
    const runsById = c.run ? new Map([[c.runKey ?? c.run.id, c.run]]) : new Map();
    const res = selectDigestArtifact({ ...(c.ctx ?? baseCtx()), pages, runsById });
    assert.equal(res.ok, false, label);
    if (!c.expired) {
      assert.equal(res.rejected.length, 1, label);
      assert.ok(typeof res.rejected[0].reason === "string" && res.rejected[0].reason.length > 0, label);
    }
  }

  for (const [label, badCtx] of [
    ["invalid sourceRef", baseCtx({ sourceRef: "refs/heads/feat/x" })],
    ["invalid releaseSha", baseCtx({ releaseSha: "not-a-sha" })],
    ["invalid repoId", baseCtx({ repoId: 0 })],
    ["string repoId", baseCtx({ repoId: String(REPO_ID) })],
  ]) {
    const pages = [{ total_count: 1, artifacts: [baseArtifact()] }];
    assert.throws(() => candidateRunIds({ ...badCtx, pages }), label);
    assert.throws(() => selectDigestArtifact({ ...badCtx, pages, runsById: new Map([[48202066476, baseRun()]]) }), label);
  }
  assert.throws(() =>
    selectDigestArtifact({
      ...baseCtx(),
      pages: [{ total_count: 1, artifacts: [baseArtifact()] }],
      runsById: { 48202066476: baseRun() },
    }),
  );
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

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const VALID_DIGEST = `sha256:${"a".repeat(64)}`;

test("shared workflow walker handles inline job comments, rejects duplicate jobs, and preserves shell comments in run: |", () => {
  const sample = [
    "name: Sample",
    "jobs:",
    "  promote: # inline comment",
    "    steps:",
    "      - name: Run",
    "        run: |",
    "          # keep shell comment",
    "          echo ok # keep inline",
  ].join("\n");
  const { jobs, rawJobs } = splitWorkflowJobs(sample, { minJobs: 1, label: "sample.yml" });
  assert.ok(jobs.has("promote"));
  const [step] = extractSteps(rawJobs.get("promote"), { preserveBlank: true });
  const script = extractStepRunScript(step);
  assert.match(script, /# keep shell comment/);
  assert.match(script, /echo ok # keep inline/);

  const dup = "jobs:\n  a:\n    runs-on: x\n  a:\n    runs-on: y\n";
  assert.throws(() => splitWorkflowJobs(dup, { minJobs: 1, label: "dup.yml" }), /duplicate job key/);
});

function loadPromoteStepScript() {
  const raw = readFileSync(new URL("../workflows/release-please.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 3, label: "release-please.yml" });
  const promoteLines = rawJobs.get("promote");
  assert.ok(promoteLines, "promote job missing");
  const steps = extractSteps(promoteLines, { preserveBlank: true });
  const promoteSteps = steps.filter((s) => s.some((l) => /^\s*-\s+name:\s*Promote the commit image to the version tag$/.test(l)));
  assert.equal(promoteSteps.length, 1, "expected exactly one Promote the commit image step");
  return extractStepRunScript(promoteSteps[0]);
}

function runPromoteStep(t, scenario) {
  const dir = mkdtempSync(join(tmpdir(), "promote-step-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const binDir = join(dir, "bin");
  const runnerTemp = join(dir, "runner-temp");
  const githubOutput = join(dir, "github-output.txt");
  const statePath = join(dir, "state.json");
  const logPath = join(dir, "log.ndjson");
  const ghImpl = join(dir, "gh-stub.mjs");
  const dockerImpl = join(dir, "docker-stub.mjs");
  mkdirSync(binDir);
  mkdirSync(runnerTemp);
  writeFileSync(githubOutput, "");
  writeFileSync(logPath, "");
  writeFileSync(
    statePath,
    JSON.stringify({
      pollCount: 0,
      pagesByAttempt: scenario.pagesByAttempt ?? [scenario.pages ?? [{ total_count: 0, artifacts: [] }]],
      runs: scenario.runs ?? {},
      digest: scenario.digest ?? VALID_DIGEST,
      inspectDigest: scenario.inspectDigest ?? scenario.digest ?? VALID_DIGEST,
      verifyExitCode: scenario.verifyExitCode ?? 0,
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

if (args[0] === "attestation" && args[1] === "verify") {
  log({ cmd: "gh-verify", args });
  process.exit(state.verifyExitCode);
}

process.stderr.write("unexpected gh call: " + args.join(" ") + "\\n");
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

  for (const [name, target] of [
    ["gh", ghImpl],
    ["docker", dockerImpl],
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
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: REPO,
      TAG: scenario.tag ?? "v1.0.1",
      RELEASE_SHA,
      SOURCE_REF: scenario.sourceRef ?? "refs/heads/main",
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
  };
}

function assertVerifyAndRetag(events, { sourceRef, tag, digest = VALID_DIGEST }) {
  const verifies = events.filter((e) => e.cmd === "gh-verify");
  assert.equal(verifies.length, 1);
  assert.deepEqual(verifies[0].args, [
    "attestation",
    "verify",
    `oci://ghcr.io/${REPO}@${digest}`,
    "--repo",
    REPO,
    "--signer-workflow",
    `${REPO}/.github/workflows/ci.yml`,
    "--source-ref",
    sourceRef,
    "--source-digest",
    RELEASE_SHA,
    "--bundle-from-oci",
  ]);
  const dockerCalls = events.filter((e) => e.cmd === "docker");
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
}

test("release-please.yml promotes the accepted run behind planted untrusted and rejected candidate runs", (t) => {
  const forkArt = baseArtifact({ id: 1 }, { id: 77, head_repository_id: FORK_REPO_ID });
  const badEventArt = baseArtifact({ id: 2 }, { id: 88 });
  const realArt = baseArtifact({ id: 3 }, { id: 48202066476 });

  const res = runPromoteStep(t, {
    pages: [{ total_count: 3, artifacts: [forkArt, badEventArt, realArt] }],
    runs: {
      88: baseRun({ id: 88, event: "pull_request" }),
      48202066476: baseRun({ id: 48202066476 }),
    },
  });

  assert.equal(res.status, 0, res.stderr);
  const runFetches = res.events.filter((e) => e.cmd === "gh-run").map((e) => e.runId);
  assert.deepEqual(runFetches, ["88", "48202066476"]);
  const downloads = res.events.filter((e) => e.cmd === "gh-download");
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].runId, "48202066476");
  assertVerifyAndRetag(res.events, { sourceRef: "refs/heads/main", tag: "v1.0.1" });
  assert.match(res.outputs, new RegExp(`^digest=${VALID_DIGEST}$`, "m"));
});

test("release-please.yml promotes a release-line artifact using SOURCE_REF for lookup and verification", (t) => {
  const mainDecoyArt = baseArtifact({ id: 1 }, { id: 88, head_branch: "main" });
  const lineArt = baseArtifact({ id: 2 }, { id: 48202066476, head_branch: "release/v1.0.x" });

  const res = runPromoteStep(t, {
    sourceRef: "refs/heads/release/v1.0.x",
    tag: "v1.0.2",
    pages: [{ total_count: 2, artifacts: [mainDecoyArt, lineArt] }],
    runs: {
      88: baseRun({ id: 88, head_branch: "main" }),
      48202066476: baseRun({ id: 48202066476, head_branch: "release/v1.0.x" }),
    },
  });

  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(
    res.events.filter((e) => e.cmd === "gh-run").map((e) => e.runId),
    ["48202066476"],
  );
  const downloads = res.events.filter((e) => e.cmd === "gh-download");
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].runId, "48202066476");
  assertVerifyAndRetag(res.events, { sourceRef: "refs/heads/release/v1.0.x", tag: "v1.0.2" });
  assert.match(res.outputs, new RegExp(`^digest=${VALID_DIGEST}$`, "m"));
});

test("release-please.yml rejects a malformed digest before verification or retagging", (t) => {
  const realArt = baseArtifact({ id: 1 }, { id: 48202066476 });
  const res = runPromoteStep(t, {
    pages: [{ total_count: 1, artifacts: [realArt] }],
    runs: { 48202066476: baseRun({ id: 48202066476 }) },
    digest: "not-a-digest",
  });

  assert.notEqual(res.status, 0);
  assert.equal(res.events.filter((e) => e.cmd === "gh-download").length, 1);
  assert.equal(res.events.filter((e) => e.cmd === "gh-verify").length, 0);
  assert.equal(res.events.filter((e) => e.cmd === "docker").length, 0);
  assert.equal(res.outputs, "");
});

test("release-please.yml aborts on mid-step retag failure and on post-retag digest mismatch", (t) => {
  const realArt = baseArtifact({ id: 1 }, { id: 48202066476 });
  const createFailed = runPromoteStep(t, {
    pages: [{ total_count: 1, artifacts: [realArt] }],
    runs: { 48202066476: baseRun({ id: 48202066476 }) },
    dockerCreateExitCode: 1,
  });
  assert.notEqual(createFailed.status, 0);
  assert.equal(createFailed.events.filter((e) => e.cmd === "docker").length, 1);
  assert.equal(createFailed.outputs, "");

  const mismatch = runPromoteStep(t, {
    pages: [{ total_count: 1, artifacts: [realArt] }],
    runs: { 48202066476: baseRun({ id: 48202066476 }) },
    inspectDigest: `sha256:${"b".repeat(64)}`,
  });
  assert.notEqual(mismatch.status, 0);
  assert.equal(mismatch.events.filter((e) => e.cmd === "docker").length, 2);
  assert.equal(mismatch.outputs, "");
});

test("release-please.yml retries on exit 2 when the valid artifact appears on a later poll", (t) => {
  const forkArt = baseArtifact({ id: 1 }, { id: 77, head_repository_id: FORK_REPO_ID });
  const realArt = baseArtifact({ id: 2 }, { id: 48202066476 });

  const res = runPromoteStep(t, {
    pagesByAttempt: [
      [{ total_count: 1, artifacts: [forkArt] }],
      [{ total_count: 2, artifacts: [forkArt, realArt] }],
    ],
    runs: { 48202066476: baseRun({ id: 48202066476 }) },
  });

  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.events.filter((e) => e.cmd === "sleep").length, 1);
  const downloads = res.events.filter((e) => e.cmd === "gh-download");
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].runId, "48202066476");
});

test("release-please.yml skips HTTP 404 run fetches and fails closed immediately on non-404 fetch errors", (t) => {
  const goneArt = baseArtifact({ id: 1 }, { id: 99 });
  const realArt = baseArtifact({ id: 2 }, { id: 48202066476 });
  const pages = [{ total_count: 2, artifacts: [goneArt, realArt] }];

  const skipped404 = runPromoteStep(t, {
    pages,
    runs: {
      99: { error: "gh: Not Found (HTTP 404)", code: 1 },
      48202066476: baseRun({ id: 48202066476 }),
    },
  });
  assert.equal(skipped404.status, 0, skipped404.stderr);
  assert.equal(skipped404.events.filter((e) => e.cmd === "sleep").length, 0);
  const downloads = skipped404.events.filter((e) => e.cmd === "gh-download");
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].runId, "48202066476");

  const failed403 = runPromoteStep(t, {
    pages,
    runs: {
      99: { error: "gh: API rate limit exceeded (HTTP 403)", code: 1 },
      48202066476: baseRun({ id: 48202066476 }),
    },
  });
  assert.notEqual(failed403.status, 0);
  assert.equal(failed403.events.filter((e) => e.cmd === "sleep").length, 0);
  assert.equal(failed403.events.filter((e) => e.cmd === "gh-download").length, 0);
  assert.equal(failed403.events.filter((e) => e.cmd === "docker").length, 0);
  assert.equal(failed403.outputs, "");
});

test("release-please.yml exhausts the wait budget and exits nonzero with no download when all artifacts are refused or absent", (t) => {
  const forkArt = baseArtifact({ id: 1 }, { id: 77, head_repository_id: FORK_REPO_ID });
  const badEventArt = baseArtifact({ id: 2 }, { id: 88 });

  for (const [label, scenario] of [
    [
      "all refused",
      {
        pages: [{ total_count: 2, artifacts: [forkArt, badEventArt] }],
        runs: { 88: baseRun({ id: 88, event: "pull_request" }) },
      },
    ],
    ["none", { pages: [{ total_count: 0, artifacts: [] }] }],
  ]) {
    const res = runPromoteStep(t, scenario);
    assert.notEqual(res.status, 0, label);
    assert.equal(res.events.filter((e) => e.cmd === "sleep").length, 80, label);
    assert.equal(res.events.filter((e) => e.cmd === "gh-download").length, 0, label);
    assert.equal(res.events.filter((e) => e.cmd === "docker").length, 0, label);
    assert.equal(res.outputs, "", label);
  }
});

test("release-please.yml aborts immediately on a fatal select-artifact exit 1 without retrying", (t) => {
  const realArt = baseArtifact({ id: 1 }, { id: 48202066476 });
  const res = runPromoteStep(t, {
    pages: [{ total_count: 1, artifacts: [realArt] }],
    runs: { 48202066476: baseRun({ id: 48202066476 }) },
    jqStdout: "{}",
  });

  assert.notEqual(res.status, 0);
  assert.equal(res.events.filter((e) => e.cmd === "sleep").length, 0);
  assert.equal(res.events.filter((e) => e.cmd === "gh-download").length, 0);
  assert.equal(res.events.filter((e) => e.cmd === "docker").length, 0);
  assert.equal(res.outputs, "");
});

test("release-please.yml stops before retagging when gh attestation verify returns nonzero", (t) => {
  const realArt = baseArtifact({ id: 1 }, { id: 48202066476 });
  const res = runPromoteStep(t, {
    pages: [{ total_count: 1, artifacts: [realArt] }],
    runs: { 48202066476: baseRun({ id: 48202066476 }) },
    verifyExitCode: 1,
  });

  assert.notEqual(res.status, 0);
  assert.equal(res.events.filter((e) => e.cmd === "gh-download").length, 1);
  assert.equal(res.events.filter((e) => e.cmd === "gh-verify").length, 1);
  assert.equal(res.events.filter((e) => e.cmd === "docker").length, 0);
  assert.equal(res.outputs, "");
});

test("release-please.yml keeps minimal promote permissions, --paginate --slurp, and --source-digest", () => {
  const raw = readFileSync(new URL("../workflows/release-please.yml", import.meta.url), "utf8");
  const { jobs, rawJobs } = splitWorkflowJobs(raw, { minJobs: 3, label: "release-please.yml" });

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

  const steps = extractSteps(rawJobs.get("promote"), { preserveBlank: true });
  assert.ok(steps.length >= 6, `expected at least 6 steps in promote, found ${steps.length}`);

  const promoteSteps = steps.filter((s) => s.some((l) => /^\s*-\s+name:\s*Promote the commit image to the version tag$/.test(l)));
  assert.equal(promoteSteps.length, 1, "expected exactly one Promote the commit image step");
  const promoteStep = promoteSteps[0].join("\n").replace(/[ \t]*\\\r?\n[ \t]*/g, " ");

  assert.match(promoteStep, /REPO_ID:\s*\$\{\{\s*github\.repository_id\s*\}\}/);
  assert.match(promoteStep, /set -euo pipefail/);
  assert.match(promoteStep, /gh api --paginate --slurp\s+"repos\/\$GITHUB_REPOSITORY\/actions\/artifacts\?name=\$artifact&per_page=100"/);
  assert.match(promoteStep, /--source-digest "\$RELEASE_SHA"/);
  assert.match(promoteStep, /\[skip ci\]/);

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
