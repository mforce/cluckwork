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
import { chmodSync, copyFileSync, mkdtempSync, openSync, readFileSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  isBackendSkippable,
  isDocsOnly,
  isDocumentation,
  isImageSkippable,
  isNonBackend,
  isNonImage,
  isNonWeb,
  isWebSkippable,
  parsePaths,
} from "./changed-paths.mjs";
import {
  extractJobMapping,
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
// in `web-tests`, which `docs_only` and `web_skip` gate. A specs-only PR must
// therefore keep the web pipeline running.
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

// #1654 — closed set of paths that cannot affect `integration-tests` or
// `build-and-test`. Every non-DB tracked-file sweep lives in unconditional
// `Tests (application)`.
const NON_BACKEND_PATHS = [
  "web/src/App.tsx",
  "web/package-lock.json",
  "docs/decisions/782-ci-job-gating.md",
  "docs/designs/822-mui-revamp.md",
  "docs/images/dashboard.png",
  "docs/plans/508-audit-monotonic-order/01-diagnosis.md",
  "docs/runbooks/backup-and-restore.md",
  "docs/superpowers/plans/2026-08-20-aspire-apphost.md",
  "docs/README.md",
  "docs/architecture.md",
  "docs/releasing.md",
  "specs/product/GLOSSARY.md",
  "product-model/README.md",
  "graphify-out/graph.json",
  "deploy/docker-compose.yml",
  "tools/agent-guard/git_guard.py",
  "tools/coverage/collect.sh",
  "tools/docs/toc.py",
  "tools/mcp/mutation-check.sh",
  "tools/module-move/move.py",
  "tools/oauth/mutation-check.sh",
  "tools/simulation/reset.sh",
  "tools/style/move-usings-outside.py",
  "tools/test-timing/measure.py",
  "tools/verify/capture.sh",
  ".githooks/pre-commit",
  ".claude/settings.json",
  ".codex/AGENTS.md",
  ".pi/extensions/git-guard.ts",
  ".hermes/plugins/git-guard/__init__.py",
  ".agents/skills/verify/SKILL.md",
  ".github/ISSUE_TEMPLATE/bug.yml",
  ".github/pull_request_template.md",
  ".github/AGENTS.md",
  ".github/CODEOWNERS",
  ".github/dependabot.yml",
  ".github/actionlint.yaml",
  ".graphifyignore",
  ".nvmrc",
  "AGENTS.md",
  "LICENSE",
];

test("each non-backend path form is non-backend on its own and skippable on a PR", () => {
  for (const path of NON_BACKEND_PATHS) {
    assert.equal(isNonBackend(path), true, `${path} should be non-backend`);
  }
  assert.equal(isBackendSkippable(NON_BACKEND_PATHS, "pull_request"), true);
});

test("any backend-relevant, excluded, or unknown path prevents backend_skip", () => {
  const backendPaths = [
    "src/Cluckwork.Api/Program.cs",
    "tests/Cluckwork.Api.IntegrationTests/SchemaDocsTests.cs",
    "docs/schema/README.md",
    "docs/security/log-redaction-policy.md",
    "docs/new-subdir/file.md",
    "tools/schema-docs/generate.sh",
    "tools/new-tool/run.sh",
    "web/src/test/otpauth-worst-case.txt",
    "Cluckwork.slnx",
    "Directory.Build.props",
    "Directory.Packages.props",
    "global.json",
    ".editorconfig",
    ".tbls.yml",
    "aspire.config.json",
    ".config/dotnet-tools.json",
    ".github/workflows/ci.yml",
    ".github/scripts/vuln-gate.mjs",
    ".github/aspire-bundle.fingerprint",
    ".github/nuget.lockfix.config",
    ".github/security-exceptions.json",
    ".dockerignore",
    ".gitignore",
    ".gitattributes",
    "version.txt",
    ".release-please-manifest.json",
    "release-please-config.json",
    "a-new-top-level-directory/file.txt",
  ];
  for (const path of backendPaths) {
    assert.equal(isNonBackend(path), false, `${path} must stay backend-relevant`);
    assert.equal(isBackendSkippable([path], "pull_request"), false, `${path} alone must run backend`);
  }
  assert.equal(isBackendSkippable(["web/src/App.tsx", "src/Cluckwork.Domain/Flock.cs"], "pull_request"), false);
  assert.equal(isBackendSkippable(["web/src/App.tsx", "web/src/test/otpauth-worst-case.txt"], "pull_request"), false);
  assert.equal(isBackendSkippable(["docs/decisions/782-ci-job-gating.md", "docs/security/log-redaction-policy.md"], "pull_request"), false);
  assert.equal(isBackendSkippable(["docs/decisions/782-ci-job-gating.md", "docs/schema/README.md"], "pull_request"), false);
});

test("backend_skip rejects prefix collisions, suspicious paths, empty inputs, and non-PR events", () => {
  for (const bad of [
    "websomething/x.ts",
    "docs/decisionsish/x.md",
    "tools/simulation2/x.sh",
    ".githooks",
    '"web/r\\303\\251sum\\303\\251.ts"',
    "/web/src/App.tsx",
    "web\\src\\App.tsx",
    "web/../src/Flock.cs",
    " web/src/App.tsx",
  ]) {
    assert.equal(isNonBackend(bad), false, `${bad} must not match isNonBackend`);
  }
  assert.equal(isBackendSkippable([], "pull_request"), false);
  assert.equal(isBackendSkippable([""], "pull_request"), false);
  assert.equal(isBackendSkippable(undefined, "pull_request"), false);
  assert.equal(isBackendSkippable(null, "pull_request"), false);
  assert.equal(isBackendSkippable("web/src/App.tsx", "pull_request"), false);
  for (const event of ["push", "workflow_dispatch", "release", "", undefined, "PULL_REQUEST"]) {
    assert.equal(isBackendSkippable(["web/src/App.tsx"], event), false, `event=${String(event)} must not skip backend`);
  }
});

// #1654 — closed set of paths that cannot affect `web-checks`, `web-tests`, or
// `web`. Every file read outside `web/` by those jobs stays omitted.
const NON_WEB_PATHS = [
  "src/Cluckwork.Api/Program.cs",
  "tests/Cluckwork.Api.IntegrationTests/SchemaDocsTests.cs",
  "deploy/docker-compose.yml",
  "docs/decisions/782-ci-job-gating.md",
  "docs/schema/README.md",
  "docs/security/log-redaction-policy.md",
  "product-model/README.md",
  "graphify-out/graph.json",
  "tools/schema-docs/generate.sh",
  "tools/coverage/collect.sh",
  "tools/docs/toc.py",
  "tools/mcp/mutation-check.sh",
  "tools/module-move/move.py",
  "tools/oauth/mutation-check.sh",
  "tools/style/move-usings-outside.py",
  "tools/test-timing/measure.py",
  ".config/dotnet-tools.json",
  ".githooks/pre-commit",
  ".claude/settings.json",
  ".codex/AGENTS.md",
  ".hermes/plugins/git-guard/__init__.py",
  ".agents/skills/verify/SKILL.md",
  ".github/ISSUE_TEMPLATE/bug.yml",
  ".github/pull_request_template.md",
  ".github/AGENTS.md",
  ".github/CODEOWNERS",
  ".github/dependabot.yml",
  ".github/actionlint.yaml",
  ".github/aspire-bundle.fingerprint",
  ".github/nuget.lockfix.config",
  "Directory.Build.props",
  "Directory.Packages.props",
  "global.json",
  ".editorconfig",
  ".dockerignore",
  ".tbls.yml",
  "aspire.config.json",
  ".graphifyignore",
  "AGENTS.md",
  "LICENSE",
];

test("each non-web path form is non-web on its own and skippable on a PR", () => {
  for (const path of NON_WEB_PATHS) {
    assert.equal(isNonWeb(path), true, `${path} should be non-web`);
  }
  assert.equal(isWebSkippable(NON_WEB_PATHS, "pull_request"), true);
});

test("any web-relevant or unknown path prevents web_skip", () => {
  const webPaths = [
    "web/src/App.tsx",
    "web/package-lock.json",
    "specs/product/GLOSSARY.md",
    "tools/simulation/reset.sh",
    "tools/simulation/ui/src/api.ts",
    "tools/verify/capture.sh",
    "tools/agent-guard/git_guard.py",
    "tools/new-tool/run.mjs",
    ".pi/extensions/git-guard.ts",
    "Cluckwork.slnx",
    ".gitignore",
    ".nvmrc",
    ".github/scripts/vuln-gate.mjs",
    ".github/security-exceptions.json",
    ".github/workflows/ci.yml",
    ".github/workflows/ci-scripts-tests.yml",
    "version.txt",
    ".release-please-manifest.json",
    "release-please-config.json",
    "a-new-top-level-directory/file.txt",
  ];
  for (const path of webPaths) {
    assert.equal(isNonWeb(path), false, `${path} must stay web-relevant`);
    assert.equal(isWebSkippable([path], "pull_request"), false, `${path} alone must run web`);
  }
  assert.equal(isWebSkippable(["src/Cluckwork.Domain/Flock.cs", "web/src/App.tsx"], "pull_request"), false);
  assert.equal(isWebSkippable(["src/Cluckwork.Domain/Flock.cs", "specs/product/GLOSSARY.md"], "pull_request"), false);
  assert.equal(isWebSkippable(["src/Cluckwork.Domain/Flock.cs", "Cluckwork.slnx"], "pull_request"), false);
  assert.equal(isWebSkippable(["src/Cluckwork.Domain/Flock.cs", ".gitignore"], "pull_request"), false);
  assert.equal(isWebSkippable(["src/Cluckwork.Domain/Flock.cs", "tools/simulation/reset.sh"], "pull_request"), false);
});

test("web_skip rejects prefix collisions, suspicious paths, empty inputs, and non-PR events", () => {
  for (const bad of [
    "srcsomething/x.ts",
    "tools/schema-docsish/x.sh",
    ".config",
    '"src/r\\303\\251sum\\303\\251.cs"',
    "/src/Flock.cs",
    "src\\Flock.cs",
    "src/../web/App.tsx",
    " src/Flock.cs",
  ]) {
    assert.equal(isNonWeb(bad), false, `${bad} must not match isNonWeb`);
  }
  assert.equal(isWebSkippable([], "pull_request"), false);
  assert.equal(isWebSkippable([""], "pull_request"), false);
  assert.equal(isWebSkippable(undefined, "pull_request"), false);
  assert.equal(isWebSkippable(null, "pull_request"), false);
  assert.equal(isWebSkippable("src/Flock.cs", "pull_request"), false);
  for (const event of ["push", "workflow_dispatch", "release", "", undefined, "PULL_REQUEST"]) {
    assert.equal(isWebSkippable(["src/Flock.cs"], event), false, `event=${String(event)} must not skip web`);
  }
});

test("git's trailing newline is not a path", () => {
  assert.deepEqual(parsePaths("docs/a.md\nAGENTS.md\n"), ["docs/a.md", "AGENTS.md"]);
  assert.deepEqual(parsePaths("docs/a.md\r\n"), ["docs/a.md"]);
  assert.deepEqual(parsePaths(""), []);
  assert.deepEqual(parsePaths(undefined), []);
});

test("the CLI writes all four GITHUB_OUTPUT lines and always exits 0", () => {
  assert.deepEqual(outputs("docs/decisions/a.md\nAGENTS.md\n"), {
    docs_only: "true",
    image_skip: "true",
    backend_skip: "true",
    web_skip: "true",
  });
  assert.deepEqual(outputs("docs/decisions/a.md\nsrc/Flock.cs\n"), {
    docs_only: "false",
    image_skip: "false",
    backend_skip: "false",
    web_skip: "true",
  });
  assert.deepEqual(outputs("web/src/App.tsx\n"), {
    docs_only: "false",
    image_skip: "false",
    backend_skip: "true",
    web_skip: "false",
  });
  assert.deepEqual(outputs("tests/Cluckwork.Domain.Tests/FlockTests.cs\n"), {
    docs_only: "false",
    image_skip: "true",
    backend_skip: "false",
    web_skip: "true",
  });
  assert.deepEqual(outputs("docs/decisions/a.md\n", "push"), {
    docs_only: "true",
    image_skip: "false",
    backend_skip: "false",
    web_skip: "false",
  });
  assert.deepEqual(outputs(""), {
    docs_only: "false",
    image_skip: "false",
    backend_skip: "false",
    web_skip: "false",
  });
  assert.deepEqual(outputs("\n\n"), {
    docs_only: "false",
    image_skip: "false",
    backend_skip: "false",
    web_skip: "false",
  });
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
  assert.equal(result.stdout.trim(), "docs_only=false\nimage_skip=false\nbackend_skip=false\nweb_skip=false");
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
// output `changes` publishes, `image-amd64`'s condition, and the value the
// required summary job reads. Each must appear exactly once.
test("ci.yml wires image_skip from the classifier into image-amd64 and image-summary", () => {
  const workflow = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");
  const count = (pattern) => (workflow.match(pattern) ?? []).length;
  assert.equal(count(/^\s+image_skip: \$\{\{ steps\.classify\.outputs\.image_skip \}\}$/gm), 1);
  assert.equal(count(/needs\.changes\.outputs\.image_skip != 'true'/g), 1);
  assert.equal(count(/^\s+IMAGE_SKIP: \$\{\{ needs\.changes\.outputs\.image_skip \}\}$/gm), 1);
});

// #995 / #1182 / #1661 — `image` is split into `image-amd64` (runs on PRs
// unless docs_only/image_skip, plus push/dispatch) and `image-arm64` (runs on
// push/dispatch only, never on pull_request) behind required `image-summary`
// (`Image build + smoke test`), while `publish.needs` waits directly on both.
test("ci.yml splits image into image-amd64 and non-PR image-arm64 behind fail-closed image-summary", (t) => {
  const raw = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 10, label: "ci.yml" });

  assert.equal(rawJobs.has("image"), false, "legacy matrix job 'image' must stay removed after #1661 split");
  for (const id of ["image-amd64", "image-arm64", "image-summary", "publish"]) {
    assert.ok(rawJobs.has(id), `ci.yml missing expected job '${id}'`);
  }

  const amd64Keys = extractJobTopLevelKeys(rawJobs.get("image-amd64"));
  assert.deepEqual([...amd64Keys.keys()].sort(), ["if", "name", "needs", "runs-on", "steps", "timeout-minutes"]);
  assert.equal(amd64Keys.get("name"), "Image build + smoke test (amd64)");
  assert.equal(amd64Keys.get("needs"), "[changes]");
  assert.equal(amd64Keys.get("timeout-minutes"), "20");
  assert.equal(
    amd64Keys.get("if"),
    "${{ !cancelled() && needs.changes.outputs.docs_only != 'true' && needs.changes.outputs.image_skip != 'true' }}",
  );

  const arm64Keys = extractJobTopLevelKeys(rawJobs.get("image-arm64"));
  assert.deepEqual([...arm64Keys.keys()].sort(), ["if", "name", "runs-on", "steps", "timeout-minutes"]);
  assert.equal(arm64Keys.get("name"), "Image build + smoke test (arm64)");
  assert.equal(arm64Keys.get("runs-on"), "ubuntu-26.04-arm");
  assert.equal(arm64Keys.get("timeout-minutes"), "20");
  assert.equal(arm64Keys.get("if"), "${{ github.event_name != 'pull_request' }}");

  const summaryKeys = extractJobTopLevelKeys(rawJobs.get("image-summary"));
  assert.deepEqual([...summaryKeys.keys()].sort(), ["if", "name", "needs", "runs-on", "steps", "timeout-minutes"]);
  assert.equal(summaryKeys.get("name"), "Image build + smoke test");
  assert.equal(summaryKeys.get("runs-on"), "ubuntu-26.04");
  assert.equal(summaryKeys.get("needs"), "[changes, image-amd64, image-arm64]");
  assert.equal(summaryKeys.get("timeout-minutes"), "5");
  assert.equal(summaryKeys.get("if"), "${{ always() }}");

  const EXPECTED_EXPORT_IF = [
    "(github.event_name == 'push' && (github.ref == 'refs/heads/main'",
    "  || (startsWith(github.ref, 'refs/heads/release/v') && endsWith(github.ref, '.x')",
    "    && !github.event.created)))",
    "|| github.event_name == 'workflow_dispatch'",
  ].join("\n");

  const readStepIfBlock = (stepLines) => {
    const idx = stepLines.findIndex((l) => /^        if:\s*\|$/.test(stripYamlComment(l)));
    assert.ok(idx >= 0, `step missing block-scalar if: |: ${stepLines[0]}`);
    const body = [];
    let indent = null;
    for (let i = idx + 1; i < stepLines.length; i++) {
      if (stepLines[i].trim() === "") continue;
      const lead = /^ */.exec(stepLines[i])[0].length;
      if (lead <= 8) break;
      if (indent === null) indent = lead;
      body.push(stepLines[i].slice(indent));
    }
    return body.join("\n");
  };

  const amd64Steps = extractSteps(rawJobs.get("image-amd64"), { preserveBlank: true, expandParallel: true });
  const arm64Steps = extractSteps(rawJobs.get("image-arm64"), { preserveBlank: true });
  const summarySteps = extractSteps(rawJobs.get("image-summary"), { preserveBlank: true });
  const amd64Maps = amd64Steps.map(extractStepTopLevelKeys);
  const arm64Maps = arm64Steps.map(extractStepTopLevelKeys);

  for (const [id, steps] of [
    ["image-amd64", amd64Steps],
    ["image-arm64", arm64Steps],
    ["image-summary", summarySteps],
  ]) {
    for (const step of steps) {
      const sKeys = extractStepTopLevelKeys(step);
      assert.equal(
        sKeys.has("continue-on-error"),
        false,
        `${id} step '${sKeys.get("name")}' must not set continue-on-error`,
      );
    }
  }

  // Pin every load-bearing step in image-amd64 (checkout, cache, build, drift
  // guard, smoke test, teardown, export, upload), then assert exact step-by-step
  // parity for image-arm64's 9 steps after amd64 -> arm64 substitution.
  const checkoutIdx = amd64Maps.findIndex((m) => m.get("name") === "Check out repository");
  assert.equal(checkoutIdx, 0, "image-amd64 must start with Check out repository");
  assert.deepEqual([...amd64Maps[checkoutIdx].keys()].sort(), ["name", "uses", "with"]);
  assert.equal(amd64Maps[checkoutIdx].get("uses"), "actions/checkout@v7");
  assert.equal(
    extractStepMapping(amd64Steps[checkoutIdx], "with").get("ref"),
    "${{ github.event_name == 'workflow_dispatch' && inputs.sha || '' }}",
  );

  for (const [id, arch, cachePrefix, steps, expectDrift] of [
    ["image-amd64", "amd64", "image-layers-", amd64Steps, true],
    ["image-arm64", "arm64", "arm64-image-layers-", arm64Steps, false],
  ]) {
    const stepMaps = steps.map(extractStepTopLevelKeys);

    const cacheIdx = stepMaps.findIndex((m) => m.get("name") === "Restore image layer cache");
    assert.ok(cacheIdx >= 0, `${id} missing Restore image layer cache step`);
    const cacheWith = extractStepMapping(steps[cacheIdx], "with");
    assert.ok(
      cacheWith.get("key").startsWith(cachePrefix),
      `${id} cache key must start with '${cachePrefix}', got '${cacheWith.get("key")}'`,
    );
    const restoreKeys = cacheWith.get("restore-keys").split("\n").filter(Boolean);
    assert.ok(restoreKeys.length >= 2, `${id} expected >= 2 restore-keys`);
    for (const rk of restoreKeys) {
      assert.ok(rk.startsWith(cachePrefix), `${id} restore-key must start with '${cachePrefix}', got '${rk}'`);
    }

    const buildIdx = stepMaps.findIndex((m) => m.get("name") === "Build runtime image");
    assert.ok(buildIdx >= 0, `${id} missing Build runtime image step`);
    assert.deepEqual([...stepMaps[buildIdx].keys()].sort(), ["name", "run"], `${id} Build runtime image keys drifted`);

    const smokeIdx = stepMaps.findIndex((m) => m.get("name") === "Smoke test — boot the image and probe readiness");
    assert.ok(smokeIdx > buildIdx, `${id} missing smoke-test step after build`);
    assert.deepEqual([...stepMaps[smokeIdx].keys()].sort(), ["name", "run"], `${id} smoke-test step keys drifted`);
    assert.equal(stepMaps[smokeIdx].get("run"), ".github/scripts/image-smoke-test.sh");

    const teardownIdx = stepMaps.findIndex((m) => m.get("name") === "Tear down smoke-test containers");
    assert.ok(teardownIdx > smokeIdx, `${id} missing teardown step after smoke test`);
    assert.equal(stepMaps[teardownIdx].get("if"), "always()", `${id} teardown must run under if: always()`);

    const driftSteps = stepMaps.filter(
      (m) => m.get("name") === "Stale lock fails the Docker restore (--locked-mode drift guard)",
    );
    assert.equal(driftSteps.length, expectDrift ? 1 : 0, `${id} drift-guard step count mismatch`);
    if (expectDrift) {
      assert.deepEqual([...driftSteps[0].keys()].sort(), ["name", "run"], "amd64 drift guard keys drifted");
    }

    const exportIdx = stepMaps.findIndex((m) => m.get("name") === "Export the verified image for publishing");
    const uploadIdx = stepMaps.findIndex((m) => m.get("name") === "Upload the verified image");
    assert.ok(exportIdx >= 0 && uploadIdx > exportIdx, `${id} missing export/upload steps in order`);
    assert.deepEqual([...stepMaps[exportIdx].keys()].sort(), ["if", "name", "run"], `${id} export step keys drifted`);
    assert.deepEqual([...stepMaps[uploadIdx].keys()].sort(), ["if", "name", "uses", "with"], `${id} upload step keys drifted`);
    assert.equal(stepMaps[uploadIdx].get("uses"), "actions/upload-artifact@v7");
    assert.equal(readStepIfBlock(steps[exportIdx]), EXPECTED_EXPORT_IF, `${id} export if: drifted`);
    assert.equal(readStepIfBlock(steps[uploadIdx]), EXPECTED_EXPORT_IF, `${id} upload if: drifted`);
    const uploadWith = extractStepMapping(steps[uploadIdx], "with");
    assert.equal(uploadWith.get("name"), `runtime-image-${arch}`);
    assert.equal(uploadWith.get("path"), `image-${arch}.tar.gz\nimage-${arch}.id`);
  }

  const amd64BuildIdx = amd64Maps.findIndex((m) => m.get("name") === "Build runtime image");
  const amd64BuildScript = stripShellComments(extractStepRunScript(amd64Steps[amd64BuildIdx]))
    .replace(/\\\n[ \t]*/g, " ")
    .split("\n")
    .map((l) => l.trim().replace(/[ \t]+/g, " "))
    .filter(Boolean);
  assert.ok(
    amd64BuildScript.includes(
      "docker buildx build --cache-from type=local,src=/tmp/.buildx-cache --cache-to type=local,dest=/tmp/.buildx-cache-new,mode=max --load -f src/Cluckwork.Api/Dockerfile -t cluckwork-api:ci .",
    ),
    "image-amd64 Build runtime image must run the exact docker buildx build command",
  );

  const amd64DriftIdx = amd64Maps.findIndex(
    (m) => m.get("name") === "Stale lock fails the Docker restore (--locked-mode drift guard)",
  );
  const amd64DriftScript = stripShellComments(extractStepRunScript(amd64Steps[amd64DriftIdx]));
  assert.match(amd64DriftScript, /grep -q 'error NU1004:' "\$log"/, "drift guard must assert error NU1004:");

  const amd64ExportIdx = amd64Maps.findIndex((m) => m.get("name") === "Export the verified image for publishing");
  const amd64ExportLines = stripShellComments(extractStepRunScript(amd64Steps[amd64ExportIdx]))
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  assert.deepEqual(amd64ExportLines, [
    "set -euo pipefail",
    "docker tag cluckwork-api:ci cluckwork-api:ci-amd64",
    "docker save cluckwork-api:ci-amd64 | gzip > image-amd64.tar.gz",
    "docker image inspect -f '{{.Id}}' cluckwork-api:ci > image-amd64.id",
  ]);

  const normalizeImageStep = (step, fromAmd64) =>
    step
      .map(stripYamlComment)
      .filter((l) => l.trim() !== "")
      .map((l) =>
        fromAmd64 ? l.replaceAll("image-layers-", "arm64-image-layers-").replaceAll("amd64", "arm64") : l,
      );
  const amd64NonDriftSteps = amd64Steps.filter((_, i) => i !== amd64DriftIdx);
  assert.equal(amd64NonDriftSteps.length, 9, "expected 9 non-drift steps in image-amd64");
  assert.equal(arm64Steps.length, 9, "expected 9 steps in image-arm64");
  assert.deepEqual(
    arm64Steps.map((s) => normalizeImageStep(s, false)),
    amd64NonDriftSteps.map((s) => normalizeImageStep(s, true)),
    "image-arm64 steps must match image-amd64 non-drift steps after amd64 -> arm64 substitution",
  );
  for (const stepName of [
    "Build runtime image",
    "Tear down smoke-test containers",
    "Export the verified image for publishing",
  ]) {
    const amd64Idx = amd64Maps.findIndex((m) => m.get("name") === stepName);
    const arm64Idx = arm64Maps.findIndex((m) => m.get("name") === stepName);
    assert.ok(amd64Idx >= 0 && arm64Idx >= 0, `missing '${stepName}' for raw run script parity`);
    assert.equal(
      extractStepRunScript(arm64Steps[arm64Idx]).replace(/\n+$/, ""),
      extractStepRunScript(amd64Steps[amd64Idx]).replace(/\n+$/, "").replaceAll("amd64", "arm64"),
      `image-arm64 '${stepName}' raw run script drifted from image-amd64`,
    );
  }

  assert.equal(summarySteps.length, 1, "image-summary must have exactly 1 step");
  assert.deepEqual(
    [...extractStepTopLevelKeys(summarySteps[0]).keys()].sort(),
    ["env", "name", "run"],
    "image-summary step keys drifted",
  );
  assert.deepEqual(
    Object.fromEntries(extractStepMapping(summarySteps[0], "env")),
    {
      AMD64_RESULT: "${{ needs.image-amd64.result }}",
      ARM64_RESULT: "${{ needs.image-arm64.result }}",
      EVENT_NAME: "${{ github.event_name }}",
      DOCS_ONLY: "${{ needs.changes.outputs.docs_only }}",
      IMAGE_SKIP: "${{ needs.changes.outputs.image_skip }}",
    },
  );

  // Exhaustive Cartesian sweep (5 x 5 x 5 x 4 x 4 = 2,000 cases) over the real
  // extracted `image-summary` bash script: one outer bash invocation with a
  // hermetic subshell per case (all harness variables unset before sourcing).
  const summaryScript = extractStepRunScript(summarySteps[0]);
  const sweepDir = mkdtempSync(join(tmpdir(), "image-summary-sweep-"));
  t.after(() => rmSync(sweepDir, { recursive: true, force: true }));
  const scriptPath = join(sweepDir, "summary.sh");
  writeFileSync(scriptPath, summaryScript);
  const harness = [
    "set -uo pipefail",
    'results=("success" "skipped" "failure" "cancelled" "")',
    'events=("push" "workflow_dispatch" "pull_request" "merge_group" "")',
    'flags=("true" "false" "" "TRUE")',
    "checked=0",
    'for amd64 in "${results[@]}"; do',
    '  for arm64 in "${results[@]}"; do',
    '    for event in "${events[@]}"; do',
    '      for docs in "${flags[@]}"; do',
    '        for img in "${flags[@]}"; do',
    "          expected=1",
    '          if [ "$amd64" = "success" ] && [ "$arm64" = "success" ]; then expected=0; fi',
    '          if [ "$event" = "pull_request" ] && [ "$amd64" = "success" ] && [ "$arm64" = "skipped" ]; then expected=0; fi',
    '          if [ "$event" = "pull_request" ] && [ "$amd64" = "skipped" ] && [ "$arm64" = "skipped" ] && { [ "$docs" = "true" ] || [ "$img" = "true" ]; }; then expected=0; fi',
    '          ( set -euo pipefail; set -- "$SCRIPT_PATH"; AMD64_RESULT="$amd64"; ARM64_RESULT="$arm64"; EVENT_NAME="$event"; DOCS_ONLY="$docs"; IMAGE_SKIP="$img"; unset amd64 arm64 event docs img expected got checked results events flags SCRIPT_PATH; source "$1" ) >/dev/null 2>&1',
    "          got=$?",
    '          if [ "$got" -ne "$expected" ]; then',
    '            echo "MISMATCH amd64=$amd64 arm64=$arm64 event=$event docs=$docs img=$img expected=$expected got=$got" >&2',
    "            exit 1",
    "          fi",
    "          checked=$((checked + 1))",
    "        done",
    "      done",
    "    done",
    "  done",
    "done",
    'echo "checked=$checked"',
  ].join("\n");
  const sweepRes = spawnSync("bash", ["-c", harness], {
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "/usr/bin:/bin", SCRIPT_PATH: scriptPath },
  });
  assert.equal(sweepRes.status, 0, `image-summary sweep failed: ${sweepRes.stderr}`);
  assert.equal(sweepRes.stdout.trim(), "checked=2000", "expected all 2,000 Cartesian cases to run");
});

