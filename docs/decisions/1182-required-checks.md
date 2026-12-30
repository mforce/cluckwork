# Require seven CI checks on `main`, tested against the latest `main` (#1182)

> **Rule** — the one-paragraph version lives in [`.github/AGENTS.md`](../../.github/AGENTS.md);
> this file is the relocated rationale (what shipped, why the short version was
> insufficient, what not to break).

**Status:** accepted
**Date:** 2026-10-10

## What happened

#1162 merged with green CI and turned `main` red. Its CI had run against a
`main` from before #1155, which enabled the react-hooks ESLint rules. After the
merge, `main` at `3e879b0c` had two `react-hooks/exhaustive-deps` errors in
`web/src/components/ExpandedLayRate.tsx`, and every open PR's
"Web typecheck, test, and build" job failed with it until #1176 fixed them.
GitHub reported #1162 as mergeable, but that only meant it had no conflicts.
`main` had no required status checks, so nothing required the PR to be tested
against the `main` it landed on.

The first version of the ruleset required eight checks, including
`Image build + smoke test (amd64)` and `Image build + smoke test (arm64)`.
Review found that a documentation-only PR never reports those two names. The
`image` job's job-level `if:` skips the matrix before its names expand, so the
skipped job reports one check literally named
`Image build + smoke test (${{ matrix.arch }})`
([run 37552204234](https://github.com/mforce/cluckwork/actions/runs/37552204234)).
Every docs-only PR would have waited at "Expected" forever. The two arch names
were removed from the ruleset on 2026-10-10, leaving six checks, and `ci.yml`
gained a summary job with a stable name.

## The rule

The ruleset "Main required checks" (id 24852475) applies to the default branch,
with "require branches to be up to date before merging" on. Its end state is
seven checks, each pinned to the GitHub Actions app (`integration_id` 15368):

- `Build, audit and schema docs`
- `Tests (domain)`, `Tests (application)`, `Tests (apphost)`, `Tests (integration)`
- `Web typecheck, test, and build`
- `Image build + smoke test`

The seventh is added to the ruleset only after the PR that creates the
`image-summary` job merges. Requiring it earlier would block every PR whose
base lacks the job, because none of them can report it.

`Image build + smoke test` is the `image-summary` job. It needs `changes` and
`image`, runs under `always()`, and passes only when `image` succeeded on every
leg, or when `image` was skipped and `changes` answered `docs_only=true` (the PR
is documentation only) or `image_skip=true` (every changed path is one the
container image cannot read). A skip for any other reason, a cancellation or a
failure fails it. It is not in `publish.needs`, which already waits on `image`.

`image-summary`, `integration-summary` (amended by #1653 below), and `web`
(amended by #1656 below) are the only summary-style jobs that may be required. The
classifier's self-test is not: it moved to
`.github/workflows/ci-scripts-tests.yml`, which is path-filtered, and a required
check from a path-filtered workflow waits at "Expected" forever on a PR outside
the filter. It still paints the PR red on the runs where it does run, which is
all it needs to do ([#782](782-ci-job-gating.md)).

All seven are `ci.yml` jobs. The names live in the ruleset, not in this
repository. Renaming a job's `name:` or a matrix value one of them matches
(`matrix.group`), or adding an `on.pull_request.paths` filter to `ci.yml`,
leaves a required check stuck at "Expected", and then no PR can merge. Such a
change MUST update the ruleset in the same PR. Read it with
`gh api repos/mforce/cluckwork/rulesets/24852475`.

Strict mode is the point. A PR must merge `main` again whenever `main` moves,
so its checks always ran against the `main` it lands on. Update the branch with
a merge commit from `origin/main`, never a force-push.

## Why not the obvious alternative

The obvious move is to require every check CI reports. These must stay out:

- **A path-filtered workflow's checks.** A PR outside the filter never runs
  them, so a required one waits at "Expected" forever. `e2e-smoke.yml` was the
  example until 2026-12-07, when its pull-request trigger became a nightly run
  ([277](277-spa-e2e.md)); any workflow that adds `on.pull_request.paths`
  carries the same hazard. This is the hazard [#782](782-ci-job-gating.md)
  records for `on.pull_request.paths`.
- **A matrix job that a job-level `if:` can skip.** Skipped, it reports one
  unexpanded name, not its per-leg names, so a required leg name never appears.
  This is why `Image build + smoke test (amd64)` and `(arm64)` cannot be
  required. Any future matrix job like that needs the same summary-job pattern
  before it can be required.
- **`Classify the changed paths`.** It is `continue-on-error`, so its reported
  result says nothing; requiring it guards nothing.
- **A code-scanning check.** The repo runs no code-scanning workflow: CodeQL was
  removed on 2026-12-07
  ([#146 amendment](146-ci-security-gates.md#amendment-2026-12-07-codeql-removed)).
  While it existed it was advisory, never a required check, and a check that
  reports nothing on a repo without Code Security can only wait at "Expected".

A non-matrix job skipped by `if:` does report its own name as skipped, and a
skipped job satisfies a required check. That is why `Web typecheck, test, and
build` can be required although #782 skips it on documentation-only PRs. The
`Tests (...)` matrix has no job-level `if:`, so its legs always report their
names.

The `integration_id` pin rejects a same-named status or check from any other
identity, such as a personal access token. It does not authenticate a
particular workflow. Every workflow's `GITHUB_TOKEN` acts as the GitHub Actions
app, so a workflow granted `statuses: write` could post a same-named status
that the pin accepts. No workflow grants `statuses: write` today, every
workflow declares its own `permissions:`, and the repository's default token
permission is read. Review is what keeps it that way.

A merge queue would also test each PR against the `main` it lands on, without
the manual merge of `main`. It was not chosen for now; strict mode needs no
workflow change.

## What this does NOT cover

- **Reviews.** `main` still requires zero approving reviews. The release
  token's ability to approve a PR stays inert: an approval cannot satisfy a
  status check ([#351](351-releases.md)).
- **Hotfix lines.** The ruleset targets only the default branch. A
  `release/vX.Y.x` branch keeps the two release rulesets and requires no
  checks.
- **The release PR.** It is opened with the App token, so it gets CI and can
  satisfy the checks (#351). Like any PR, it must be up to date with `main`.

## How it is enforced

GitHub enforces the ruleset at merge time. **Nothing in this repository can see
the ruleset**, so no test fails when a `ci.yml` change breaks a required name;
it relies on review. The symptom is a PR whose checks all pass but whose merge
box still waits on a check named in the ruleset.

## Amendment 2026-12-29: `integration-summary` holds `Tests (integration)` (#1653)

When `Tests (integration)` split into 4 parallel shards in `integration-tests`,
`ci.yml` added a second required summary job, `integration-summary`, with
`name: Tests (integration)` so ruleset `24852475` keeps its exact seven check
names without requiring four separate shard names.

Unlike `image-summary`, integration tests are never skippable on any PR or
event: `integration-summary` needs `[integration-tests]`, runs under
`if: ${{ always() }}`, and exits 0 ONLY when
`needs.integration-tests.result == 'success'` (failing closed on `failure`,
`cancelled`, `skipped`, or empty). Like `image-summary`, it is not in
`publish.needs`, which waits directly on `integration-tests`.
`.github/scripts/integration-shard.test.mjs` pins `integration-summary`'s exact
name, trigger, `needs`, and bash exit codes across all outcomes.

## Amendment (2026-12-29): `web` adopts the summary-job pattern (#1656)

#1656 split the web pipeline into `web-checks` (lint, audits, pure-Node
self-tests, build and service-worker verification) and a 2-shard `web-tests`
matrix (`matrix.shard` 1/2 and 2/2), both gated by `docs_only != 'true'`. As
with `image`, a skipped matrix reports an unexpanded leg name rather than its
per-shard names, so `web` (`Web typecheck, test, and build`) adopts the same
`always()` summary-job pattern: on `docs_only=true` with both upstream jobs
skipped it exits 0 without checking out or installing dependencies; on any
failure, cancellation or unexpected skip it fails closed; and when both
upstream jobs succeed it normalizes foreign checkout paths across both Vitest
V8 coverage blobs (`.github/scripts/web-coverage-blobs.mjs`), merges them, and
enforces every threshold in `web/vite.config.ts`. Unlike `image-summary`, `web`
stays in `publish.needs` alongside `web-checks` and `web-tests` because `web`
owns the merged coverage gate. The required check name in ruleset `24852475`
stays `Web typecheck, test, and build` with no ruleset change.

## Amendment (2026-12-30): PR-only `backend_skip` and `web_skip` gates (#1654)

All seven required check names in ruleset `24852475` stay unchanged:

- `integration-summary` (`Tests (integration)`) now declares
  `needs: [changes, integration-tests]` and exits 0 when `integration-tests`
  succeeded OR when `integration-tests` was skipped with `BACKEND_SKIP=true`,
  failing closed on every other outcome.
- `build-and-test` (`Build, audit and schema docs`) is a non-matrix job gated on
  `!cancelled() && needs.changes.outputs.backend_skip != 'true'`; skipped
  non-matrix jobs report their own name as `skipped` and satisfy ruleset
  `24852475` directly.
- `web` (`Web typecheck, test, and build`) now accepts a skipped
  `web-checks`/`web-tests` pair when `DOCS_ONLY=true || WEB_SKIP=true`, failing
  closed on every other outcome.
- `tests` (`domain`, `application`, `apphost`) keeps no job-level `if:` so its
  three required matrix leg names always report and `Tests (application)` runs
  every tracked-file sweep on every PR.

## Amendment (2026-12-30): `image` split into `image-amd64` and non-PR `image-arm64` (#1661)

`image` is split into two non-matrix jobs (`image-amd64` and `image-arm64`),
keeping the required check name `Image build + smoke test` (`image-summary`) in
ruleset `24852475` unchanged:

- `image-summary` now declares `needs: [changes, image-amd64, image-arm64]`
  under `if: ${{ always() }}`, and exits 0 only when both jobs succeeded, OR on
  `pull_request` when `image-arm64` was skipped and `image-amd64` either
  succeeded or was skipped with `DOCS_ONLY=true` or `IMAGE_SKIP=true`. Any
  failure, cancellation, or skip off `pull_request` fails closed.
- `image-summary` stays outside `publish.needs`, which waits directly on both
  `image-amd64` and `image-arm64`. `.github/scripts/changed-paths.test.mjs`
  pins the split jobs, `publish.needs`, and `image-summary`'s executed bash
  truth table.
