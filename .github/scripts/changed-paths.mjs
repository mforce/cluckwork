// Classify a pull request's changed paths for fail-closed CI path gates
// (#782, #1654). Run with
// `git diff --no-renames --name-only origin/main...HEAD | node .github/scripts/changed-paths.mjs`,
// which writes `docs_only`, `image_skip`, `backend_skip`, and `web_skip`
// (`true|false`) in $GITHUB_OUTPUT format on stdout. The event name comes from
// $GITHUB_EVENT_NAME, which Actions sets for every step.
//
// `--no-renames` is part of the contract, not a preference. `diff.renames`
// defaults to true, and with detection on `--name-only` prints ONLY a rename's
// destination — so `git mv src/Cluckwork.Domain/Common/Result.cs docs/Result.cs`
// arrives here as the single path `docs/Result.cs` and classifies as
// documentation while a source file has in fact been deleted. Measured on this
// repository, not reasoned about.
//
// Every predicate is deliberately inverted ("is EVERY changed path in this
// closed set of paths the job cannot read?"), never a positive trigger list of
// what someone thought of. An unclassified path is relevant by default and the
// full suite runs.
//
// Everything here fails closed (`false`, meaning "run the job"). No input —
// empty, quoted, absolute, unreadable, or malformed — answers `true` by
// accident. In this CLI the three `*_skip` outputs (`image_skip`,
// `backend_skip`, `web_skip`) are PR-only (`eventName === "pull_request"`);
// `ci.yml`'s `changes` step also short-circuits all four outputs (including
// `docs_only`) to `false` off `pull_request`.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Documentation is a closed table, not a chain of conditions. A prefix rule ends
// in `/` so `docsomething/x.cs` cannot match `docs/`.
//
// `specs/` is NOT in this table, and that is deliberate. `web/src/routes/helpGlossary.test.ts`
// reads `../specs/product/GLOSSARY.md` and fails when a spec term is renamed out
// from under the in-app glossary (#657), and that test runs in `web-tests`.
const DOCUMENTATION_PREFIXES = ["docs/", ".github/ISSUE_TEMPLATE/"];
const DOCUMENTATION_FILES = new Set(["LICENSE", ".github/pull_request_template.md"]);

// Only a ROOT `*.md` is documentation. `web/README.md` sits next to the code it
// describes and nothing proves a change there cannot matter to the web job.
function isRootMarkdown(path) {
  return !path.includes("/") && path.endsWith(".md");
}

// A path git could not hand over verbatim is not classifiable here. git quotes a
// path containing a non-ASCII or control character (`"docs/r\303\251sum\303\251.md"`)
// under the default core.quotePath, and this classifier does not unquote it: an
// unclassifiable path is code.
function isSuspicious(path) {
  return (
    path !== path.trim() ||
    path.startsWith('"') ||
    path.startsWith("/") ||
    path.includes("\\") ||
    path.split("/").includes("..")
  );
}

export function isDocumentation(path) {
  if (typeof path !== "string" || path === "" || isSuspicious(path)) return false;
  if (DOCUMENTATION_FILES.has(path)) return true;
  if (DOCUMENTATION_PREFIXES.some((prefix) => path.startsWith(prefix))) return true;
  return isRootMarkdown(path);
}

// `every` over an empty array is `true`, which is the wrong answer: no paths means
// the diff could not be computed, so the explicit empty check is load-bearing.
export function isDocsOnly(paths) {
  if (!Array.isArray(paths) || paths.length === 0) return false;
  return paths.every(isDocumentation);
}

// Closed set of paths that cannot reach the container image (#782).
// `specs/`, `tests/` and `tools/` cannot reach the Dockerfile build context.
const NON_IMAGE_PREFIXES = [
  "docs/",
  "specs/",
  "product-model/",
  "graphify-out/",
  "tests/",
  "tools/",
  ".githooks/",
  ".claude/",
  ".codex/",
  ".pi/",
  ".hermes/",
  ".agents/",
  ".github/ISSUE_TEMPLATE/",
];
const NON_IMAGE_FILES = new Set(["LICENSE", ".github/pull_request_template.md"]);

