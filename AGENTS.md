# AGENTS.md: Cluckwork

Poultry egg-farm management system. Backend: .NET 11 (C#), layered DDD, Postgres via EF Core. Frontend: React 19 + Vite SPA in `web/`.

This file is the index and the rules that apply everywhere. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) for setup, tests, schema changes, commit messages and dependencies. Read [`docs/architecture.md`](docs/architecture.md) before you move middleware or add an aggregate state, and [`specs/product/GLOSSARY.md`](specs/product/GLOSSARY.md) before you name or model a domain concept. [`product-model/`](product-model/README.md) says what each action does today, who may do it and when it is refused. It can lag the code, and the code wins.

A `→` link points to the rule's decision record in [`docs/decisions/`](docs/decisions/). Read it before you change or work around the rule.

## Scoped rule files

Before you edit a path below, read its file, whether or not your harness loads it. A rule moves out of this file only when every path that can trigger it is listed with its file.

- `src/**`, `tests/**`, `tools/simulation/**`, `Dockerfile`, `deploy/**`, `.editorconfig`, `Directory.Build.props` → [`src/AGENTS.md`](src/AGENTS.md): module boundaries, data and tenancy, auth, boot guards, config callers, the single serving instance.
- `web/**` → [`web/AGENTS.md`](web/AGENTS.md): SPA text, help prose, styles, lint. Role-gated navigation also needs `src/AGENTS.md`.
- `src/Cluckwork.Infrastructure/Persistence/**`, `docs/schema/**`, `tools/schema-docs/**` → [`src/Cluckwork.Infrastructure/Persistence/AGENTS.md`](src/Cluckwork.Infrastructure/Persistence/AGENTS.md): migrations, reference data, schema docs.
- `.github/**`, `docs/releasing.md`, `deploy/**` → [`.github/AGENTS.md`](.github/AGENTS.md): workflows, Action pins, image publishing, releases.

## Layout

```
src/Cluckwork.Domain          aggregates, value objects (no deps)
src/Cluckwork.Application     handlers, repository interfaces, validators
src/Cluckwork.Infrastructure  EF Core, Identity, repositories, seeding, jobs
src/Cluckwork.Api             minimal-API endpoints, middleware, CLI verbs
src/Cluckwork.AppHost         Aspire local orchestration, dev only
src/Cluckwork.Analyzers       module-edge analyzer, never shipped
tests/                        Domain, Application, Api.IntegrationTests, AppHost
tools/simulation/             sim stack, k6, Playwright E2E (tools/simulation/ui)
```

## Build / test / run

- `dotnet build Cluckwork.slnx`. Warnings are errors.
- Run only the tests your change touches, with `--filter`. CI runs the full suite.
- Integration tests use real Postgres through Testcontainers, never SQLite. They need Docker.
- A new test project needs a leg in `ci.yml`'s `tests` matrix and a row in `SolutionTestProjectSplitTests`. A missing leg never runs and nothing fails. → [`775-ci-test-matrix.md`](docs/decisions/775-ci-test-matrix.md)

## Before you start

- Read the issue's comments as well as its body. Requirements and amendments land in comments.
- Do not copy issue state (open, closed, remaining) into these files. Use `gh issue view <n> --json state`.

## Writing a guard (a test that asserts an invariant)

A wrong guard is worse than none, because it looks safe. → [`407-writing-a-guard.md`](docs/decisions/407-writing-a-guard.md)

