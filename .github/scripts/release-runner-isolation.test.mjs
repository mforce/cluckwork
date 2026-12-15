// Self-tests for workflow runner isolation across .github/workflows/ (#1598).
// Run with `node --test .github/scripts/release-runner-isolation.test.mjs`.

import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  extractJobTopLevelKeys, extractSteps, extractStepTopLevelKeys,
  extractTriggerPathBlocks, splitWorkflowJobs, stripYamlComment, unquoteYamlScalar,
} from "./workflow-yaml.mjs";

// Exact GitHub-hosted runner labels and moved ci.yml jobs audited across .github/workflows/.
const GITHUB_HOSTED_LABELS = new Set(["ubuntu-26.04", "ubuntu-26.04-arm"]);
const MOVED_CI_JOBS = ["build-and-test", "image", "tests", "web"];
const IMAGE_ARCHS = ["amd64", "arm64"];
const ALLOWED_CONTEXT_PATHS = new Set([
  "github.event_name",
  "github.repository",
  "github.actor",
  "github.head_ref",
  "github.event.pull_request.head.repo.full_name",
  "github.event.pull_request.user.login",
  "vars.CI_USE_SELF_HOSTED",
  "vars.CI_USE_SELF_HOSTED_DEPENDABOT",
  "vars.CI_USE_SELF_HOSTED_ARM64",
]);
const VAR_OFF = ["", "false", " true"];
const VAR_ON = ["true", "TRUE"];
const VAR_VALUES = [...VAR_OFF, ...VAR_ON];
const ALL_VAR_TRIPLES = VAR_VALUES.flatMap((v1) => VAR_VALUES.flatMap((v2) => VAR_VALUES.map((v3) => [v1, v2, v3])));

// Fail-closed evaluator for `${{ ... }}` runs-on expressions. Matches GitHub
// case-insensitive string equality and throws on mismatched-type equality,
// non-literal fromJSON, or any unrecognized token, function or context path.
function evalRunsOnExpr(rawValue, ctx) {
  const m = /^\$\{\{([\s\S]+)\}\}$/.exec(rawValue.trim());
  assert.ok(m && !m[1].includes("${{"), `unsupported runs-on expression: ${rawValue}`);
  const tokens = [];
  for (let i = 0, src = m[1]; i < src.length; ) {
    if (/\s/.test(src[i])) { i++; continue; }
    if (src[i] === "'") {
      let s = "";
      for (i++; i < src.length && !(src[i] === "'" && src[i + 1] !== "'"); i++) s += src[i] === "'" ? (i++, "'") : src[i];
      assert.equal(src[i++], "'", `unterminated string in ${rawValue}`);
      tokens.push({ t: "str", v: s });
    } else if (/^(?:&&|\|\||==|!=)/.test(src.slice(i))) {
      tokens.push({ t: "op", v: src.slice(i, i + 2) });
      i += 2;
    } else if ("!(),".includes(src[i])) {
      tokens.push({ t: src[i], v: src[i++] });
    } else {
      const id = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(src.slice(i))?.[0];
      assert.ok(id, `unsupported token at '${src.slice(i, i + 16)}' in ${rawValue}`);
      tokens.push({ t: "id", v: id });
      i += id.length;
    }
  }
  let pos = 0;
  const eq = (a, b) => {
    assert.ok(typeof a === "string" && typeof b === "string", `non-string equality (${typeof a} vs ${typeof b}) in ${rawValue}`);
    return a.toLowerCase() === b.toLowerCase();
  };
  const parseOr = () => { let l = parseAnd(); while (tokens[pos]?.v === "||") { pos++; const r = parseAnd(); l = Boolean(l) ? l : r; } return l; };
  const parseAnd = () => { let l = parseEq(); while (tokens[pos]?.v === "&&") { pos++; const r = parseEq(); l = Boolean(l) ? r : l; } return l; };
  const parseEq = () => { let l = parseUnary(); while (tokens[pos]?.v === "==" || tokens[pos]?.v === "!=") { const op = tokens[pos++].v; const r = parseUnary(); l = op === "==" ? eq(l, r) : !eq(l, r); } return l; };
  const parseUnary = () => (tokens[pos]?.t === "!" ? (pos++, !Boolean(parseUnary())) : parsePrimary());
  const parsePrimary = () => {
    const tok = tokens[pos++];
    assert.ok(tok, `unexpected end of expression: ${rawValue}`);
    if (tok.t === "str") return tok.v;
    if (tok.t === "(") { const v = parseOr(); assert.equal(tokens[pos++]?.t, ")", `missing ')' in ${rawValue}`); return v; }
    assert.equal(tok.t, "id", `unexpected token '${tok.v}' in ${rawValue}`);
    if (tokens[pos]?.t === "(") {
      pos++;
      if (tok.v === "fromJSON") {
        const arg = tokens[pos++];
        assert.equal(arg?.t, "str", `fromJSON requires a string literal in ${rawValue}`);
        assert.equal(tokens[pos++]?.t, ")", `missing ')' after fromJSON in ${rawValue}`);
        return JSON.parse(arg.v);
      }
      if (tok.v === "startsWith") {
        const a = parseOr();
        assert.equal(tokens[pos++]?.t, ",", `startsWith requires 2 args in ${rawValue}`);
        const b = parseOr();
        assert.equal(tokens[pos++]?.t, ")", `missing ')' after startsWith in ${rawValue}`);
        assert.ok(typeof a === "string" && typeof b === "string", `startsWith requires strings in ${rawValue}`);
        return a.toLowerCase().startsWith(b.toLowerCase());
      }
      assert.fail(`disallowed function '${tok.v}' in ${rawValue}`);
    }
    if (tok.v.startsWith("matrix.")) {
      const key = tok.v.slice("matrix.".length);
      assert.ok(/^[A-Za-z0-9_-]+$/.test(key), `invalid matrix key '${tok.v}'`);
      return ctx.matrix?.[key] ?? "";
    }
    assert.ok(ALLOWED_CONTEXT_PATHS.has(tok.v), `disallowed context path '${tok.v}' in ${rawValue}`);
    return ctx[tok.v] ?? "";
  };
  const result = parseOr();
  assert.equal(pos, tokens.length, `trailing tokens starting at '${tokens[pos]?.v}' in ${rawValue}`);
  return result;
}