test("extractJobTopLevelKeys accepts block-scalar job if: and rejects plain continuations on job name: and if:", () => {
  const validBlockIf = extractJobTopLevelKeys([
    "    name: Publish the commit image",
    "    runs-on: ubuntu-26.04",
    "    if: |",
    "      github.event_name == 'push'",
    "      || github.event_name == 'workflow_dispatch'",
  ]);
  assert.equal(validBlockIf.get("name"), "Publish the commit image");
  assert.equal(validBlockIf.get("if"), "|");

  const validFoldedIf = extractJobTopLevelKeys([
    "    name: Folded if job",
    "    runs-on: ubuntu-26.04",
    "    if: >-",
    "      github.event_name == 'push'",
  ]);
  assert.equal(validFoldedIf.get("if"), ">-");

  assert.throws(
    () =>
      extractJobTopLevelKeys([
        "    name: Image build + smoke test",
        "      (new)",
        "    runs-on: ubuntu-26.04",
      ]),
    /unexpected continuation line under job name/,
  );
  assert.throws(
    () =>
      extractJobTopLevelKeys([
        "    name: Image arm64",
        "    runs-on: ubuntu-26.04-arm",
        "    if: ${{ github.event_name != 'pull_request' }}",
        "      && false",
      ]),
    /unexpected continuation line under plain job if/,
  );
  assert.throws(
    () =>
      extractJobTopLevelKeys([
        "    name: Image arm64",
        "    runs-on: ubuntu-26.04-arm",
        "    if:",
        "      false",
      ]),
    /unexpected continuation line under plain job if/,
  );
});

