// Classify a pull request's changed paths as documentation-only and as
// image-skippable (#782). Run with
// `git diff --no-renames --name-only origin/main...HEAD | node .github/scripts/changed-paths.mjs`,
// which writes `docs_only=true|false` and `image_skip=true|false` in
// $GITHUB_OUTPUT format on stdout. The event name comes from $GITHUB_EVENT_NAME,
// which Actions sets for every step.
//
// `--no-renames` is part of the contract, not a preference. `diff.renames`
// defaults to true, and with detection on `--name-only` prints ONLY a rename's
// destination — so `git mv src/Cluckwork.Domain/Common/Result.cs docs/Result.cs`
// arrives here as the single path `docs/Result.cs` and classifies as
// documentation while a source file has in fact been deleted. Measured on this
// repository, not reasoned about.
//
// The question is deliberately inverted. It is NOT "which jobs does this change
// need", which is a hand-maintained list of what someone thought of, and is the
// shape `AGENTS.md`'s guard rules tell you to avoid. It is "does this pull
// request contain literally nothing but documentation", so a path nobody has
// classified is code by default and the full suite runs.
//
// Everything here fails closed, meaning `false`, meaning "run everything". There
// is no input — empty, quoted, absolute, unreadable, malformed — that answers
// `true` by accident. A wrong `false` costs four minutes of runner time; a wrong
// `true` skips the image build and smoke test on a change that needed them.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Documentation is a closed table, not a chain of conditions. A prefix rule ends
// in `/` so `docsomething/x.cs` cannot match `docs/`.
//
// `specs/` is NOT in this table, and that is deliberate. `web/src/routes/helpGlossary.test.ts`
// reads `../specs/product/GLOSSARY.md` and fails when a spec term is renamed out
// from under the in-app glossary (#657), and that test runs in the `web` job —
// one of the two jobs this classifier skips. A specs-only pull request would
// therefore skip the guard written to police specs-only pull requests. Carving
// out that one file instead would leave nothing to notice when a second web test
// starts reading a second specs path, so the whole directory is code.
const DOCUMENTATION_PREFIXES = ["docs/", ".github/ISSUE_TEMPLATE/"];
const DOCUMENTATION_FILES = new Set(["LICENSE", ".github/PULL_REQUEST_TEMPLATE.md"]);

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

// A second, WIDER closed set: paths that cannot reach the container image.
// `image_skip` answers "does this pull request touch nothing the Dockerfile
// reads", which is a different question from `docs_only` and deliberately a
// different set. `specs/` is CODE for `docs_only` (the `web` job reads
// GLOSSARY.md) but cannot reach the image, so it is non-image here; `tests/`
// and `tools/` are non-image because neither is copied into the build context
// the Dockerfile uses.
//
// Inverted and fail-closed in the same way as `isDocumentation`: every path
// must be non-image, an unclassified path is image-relevant, and no input
// answers `true` by accident. A wrong `false` costs one image build; a wrong
// `true` skips the boot smoke test on a change that needed it.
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
  ".specify/",
  ".github/ISSUE_TEMPLATE/",
];
const NON_IMAGE_FILES = new Set(["LICENSE", ".github/PULL_REQUEST_TEMPLATE.md"]);

export function isNonImage(path) {
  if (typeof path !== "string" || path === "" || isSuspicious(path)) return false;
  if (NON_IMAGE_FILES.has(path)) return true;
  if (NON_IMAGE_PREFIXES.some((prefix) => path.startsWith(prefix))) return true;
  return isRootMarkdown(path);
}

// Only a pull request may skip the image. A push to `main` that skipped it would
// publish no `:sha-` image for that commit, and per #351 a release drafted there
// can never be promoted — the same hazard that keeps `docs_only` PR-only.
export function isImageSkippable(paths, eventName) {
  if (eventName !== "pull_request") return false;
  if (!Array.isArray(paths) || paths.length === 0) return false;
  return paths.every(isNonImage);
}

export function parsePaths(stdin) {
  if (typeof stdin !== "string") return [];
  return stdin.split("\n").map((line) => line.replace(/\r$/, "")).filter((line) => line !== "");
}

function main() {
  let docsOnly = false;
  let imageSkip = false;
  try {
    // readFileSync over fd 0 rather than an async iterator over process.stdin:
    // the synchronous read surfaces an unreadable stdin as a throw (EISDIR on a
    // directory fd, EAGAIN on some TTYs), which is the failure the catch below
    // exists for and which the test suite can therefore actually provoke.
    const paths = parsePaths(readFileSync(0, "utf8"));
    docsOnly = isDocsOnly(paths);
    imageSkip = isImageSkippable(paths, process.env.GITHUB_EVENT_NAME);
  } catch (err) {
    console.error(`changed-paths: could not read the changed paths, treating the change as code — ${err.message}`);
    docsOnly = false;
    imageSkip = false;
  }
  console.error(docsOnly ? "changed-paths: documentation only" : "changed-paths: contains code");
  console.error(imageSkip ? "changed-paths: cannot reach the image" : "changed-paths: image is affected");
  console.log(`docs_only=${docsOnly}`);
  console.log(`image_skip=${imageSkip}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
