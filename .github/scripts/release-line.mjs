// Release-line decisions for release-please.yml (#351, hotfix lines 2026-10-07,
// artifact-origin filtering #1531).
// The workflow gathers facts from the GitHub API; this file decides. Run as
//
//   node release-line.mjs branch <tag>
//       prints the maintenance branch a tag belongs to (v0.1.6 -> release/v0.1.x)
//   node release-line.mjs source-ref <tag> <branch-compare> <branch-rules>
//       prints the maintenance-branch ref promotion must verify in the cosign
//       signature's `ref` annotation for a commit that is not on main.
//       <branch-compare> is the compare API's `.status` for
//       `<branch>...<release sha>`, or `missing` on a 404. <branch-rules> is the
//       comma-joined rule types `rules/branches/<branch>` returns.
//   node release-line.mjs workflow-ref <github-ref>
//       exits 0 only when the workflow itself runs on refs/heads/main or a
//       refs/heads/release/vX.Y.x branch; refuses any other branch or tag
//   node release-line.mjs cosign-key <source-ref>
//       prints the committed cosign public key path for a trusted source ref
//       (.github/keys/cosign-main.pub or .github/keys/cosign-release.pub)
//   node release-line.mjs verify-cosign-claims <digest> <release-sha> <source-ref>
//       reads `cosign verify` JSON output on stdin and exits 0 only when it
//       contains at least one payload and every payload matches digest, commit
//       and ref
//   node release-line.mjs proposal <branch> <proposed version>   (taken tags on stdin)
//       exits non-zero when a hotfix line proposes a version outside its line,
//       or when the version's tag or release already exists
//   node release-line.mjs candidate-runs <sha> <source-ref> <repo> <repo-id>
//       reads `gh api --paginate --slurp` artifact pages on stdin and prints
//       unique candidate run IDs that pass artifact-level origin checks
//   node release-line.mjs select-artifact <sha> <source-ref> <repo> <repo-id> <runs-json-file>
//       reads paginated artifact pages on stdin and fetched run JSON array from
//       <runs-json-file>; prints the first accepted run ID (exit 0), prints
//       refusal details on stderr when none pass (exit 2), or fails closed on
//       invalid inputs (exit 1)
//
// Every fatal refusal exits 1 with a `::error::` line on stderr, so a step
// capturing stdout under `set -e` fails closed and still shows why.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
const VERSION_TAG = /^v(\d+)\.(\d+)\.(\d+)$/;
const LINE_BRANCH = /^release\/v(\d+)\.(\d+)\.x$/;
const COMMIT_SHA = /^[0-9a-f]{40}$/;
const IMAGE_DIGEST = /^sha256:[0-9a-f]{64}$/;
const REPO_NAME = /^[^/\s]+\/[^/\s]+$/;
const POSITIVE_INT = /^[1-9]\d*$/;
const CI_WORKFLOW_PATH = ".github/workflows/ci.yml";
const COSIGN_MAIN_KEY = ".github/keys/cosign-main.pub";
const COSIGN_RELEASE_KEY = ".github/keys/cosign-release.pub";
const ALLOWED_EVENTS = new Set(["push", "workflow_dispatch"]);
const MAX_REPORTED_REJECTIONS = 5;

// The rules that make a ref mean "reviewed and merged": no direct pushes, no
// rewritten history, and no new branch of this name pushed with unreviewed
// commits. `protected: true` from the branches API is not enough, because any
// matching rule sets it.
const REQUIRED_RULES = ["creation", "non_fast_forward", "pull_request"];

export function maintenanceBranch(tag) {
  const match = VERSION_TAG.exec(tag);
  return match ? `release/v${match[1]}.${match[2]}.x` : null;
}

// The compare API answers `identical` or `behind` only when the sha is an
// ancestor of (or equal to) the branch tip. `ahead` and `diverged` mean it is not
// in that branch's history.
function reachable(compareStatus) {
  return compareStatus === "identical" || compareStatus === "behind";
}