// #1654 — verify `changes` publishes all four flags, forces all four to false
// off pull_request, and wires `backend_skip` into `build-and-test` fail-closed.
test("ci.yml changes publishes all four flags, short-circuits off pull_request, and gates build-and-test on backend_skip", (t) => {
  const raw = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 8, label: "ci.yml" });

  const changesLines = rawJobs.get("changes");
  assert.ok(changesLines, "ci.yml missing changes job");
  const changesKeys = extractJobTopLevelKeys(changesLines);
  assert.equal(changesKeys.get("continue-on-error"), "true", "changes must keep continue-on-error: true");

  // Pin exact `changes.outputs:` keys via extractJobMapping (also rejects duplicate keys).
  assert.deepEqual(Object.fromEntries(extractJobMapping(changesLines, "outputs")), {
    docs_only: "${{ steps.classify.outputs.docs_only }}",
    image_skip: "${{ steps.classify.outputs.image_skip }}",
    backend_skip: "${{ steps.classify.outputs.backend_skip }}",
    web_skip: "${{ steps.classify.outputs.web_skip }}",
  });

  // Execute the real `Classify the changed paths` bash step on non-PR events
  // to prove every flag is forced false without touching git.
  const classifySteps = extractSteps(changesLines, { preserveBlank: true }).filter(
    (s) => extractStepTopLevelKeys(s).get("id") === "classify",
  );
  assert.equal(classifySteps.length, 1, "expected exactly one id: classify step");
  const classifyScript = extractStepRunScript(classifySteps[0]);
  const dir = mkdtempSync(join(tmpdir(), "changes-step-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const eventName of ["push", "workflow_dispatch", "schedule"]) {
    const outFile = join(dir, `${eventName}.out`);
    writeFileSync(outFile, "");
    const res = spawnSync("bash", ["-c", classifyScript], {
      encoding: "utf8",
      env: { ...process.env, GITHUB_EVENT_NAME: eventName, GITHUB_OUTPUT: outFile, BASE_REF: "main" },
    });
    assert.equal(res.status, 0, `classify step must exit 0 on ${eventName}: ${res.stderr}`);
    const parsed = Object.fromEntries(
      readFileSync(outFile, "utf8").trim().split("\n").map((line) => line.split("=")),
    );
    assert.deepEqual(
      parsed,
      { docs_only: "false", image_skip: "false", backend_skip: "false", web_skip: "false" },
      `classify step on ${eventName} must force all four flags false`,
    );
  }

  // `ci.yml` on.pull_request must never carry `paths:` or `paths-ignore:`,
  // which would leave required checks in ruleset 24852475 stuck at Expected (#1182).
  const allLines = raw.split(/\r?\n/);
  const onIdx = allLines.findIndex((l) => /^on:\s*$/.test(stripYamlComment(l)));
  assert.ok(onIdx >= 0, "ci.yml missing block top-level on: key");
  let prIdx = -1;
  let onEnd = allLines.length;
  for (let i = onIdx + 1; i < allLines.length; i++) {
    const s = stripYamlComment(allLines[i]);
    if (s.trim() === "") continue;
    if (/^\S/.test(s)) { onEnd = i; break; }
    if (/^  pull_request:/.test(s)) {
      assert.match(s, /^  pull_request:\s*$/, `ci.yml pull_request trigger must be a block mapping, got: ${allLines[i]}`);
      prIdx = i;
    }
  }
  assert.ok(prIdx > onIdx && prIdx < onEnd, "ci.yml missing on.pull_request block");
  const prKeys = [];
  for (let i = prIdx + 1; i < onEnd; i++) {
    const s = stripYamlComment(allLines[i]);
    if (s.trim() === "") continue;
    const indent = /^ */.exec(s)[0].length;
    if (indent <= 2) break;
    if (indent === 4) {
      const km = /^    ([A-Za-z0-9_-]+)\s*:/.exec(s);
      assert.ok(km, `unexpected line at indent 4 under on.pull_request: ${allLines[i]}`);
      prKeys.push(km[1]);
    }
  }
  assert.deepEqual(
    prKeys,
    ["branches"],
    `ci.yml on.pull_request must only set branches (no paths or paths-ignore), found ${JSON.stringify(prKeys)}`,
  );

  // `build-and-test` is a non-matrix required check gated fail-closed on backend_skip.
  const buildLines = rawJobs.get("build-and-test");
  assert.ok(buildLines, "ci.yml missing build-and-test job");
  const buildKeys = extractJobTopLevelKeys(buildLines);
  assert.equal(buildKeys.get("name"), "Build, audit and schema docs");
  assert.equal(buildKeys.get("needs"), "[changes]", "build-and-test must depend on [changes]");
  assert.equal(
    buildKeys.get("if"),
    "${{ !cancelled() && needs.changes.outputs.backend_skip != 'true' }}",
    "build-and-test must gate fail-closed on backend_skip",
  );
  assert.equal(buildKeys.has("strategy"), false, "build-and-test must stay non-matrix so skipping satisfies ruleset 24852475");
  assert.equal(buildKeys.has("continue-on-error"), false, "build-and-test must not set continue-on-error");
});