- Assert the invariant, not a message. A test that pins error text passes when the behavior breaks.
- Mutation first, claim second. Break the code the guard protects and watch the guard go red before you write "this catches X". Report the mutations in the PR.
- Walk everything and exclude deliberately. Never list the cases you thought of. Two misses of the same shape mean the method is wrong.
- Key a registry or allow-list by what the code declares about itself (attributes, interfaces, symbols, token hashes), never by where it sits (path or `file:line`). When a stable key can collide but a positional key could not, make the same guard assert uniqueness; otherwise one identity can excuse two queries. → [`859-typed-rule-registries.md`](docs/decisions/859-typed-rule-registries.md#allow-list-rows-carry-a-token-hash-1072)
- A walk that finds nothing must fail. Give it a floor.
- For a pinned or golden value, prove it is portable across machines.
- Prefer the boring guard.
- Run an adversarial pass before the first push: mutations, or a second agent told to refute the guard.
- When you add a registry entry (`CliDispatcher.Commands`, `ProcessRoles.OneShotVerbs`, `AuditActions`, an enum mirrored in `web/src/i18n/enums.ts`), grep `tests/` for the registry's name to find every guard that reads it. Do not rely on memory.
- Some guards check call-site syntax, for example `AuditVocabularyCoverageTests` on `IAuditWriter.WriteAsync`. Read the guard before you write the call.
- Some guards walk every tracked file (image pins, tenancy wording). They apply to a doc as soon as you commit it. Run them before you commit docs. If one rejects the content of a copied document, fix the source and copy it again; never edit the committed copy or allow-list it.

## Enforced rules

Read the linked check or find the named test for its exact scope, exceptions, and legacy baselines. When a correction repeats and the rule is only prose, add a check and a row here, or record why a check cannot hold it.

| Check | Enforced by | Runs in |
|---|---|---|
| Grant binding and deferred work on token-bearing Access contracts (#1522). See the [Access rules](src/AGENTS.md#enforced-rules-and-their-records) for callers of `ConsumeStepUpGrantAsync`. | `StepUpGrantCoverageTests` | Application tests, CI |
| Currency row source coverage, module registration, and probe order (#1488) | `CurrencyBoundRowSourceModelTests` | API integration test project, offline |
| React hooks (`rules-of-hooks`, `exhaustive-deps`, `refs` #1607), floating promises, async effects (#1155, #1190), and mounted flags cleared in passive effect cleanup (#1395). Clear flags read by async continuations in a `useLayoutEffect` cleanup. `react-hooks/refs` enforces no render-time ref reads or writes across all `web/src/**/*.{ts,tsx}` (prod and tests); `structure-rules.test.mjs` also checks `react-hooks/refs` across `web/src/` with inline disables ignored (`rules-of-hooks` and `exhaustive-deps` are not in that inline-off pass). Not caught by `react-hooks/refs`: a ref-reading function received through props or returned from another hook and called during render (the rule checks one component or hook at a time), and any component or hook the React Compiler bails out of (for example, a hoisted `function` declaration referenced before it is declared, or a ref access inside `try`/`finally`). | [ESLint config](web/lint/eslint.config.js), [structure tests](web/lint/structure-rules.test.mjs), and [frozen suppressions](web/lint/eslint-suppressions.json) | `npm run lint`, `node --test lint/*.test.mjs`, CI `web-checks` |
| Static API facade boundaries, bare `useTranslation` statements, and credentials-superseded literals (#1482). Follow the lint diagnostic for the replacement. Apply the facade to dynamic imports and `typeof import()` types too. | [ESLint](web/lint/eslint.config.js) and [structure tests](web/lint/structure-rules.test.mjs), which check these rules with inline disables ignored | `npm run lint`, `.githooks/pre-commit` on staged web source, CI `web-checks` |
| File size (#1153, #1223). Split files over 500 lines or tests over 1,500. The test also covers CSS and holds legacy files to their caps. | `FileSizeLimitTests` for tracked `.cs`, `.ts`, `.tsx` and `.css` in `src/`, `tests/` and `web/src/`; [ESLint `max-lines`](web/lint/eslint.config.js) for `web/src` TS and TSX | Application tests, web lint, CI |
| New UI strings without Help or glossary updates, glossary drift (#1194), and new `NOT_YET` deferrals. A PR body line `Docs-impact: none — <reason>` waives only the new-string and glossary-drift findings. See [UI changes](#ui-changes-screenshots-and-verification) for the command. | [Docs impact script](.github/scripts/docs-impact.mjs) | Docs impact workflow |
| Glossary coverage and pinned `NOT_YET` backlog (#1193) | [Glossary tests](web/src/routes/helpGlossary.test.ts) | Vitest, CI `web-tests` |
| New Babel parser, traverse, or core imports outside the two listed style walkers and stale exemptions (#1386) | [Babel walker test](web/src/babelWalkerRatchet.test.ts) | Vitest, CI `web-tests` |
| New syntax-only C# scanners and changed helper counts in legacy scanners (#1189). Explain any necessary increase in the PR. | `SpellingScannerRatchetTests` | Application tests, CI |
| Duplicate-key checks that bypass the helper, and invalid or unknown constraint names. Verify that the named constraint belongs to the table the caller writes. | [CW1005](src/Cluckwork.Analyzers/UniqueViolationAnalyzer.cs) and `UniqueViolationConstraintTests` | Build and Application tests, CI |
| Clock property references (including `nameof`) to `DateTime.Now`, `UtcNow` or `Today` and `DateTimeOffset.Now` or `UtcNow` outside `SystemClock` (#1592), in Domain, Application, Infrastructure and Api. AppHost does not load the analyzer, `TimeProvider.System` is not checked, and generated code and `#line hidden` spans are not analyzed. | [CW1006](src/Cluckwork.Analyzers/SystemClockAnalyzer.cs) | Build, CI |
| Direct password verification calls and method references to `UserManager<T>.CheckPasswordAsync` (including subclasses) and `IPasswordHasher<T>.VerifyHashedPassword` (including `PasswordHasher<T>` and custom implementations) outside `Cluckwork.Infrastructure.Modules.Access.Identity.PasswordVerificationService` in `Cluckwork.Infrastructure` (#1626), in Domain, Application, Infrastructure and Api. Nested types and look-alike assemblies are not exempt; reflection, generated code, `#line hidden` spans, and projects that do not reference `Cluckwork.Analyzers` (such as AppHost and tests) are not analyzed. | [CW1007](src/Cluckwork.Analyzers/PasswordVerificationAnalyzer.cs) and `PasswordVerificationAnalyzerTests` | Build and Application tests, CI |
| Backend type shape in `src/`: 8 constructor parameters, 10 interface members, and 1 file per type, with frozen legacy counts and exemptions in the test | `TypeShapeRatchetTests` | Application tests, CI |
| Tenant checks before detected two-factor and passkey writes. Review the account parameter and control flow even when these tests pass. | `TwoFactorOwnershipTests`, `PasskeyOwnershipTests` | Application tests, CI |
| Redundant EF foreign keys and stale exceptions | `RedundantForeignKeyModelTests` | Application tests, CI |
| `target:` links in `product-model/**/*.md` name an existing repository file (#1623). A floor of 400 target links fails when the walk finds fewer. | `ProductModelTargetLinksTests` | Application tests, CI |
| Unused C# imports (#1187) | IDE0005 in [`.editorconfig`](.editorconfig) | Build, CI |
| Agent Git and GitHub command restrictions and independent Git hook checks. See [Git workflow](#git--pr-workflow) for when they apply. | [Agent guard](tools/agent-guard/git_guard.py) and [Git hooks](.githooks/) | Enabled harnesses and Git hooks, with their tests in CI |
| `release-please.yml` `promote` guard (#1562): pins job keys, `if:`, `env:`, `permissions:`, the 8-step table, checkout `with:`, the cosign pin and keys, and the `PATH`-intercepted `git`/`curl`/`wget`/`gh` calls in the five stubbed steps. Not caught: an added branch name outside the finite ref parity table, absolute-path binaries, in-process `node`/`bash` network calls, unreached branches, or edits inside the stubbed tools' bodies; the full matrix is in the test and the YAML parser limits in [`workflow-yaml.mjs`](.github/scripts/workflow-yaml.mjs). | [Promote verify tests](.github/scripts/promote-verify.test.mjs) | `node --test`, CI `ci-scripts-tests` |
| Workflow runner isolation (#1598, #1661): walks every workflow YAML under `.github/workflows/` (floor: >=10 files, >=20 jobs) and asserts each job's runner label: GitHub-hosted `ubuntu-26.04`/`ubuntu-26.04-arm` by default, `image-arm64` pinned to plain `ubuntu-26.04-arm`, and the six `ci.yml` expression jobs (`tests`, `integration-tests`, `build-and-test`, `web-checks`, `web-tests`, `image-amd64`) routing to self-hosted only on same-repo pull requests, gated by `CI_USE_SELF_HOSTED` and `CI_USE_SELF_HOSTED_DEPENDABOT` (`web`, `integration-summary`, and `image-summary` stay on `ubuntu-26.04`, and retired `CI_USE_SELF_HOSTED_ARM64` and `matrix.*` are rejected fail-closed in `runs-on` expressions). Not caught: live GitHub runner-label configuration outside the repo, a YAML-escaped exclusion in `paths:`, or an expression crafted to fail only on an untested event or variable string. | [Release runner isolation tests](.github/scripts/release-runner-isolation.test.mjs) | `node --test`, CI `ci-scripts-tests` |
| Integration test 4-way sharding and fail-closed `Tests (integration)` summary (#1653, #1654): verifies partition completeness, pairwise disjointness, case-insensitive class grouping, metacharacter and XML-special rejection, `<TreatNoTestsAsError>true</TreatNoTestsAsError>`, `tests` (`name: Tests (${{ matrix.group }})`, `domain`/`application`/`apphost` with exact project paths, `fail-fast: true`, no `needs:`, unconditional) and `integration-tests` (shards `1..4`, `fail-fast: true`, `needs: [changes]`, fail-closed `if: ${{ !cancelled() && needs.changes.outputs.backend_skip != 'true' }}`, `set -euo pipefail`, `--ListFullyQualifiedTests --ListTestsTargetPath:`, exact `--shard`/`--total 4`/`--list-file`/`--out`/`--settings` wiring, no `continue-on-error` on filter or test steps, per-shard upload artifacts), `integration-summary` bash exit codes (`success` exits 0; `skipped` exits 0 only when `BACKEND_SKIP=true`; `failure`, `cancelled`, other skips, or empty exits nonzero), `publish.needs` waiting directly on `tests` and `integration-tests`, and `ci-scripts-tests.yml` wiring. Not caught: runtime xUnit discovery mismatches on a newly added non-standard test attribute (verified locally via live `--ListFullyQualifiedTests` and `--settings` round-trip). | [Integration shard tests](.github/scripts/integration-shard.test.mjs) | `node --test`, CI `ci-scripts-tests` |
| Fail-closed PR path gates (`docs_only`, `image_skip`, `backend_skip`, `web_skip`), split image jobs (`image-amd64`, non-PR `image-arm64`), and required-check wiring (#782, #1654, #1656, #1661): verifies inverted closed sets, PR-only gating, `--no-renames` end-to-end execution of `ci.yml`'s `Classify the changed paths` step (including git/node failure fallbacks), no `paths:`/`paths-ignore:` on `ci.yml` `on.pull_request`, non-matrix `build-and-test` (no `strategy:`, fail-closed `backend_skip != 'true'`), `web-checks`/`web-tests` fail-closed `docs_only`/`web_skip` gates, `web` prerequisite bash truth table (`DOCS_ONLY=true` or `WEB_SKIP=true` for skips), `image-amd64`/`image-arm64` split wiring (cache prefixes, shared `.github/scripts/image-smoke-test.sh`, export/upload artifacts, non-PR `image-arm64` gate), `image-summary` executed bash truth table, and `publish.needs`. Not caught: a future test added to `Cluckwork.Api.IntegrationTests` or `web/` that reads a file inside `NON_BACKEND` or `NON_WEB` is not detected automatically and must be excluded from the closed set (as with `web/src/test/otpauth-worst-case.txt`). | [Changed paths tests](.github/scripts/changed-paths.test.mjs) | `node --test`, CI `ci-scripts-tests` |

## UI changes: screenshots and verification

- A PR that changes what a user sees attaches screenshots: before and after at the same viewport and scenario, after-only for new UI. Capture at 1:1 from a stack rebuilt at the PR head; a long-running sim stack serves the build it started with. Attach with `gh pr comment --attach` or `gh pr create --attach`, never by committing images to a branch.
- Use the [`verify`](tools/verify/SKILL.md) skill to launch the sim stack, drive it and capture frames. Never reset a sim stack another agent is using. Run `/maintain-verification-skill` after a screen slice lands.
- Playwright E2E lives in `tools/simulation/ui/` (its README has the suite's rules). Reason about `inert` and the accessibility tree through CDP (`src/ax.ts`), because Playwright's own APIs do not model `inert`. → [`277-spa-e2e.md`](docs/decisions/277-spa-e2e.md)
- Every user-visible change updates, in the same PR, `specs/product/GLOSSARY.md` when a concept appears or changes meaning, and the SPA Help page and in-app glossary. The Docs impact workflow (`.github/workflows/docs-impact.yml`) checks part of this and names the fix when it fails; run it before you push with `node .github/scripts/docs-impact.mjs --base origin/main --body-file <file>`. `.githooks/pre-push` runs it without a body and warns, never refuses.

## Secrets

Never commit a secret. Real values go in gitignored `deploy/.env` or `dotnet user-secrets`. Generate test credentials at runtime; never write a credential literal, even in a test.

## Host-agnostic repo (deployment boundary)

The app never names or branches on a hosting provider. Flag a hardcoded provider name in code, configuration or committed docs like a missing test. A provider may appear as a passing prose example only when no portable phrasing works; prefer the neutral term. Provider manifests, IaC and concrete environment values (proxy CIDRs, CA bundles, connection URLs) belong in the separate deployment repo.

## Git / PR workflow

- Use `gh` for GitHub PRs.
- Branch from freshly fetched `origin/main` in a linked worktree using `feat/…`, `fix/…`, `chore/…`, `docs/…` or `spec/…`. In the shared checkout, the guard permits `git pull --ff-only` on a clean `main`. Never commit or push to `main`, force-push, mirror-push, use an explicit refspec to push, stash, or fetch shallow. Check your current branch before pushing it.
- The [agent guard](tools/agent-guard/git_guard.py) documents which commands it recognizes and where parsing falls short. It blocks several routes around Git hooks. Use `gh pr merge` for an authorized merge. Follow [the Git hook setup](CONTRIBUTING.md#once-per-clone) for the separate Git checks.
- The agent guard needs an enabled harness hook. Claude Code loads [its project settings](.claude/settings.json). Trust the hook in Codex `/hooks` and trust the project in Pi. See [Hermes setup](.hermes/plugins/git-guard/__init__.py) for its plugin.

- The PR title is the release note: it becomes the squash commit subject that release-please parses. Use a conventional title (`feat(scope): …`). A bad title drops the changelog entry with a green run.
- Close an issue with `Closes #N` on its own line in the PR body, never in the title. Check what will close with `gh api graphql` on `closingIssuesReferences`.
- Never hand-edit `.release-please-manifest.json` or `version.txt`.
- A package add or bump commits the regenerated `packages.lock.json` files in the same commit. NuGet versions live only in `Directory.Packages.props`. Follow every `.NET` major once `Npgsql`, `OpenIddict`, and `Aspire` ship GA targets; hold direct next-major Dependabot bumps until then and allow compatible transitive `System.*` and `Microsoft.Extensions.*` majors. → [`1435-dotnet-release-cadence.md`](docs/decisions/1435-dotnet-release-cadence.md)
- If your PR ships work that another open issue claims, amend that issue in the same PR. Leave its body as written, and add an amendment at its top linking to a comment that names what shipped and where, what remains, and which acceptance criteria the shipped code deliberately does not meet. A criterion nobody will implement needs a follow-up issue or a recorded won't-fix.

## graphify

`graphify-out/` holds a knowledge graph of the code. When `graphify-out/graph.json` exists, run `graphify query "<question>"` first for codebase questions; `graphify path "<A>" "<B>"` and `graphify explain "<concept>"` return a focused subgraph. Dirty `graphify-out/` files are not a reason to skip it. Use `graphify-out/wiki/index.md`, when it exists, for broad navigation. Run `graphify update .` periodically, but do not commit its output with unrelated changes.