// For a commit that is not on main; the workflow settles main itself, because
// every commit before the cut is on both lines and main's CI built its image.
// Never a wildcard: the branch is derived from the tag, so a v0.1.6 image built
// on release/v0.2.x does not verify.
export function maintenanceSourceRef({ tag, branchCompare, branchRules }) {
  const branch = maintenanceBranch(tag);
  if (!branch) return { error: `'${tag}' is not a vX.Y.Z tag, so it names no maintenance branch, and its commit is not on main` };
  if (!reachable(branchCompare)) return { error: `the commit released as ${tag} is on neither main nor ${branch}` };
  // The ruleset is the premise for trusting this ref at all: ci.yml on an
  // unruled branch is editable by anyone with push access, and a cosign
  // signature naming that ref proves nothing about review.
  const active = new Set(branchRules);
  const missing = REQUIRED_RULES.filter((rule) => !active.has(rule));
  if (missing.length > 0) return { error: `${branch} lacks the active ruleset rules ${missing.join(", ")}, so a cosign signature naming it proves nothing; add the release rulesets, then dispatch Release with ${tag}` };
  return { ref: `refs/heads/${branch}` };
}

// The version a branch should force, above every taken one. A hotfix line
// bumps its patch; any other branch (main) bumps the minor.
function nextVersion(line, major, takenTags) {
  const taken = takenTags.map((tag) => VERSION_TAG.exec(tag)).filter(Boolean).map((m) => m.slice(1).map(Number));
  if (line) {
    const patches = taken.filter(([a, b]) => a === line[0] && b === line[1]).map(([, , c]) => c);
    return `${line[0]}.${line[1]}.${Math.max(-1, ...patches) + 1}`;
  }
  const minors = taken.filter(([a]) => a === major).map(([, b]) => b);
  return `${major}.${Math.max(-1, ...minors) + 1}.0`;
}

// Squash commits here carry the PR title and an empty body, so a plain
// Release-As footer survives only when added at merge time. (A
// BEGIN_COMMIT_OVERRIDE block in a PR body replaces the whole message, so it
// can carry one too; review of the proposed version is the control for that.)
function forceAdvice(version) {
  return `squash-merge the next PR into this branch with 'gh pr merge <N> --squash --body "Release-As: ${version}"' (or put that line in the squash dialog's extended description; a plain footer in a branch commit or the PR body is dropped). With nothing waiting, merge a PR holding one empty chore: commit that way.`;
}

// Run on the release PR's proposal, before anyone merges it. A hotfix line
// releases only X.Y.<patch>; promotion would refuse anything else later,
// because the branch derived from the tag would not hold the commit.
export function checkProposal({ branch, proposed, takenTags }) {
  const match = VERSION.exec(proposed);
  if (!match) return { error: `'${proposed}' is not a version release-please could have proposed` };
  const major = Number(match[1]);
  const lineMatch = LINE_BRANCH.exec(branch);
  const line = lineMatch && [Number(lineMatch[1]), Number(lineMatch[2])];
  if (line && (major !== line[0] || Number(match[2]) !== line[1])) {
    return {
      error: `${branch} proposes ${proposed}, outside its ${line[0]}.${line[1]}.x line. Set "versioning": "always-bump-patch" in this branch's release-please-config.json; if a Release-As reached the branch, ${forceAdvice(nextVersion(line, major, takenTags))}`,
    };
  }
  if (!takenTags.includes(`v${proposed}`)) return null;
  return {
    error: `v${proposed} is already tagged or released, so a Release-As named a taken version or this branch's versioning is wrong. To release, ${forceAdvice(nextVersion(line, major, takenTags))} Then merge the release PR it proposes.`,
  };
}

// Validates the ref derived by `Derive the ref` (main or a release/vX.Y.x line)
// and strips `refs/heads/` so callers compare against GitHub's `head_branch`.
export function trustedSourceBranch(sourceRef) {
  if (typeof sourceRef !== "string" || !sourceRef.startsWith("refs/heads/")) return null;
  const branch = sourceRef.slice("refs/heads/".length);
  return branch === "main" || LINE_BRANCH.test(branch) ? branch : null;
}

// Stops a mistaken manual Release dispatch from an unsupported branch or tag
// (#1562). Reuses `trustedSourceBranch` so there is one definition of trusted
// release refs.
export function checkWorkflowRef(workflowRef) {
  if (trustedSourceBranch(workflowRef)) return null;
  return {
    error: `Release ran from '${workflowRef ?? ""}', which is neither refs/heads/main nor a release/vX.Y.x branch; dispatch Release from main or the release's own release/vX.Y.x branch (see docs/releasing.md#when-a-release-goes-wrong)`,
  };
}