// Fail closed if `jobs:` holds any non-comment line at indent 0-3 (or tab)
// that `splitWorkflowJobs` did not parse as a bare job key, or any line before
// the first job (e.g. a quoted first job key).
function assertNoSkippedJobEntries(allLines, label) {
  const jobsStart = allLines.findIndex((l) => /^jobs:\s*$/.test(l));
  assert.ok(jobsStart >= 0, `${label} missing top-level jobs: key`);
  let sawJob = false;
  for (let i = jobsStart + 1; i < allLines.length; i++) {
    const line = allLines[i];
    if (/^\S/.test(line)) break;
    if (line.trim() === "") continue;
    if (/^ {0,3}[^ ]/.test(line)) {
      assert.match(line, /^  ([A-Za-z0-9_-]+):\s*$/, `${label}: unparsed job entry under jobs: ${line}`);
      sawJob = true;
      continue;
    }
    assert.ok(sawJob, `${label}: unexpected line before first job: ${line}`);
  }
}

// Bounded block-style matrix.include reader for expression jobs: stays strictly
// inside `strategy:` -> `matrix:`, rejects non-block `strategy:` (such as flow
// style) and rejects any matrix key other than `include:`.
function extractMatrixRows(jobLines, label, hasStrategy = false) {
  const stratIdx = jobLines.findIndex((l) => /^    strategy:(?:[ \t]|$)/.test(stripYamlComment(l)));
  if (stratIdx < 0) {
    assert.ok(!hasStrategy, `${label}: unread strategy key`);
    return [{}];
  }
  assert.match(stripYamlComment(jobLines[stratIdx]), /^    strategy:\s*$/, `${label}: strategy must be a block mapping: ${jobLines[stratIdx]}`);
  const blockEnd = (start, maxIndent) => {
    for (let i = start + 1; i < jobLines.length; i++) {
      const s = stripYamlComment(jobLines[i]);
      if (s.trim() !== "" && /^ */.exec(s)[0].length <= maxIndent) return i;
    }
    return jobLines.length;
  };
  const stratEnd = blockEnd(stratIdx, 4);
  const matIdx = jobLines.findIndex((l, i) => i > stratIdx && i < stratEnd && /^      matrix:\s*$/.test(stripYamlComment(l)));
  assert.ok(matIdx > stratIdx, `${label}: strategy block missing matrix:`);
  const matEnd = Math.min(blockEnd(matIdx, 6), stratEnd);
  let sawInclude = false;
  const rows = [];
  let row = null;
  for (let i = matIdx + 1; i < matEnd; i++) {
    const raw = jobLines[i];
    if (raw.trim() === "") continue;
    assert.ok(!raw.includes("\t"), `${label}: tab in matrix: ${raw}`);
    const s = stripYamlComment(raw);
    if (s.trim() === "") continue;
    const lead = /^ */.exec(s)[0].length;
    if (lead === 8) {
      assert.match(s, /^        include:\s*$/, `${label}: disallowed matrix key outside include: ${raw}`);
      assert.ok(!sawInclude, `${label}: duplicate matrix.include`);
      sawInclude = true;
      continue;
    }
    assert.ok(sawInclude, `${label}: unexpected matrix line before include: ${raw}`);
    const first = /^          - ([A-Za-z0-9_-]+):[ \t]+(.+)$/.exec(s);
    if (first) { row = { [first[1]]: unquoteYamlScalar(first[2]) }; rows.push(row); continue; }
    const kv = /^            ([A-Za-z0-9_-]+):[ \t]+(.+)$/.exec(s);
    assert.ok(kv && row, `${label}: unreadable matrix.include line: ${raw}`);
    row[kv[1]] = unquoteYamlScalar(kv[2]);
  }
  assert.ok(sawInclude && rows.length >= 1, `${label}: matrix.include is missing or empty`);
  return rows;
}

