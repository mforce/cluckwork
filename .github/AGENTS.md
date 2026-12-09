# AGENTS.md: `.github/`

Rules for CI, releases and deployment. Read the [root guide](../AGENTS.md) and [release runbook](../docs/releasing.md). → [Release design](../docs/decisions/351-releases.md)

## Workflow rules

- Pin third-party Actions to a full commit SHA with a trailing `# vX.Y.Z` comment. `actions/*` and `github/*` may use major-version tags. → [CI security gates](../docs/decisions/146-ci-security-gates.md)
- Use a specific runner label such as `ubuntu-26.04`.
- Only a PR can skip `web` and `image`. `web` skips on `docs_only`; `image` skips on `docs_only` OR `image_skip`, a wider closed set of paths the container image cannot read (`specs/` is code for `docs_only` and non-image). Always run `build-and-test`. Keep `changes` on `continue-on-error: true`, its self-test in `.github/workflows/ci-scripts-tests.yml` (path-filtered, so never required), and every skip condition `!cancelled() && … != 'true'` so a missing verdict still runs CI. `image-summary` accepts a skipped `image` only for those two verdicts. The [classifier tests](scripts/changed-paths.test.mjs) cover both path sets, the `ci.yml` wiring and rename handling. → [CI job gating](../docs/decisions/782-ci-job-gating.md)
- Update the [Main required checks ruleset](https://github.com/mforce/cluckwork/rules/24852475) in the same PR if you rename a required job or matrix leg, or add a PR path filter to `ci.yml`. Require a summary job for a skippable matrix. Keep path-filtered workflows and `Classify the changed paths` out of required checks, and never require a code-scanning check: there is no CodeQL workflow since the [2026-12-07 amendment](../docs/decisions/146-ci-security-gates.md#amendment-2026-12-07-codeql-removed). Never grant `statuses: write`. Merge current `origin/main` into a stale PR branch. → [Required checks](../docs/decisions/1182-required-checks.md)
- Keep `fail-fast: true` for the `tests` matrix. Keep `if:` and `continue-on-error` off it. Check scheduling in the workflow. The project inventory test checks the list of projects. → [Test matrix](../docs/decisions/775-ci-test-matrix.md)
- A new restore input goes into the Dockerfile restore layer, the CI drift guard and every path filter that names `Directory.Packages.props`.
- For a conflicting Dependabot NuGet PR after lockfix commits, use `@dependabot recreate`. Rebase and branch update cannot resolve that conflict. → [issue #1410](https://github.com/mforce/cluckwork/issues/1410)
- Only the maintainer merges a Dependabot PR that changes `.github/aspire-bundle.fingerprint`, after reviewing the fingerprint diff. → [Lockfix design amendment](../docs/superpowers/specs/2026-07-25-dependabot-lockfix-design.md#amendment-2026-11-20-the-aspire-bundle-fingerprint-1453)

## Releases and image publishing (#351)

- Promote by retagging CI's artifact digest server-side. Keep `--prefer-index=false` for older releases and verify the digest again after retagging. Publish the draft release only after promotion. Add every release-gating job to `publish.needs`.
- Use the GitHub App token for release-please's PRs. Jobs that mint it need `permission-*` downscoping and `environment: { name: app-token, deployment: false }`. → [App token environment](../docs/decisions/351-releases.md#amendment-2026-10-08-the-app-secrets-live-in-the-app-token-environment-1131)
- Create both [hotfix rulesets](../docs/releasing.md#hotfix-releases) before any `release/vX.Y.x` branch. A branch name created before those rulesets stays untrusted. Promotion derives the source ref from the commit and version tag. Cherry-pick workflow fixes from `main` onto the release line. → [Hotfix design](../docs/decisions/351-releases.md#amendment-2026-10-07-hotfix-release-lines-and-one-digit-per-release)
- To force a version, follow the [commit override or merge-time procedure](../docs/releasing.md#forcing-a-version). A plain `Release-As:` footer in the branch or PR body is dropped. A commit override replaces the whole message for release-please.
- Build the image index from verified per-arch digests and verify it by digest. Keep the arm64 cache prefix outside the amd64 `image-layers-` restore prefix. → [Multi-arch images](../docs/decisions/995-multi-arch-images.md)
- Deploy by the index digest from `image.json.reference`. Verify the attestation with `--bundle-from-oci`, `--signer-workflow`, `--source-ref` and `--source-digest` from the [deploy runbook](../docs/releasing.md#deploying). Compare the version tag's digest to the verified reference.

  Promotion's artifact-origin check (this repository's `.github/workflows/ci.yml` on the derived source ref at the release commit, `push` or `workflow_dispatch`) and `--source-digest` attestation check protect against a leaked registry credential and against fork or non-CI artifacts substituting an older attested digest. Deploy verification also rejects attestations from an untrusted branch or another commit. A branch writer who can dispatch a workflow may also be able to replace the asset and move the tag to other attested bytes. Restrict branch and dispatch permissions or enforce immutable version tags. Changes merged into `main` or a release branch can produce valid attestations. Main branch protection and the Release Lines ruleset require PRs with zero approvals. Review these changes before merging.

  This is the canonical boundary. Apply corrections here, in the runbook and in the CI comment.
- Package visibility and the host's pull credential belong to the deployment repo.