// #1654 — execute the real extracted `Classify the changed paths` bash step
// from ci.yml on `pull_request` against a real scratch git repo (with a local
// bare `origin`) to catch `--diff-filter=AM`, `-M`, or fallback regressions.
test("ci.yml classify step blocks skips on renames into docs/decisions/ and fails closed on git/node errors", (t) => {
  const raw = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");
  const { rawJobs } = splitWorkflowJobs(raw, { minJobs: 8, label: "ci.yml" });
  const classifySteps = extractSteps(rawJobs.get("changes"), { preserveBlank: true }).filter(
    (s) => extractStepTopLevelKeys(s).get("id") === "classify",
  );
  assert.equal(classifySteps.length, 1);
  const classifyScript = extractStepRunScript(classifySteps[0]);

  const root = mkdtempSync(join(tmpdir(), "changes-pr-e2e-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bare = join(root, "origin.git");
  const work = join(root, "work");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", bare]);
  execFileSync("git", ["clone", "-q", bare, work]);
  const git = (...args) => execFileSync("git", ["-C", work, ...args], { encoding: "utf8" });
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "test");

  mkdirSync(join(work, ".github", "scripts"), { recursive: true });
  mkdirSync(join(work, "docs", "decisions"), { recursive: true });
  mkdirSync(join(work, "src"), { recursive: true });
  mkdirSync(join(work, "web"), { recursive: true });
  copyFileSync(CLI, join(work, ".github", "scripts", "changed-paths.mjs"));
  writeFileSync(join(work, "docs", "decisions", "keep.md"), "base\n");
  writeFileSync(join(work, "src", "App.cs"), "class App {}\n");
  writeFileSync(join(work, "web", "App.ts"), "export const app = 1;\n");
  git("add", "-A");
  git("commit", "-qm", "base");
  git("push", "-q", "origin", "main");

  const runClassify = (extraEnv = {}) => {
    const outFile = join(root, `out-${Math.random().toString(36).slice(2)}.txt`);
    writeFileSync(outFile, "");
    const res = spawnSync("bash", ["-c", classifyScript], {
      cwd: work,
      encoding: "utf8",
      env: {
        ...process.env,
        GITHUB_EVENT_NAME: "pull_request",
        GITHUB_OUTPUT: outFile,
        BASE_REF: "main",
        ...extraEnv,
      },
    });
    assert.equal(res.status, 0, `classify step must exit 0: ${res.stderr}`);
    return Object.fromEntries(
      readFileSync(outFile, "utf8").trim().split("\n").map((line) => line.split("=")),
    );
  };

  // Rename BOTH src/App.cs and web/App.ts into docs/decisions/ (inside both
  // NON_BACKEND and NON_WEB): every skip flag must be false.
  git("checkout", "-q", "-b", "pr-both", "origin/main");
  git("mv", "src/App.cs", "docs/decisions/App.cs");
  git("mv", "web/App.ts", "docs/decisions/App.ts");
  git("commit", "-qm", "move src and web into docs/decisions");
  assert.deepEqual(runClassify(), {
    docs_only: "false",
    image_skip: "false",
    backend_skip: "false",
    web_skip: "false",
  });

  // Rename only src/App.cs -> docs/decisions/App.cs: backend_skip must stay false.
  git("checkout", "-q", "-b", "pr-src", "origin/main");
  git("mv", "src/App.cs", "docs/decisions/App.cs");
  git("commit", "-qm", "move src into docs/decisions");
  assert.deepEqual(runClassify(), {
    docs_only: "false",
    image_skip: "false",
    backend_skip: "false",
    web_skip: "true",
  });

  // Rename only web/App.ts -> docs/decisions/App.ts: web_skip must stay false.
  git("checkout", "-q", "-b", "pr-web", "origin/main");
  git("mv", "web/App.ts", "docs/decisions/App.ts");
  git("commit", "-qm", "move web into docs/decisions");
  assert.deepEqual(runClassify(), {
    docs_only: "false",
    image_skip: "false",
    backend_skip: "true",
    web_skip: "false",
  });

  // Pure docs/decisions/ edit succeeds and sets all four flags true (proves the
  // failure tests below fail closed for the right reason rather than vacuously).
  git("checkout", "-q", "-b", "pr-docs", "origin/main");
  writeFileSync(join(work, "docs", "decisions", "keep.md"), "updated\n");
  git("add", "docs/decisions/keep.md");
  git("commit", "-qm", "docs only edit");
  assert.deepEqual(runClassify(), {
    docs_only: "true",
    image_skip: "true",
    backend_skip: "true",
    web_skip: "true",
  });

  const allFalse = { docs_only: "false", image_skip: "false", backend_skip: "false", web_skip: "false" };

  // Failed git fetch (missing base branch) falls back to all four flags false.
  assert.deepEqual(runClassify({ BASE_REF: "nonexistent-base-ref" }), allFalse);

  // Failed git diff (stub git succeeds on fetch, fails on diff) falls back to all false.
  const realGit = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  const gitFailBin = join(root, "bin-git-fail");
  mkdirSync(gitFailBin);
  const gitStub = join(gitFailBin, "git");
  writeFileSync(gitStub, `#!/usr/bin/env bash\nif [ "$1" = "diff" ]; then exit 128; fi\nexec "${realGit}" "$@"\n`);
  chmodSync(gitStub, 0o755);
  assert.deepEqual(runClassify({ PATH: `${gitFailBin}:${process.env.PATH}` }), allFalse);

  // Failed node classifier falls back to all false.
  const nodeFailBin = join(root, "bin-node-fail");
  mkdirSync(nodeFailBin);
  const nodeStub = join(nodeFailBin, "node");
  writeFileSync(nodeStub, "#!/usr/bin/env bash\nexit 1\n");
  chmodSync(nodeStub, 0o755);
  assert.deepEqual(runClassify({ PATH: `${nodeFailBin}:${process.env.PATH}` }), allFalse);
});

// #1656 / #1654 — web checks and 2-way Vitest shards sit behind the required
// `web` summary/merge job (`Web typecheck, test, and build`). Pin the
// fail-closed docs_only + web_skip wiring, shard matrix/command, coverage-blob
// normalizer + merge commands, absence of continue-on-error, artifact
// retention, and publish.needs.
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
      "${{ !cancelled() && needs.changes.outputs.docs_only != 'true' && needs.changes.outputs.web_skip != 'true' }}",
      `${id} must keep fail-closed docs_only and web_skip skip condition`,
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
  assert.equal(gateEnv.get("WEB_SKIP"), "${{ needs.changes.outputs.web_skip }}");
  const gateScript = extractStepRunScript(gateStep);
  const runGate = (checks, tests, docsOnly, webSkip) =>
    spawnSync("bash", ["-c", gateScript], {
      encoding: "utf8",
      env: {
        ...process.env,
        WEB_CHECKS_RESULT: checks,
        WEB_TESTS_RESULT: tests,
        DOCS_ONLY: docsOnly,
        WEB_SKIP: webSkip,
      },
    }).status;
  for (const [checks, tests, docsOnly, webSkip, expected] of [
    ["success", "success", "false", "false", 0],
    ["success", "success", "", "", 0],
    ["skipped", "skipped", "true", "false", 0],
    ["skipped", "skipped", "false", "true", 0],
    ["skipped", "skipped", "true", "true", 0],
    ["skipped", "failure", "true", "false", 1],
    ["skipped", "failure", "false", "true", 1],
    ["failure", "skipped", "true", "false", 1],
    ["failure", "skipped", "false", "true", 1],
    ["skipped", "success", "true", "false", 1],
    ["skipped", "success", "false", "true", 1],
    ["skipped", "skipped", "false", "false", 1],
    ["skipped", "skipped", "", "", 1],
    ["skipped", "skipped", "false", "TRUE", 1],
    ["failure", "success", "false", "false", 1],
    ["success", "cancelled", "false", "false", 1],
    ["cancelled", "cancelled", "true", "true", 1],
  ]) {
    assert.equal(
      runGate(checks, tests, docsOnly, webSkip),
      expected,
      `web gate (${checks}, ${tests}, docs_only=${JSON.stringify(docsOnly)}, web_skip=${JSON.stringify(webSkip)}) must exit ${expected}`,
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
    "[tests, integration-tests, build-and-test, web-checks, web-tests, web, image-amd64, image-arm64]",
    "publish.needs must gate on web-checks, web-tests, web, image-amd64, and image-arm64",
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
// the single path `docs/decisions/Gone.cs` and answers `true` while a source file
// has been deleted. The first assertion pins that git really does collapse it, so
// this test fails if a future git changes the default rather than passing vacuously.
test("moving a code file into docs/decisions/ still counts as code and blocks backend_skip", () => {
  inScratchRepo(
    (git, repo) => {
      mkdirSync(join(repo, "docs", "decisions"), { recursive: true });
      git("mv", "src/Gone.cs", "docs/decisions/Gone.cs");
      git("commit", "-qm", "move the code file under docs/decisions/");
    },
    ({ git, base, changed }) => {
      assert.deepEqual(parsePaths(git("diff", "--name-only", `${base}...HEAD`)), ["docs/decisions/Gone.cs"]);
      assert.deepEqual(parsePaths(changed), ["docs/decisions/Gone.cs", "src/Gone.cs"]);
      const out = outputs(changed);
      assert.equal(out.docs_only, "false");
      assert.equal(out.backend_skip, "false");
    },
  );
});

test("moving a web file into docs/decisions/ blocks web_skip under --no-renames", () => {
  inScratchRepo(
    (git, repo) => {
      mkdirSync(join(repo, "web"));
      mkdirSync(join(repo, "docs", "decisions"), { recursive: true });
      writeFileSync(join(repo, "web", "Gone.ts"), "export const x = 1;\n");
      git("add", "web/Gone.ts");
      git("commit", "-qm", "add web file");
      const webBase = git("rev-parse", "HEAD").trim();
      git("mv", "web/Gone.ts", "docs/decisions/Gone.ts");
      git("commit", "-qm", "move web file under docs/decisions/");
      const changed = git(...CI_DIFF_FLAGS, `${webBase}...HEAD`);
      assert.deepEqual(parsePaths(changed), ["docs/decisions/Gone.ts", "web/Gone.ts"]);
      assert.equal(outputs(changed).web_skip, "false");
    },
    () => {},
  );
});