// Maps a trusted source ref to its committed cosign public key path (#1562).
// Any ref outside refs/heads/main and refs/heads/release/vX.Y.x returns null.
export function cosignPublicKeyPath(sourceRef) {
  const branch = trustedSourceBranch(sourceRef);
  if (!branch) return null;
  return branch === "main" ? COSIGN_MAIN_KEY : COSIGN_RELEASE_KEY;
}

// Validates the JSON array printed to stdout by `cosign verify` (#1562).
// Policy A: accept at least one payload, and require every returned payload to
// match the expected digest, commit and ref.
export function verifyCosignPayloads({ payloads, digest, releaseSha, sourceRef }) {
  if (typeof digest !== "string" || !IMAGE_DIGEST.test(digest)) {
    return { ok: false, error: `image digest '${digest}' is not a sha256 digest` };
  }
  if (typeof releaseSha !== "string" || !COMMIT_SHA.test(releaseSha)) {
    return { ok: false, error: `release sha '${releaseSha}' is not a 40-hex commit sha` };
  }
  if (!trustedSourceBranch(sourceRef)) {
    return { ok: false, error: `source ref '${sourceRef}' is neither refs/heads/main nor a release/vX.Y.x ref` };
  }
  if (!Array.isArray(payloads)) {
    return { ok: false, error: "cosign verify output is not a JSON array" };
  }
  if (payloads.length === 0) {
    return { ok: false, error: "cosign verify returned no verified payloads" };
  }
  for (let i = 0; i < payloads.length; i++) {
    const entry = payloads[i];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return { ok: false, error: `cosign payload[${i}] is not an object` };
    }
    const critical = entry.critical;
    const image = critical && typeof critical === "object" && !Array.isArray(critical) ? critical.image : null;
    if (!image || typeof image !== "object" || Array.isArray(image) || !Object.hasOwn(image, "docker-manifest-digest")) {
      return { ok: false, error: `cosign payload[${i}] is missing critical.image.docker-manifest-digest` };
    }
    if (image["docker-manifest-digest"] !== digest) {
      return { ok: false, error: `cosign payload[${i}] digest '${image["docker-manifest-digest"]}' != '${digest}'` };
    }
    const optional = entry.optional;
    if (!optional || typeof optional !== "object" || Array.isArray(optional)) {
      return { ok: false, error: `cosign payload[${i}] is missing optional annotations` };
    }
    if (!Object.hasOwn(optional, "commit") || optional.commit !== releaseSha) {
      return { ok: false, error: `cosign payload[${i}] commit '${optional.commit}' != '${releaseSha}'` };
    }
    if (!Object.hasOwn(optional, "ref") || optional.ref !== sourceRef) {
      return { ok: false, error: `cosign payload[${i}] ref '${optional.ref}' != '${sourceRef}'` };
    }
  }
  return { ok: true, count: payloads.length };
}

function validateArtifactContext({ releaseSha, sourceRef, repo, repoId }) {
  if (typeof releaseSha !== "string" || !COMMIT_SHA.test(releaseSha)) {
    return { ok: false, reason: `release sha '${releaseSha}' is not a 40-hex commit sha` };
  }
  const sourceBranch = trustedSourceBranch(sourceRef);
  if (!sourceBranch) {
    return { ok: false, reason: `source ref '${sourceRef}' is neither refs/heads/main nor a release/vX.Y.x ref` };
  }
  if (typeof repo !== "string" || !REPO_NAME.test(repo)) {
    return { ok: false, reason: `repository '${repo}' is not an owner/repo name` };
  }
  if (!Number.isSafeInteger(repoId) || repoId <= 0) {
    return { ok: false, reason: `repository id '${repoId}' is not a positive integer` };
  }
  return {
    ok: true,
    releaseSha,
    sourceBranch,
    artifactName: `published-digest-${releaseSha}`,
    repo,
    repoLower: repo.toLowerCase(),
    repoId,
  };
}

export function flattenArtifactPages(pages) {
  if (!Array.isArray(pages)) throw new Error("artifact pages payload is not an array");
  const out = [];
  for (const page of pages) {
    if (!page || typeof page !== "object" || !Array.isArray(page.artifacts)) {
      throw new Error("artifact page is missing an artifacts array");
    }
    out.push(...page.artifacts);
  }
  return out;
}

