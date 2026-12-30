// Self-tests for the changed-path classifier (#782). Run with
// `node --test .github/scripts/changed-paths.test.mjs`.
//
// The cases that matter are the ones where the answer MUST be `false`: a mixed
// pull request, an empty diff, a path that only looks like a doc path, and a
// path git could not hand over verbatim. Each asserts the fail-closed verdict
// rather than an absence, because `false` is what keeps the image build running.
//
// The `image_skip` cases are the same shape and a different, WIDER set: it is
// the paths the container image cannot read, so `specs/`, `tests/` and `tools/`
// are non-image while `specs/` stays code for `docs_only`.

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, openSync, readFileSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { isDocumentation, isDocsOnly, isImageSkippable, isNonImage, parsePaths } from "./changed-paths.mjs";
import {
  extractJobTopLevelKeys,
  extractStepMapping,
  extractStepRunScript,
  extractSteps,
  extractStepTopLevelKeys,
  splitWorkflowJobs,
  stripShellComments,
  stripYamlComment,
  unquoteYamlScalar,
} from "./workflow-yaml.mjs";

const CLI = fileURLToPath(new URL("./changed-paths.mjs", import.meta.url));

function runCli(stdin, eventName = "pull_request") {
  const result = spawnSync(process.execPath, [CLI], {
    input: stdin,
    encoding: "utf8",
    env: { ...process.env, GITHUB_EVENT_NAME: eventName },
  });
  assert.equal(result.status, 0, `the CLI must always exit 0 so the caller can append its output: ${result.stderr}`);
  return result.stdout.trim();
}

// The CLI writes $GITHUB_OUTPUT lines. Parsed rather than compared as one
// string so a reordering or an added line is a readable failure, not a diff of
// two concatenated lines.
function outputs(stdin, eventName = "pull_request") {
  return Object.fromEntries(runCli(stdin, eventName).split("\n").map((line) => line.split("=")));
}

test("a documentation-only change is documentation only", () => {
  assert.equal(
    isDocsOnly([
      "docs/decisions/782-ci-job-gating.md",
      "AGENTS.md",
      "LICENSE",
      ".github/ISSUE_TEMPLATE/bug.yml",
      ".github/pull_request_template.md",
    ]),
    true,
  );
});

test("each documentation form is documentation on its own", () => {
  assert.equal(isDocumentation("docs/architecture.md"), true);
  assert.equal(isDocumentation("README.md"), true);
  assert.equal(isDocumentation("LICENSE"), true);
  assert.equal(isDocumentation(".github/ISSUE_TEMPLATE/config.yml"), true);
  assert.equal(isDocumentation(".github/pull_request_template.md"), true);
});

// The easy bug: asking "are any docs changed" instead of "are no code files
// changed". Every path below contains documentation, and every one must be false.
test("a mixed change is not documentation only", () => {
  assert.equal(isDocsOnly(["docs/architecture.md", "src/Cluckwork.Domain/Flock.cs"]), false);
  assert.equal(isDocsOnly(["README.md", "web/src/App.tsx"]), false);
  assert.equal(isDocsOnly(["docs/releasing.md", ".github/workflows/ci.yml"]), false);
  assert.equal(isDocsOnly(["docs/schema/tables.md", "Directory.Packages.props"]), false);
  assert.equal(isDocsOnly(["docs/schema/tables.md", "global.json"]), false);
  assert.equal(isDocsOnly(["docs/a.md", "docs/b.md", "docs/c.md", "src/Cluckwork.Api/Program.cs"]), false);
});

test("an empty change is not documentation only", () => {
  assert.equal(isDocsOnly([]), false);
  assert.equal(isDocsOnly([""]), false);
  assert.equal(isDocsOnly(["docs/a.md", ""]), false);
});

test("a path that is not a list of strings is not documentation only", () => {
  assert.equal(isDocsOnly(undefined), false);
  assert.equal(isDocsOnly(null), false);
  assert.equal(isDocsOnly("docs/a.md"), false);
  assert.equal(isDocsOnly([null]), false);
  assert.equal(isDocsOnly([{ path: "docs/a.md" }]), false);
});

// A prefix rule that forgot its trailing slash would call all four of these
// documentation.
test("a path that merely starts with a documentation prefix is code", () => {
  assert.equal(isDocumentation("docsomething/x.cs"), false);
  assert.equal(isDocumentation("docs.cs"), false);
  assert.equal(isDocumentation(".github/ISSUE_TEMPLATEish/x.yml"), false);
});

