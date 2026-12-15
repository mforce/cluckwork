// Self-tests for ci.yml's release-image, fork and Dependabot runner isolation (#1598).
// Run with `node --test .github/scripts/release-runner-isolation.test.mjs`.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  extractJobTopLevelKeys,
  extractStepMapping,
  extractSteps,
  extractStepTopLevelKeys,
  extractTriggerPathBlocks,
  splitWorkflowJobs,
  stripYamlComment,
} from "./workflow-yaml.mjs";

const GITHUB_HOSTED_LABEL = /^ubuntu-\d+\.\d+(?:-arm)?$/;
const ALLOWED_CONTEXT_PATHS = new Set([
  "github.event_name",
  "github.repository",
  "github.actor",
  "github.head_ref",
  "github.event.pull_request.head.repo.full_name",
  "github.event.pull_request.user.login",
  "vars.CI_USE_SELF_HOSTED",
  "vars.CI_USE_SELF_HOSTED_DEPENDABOT",
]);

// Fail-closed evaluator for GitHub Actions `runs-on` values (plain scalar, YAML
// flow sequence, or single `${{ ... }}` expression). Any syntax, function or
// context path outside the allow-list throws.
function evalRunsOn(rawValue, ctx) {
  const value = rawValue.trim();
  assert.ok(value.length > 0, "runs-on value is empty");
  if (/^[A-Za-z0-9._-]+$/.test(value)) return value;
  if (value.startsWith("[") && value.endsWith("]")) {
    const items = value.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean);
    assert.ok(items.length > 0 && items.every((s) => /^[A-Za-z0-9._-]+$/.test(s)), `unreadable runs-on array: ${rawValue}`);
    return items;
  }
  const m = /^\$\{\{([\s\S]+)\}\}$/.exec(value);
  assert.ok(m && !m[1].includes("${{"), `unsupported runs-on form: ${rawValue}`);
  const tokens = [];
  for (let i = 0, src = m[1]; i < src.length; ) {
    if (/\s/.test(src[i])) { i++; continue; }
    if (src[i] === "'") {
      let s = "";
      for (i++; i < src.length && !(src[i] === "'" && src[i + 1] !== "'"); i++) s += src[i] === "'" ? (i++, "'") : src[i];
      assert.equal(src[i++], "'", `unterminated string in expression: ${rawValue}`);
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
  const truthy = (v) => (Array.isArray(v) ? true : Boolean(v));
  const eq = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
  const parseOr = () => { let l = parseAnd(); while (tokens[pos]?.v === "||") { pos++; const r = parseAnd(); l = truthy(l) ? l : r; } return l; };
  const parseAnd = () => { let l = parseEq(); while (tokens[pos]?.v === "&&") { pos++; const r = parseEq(); l = truthy(l) ? r : l; } return l; };
  const parseEq = () => { let l = parseUnary(); while (tokens[pos]?.v === "==" || tokens[pos]?.v === "!=") { const op = tokens[pos++].v; const r = parseUnary(); l = op === "==" ? eq(l, r) : !eq(l, r); } return l; };
  const parseUnary = () => (tokens[pos]?.t === "!" ? (pos++, !truthy(parseUnary())) : parsePrimary());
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
        return String(a ?? "").toLowerCase().startsWith(String(b ?? "").toLowerCase());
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

function extractMatrixRows(jobLines) {
  const stratIdx = jobLines.findIndex((l) => /^    strategy:\s*$/.test(stripYamlComment(l)));
  if (stratIdx < 0) return [{}];
  const incIdx = jobLines.findIndex((l, i) => i > stratIdx && /^        include:\s*$/.test(stripYamlComment(l)));
  assert.ok(incIdx > stratIdx, "strategy block missing matrix.include");
  const rows = [];
  let row = null;
  for (let i = incIdx + 1; i < jobLines.length; i++) {
    const raw = jobLines[i];
    if (raw.trim() === "") continue;
    assert.ok(!raw.includes("\t"), `tab in matrix.include: ${raw}`);
    const line = stripYamlComment(raw);
    if (line.trim() === "") continue;
    if (/^ */.exec(line)[0].length <= 8) break;
    const first = /^          - ([A-Za-z0-9_-]+):[ \t]+(.+)$/.exec(line);
    if (first) { row = { [first[1]]: first[2].trim().replace(/^['"]|['"]$/g, "") }; rows.push(row); continue; }
    const kv = /^            ([A-Za-z0-9_-]+):[ \t]+(.+)$/.exec(line);
    assert.ok(kv && row, `unreadable matrix.include line: ${raw}`);
    row[kv[1]] = kv[2].trim().replace(/^['"]|['"]$/g, "");
  }
  assert.ok(rows.length >= 1, "matrix.include is empty");
  return rows;
}

function findArtifactProducers(jobs) {
  const publish = jobs.get("publish");
  assert.ok(publish, "publish job missing from ci.yml");
  const rawNeeds = (publish.keys.get("needs") ?? "").trim();
  const needs = rawNeeds.startsWith("[") && rawNeeds.endsWith("]")
    ? rawNeeds.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean)
    : rawNeeds ? [rawNeeds] : [];
  assert.ok(needs.length >= 4 && needs.includes("image"), "publish.needs must list at least 4 jobs including image");

  const downloadMatchers = [];
  for (const step of publish.steps) {
    if ((extractStepTopLevelKeys(step).get("uses") ?? "").toLowerCase().startsWith("actions/download-artifact@")) {
      const w = extractStepMapping(step, "with");
      const pat = w.get("pattern") ?? w.get("name");
      assert.ok(pat, "publish download-artifact step missing pattern/name");
      downloadMatchers.push(new RegExp(`^${pat.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`));
    }
  }
  assert.ok(downloadMatchers.length >= 1, "publish must have at least 1 download-artifact step");

  const producers = new Set();
  for (const [id, job] of jobs) {
    if (id === "publish") continue;
    for (const step of job.steps) {
      if ((extractStepTopLevelKeys(step).get("uses") ?? "").toLowerCase().startsWith("actions/upload-artifact@")) {
        const name = (extractStepMapping(step, "with").get("name") ?? "").replace(/\$\{\{[^}]+\}\}/g, "placeholder");
        if (downloadMatchers.some((re) => re.test(name))) producers.add(id);
      }
    }
  }
  assert.ok(producers.size >= 1 && producers.has("image"), "image must upload an artifact downloaded by publish");
  return { publish, producers };
}

function assertGitHubHosted(label, desc) {
  assert.equal(typeof label, "string", `${desc}: expected GitHub-hosted string label, got ${JSON.stringify(label)}`);
  assert.match(label, GITHUB_HOSTED_LABEL, `${desc}: label '${label}' is not an allow-listed GitHub-hosted runner`);
}

function trustedPrCtx(overrides = {}) {
  return {
    "github.event_name": "pull_request",
    "github.repository": "mforce/cluckwork",
    "github.actor": "mforce",
    "github.head_ref": "feat/example",
    "github.event.pull_request.head.repo.full_name": "mforce/cluckwork",
    "github.event.pull_request.user.login": "mforce",
    "vars.CI_USE_SELF_HOSTED": "true",
    "vars.CI_USE_SELF_HOSTED_DEPENDABOT": "",
    ...overrides,
  };
}

function findMovedJobs(jobs) {
  const moved = [...jobs.values()].filter((job) =>
    job.matrix.some((matrix) => {
      const res = evalRunsOn(job.keys.get("runs-on"), trustedPrCtx({ matrix }));
      return Array.isArray(res) && res.includes("self-hosted");
    }),
  );
  assert.ok(moved.length >= 4, `expected at least 4 self-hosted-capable jobs in ci.yml, found ${moved.length}`);
  return moved;
}

const { rawJobs: ciRawJobs } = splitWorkflowJobs(readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8"), { minJobs: 6, label: "ci.yml" });
const ciJobs = new Map([...ciRawJobs].map(([id, lines]) => [
  id,
  { id, lines, keys: extractJobTopLevelKeys(lines), steps: extractSteps(lines, { preserveBlank: true }), matrix: extractMatrixRows(lines) },
]));
const ALL_VAR_PAIRS = ["", "false", "true"].flatMap((v1) => ["", "false", "true"].map((v2) => [v1, v2]));

function assertAllGitHubHosted(jobs, patches, varPairs) {
  for (const job of jobs) {
    for (const matrix of job.matrix) {
      for (const [desc, patch] of patches) {
        for (const [v1, v2] of varPairs) {
          assertGitHubHosted(
            evalRunsOn(job.keys.get("runs-on"), trustedPrCtx({ matrix, ...patch, "vars.CI_USE_SELF_HOSTED": v1, "vars.CI_USE_SELF_HOSTED_DEPENDABOT": v2 })),
            `${job.id} (${desc}) v1=${v1} v2=${v2}`,
          );
        }
      }
    }
  }
}

test("publish and every job producing an artifact publish downloads run only on GitHub-hosted runners off pull_request", () => {
  const { publish, producers } = findArtifactProducers(ciJobs);
  const targets = [publish, ...[...producers].map((id) => ciJobs.get(id))];
  assert.ok(ciJobs.get("image").matrix.length >= 2, "image job must have at least 2 matrix legs");
  const nonPr = ["push", "workflow_dispatch", "schedule", "release", "repository_dispatch", ""].map((e) => [`event=${e}`, { "github.event_name": e }]);
  assertAllGitHubHosted(targets, nonPr, ALL_VAR_PAIRS);
});

test("fork pull requests always run on GitHub-hosted runners for every moved job and variable combination", () => {
  assertAllGitHubHosted(findMovedJobs(ciJobs), [
    ["external fork", { "github.event.pull_request.head.repo.full_name": "other/cluckwork" }],
    ["deleted fork", { "github.event.pull_request.head.repo.full_name": "" }],
    ["empty repository", { "github.repository": "", "github.event.pull_request.head.repo.full_name": "" }],
  ], ALL_VAR_PAIRS);
});

test("Dependabot pull requests use GitHub-hosted runners unless both variables are true, catching each clause independently", () => {
  const moved = findMovedJobs(ciJobs);
  assertAllGitHubHosted(moved, [
    ["actor is dependabot[bot]", { "github.actor": "dependabot[bot]" }],
    ["PR author is dependabot[bot] (lockfix re-run)", { "github.actor": "cluckwork-lockfix[bot]", "github.event.pull_request.user.login": "dependabot[bot]" }],
    ["head_ref starts with dependabot/", { "github.head_ref": "dependabot/nuget/foo" }],
    ["empty actor", { "github.actor": "" }],
    ["empty PR author", { "github.event.pull_request.user.login": "" }],
    ["empty head_ref", { "github.head_ref": "" }],
  ], [["true", ""], ["true", "false"], ["", "true"], ["false", "true"]]);

  for (const job of moved) {
    for (const matrix of job.matrix) {
      const bothTrue = evalRunsOn(job.keys.get("runs-on"), trustedPrCtx({
        matrix, "github.actor": "dependabot[bot]", "github.event.pull_request.user.login": "dependabot[bot]",
        "github.head_ref": "dependabot/npm/web-minor", "vars.CI_USE_SELF_HOSTED": "true", "vars.CI_USE_SELF_HOSTED_DEPENDABOT": "true",
      }));
      const expected = job.id === "image"
        ? (matrix.arch === "arm64" ? "ubuntu-26.04-arm" : ["self-hosted", "Linux", "X64", "cluckwork-image"])
        : ["self-hosted", "Linux", "X64", "cluckwork-x64"];
      assert.deepEqual(bothTrue, expected, `${job.id} with both vars true on same-repo Dependabot PR`);
    }
  }
});

test("CI_USE_SELF_HOSTED switch falls back cleanly to GitHub-hosted and selects expected labels when enabled", () => {
  const events = ["pull_request", "push", "workflow_dispatch", ""].map((e) => [`event=${e}`, { "github.event_name": e }]);
  assertAllGitHubHosted([...ciJobs.values()], events, [["", "true"], ["false", "true"]]);
  for (const id of ["tests", "build-and-test", "web"]) {
    const job = ciJobs.get(id);
    for (const eventName of ["pull_request", "push", "workflow_dispatch"]) {
      assert.deepEqual(evalRunsOn(job.keys.get("runs-on"), trustedPrCtx({ "github.event_name": eventName })), ["self-hosted", "Linux", "X64", "cluckwork-x64"]);
    }
    assertGitHubHosted(evalRunsOn(job.keys.get("runs-on"), trustedPrCtx({ "github.event_name": "" })), `${id} empty event`);
  }
  const image = ciJobs.get("image");
  assert.deepEqual(evalRunsOn(image.keys.get("runs-on"), trustedPrCtx({ matrix: { arch: "amd64", runner: "ubuntu-26.04" } })), ["self-hosted", "Linux", "X64", "cluckwork-image"]);
  assert.equal(evalRunsOn(image.keys.get("runs-on"), trustedPrCtx({ matrix: { arch: "arm64", runner: "ubuntu-26.04-arm" } })), "ubuntu-26.04-arm");
});

test("evaluator fails closed on disallowed contexts, functions or malformed syntax", () => {
  for (const bad of [
    "${{ github.ref != 'refs/heads/main' && 'cluckwork-image' || 'ubuntu-26.04' }}",
    "${{ fromJSON(vars.CI_USE_SELF_HOSTED) }}",
    "${{ inputs.runner || 'ubuntu-26.04' }}",
    "${{ contains(github.head_ref, 'x') && 'a' || 'b' }}",
    "${{ vars.CI_USE_SELF_HOSTED == 'true' ? 'a' : 'b' }}",
    "[self-hosted, invalid label]",
  ]) {
    assert.throws(() => evalRunsOn(bad, trustedPrCtx()), `expected evaluator to reject: ${bad}`);
  }
});

test("ci-scripts-tests.yml triggers on ci.yml and runs release-runner-isolation.test.mjs", () => {
  const raw = readFileSync(new URL("../workflows/ci-scripts-tests.yml", import.meta.url), "utf8");
  for (const entries of extractTriggerPathBlocks(raw, { expectedBlocks: 2, label: "ci-scripts-tests.yml" })) {
    assert.ok(entries.includes(".github/workflows/ci.yml"), "paths block missing ci.yml");
    assert.ok(entries.includes(".github/scripts/**"), "paths block missing .github/scripts/**");
  }
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 1, label: "ci-scripts-tests.yml" });
  const steps = extractSteps(rawJobs.get("scripts-tests"), { preserveBlank: true })
    .map(extractStepTopLevelKeys)
    .filter((m) => m.get("name") === "Run the release runner isolation self-tests");
  assert.equal(steps.length, 1, "expected exactly one Run the release runner isolation self-tests step");
  assert.deepEqual([...steps[0].keys()].sort(), ["name", "run"]);
  assert.equal(steps[0].get("run"), "node --test .github/scripts/release-runner-isolation.test.mjs");
});