export function isNonImage(path) {
  if (typeof path !== "string" || path === "" || isSuspicious(path)) return false;
  if (NON_IMAGE_FILES.has(path)) return true;
  if (NON_IMAGE_PREFIXES.some((prefix) => path.startsWith(prefix))) return true;
  return isRootMarkdown(path);
}

// Only a pull request may skip the image. A push to `main` that skipped it would
// publish no `:sha-` image for that commit, and per #351 a release drafted there
// can never be promoted — the same hazard that keeps all `*_skip` flags PR-only.
export function isImageSkippable(paths, eventName) {
  if (eventName !== "pull_request") return false;
  if (!Array.isArray(paths) || paths.length === 0) return false;
  return paths.every(isNonImage);
}

// Closed set of paths that cannot affect `integration-tests` or `build-and-test`
// (#1654). Non-DB tracked-file sweeps (ContainerImagePinTests,
// SchemaDocsPortabilityTests, SolutionItemTests, TenancyDocsFreshnessTests,
// FileSizeLimitTests, OwnerGraceWriterTests, ProductModelTargetLinksTests) run
// unconditionally in `tests` (`Tests (application)`).
//
// Deliberately omitted (always run backend): `src/`, `tests/`, `docs/schema/`
// (SchemaDocsTests + schema-docs/generate.sh), `docs/security/`
// (SecondFactorTestScope reads log-redaction-policy.md), `tools/schema-docs/`,
// `web/src/test/otpauth-worst-case.txt` (TwoFactorPrimitivesTests),
// `Cluckwork.slnx`, `Directory.Build.props`, `Directory.Packages.props`,
// `global.json`, `.editorconfig`, `.tbls.yml`, `aspire.config.json`, `.config/`,
// `.github/workflows/`, `.github/scripts/`, `.github/aspire-bundle.fingerprint`,
// `.github/nuget.lockfix.config`, `.github/security-exceptions.json`, and any
// unknown path.
// Explicit `docs/` and `tools/` subdirectories ensure any new subdirectory fails
// closed until explicitly classified.
const NON_BACKEND_EXCLUDED = new Set(["web/src/test/otpauth-worst-case.txt"]);
const NON_BACKEND_PREFIXES = [
  "web/",
  "docs/decisions/",
  "docs/designs/",
  "docs/images/",
  "docs/plans/",
  "docs/runbooks/",
  "docs/superpowers/",
  "specs/",
  "product-model/",
  "graphify-out/",
  "deploy/",
  "tools/agent-guard/",
  "tools/coverage/",
  "tools/docs/",
  "tools/mcp/",
  "tools/module-move/",
  "tools/oauth/",
  "tools/simulation/",
  "tools/style/",
  "tools/test-timing/",
  "tools/verify/",
  ".githooks/",
  ".claude/",
  ".codex/",
  ".pi/",
  ".hermes/",
  ".agents/",
  ".github/ISSUE_TEMPLATE/",
];
const NON_BACKEND_FILES = new Set([
  "LICENSE",
  ".github/pull_request_template.md",
  ".github/AGENTS.md",
  ".github/CODEOWNERS",
  ".github/dependabot.yml",
  ".github/actionlint.yaml",
  ".graphifyignore",
  ".nvmrc",
  "docs/README.md",
  "docs/architecture.md",
  "docs/releasing.md",
]);

export function isNonBackend(path) {
  if (typeof path !== "string" || path === "" || isSuspicious(path)) return false;
  if (NON_BACKEND_EXCLUDED.has(path)) return false;
  if (NON_BACKEND_FILES.has(path)) return true;
  if (NON_BACKEND_PREFIXES.some((prefix) => path.startsWith(prefix))) return true;
  return isRootMarkdown(path);
}