// web/src/routes/helpGlossary.test.ts reads ../specs/product/GLOSSARY.md and runs
// in the `web` job, which this classifier is what skips. A specs-only PR must
// therefore run everything.
test("the specs tree is code, because the web job reads it", () => {
  assert.equal(isDocumentation("specs/product/GLOSSARY.md"), false);
  assert.equal(isDocumentation("specs/product/specs.md"), false);
  assert.equal(isDocumentation("specs/wireframes/daily-entry.png"), false);
  assert.equal(isDocsOnly(["specs/product/GLOSSARY.md"]), false);
  assert.equal(isDocsOnly(["AGENTS.md", "specs/product/GLOSSARY.md"]), false);
});

test("only a root markdown file is documentation", () => {
  assert.equal(isDocumentation("web/README.md"), false);
  assert.equal(isDocumentation("src/Cluckwork.Api/NOTES.md"), false);
  assert.equal(isDocumentation("tools/simulation/README.md"), false);
});

test("generated graph output is code, deliberately", () => {
  assert.equal(isDocumentation("graphify-out/GRAPH_REPORT.md"), false);
  assert.equal(isDocsOnly(["docs/a.md", "graphify-out/graph.json"]), false);
});

test("a path git could not hand over verbatim is code", () => {
  assert.equal(isDocumentation('"docs/r\\303\\251sum\\303\\251.md"'), false);
  assert.equal(isDocumentation("/docs/a.md"), false);
  assert.equal(isDocumentation("docs\\a.md"), false);
  assert.equal(isDocumentation("docs/../src/Flock.cs"), false);
  assert.equal(isDocumentation(" docs/a.md"), false);
  assert.equal(isDocumentation("docs/a.md "), false);
});

// The non-image set is a second closed table, wider than the documentation one.
// Every entry below is a path the Dockerfile cannot read, so a pull request
// touching only these may skip the image build and its boot smoke test.
const NON_IMAGE_PATHS = [
  "docs/decisions/782-ci-job-gating.md",
  "specs/product/GLOSSARY.md",
  "product-model/README.md",
  "graphify-out/graph.json",
  "tests/Cluckwork.Domain.Tests/FlockTests.cs",
  "tools/simulation/reset.sh",
  ".githooks/pre-commit",
  ".claude/settings.json",
  ".codex/AGENTS.md",
  ".pi/extensions/git-guard.ts",
  ".hermes/plugins/git-guard/plugin.py",
  ".agents/roles/reviewer.md",
  ".github/ISSUE_TEMPLATE/bug.yml",
  ".github/pull_request_template.md",
  "AGENTS.md",
  "LICENSE",
];

test("each non-image path form is non-image on its own", () => {
  for (const path of NON_IMAGE_PATHS) {
    assert.equal(isNonImage(path), true, `${path} should be non-image`);
  }
});

test("a pull request touching only non-image paths may skip the image", () => {
  assert.equal(isImageSkippable(NON_IMAGE_PATHS, "pull_request"), true);
});

// Every path the image build reads, plus one nobody has classified. A single
// one of these in the diff must run the image.
test("a pull request touching anything the image reads may not skip the image", () => {
  const imagePaths = [
    "src/Cluckwork.Api/Program.cs",
    "src/Cluckwork.Api/Dockerfile",
    "Dockerfile",
    "web/src/App.tsx",
    "Directory.Build.props",
    "Directory.Packages.props",
    "global.json",
    "Cluckwork.slnx",
    ".editorconfig",
    ".dockerignore",
    ".github/workflows/ci.yml",
    "deploy/compose.yaml",
    "a-new-top-level-directory/file.txt",
  ];
  for (const path of imagePaths) {
    assert.equal(isNonImage(path), false, `${path} should be image-relevant`);
    assert.equal(isImageSkippable([path], "pull_request"), false, `${path} alone must run the image`);
  }
  assert.equal(isImageSkippable(["docs/a.md", "src/Cluckwork.Api/Program.cs"], "pull_request"), false);
  assert.equal(isImageSkippable(["tests/a.cs", "web/package.json"], "pull_request"), false);
});