function loadAllWorkflows() {
  const dir = fileURLToPath(new URL("../workflows", import.meta.url));
  const files = readdirSync(dir).filter((f) => /\.ya?ml$/i.test(f)).sort();
  assert.ok(files.length >= 10, `expected at least 10 workflow files, found ${files.length}`);
  const jobs = [];
  for (const file of files) {
    const raw = readFileSync(`${dir}/${file}`, "utf8");
    const { rawJobs, allLines } = splitWorkflowJobs(raw, { minJobs: 1, label: file });
    assertNoSkippedJobEntries(allLines, file);
    for (const [id, lines] of rawJobs) {
      const keys = extractJobTopLevelKeys(lines);
      const runsOn = keys.get("runs-on") ?? "";
      const isPlainHosted = GITHUB_HOSTED_LABELS.has(runsOn);
      const matrix = isPlainHosted ? [{}] : extractMatrixRows(lines, `${file}:${id}`, keys.has("strategy"));
      jobs.push({ file, id, runsOn, isPlainHosted, matrix });
    }
  }
  assert.ok(jobs.length >= 20, `expected at least 20 jobs across all workflows, found ${jobs.length}`);
  return jobs;
}

const prCtx = (overrides = {}) => ({
  "github.event_name": "pull_request",
  "github.repository": "mforce/cluckwork",
  "github.actor": "mforce",
  "github.head_ref": "feat/example",
  "github.event.pull_request.head.repo.full_name": "mforce/cluckwork",
  "github.event.pull_request.user.login": "mforce",
  "vars.CI_USE_SELF_HOSTED": "true",
  "vars.CI_USE_SELF_HOSTED_DEPENDABOT": "",
  "vars.CI_USE_SELF_HOSTED_ARM64": "true",
  ...overrides,
});

const nonPrCtx = (eventName) => prCtx({
  "github.event_name": eventName, "github.head_ref": "",
  "github.event.pull_request.head.repo.full_name": "", "github.event.pull_request.user.login": "",
});

const isArm64Image = (job, matrix) => job.id === "image" && matrix.arch === "arm64";

const expectedHosted = (job, matrix) =>
  isArm64Image(job, matrix) ? "ubuntu-26.04-arm" : "ubuntu-26.04";

const expectedSelfHosted = (job, matrix) =>
  job.id === "image"
    ? (matrix.arch === "arm64"
      ? ["self-hosted", "Linux", "ARM64", "cluckwork-arm64"]
      : ["self-hosted", "Linux", "X64", "cluckwork-image"])
    : ["self-hosted", "Linux", "X64", "cluckwork-x64"];