export function isBackendSkippable(paths, eventName) {
  if (eventName !== "pull_request") return false;
  if (!Array.isArray(paths) || paths.length === 0) return false;
  return paths.every(isNonBackend);
}

// Closed set of paths that cannot affect `web-checks`, `web-tests`, or `web`
// (#1654).
//
// Deliberately omitted (always run web): `web/`, `specs/` (helpGlossary.test.ts),
// `tools/simulation/` & `tools/verify/` (styles.harness-selectors.test.ts and
// harness/capture/totp self-tests in web-checks), `tools/agent-guard/` & `.pi/`
// (pi_extension_test.mjs), `Cluckwork.slnx` (lockfix.test.mjs), `.gitignore`
// (capture-build.test.mjs), `.nvmrc`, `.github/scripts/`,
// `.github/security-exceptions.json`, `.github/workflows/`, and any unknown path.
const NON_WEB_PREFIXES = [
  "src/",
  "tests/",
  "deploy/",
  "docs/",
  "product-model/",
  "graphify-out/",
  "tools/schema-docs/",
  "tools/coverage/",
  "tools/docs/",
  "tools/mcp/",
  "tools/module-move/",
  "tools/oauth/",
  "tools/style/",
  "tools/test-timing/",
  ".config/",
  ".githooks/",
  ".claude/",
  ".codex/",
  ".hermes/",
  ".agents/",
  ".github/ISSUE_TEMPLATE/",
];
const NON_WEB_FILES = new Set([
  "LICENSE",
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
]);

export function isNonWeb(path) {
  if (typeof path !== "string" || path === "" || isSuspicious(path)) return false;
  if (NON_WEB_FILES.has(path)) return true;
  if (NON_WEB_PREFIXES.some((prefix) => path.startsWith(prefix))) return true;
  return isRootMarkdown(path);
}

export function isWebSkippable(paths, eventName) {
  if (eventName !== "pull_request") return false;
  if (!Array.isArray(paths) || paths.length === 0) return false;
  return paths.every(isNonWeb);
}

export function parsePaths(stdin) {
  if (typeof stdin !== "string") return [];
  return stdin.split("\n").map((line) => line.replace(/\r$/, "")).filter((line) => line !== "");
}

function main() {
  let docsOnly = false;
  let imageSkip = false;
  let backendSkip = false;
  let webSkip = false;
  try {
    // readFileSync over fd 0 rather than an async iterator over process.stdin:
    // the synchronous read surfaces an unreadable stdin as a throw (EISDIR on a
    // directory fd, EAGAIN on some TTYs), which is the failure the catch below
    // exists for and which the test suite can therefore actually provoke.
    const paths = parsePaths(readFileSync(0, "utf8"));
    const eventName = process.env.GITHUB_EVENT_NAME;
    docsOnly = isDocsOnly(paths);
    imageSkip = isImageSkippable(paths, eventName);
    backendSkip = isBackendSkippable(paths, eventName);
    webSkip = isWebSkippable(paths, eventName);
  } catch (err) {
    console.error(`changed-paths: could not read the changed paths, treating the change as code — ${err.message}`);
    docsOnly = false;
    imageSkip = false;
    backendSkip = false;
    webSkip = false;
  }
  console.error(docsOnly ? "changed-paths: documentation only" : "changed-paths: contains code");
  console.error(imageSkip ? "changed-paths: cannot reach the image" : "changed-paths: image is affected");
  console.error(backendSkip ? "changed-paths: cannot affect backend build/integration" : "changed-paths: backend is affected");
  console.error(webSkip ? "changed-paths: cannot affect web checks/tests" : "changed-paths: web is affected");
  console.log(`docs_only=${docsOnly}`);
  console.log(`image_skip=${imageSkip}`);
  console.log(`backend_skip=${backendSkip}`);
  console.log(`web_skip=${webSkip}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