// A prefix rule that forgot its trailing slash would call all of these
// non-image.
test("a path that merely starts with a non-image prefix is image-relevant", () => {
  assert.equal(isNonImage("docsomething/x.cs"), false);
  assert.equal(isNonImage("testsomething/x.cs"), false);
  assert.equal(isNonImage("tools.cs"), false);
  assert.equal(isNonImage(".githooks"), false);
  assert.equal(isNonImage(".github/ISSUE_TEMPLATEish/x.yml"), false);
});

test("a path git could not hand over verbatim is image-relevant", () => {
  assert.equal(isNonImage('"docs/r\\303\\251sum\\303\\251.md"'), false);
  assert.equal(isNonImage("/docs/a.md"), false);
  assert.equal(isNonImage("docs\\a.md"), false);
  assert.equal(isNonImage("docs/../src/Flock.cs"), false);
  assert.equal(isNonImage(" docs/a.md"), false);
});

test("an empty change is not image-skippable", () => {
  assert.equal(isImageSkippable([], "pull_request"), false);
  assert.equal(isImageSkippable([""], "pull_request"), false);
  assert.equal(isImageSkippable(undefined, "pull_request"), false);
  assert.equal(isImageSkippable(null, "pull_request"), false);
  assert.equal(isImageSkippable("docs/a.md", "pull_request"), false);
});

// Only a pull request may skip the image: a push that did would publish no
// image for that commit, and per #351 a release drafted there could never be
// promoted.
test("only a pull request may skip the image", () => {
  assert.equal(isImageSkippable(["docs/a.md"], "push"), false);
  assert.equal(isImageSkippable(["docs/a.md"], "workflow_dispatch"), false);
  assert.equal(isImageSkippable(["docs/a.md"], ""), false);
  assert.equal(isImageSkippable(["docs/a.md"], undefined), false);
  assert.equal(isImageSkippable(["docs/a.md"], "PULL_REQUEST"), false);
});

// The two sets are deliberately different: specs/ is code for docs_only because
// the web job reads GLOSSARY.md, and non-image because the image never does.
test("specs/ is code for docs_only and non-image for image_skip", () => {
  assert.equal(isDocsOnly(["specs/product/GLOSSARY.md"]), false);
  assert.equal(isImageSkippable(["specs/product/GLOSSARY.md"], "pull_request"), true);
});

test("git's trailing newline is not a path", () => {
  assert.deepEqual(parsePaths("docs/a.md\nAGENTS.md\n"), ["docs/a.md", "AGENTS.md"]);
  assert.deepEqual(parsePaths("docs/a.md\r\n"), ["docs/a.md"]);
  assert.deepEqual(parsePaths(""), []);
  assert.deepEqual(parsePaths(undefined), []);
});

test("the CLI writes both GITHUB_OUTPUT lines and always exits 0", () => {
  assert.deepEqual(outputs("docs/a.md\nAGENTS.md\n"), { docs_only: "true", image_skip: "true" });
  assert.deepEqual(outputs("docs/a.md\nsrc/Flock.cs\n"), { docs_only: "false", image_skip: "false" });
  assert.deepEqual(outputs("tests/Cluckwork.Domain.Tests/FlockTests.cs\n"), { docs_only: "false", image_skip: "true" });
  assert.deepEqual(outputs("docs/a.md\n", "push"), { docs_only: "true", image_skip: "false" });
  assert.deepEqual(outputs(""), { docs_only: "false", image_skip: "false" });
  assert.deepEqual(outputs("\n\n"), { docs_only: "false", image_skip: "false" });
});

// A directory fd on stdin makes the read throw EISDIR, which is the only way to
// reach the CLI's catch. An unreadable stdin is not "nothing changed".
//
// This directory, not the OS temp dir: nothing is created either way, but
// `tmpdir()` in an `openSync` trips CodeQL's js/insecure-temporary-file, and a
// standing high alert on a test costs more than the one-word change avoiding it.
test("an unreadable stdin reports code, not documentation", () => {
  const fd = openSync(new URL(".", import.meta.url), "r");
  const result = spawnSync(process.execPath, [CLI], {
    stdio: [fd, "pipe", "pipe"],
    encoding: "utf8",
    env: { ...process.env, GITHUB_EVENT_NAME: "pull_request" },
  });
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), "docs_only=false\nimage_skip=false");
  assert.match(result.stderr, /could not read the changed paths/);
});