function precheckValidated(artifact, v) {
  if (!artifact || typeof artifact !== "object") return { ok: false, reason: "artifact entry is not an object" };
  if (artifact.expired === true) return { ok: false, expired: true, reason: "artifact is expired" };
  if (artifact.expired !== false) return { ok: false, reason: "artifact is missing expired=false" };
  if (artifact.name !== v.artifactName) {
    return { ok: false, reason: `artifact name '${artifact.name}' != '${v.artifactName}'` };
  }
  const wr = artifact.workflow_run;
  if (!wr || typeof wr !== "object") return { ok: false, reason: "artifact is missing workflow_run metadata" };
  if (!Number.isSafeInteger(wr.id) || wr.id <= 0) return { ok: false, reason: `invalid workflow_run.id '${wr.id}'` };
  if (wr.repository_id !== v.repoId) {
    return { ok: false, reason: `artifact repository_id ${wr.repository_id} != ${v.repoId}` };
  }
  if (wr.head_repository_id !== v.repoId) {
    return { ok: false, reason: `artifact head_repository_id ${wr.head_repository_id} != ${v.repoId}` };
  }
  if (wr.head_branch !== v.sourceBranch) {
    return { ok: false, reason: `artifact head_branch '${wr.head_branch}' != '${v.sourceBranch}'` };
  }
  if (wr.head_sha !== v.releaseSha) {
    return { ok: false, reason: `artifact head_sha '${wr.head_sha}' != ${v.releaseSha}` };
  }
  return { ok: true, runId: wr.id };
}

function checkRunValidated(artifact, run, runId, v) {
  if (!run || typeof run !== "object") return { ok: false, reason: `run ${runId} could not be loaded` };
  if (run.id !== runId) return { ok: false, reason: `run id ${run.id} != artifact workflow_run.id ${runId}` };
  if (run.repository?.id !== v.repoId) {
    return { ok: false, reason: `run repository.id ${run.repository?.id} != ${v.repoId}` };
  }
  if (run.head_repository?.id !== v.repoId) {
    return { ok: false, reason: `run head_repository.id ${run.head_repository?.id} != ${v.repoId}` };
  }
  if (typeof run.repository?.full_name !== "string" || run.repository.full_name.toLowerCase() !== v.repoLower) {
    return { ok: false, reason: `run repository.full_name '${run.repository?.full_name}' != '${v.repo}'` };
  }
  if (typeof run.head_repository?.full_name !== "string" || run.head_repository.full_name.toLowerCase() !== v.repoLower) {
    return { ok: false, reason: `run head_repository.full_name '${run.head_repository?.full_name}' != '${v.repo}'` };
  }
  if (!ALLOWED_EVENTS.has(run.event)) {
    return { ok: false, reason: `run event '${run.event}' is not push or workflow_dispatch` };
  }
  if (run.path !== CI_WORKFLOW_PATH) {
    return { ok: false, reason: `run path '${run.path}' != '${CI_WORKFLOW_PATH}'` };
  }
  if (run.head_branch !== v.sourceBranch) {
    return { ok: false, reason: `run head_branch '${run.head_branch}' != '${v.sourceBranch}'` };
  }
  if (run.head_sha !== v.releaseSha) {
    return { ok: false, reason: `run head_sha '${run.head_sha}' != ${v.releaseSha}` };
  }
  return { ok: true, artifactId: artifact.id, runId: run.id };
}

export function candidateRunIds({ pages, releaseSha, sourceRef, repo, repoId }) {
  const v = validateArtifactContext({ releaseSha, sourceRef, repo, repoId });
  if (!v.ok) throw new Error(v.reason);
  const ids = new Set();
  for (const artifact of flattenArtifactPages(pages)) {
    const pre = precheckValidated(artifact, v);
    if (pre.ok) ids.add(pre.runId);
  }
  return [...ids];
}

export function selectDigestArtifact({ pages, runsById, releaseSha, sourceRef, repo, repoId }) {
  const v = validateArtifactContext({ releaseSha, sourceRef, repo, repoId });
  if (!v.ok) throw new Error(v.reason);
  if (!(runsById instanceof Map)) throw new Error("runsById must be a Map");
  const rejected = [];
  for (const artifact of flattenArtifactPages(pages)) {
    if (artifact && artifact.expired === true) continue;
    const artifactId = artifact?.id ?? null;
    const pre = precheckValidated(artifact, v);
    if (!pre.ok) {
      rejected.push({ artifactId, runId: artifact?.workflow_run?.id ?? null, reason: pre.reason });
      continue;
    }
    const check = checkRunValidated(artifact, runsById.get(pre.runId), pre.runId, v);
    if (check.ok) {
      return { ok: true, artifactId: check.artifactId, runId: check.runId, rejected };
    }
    rejected.push({ artifactId, runId: pre.runId, reason: check.reason });
  }
  return { ok: false, rejected };
}