function assertAllExprJobsMatch(exprJobs, cases, varTriples, expectFn) {
  for (const job of exprJobs) {
    for (const matrix of job.matrix) {
      for (const [desc, ctx] of cases) {
        for (const [v1, v2, v3] of varTriples) {
          const got = evalRunsOnExpr(job.runsOn, { ...ctx, matrix, "vars.CI_USE_SELF_HOSTED": v1, "vars.CI_USE_SELF_HOSTED_DEPENDABOT": v2, "vars.CI_USE_SELF_HOSTED_ARM64": v3 });
          assert.deepEqual(got, expectFn(job, matrix, v1, v2, v3), `${job.file}:${job.id}[${matrix.arch ?? "x64"}] (${desc}) v1=${JSON.stringify(v1)} v2=${JSON.stringify(v2)} v3=${JSON.stringify(v3)}`);
        }
      }
    }
  }
}

function assertPositiveTriggerPaths(entries) {
  assert.ok(entries.includes(".github/workflows/**"), "paths block missing .github/workflows/**");
  assert.ok(entries.includes(".github/scripts/**"), "paths block missing .github/scripts/**");
  const exclusions = entries.filter((p) => p.trimStart().startsWith("!"));
  assert.deepEqual(exclusions, [], `paths block must not contain exclusions, got ${JSON.stringify(exclusions)}`);
}

let cachedWorkflows;
const getWorkflows = () => (cachedWorkflows ??= (() => {
  const allJobs = loadAllWorkflows();
  return { allJobs, exprJobs: allJobs.filter((j) => !j.isPlainHosted) };
})());

test("every workflow job uses a plain GitHub-hosted label or an audited ci.yml expression, and stays GitHub-hosted off pull_request", () => {
  const { allJobs, exprJobs } = getWorkflows();
  const publish = allJobs.find((j) => j.file === "ci.yml" && j.id === "publish");
  const promote = allJobs.find((j) => j.file === "release-please.yml" && j.id === "promote");
  assert.ok(publish?.isPlainHosted, "ci.yml:publish must use a plain GitHub-hosted label");
  assert.ok(promote?.isPlainHosted, "release-please.yml:promote must use a plain GitHub-hosted label");

  for (const job of exprJobs) {
    assert.equal(job.file, "ci.yml", `${job.file}:${job.id} outside ci.yml must use a plain GitHub-hosted label, got ${job.runsOn}`);
    assert.match(job.runsOn, /^\$\{\{[\s\S]+\}\}$/, `${job.file}:${job.id} runs-on must be a plain GitHub-hosted label or \${{ ... }} expression, got ${job.runsOn}`);
  }
  assert.deepEqual(exprJobs.map((j) => j.id).sort(), MOVED_CI_JOBS, `ci.yml expression jobs must be exactly ${MOVED_CI_JOBS.join(", ")}`);
  assert.deepEqual(exprJobs.find((j) => j.id === "image").matrix.map((m) => m.arch).sort(), IMAGE_ARCHS, `ci.yml:image matrix architectures must be exactly ${IMAGE_ARCHS.join(", ")}`);

  const nonPrCases = [
    ...["push", "workflow_dispatch", "schedule", "release", "merge_group", ""].map((e) => [`event=${e}`, nonPrCtx(e)]),
    ...["pull_request_target", "pull_request_review"].map((e) => [`event=${e} (with PR payload)`, prCtx({ "github.event_name": e })]),
  ];
  assertAllExprJobsMatch(exprJobs, nonPrCases, ALL_VAR_TRIPLES, expectedHosted);
});

test("fork pull requests evaluate to a GitHub-hosted label for every expression job and variable combination", () => {
  const { exprJobs } = getWorkflows();
  assertAllExprJobsMatch(exprJobs, [
    ["external fork", prCtx({ "github.event.pull_request.head.repo.full_name": "other/cluckwork" })],
    ["deleted fork", prCtx({ "github.event.pull_request.head.repo.full_name": "" })],
  ], ALL_VAR_TRIPLES, expectedHosted);
});