// The rename collapse above is only prevented if the WORKFLOW passes the flag.
// The test suite owns its own copy of it, so without this the workflow could drop
// `--no-renames` with every test still green.
test("ci.yml asks git for the changed paths with rename detection off", () => {
  const workflow = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");
  const diffLines = workflow.split("\n").filter((line) => line.includes("git diff") && line.includes("--name-only"));
  assert.equal(diffLines.length, 1, `expected exactly one classifying git diff in ci.yml, found ${diffLines.length}`);
  assert.match(diffLines[0], /--no-renames/);
  assert.deepEqual(CI_DIFF_FLAGS.slice(1), ["--no-renames", "--name-only"]);
});

// The predicate is only useful if `ci.yml` carries it. Three anchors: the
// output `changes` publishes, the `image` job's condition, and the value the
// required summary job reads. Each must appear exactly once, so a second
// `image` job cannot be gated while the first is not.
test("ci.yml wires image_skip from the classifier into the image job and its summary", () => {
  const workflow = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");
  const count = (pattern) => (workflow.match(pattern) ?? []).length;
  assert.equal(count(/^\s+image_skip: \$\{\{ steps\.classify\.outputs\.image_skip \}\}$/gm), 1);
  assert.equal(count(/needs\.changes\.outputs\.image_skip != 'true'/g), 1);
  assert.equal(count(/^\s+IMAGE_SKIP: \$\{\{ needs\.changes\.outputs\.image_skip \}\}$/gm), 1);
});