function formatRejections(rejected) {
  const shown = rejected
    .slice(0, MAX_REPORTED_REJECTIONS)
    .map((r) => `artifact ${r.artifactId ?? "?"} (run ${r.runId ?? "?"}): ${r.reason}`);
  if (rejected.length > MAX_REPORTED_REJECTIONS) {
    shown.push(`+${rejected.length - MAX_REPORTED_REJECTIONS} more`);
  }
  return shown.join("; ");
}

function parseRepoId(raw) {
  if (typeof raw !== "string" || !POSITIVE_INT.test(raw)) {
    refuse(`repository id '${raw}' is not a positive integer`);
  }
  const id = Number(raw);
  if (!Number.isSafeInteger(id)) refuse(`repository id '${raw}' is out of range`);
  return id;
}

function readJson(source, label) {
  try {
    return JSON.parse(readFileSync(source, "utf8"));
  } catch (err) {
    refuse(`could not parse ${label} JSON: ${err.message}`);
  }
}

function refuse(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

function main([command, ...args]) {
  if (command === "branch") {
    const branch = maintenanceBranch(args[0]);
    if (!branch) refuse(`'${args[0]}' is not a vX.Y.Z tag`);
    console.log(branch);
  } else if (command === "source-ref") {
    const [tag, branchCompare, rules = ""] = args;
    const result = maintenanceSourceRef({ tag, branchCompare, branchRules: rules.split(",").filter(Boolean) });
    if (result.error) refuse(result.error);
    console.log(result.ref);
  } else if (command === "workflow-ref") {
    const [workflowRef] = args;
    const result = checkWorkflowRef(workflowRef);
    if (result) refuse(result.error);
  } else if (command === "cosign-key") {
    const [sourceRef] = args;
    const keyPath = cosignPublicKeyPath(sourceRef);
    if (!keyPath) refuse(`source ref '${sourceRef}' is neither refs/heads/main nor a release/vX.Y.x ref`);
    console.log(keyPath);
  } else if (command === "verify-cosign-claims") {
    const [digest, releaseSha, sourceRef] = args;
    const payloads = readJson(0, "cosign verify output");
    const result = verifyCosignPayloads({ payloads, digest, releaseSha, sourceRef });
    if (!result.ok) refuse(result.error);
  } else if (command === "proposal") {
    const [branch, proposed] = args;
    const takenTags = readFileSync(0, "utf8").split("\n").map((line) => line.trim()).filter(Boolean);
    const result = checkProposal({ branch, proposed, takenTags });
    if (result) refuse(result.error);
    console.log(`${branch} may release v${proposed}`);
  } else if (command === "candidate-runs") {
    const [releaseSha, sourceRef, repo, rawRepoId] = args;
    const repoId = parseRepoId(rawRepoId);
    const pages = readJson(0, "artifact pages");
    let ids;
    try {
      ids = candidateRunIds({ pages, releaseSha, sourceRef, repo, repoId });
    } catch (err) {
      refuse(err.message);
    }
    if (ids.length > 0) console.log(ids.join("\n"));
  } else if (command === "select-artifact") {
    const [releaseSha, sourceRef, repo, rawRepoId, runsFile] = args;
    const repoId = parseRepoId(rawRepoId);
    if (!runsFile) refuse("select-artifact requires a runs JSON file path");
    const pages = readJson(0, "artifact pages");
    const runs = readJson(runsFile, "candidate runs");
    if (!Array.isArray(runs)) refuse("candidate runs payload is not an array");
    const runsById = new Map(runs.filter((r) => r && Number.isSafeInteger(r.id)).map((r) => [r.id, r]));
    let result;
    try {
      result = selectDigestArtifact({ pages, runsById, releaseSha, sourceRef, repo, repoId });
    } catch (err) {
      refuse(err.message);
    }
    if (result.ok) {
      if (result.rejected.length > 0) {
        console.error(`Skipped ${result.rejected.length} untrusted artifact(s): ${formatRejections(result.rejected)}`);
      }
      console.log(String(result.runId));
      return;
    }
    if (result.rejected.length > 0) {
      console.error(formatRejections(result.rejected));
    }
    process.exit(2);
  } else {
    refuse(`unknown command '${command}'`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
