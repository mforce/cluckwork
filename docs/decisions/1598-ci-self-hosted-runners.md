# Move heavy CI jobs to self-hosted x64 runners behind fail-closed switches (#1598)

> **Rule** — the one-paragraph version lives in [`.github/AGENTS.md`](../../.github/AGENTS.md);
> this file is the relocated rationale (what shipped, why the short version was
> insufficient, what not to break).

**Status:** accepted
**Date:** 2026-12-15
**No incident** — forward-looking cost and security boundary record (no defect shipped).

## What happened

Heavy `ci.yml` jobs (`tests`, `build-and-test`, `web`, and the `amd64` leg of `image`) consumed most of the repository's GitHub-hosted Actions minutes. Four self-hosted Linux x64 runners sharing one persistent host were provisioned with the labels `self-hosted`, `Linux`, `X64`, `cluckwork-x64` (and `cluckwork-image` on one runner so only one container image build runs at a time).

Moving jobs onto persistent self-hosted runners introduces three hazards that GitHub-hosted ephemeral VMs hide:

1. **Release-image trust boundary.** `publish` loads the verified image artifacts from `image`, assembles the multi-arch index, and signs the digest with the branch line's cosign key ([#351](351-releases.md)). If `image` built release bytes on a persistent runner that also runs pull-request code, a compromised PR job could tamper with release image bytes.
2. **Untrusted PR code and outages.** Fork pull requests and unreviewed Dependabot pull requests execute restore targets, npm lifecycle scripts, analyzers, tests, and Docker builds with access to the runner user and Docker daemon. If the self-hosted host goes offline, required checks ([#1182](1182-required-checks.md)) queue forever and block every PR.
3. **Persistence and 4-way concurrency.** Up to four runners share one Linux user, one `$HOME`, one `/tmp`, and one Docker daemon. Concurrent jobs previously raced on `~/.aspire`, `~/.nuget/packages`, `~/.npm`, shared `.NET` build servers, `/tmp/.buildx-cache*`, `ci-builder`, leaked drift-guard temp directories, and a fixed loopback port `8080`.

## The rule

In `.github/workflows/ci.yml`:

- `tests` (all four matrix legs), `build-and-test`, and `web` select `[self-hosted, Linux, X64, cluckwork-x64]` only when repository variable `CI_USE_SELF_HOSTED == 'true'` AND either (a) `github.event_name` is `'push'` or `'workflow_dispatch'`, or (b) `github.event_name == 'pull_request'` from the same repository (`github.repository != '' && github.event.pull_request.head.repo.full_name == github.repository`) and either `CI_USE_SELF_HOSTED_DEPENDABOT == 'true'` or none of the three Dependabot indicators match (`github.actor`, `github.event.pull_request.user.login`, `startsWith(github.head_ref, 'dependabot/')`, each requiring a non-empty value). Every other combination fails closed to `ubuntu-26.04`.
- `image` (`amd64` leg) selects `[self-hosted, Linux, X64, cluckwork-image]` only on `pull_request` under the same `CI_USE_SELF_HOSTED`, same-repository, and Dependabot checks. On `push`, `workflow_dispatch`, and every other event (and always on `arm64`), `image` fails closed to `matrix.runner` (`ubuntu-26.04` / `ubuntu-26.04-arm`). **The image that `publish` signs is never built on a self-hosted runner.**
- `changes`, `aspire-fingerprint`, `dependency-review`, `image-summary`, `publish`, `image` (`arm64`), and every other workflow file stay on GitHub-hosted runners. Job IDs, `name:` values, and matrix leg names stay unchanged so required checks ([#1182](1182-required-checks.md)) remain valid.
- Every moved job stays self-contained on both runner kinds: `build-and-test` installs Node via `actions/setup-node@v7` for `vuln-gate.mjs`; `.NET` jobs isolate `NUGET_PACKAGES`, `ASPIRE_HOME`, and `AspireCliBundlePath` under `runner.temp` (keying the Aspire bundle cache by a hash of `RUNNER_TEMP` so symlinks never cross runners), and disable persistent `.NET`/MSBuild/VBCSCompiler build servers; `web` isolates `npm_config_cache` under `runner.temp`; `image` cleans `/tmp/.buildx-cache*` before restoring cache (preserving cache sharing with `e2e-smoke.yml`), removes `ci-builder` and ephemeral `.pem` files on teardown, traps drift-guard temp dirs, and binds an ephemeral loopback port (`127.0.0.1:0:8080`).

## Why not the obvious alternatives

- **Hardcode self-hosted labels without a repository variable.** When the self-hosted host is offline, every required check queues forever; switching back to GitHub-hosted runners would require bypassing the `Main required checks` ruleset to merge a revert PR. With `CI_USE_SELF_HOSTED`, switching back is a single repository variable change with zero PRs.
- **Pass runner labels directly inside a repository variable (`fromJSON(vars.X)`).** A typo in the variable breaks workflow scheduling globally and prevents static verification that `image` can never pick a self-hosted runner off `pull_request`. A boolean `'true'` gate keeps the runner labels literal inside `ci.yml`.
- **Rely on `vars` being empty on fork pull requests.** GitHub's `vars` documentation does not guarantee fork or Dependabot exclusion as a security contract; checking `github.event.pull_request.head.repo.full_name == github.repository` explicitly keeps forks on GitHub-hosted runners regardless of `vars` behavior.
- **Check only `github.actor == 'dependabot[bot]'`.** `dependabot-lockfix.yml` pushes refreshed lock files to `dependabot/nuget/**` branches with the GitHub App token, re-triggering CI with the App bot as `github.actor`. Checking `github.actor`, `github.event.pull_request.user.login`, and `startsWith(github.head_ref, 'dependabot/')` catches both the initial run and lockfix re-runs.
- **Move `/tmp/.buildx-cache` under `runner.temp`.** `e2e-smoke.yml` shares the `image-layers-` cache key at `/tmp/.buildx-cache`. Keeping `/tmp/.buildx-cache` and clearing it before `actions/cache@v6` restores preserves cache sharing without editing `e2e-smoke.yml`; only one runner carries `cluckwork-image`, so concurrent `image` jobs cannot race on `/tmp/.buildx-cache`.

## What this does NOT cover

- **Test-gate trust on `main` and `release/v*.*.x`.** `tests`, `build-and-test`, and `web` run on the self-hosted `cluckwork-x64` runners on `push` and `workflow_dispatch` when `CI_USE_SELF_HOSTED == 'true'`. Because that same host runs trusted pull-request code, a compromised PR job that persisted on the host could make a failing `main` test gate pass before `publish` runs. It **cannot** modify the container image bytes that `publish` signs, because `image` on `push` and `workflow_dispatch` and `publish` itself always run on GitHub-hosted runners.
- **Host maintenance and capacity.** OS package installation (`.NET` native libraries, `xz-utils`, `openssl`, `python3`, `zstd`), periodic Docker disk pruning, shared tool-cache layout, and memory sizing across four concurrent jobs belong to the runner host configuration outside this repository.
- **Runner label drift outside GitHub.** No repository test can inspect live self-hosted runner labels registered in GitHub settings; review and host setup hold that `cluckwork-image` is assigned to at most one runner and carries its job-start cleanup hook.

## How it is enforced

[`.github/scripts/release-runner-isolation.test.mjs`](../../.github/scripts/release-runner-isolation.test.mjs), run by `node --test` in `.github/workflows/ci-scripts-tests.yml` on every push and pull request touching `ci.yml` or `.github/scripts/**`. It reuses `workflow-yaml.mjs`, discovers `publish` and every job uploading an artifact `publish` downloads, evaluates `runs-on` with a fail-closed expression evaluator, and asserts:

- `publish` and every artifact-producing job resolve to a GitHub-hosted runner on every non-`pull_request` event and every combination of both variables;
- every moved job resolves to a GitHub-hosted runner on fork pull requests (external fork, deleted fork, or empty repository) for every value of both variables;
- every moved job resolves to a GitHub-hosted runner on Dependabot pull requests (each of the three identifying clauses and empty identity fields independently) unless both `CI_USE_SELF_HOSTED` and `CI_USE_SELF_HOSTED_DEPENDABOT` are `'true'`;
- every job resolves to a GitHub-hosted runner whenever `CI_USE_SELF_HOSTED` is unset or `'false'`;
- `ci-scripts-tests.yml` triggers on `ci.yml` and `.github/scripts/**` and runs `release-runner-isolation.test.mjs` unconditionally.