// #1656 — web checks and 2-way Vitest shards sit behind the required `web`
// summary/merge job (`Web typecheck, test, and build`). Pin the fail-closed
// docs_only wiring, shard matrix/command, coverage-blob normalizer + merge
// commands, absence of continue-on-error, artifact retention, and publish.needs.
test("ci.yml wires web-checks, 2-shard web-tests, fail-closed web summary/merge, and publish.needs", () => {
  const raw = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 8, label: "ci.yml" });
  for (const id of ["changes", "web-checks", "web-tests", "web", "publish"]) {
    assert.ok(rawJobs.has(id), `ci.yml missing expected job '${id}'`);
  }

  // Neither the web jobs nor any step inside them may use continue-on-error.
  for (const id of ["web-checks", "web-tests", "web"]) {
    const jobKeys = extractJobTopLevelKeys(rawJobs.get(id));
    assert.ok(!jobKeys.has("continue-on-error"), `${id} must not set continue-on-error`);
    const jobSteps = extractSteps(rawJobs.get(id), { preserveBlank: true, expandParallel: true });
    for (const step of jobSteps) {
      const sKeys = extractStepTopLevelKeys(step);
      assert.ok(
        !sKeys.has("continue-on-error"),
        `${id} step '${sKeys.get("name")}' must not set continue-on-error`,
      );
    }
  }

  for (const id of ["web-checks", "web-tests"]) {
    const keys = extractJobTopLevelKeys(rawJobs.get(id));
    assert.equal(keys.get("needs"), "[changes]", `${id} must depend on [changes]`);
    assert.equal(
      keys.get("if"),
      "${{ !cancelled() && needs.changes.outputs.docs_only != 'true' }}",
      `${id} must keep fail-closed docs_only skip condition`,
    );
  }

  // Pin exact web-tests strategy: fail-fast: true and walk every matrix.include
  // row strictly (without filtering out quoted values) to require exact ["1", "2"].
  const webTestsLines = rawJobs.get("web-tests");
  const stratIdx = webTestsLines.findIndex((l) => /^    strategy:\s*$/.test(stripYamlComment(l)));
  assert.ok(stratIdx >= 0, "web-tests missing block strategy:");
  const blockEnd = (start, maxIndent) => {
    for (let i = start + 1; i < webTestsLines.length; i++) {
      const s = stripYamlComment(webTestsLines[i]);
      if (s.trim() !== "" && /^ */.exec(s)[0].length <= maxIndent) return i;
    }
    return webTestsLines.length;
  };
  const stratEnd = blockEnd(stratIdx, 4);
  const failFastLines = webTestsLines
    .slice(stratIdx + 1, stratEnd)
    .map(stripYamlComment)
    .filter((l) => /^      fail-fast:\s+/.test(l));
  assert.deepEqual(failFastLines, ["      fail-fast: true"], "web-tests must set strategy.fail-fast: true");

  const matIdx = webTestsLines.findIndex(
    (l, i) => i > stratIdx && i < stratEnd && /^      matrix:\s*$/.test(stripYamlComment(l)),
  );
  assert.ok(matIdx > stratIdx, "web-tests strategy missing matrix:");
  const matEnd = Math.min(blockEnd(matIdx, 6), stratEnd);
  const shardValues = [];
  let sawInclude = false;
  for (let i = matIdx + 1; i < matEnd; i++) {
    const s = stripYamlComment(webTestsLines[i]);
    if (s.trim() === "") continue;
    if (/^        include:\s*$/.test(s)) {
      assert.ok(!sawInclude, "web-tests has duplicate matrix.include");
      sawInclude = true;
      continue;
    }
    assert.ok(sawInclude, `web-tests unexpected matrix line before include: ${webTestsLines[i]}`);
    const rowMatch = /^          - ([A-Za-z0-9_-]+):\s+(.+)$/.exec(s);
    assert.ok(rowMatch, `web-tests unreadable matrix.include row: ${webTestsLines[i]}`);
    assert.equal(rowMatch[1], "shard", `web-tests unexpected matrix key '${rowMatch[1]}'`);
    shardValues.push(unquoteYamlScalar(rowMatch[2]));
  }
  assert.deepEqual(shardValues, ["1", "2"], `web-tests must declare exact shards ["1", "2"], found ${JSON.stringify(shardValues)}`);

  // Pin exact shard run command and artifact retention on web-tests.
  const webTestsSteps = extractSteps(webTestsLines, { preserveBlank: true });
  const shardRunSteps = webTestsSteps.filter(
    (s) => extractStepTopLevelKeys(s).get("name") === "Run Vitest shard ${{ matrix.shard }}/2 with V8 coverage",
  );
  assert.equal(shardRunSteps.length, 1, "web-tests must have exactly one shard Vitest step");
  assert.equal(
    extractStepTopLevelKeys(shardRunSteps[0]).get("run"),
    "npx vitest run --config vitest.shard.config.ts --shard=${{ matrix.shard }}/2 --reporter=default --reporter=blob --coverage",
    "web-tests shard step must invoke exact sharded V8 blob coverage command",
  );

  const uploadSteps = webTestsSteps.filter(
    (s) => extractStepTopLevelKeys(s).get("name") === "Upload Vitest shard blob",
  );
  assert.equal(uploadSteps.length, 1, "web-tests must have exactly one blob upload step");
  const uploadWith = extractStepMapping(uploadSteps[0], "with");
  assert.equal(uploadWith.get("if-no-files-found"), "error");
  assert.ok(
    Number(uploadWith.get("retention-days")) >= 7,
    `Vitest shard blob retention-days must be >= 7, got ${uploadWith.get("retention-days")}`,
  );

  const webKeys = extractJobTopLevelKeys(rawJobs.get("web"));
  assert.equal(webKeys.get("name"), "Web typecheck, test, and build");
  assert.equal(webKeys.get("runs-on"), "ubuntu-26.04");
  assert.equal(webKeys.get("needs"), "[changes, web-checks, web-tests]");
  assert.equal(webKeys.get("if"), "${{ always() }}");

  const webSteps = extractSteps(rawJobs.get("web"), { preserveBlank: true });
  assert.ok(webSteps.length >= 6, `web job expected >=6 steps, found ${webSteps.length}`);
  const gateStep = webSteps[0];
  assert.ok(!extractStepTopLevelKeys(gateStep).has("if"), "web prerequisite gate step must run unconditionally");
  const gateEnv = extractStepMapping(gateStep, "env");
  assert.equal(gateEnv.get("WEB_CHECKS_RESULT"), "${{ needs.web-checks.result }}");
  assert.equal(gateEnv.get("WEB_TESTS_RESULT"), "${{ needs.web-tests.result }}");
  assert.equal(gateEnv.get("DOCS_ONLY"), "${{ needs.changes.outputs.docs_only }}");
  const gateScript = extractStepRunScript(gateStep);
  const runGate = (checks, tests, docsOnly) =>
    spawnSync("bash", ["-c", gateScript], {
      encoding: "utf8",
      env: { ...process.env, WEB_CHECKS_RESULT: checks, WEB_TESTS_RESULT: tests, DOCS_ONLY: docsOnly },
    }).status;
  for (const [checks, tests, docsOnly, expected] of [
    ["success", "success", "false", 0],
    ["success", "success", "", 0],
    ["skipped", "skipped", "true", 0],
    ["skipped", "failure", "true", 1],
    ["failure", "skipped", "true", 1],
    ["skipped", "success", "true", 1],
    ["skipped", "skipped", "false", 1],
    ["skipped", "skipped", "", 1],
    ["failure", "success", "false", 1],
    ["success", "cancelled", "false", 1],
    ["cancelled", "cancelled", "true", 1],
  ]) {
    assert.equal(
      runGate(checks, tests, docsOnly),
      expected,
      `web gate (${checks}, ${tests}, docs_only=${JSON.stringify(docsOnly)}) must exit ${expected}`,
    );
  }

  for (const step of webSteps.slice(1)) {
    const keys = extractStepTopLevelKeys(step);
    assert.equal(
      keys.get("if"),
      "needs.web-checks.result == 'success' && needs.web-tests.result == 'success'",
      `post-gate step '${keys.get("name")}' must only run when both upstream web jobs succeeded`,
    );
  }

  // Strip shell comments and assert the EXACT non-blank merge lines (end-anchored),
  // so commenting out a line, appending `|| true`, or passing `--config vitest.shard.config.ts` fails.
  const mergeStep = webSteps[webSteps.length - 1];
  const mergeLines = stripShellComments(extractStepRunScript(mergeStep))
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  assert.deepEqual(mergeLines, [
    "set -euo pipefail",
    'node ../.github/scripts/web-coverage-blobs.mjs --dir .vitest/blob --expected-shards 2 --web-root "$PWD"',
    "npx vitest run --merge-reports=.vitest/blob --coverage",
  ]);

  const publishKeys = extractJobTopLevelKeys(rawJobs.get("publish"));
  assert.equal(
    publishKeys.get("needs"),
    "[tests, integration-tests, build-and-test, web-checks, web-tests, web, image]",
    "publish.needs must gate on web-checks, web-tests, and web",
  );
});