test("Dependabot pull requests use GitHub-hosted runners unless both the leg switch and Dependabot switch match true, catching each clause independently", () => {
  const { exprJobs } = getWorkflows();
  const depCases = [
    ["actor is dependabot[bot]", prCtx({ "github.actor": "dependabot[bot]" })],
    ["PR author is dependabot[bot] (lockfix re-run)", prCtx({ "github.actor": "cluckwork-lockfix[bot]", "github.event.pull_request.user.login": "dependabot[bot]" })],
    ["head_ref starts with dependabot/", prCtx({ "github.head_ref": "dependabot/nuget/foo" })],
    ["head_ref starts with Dependabot/ (case-insensitive)", prCtx({ "github.head_ref": "Dependabot/npm/bar" })],
    ["same-repo Dependabot PR", prCtx({
      "github.actor": "dependabot[bot]", "github.event.pull_request.user.login": "dependabot[bot]", "github.head_ref": "dependabot/npm/web-minor",
    })],
  ];
  assertAllExprJobsMatch(exprJobs, depCases, ALL_VAR_TRIPLES, (job, matrix, v1, v2, v3) => {
    const archOn = VAR_ON.includes(isArm64Image(job, matrix) ? v3 : v1);
    return archOn && VAR_ON.includes(v2) ? expectedSelfHosted(job, matrix) : expectedHosted(job, matrix);
  });
});

test("CI_USE_SELF_HOSTED and CI_USE_SELF_HOSTED_ARM64 fall back when off, route independently on same-repo PRs, and accept true or TRUE", () => {
  const { exprJobs } = getWorkflows();
  assertAllExprJobsMatch(exprJobs, [["same-repo PR", prCtx()]], ALL_VAR_TRIPLES, (job, matrix, v1, _v2, v3) =>
    VAR_ON.includes(isArm64Image(job, matrix) ? v3 : v1) ? expectedSelfHosted(job, matrix) : expectedHosted(job, matrix),
  );
});

test("evaluator, workflow walk, strategy parser and path check fail closed on disallowed forms", () => {
  for (const bad of [
    "${{ github.ref != 'refs/heads/main' && 'cluckwork-image' || 'ubuntu-26.04' }}",
    "${{ fromJSON(vars.CI_USE_SELF_HOSTED) }}",
    "${{ fromJSON(vars.CI_USE_SELF_HOSTED_ARM64) }}",
    "${{ fromJSON('[]') == '' && 'a' || 'b' }}",
    "${{ inputs.runner || 'ubuntu-26.04' }}",
    "${{ vars.CI_USE_SELF_HOSTED_UNKNOWN == 'true' && 'a' || 'b' }}",
    "${{ contains(github.head_ref, 'x') && 'a' || 'b' }}",
  ]) {
    assert.throws(() => evalRunsOnExpr(bad, prCtx()), `expected rejection: ${bad}`);
  }
  assert.throws(() => assertNoSkippedJobEntries(["jobs:", '  "first":', "    runs-on: self-hosted", "  second:", "    runs-on: ubuntu-26.04"], "test"), /unparsed job entry/);
  assert.throws(() => extractMatrixRows(["    strategy: { matrix: { runner: [cluckwork-x64] } }"], "test", true), /strategy must be a block mapping/);
  assert.throws(() => extractMatrixRows(["    strategy:", "      matrix:", "        runner: [cluckwork-image]", "        include:", "          - arch: amd64"], "test", true), /disallowed matrix key outside include/);
  assert.throws(() => extractMatrixRows(["    strategy:", "      matrix:", "        arch: [amd64]", "    steps:", "      - run: echo include:"], "test", true), /disallowed matrix key outside include/);
  assert.throws(() => assertPositiveTriggerPaths([".github/workflows/**", ".github/scripts/**", "!.github/workflows/e2e-smoke.yml"]), /must not contain exclusions/);
});

test("ci-scripts-tests.yml triggers on all workflows and runs release-runner-isolation.test.mjs", () => {
  const raw = readFileSync(new URL("../workflows/ci-scripts-tests.yml", import.meta.url), "utf8");
  for (const entries of extractTriggerPathBlocks(raw, { expectedBlocks: 2, label: "ci-scripts-tests.yml" })) {
    assertPositiveTriggerPaths(entries);
  }
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 1, label: "ci-scripts-tests.yml" });
  const steps = extractSteps(rawJobs.get("scripts-tests"), { preserveBlank: true })
    .map(extractStepTopLevelKeys)
    .filter((m) => m.get("name") === "Run the release runner isolation self-tests");
  assert.equal(steps.length, 1, "expected exactly one Run the release runner isolation self-tests step");
  assert.deepEqual([...steps[0].keys()].sort(), ["name", "run"]);
  assert.equal(steps[0].get("run"), "node --test .github/scripts/release-runner-isolation.test.mjs");
});