// End to end over real git output, using the EXACT flags .github/workflows/ci.yml
// passes. These read git's behaviour rather than assuming it: a plain deletion and
// a rename out of the source tree print differently, and only one of them is
// obvious.
const CI_DIFF_FLAGS = ["diff", "--no-renames", "--name-only"];

// Builds a two-commit repository, runs `build` to make the change under test, and
// hands the callback the base sha and a `git` runner scoped to it.
function inScratchRepo(build, inspect) {
  const repo = mkdtempSync(join(tmpdir(), "changed-paths-"));
  try {
    const git = (...args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" });
    git("init", "-q", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "test");
    mkdirSync(join(repo, "docs"));
    mkdirSync(join(repo, "src"));
    writeFileSync(join(repo, "docs", "a.md"), "before\n");
    writeFileSync(join(repo, "src", "Gone.cs"), "class Gone {}\n");
    git("add", "-A");
    git("commit", "-qm", "base");
    const base = git("rev-parse", "HEAD").trim();
    build(git, repo);
    inspect({ git, base, changed: git(...CI_DIFF_FLAGS, `${base}...HEAD`) });
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

test("a deleted code file still counts as code", () => {
  inScratchRepo(
    (git, repo) => {
      rmSync(join(repo, "src", "Gone.cs"));
      writeFileSync(join(repo, "docs", "a.md"), "after\n");
      git("add", "-A");
      git("commit", "-qm", "delete the code file, edit the doc");
    },
    ({ changed }) => {
      assert.deepEqual(parsePaths(changed), ["docs/a.md", "src/Gone.cs"]);
      assert.equal(outputs(changed).docs_only, "false");
    },
  );
});

// `diff.renames` defaults to true, and with detection on `--name-only` prints a
// rename's DESTINATION only — so without `--no-renames` this pull request reads as
// the single path `docs/Gone.cs` and answers `true` while a source file has been
// deleted. The first assertion pins that git really does collapse it, so this test
// fails if a future git changes the default rather than passing vacuously.
test("moving a code file into docs/ still counts as code", () => {
  inScratchRepo(
    (git) => {
      git("mv", "src/Gone.cs", "docs/Gone.cs");
      git("commit", "-qm", "move the code file under docs/");
    },
    ({ git, base, changed }) => {
      assert.deepEqual(parsePaths(git("diff", "--name-only", `${base}...HEAD`)), ["docs/Gone.cs"]);
      assert.deepEqual(parsePaths(changed), ["docs/Gone.cs", "src/Gone.cs"]);
      assert.equal(outputs(changed).docs_only, "false");
    },
  );
});
