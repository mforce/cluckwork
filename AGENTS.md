# AGENTS.md: Cluckwork

Poultry egg-farm management system. Backend: .NET 10 (C#), layered DDD, Postgres via EF Core. Frontend: React 19 + Vite SPA in `web/`.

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

Each row states what its check fails on, which can be narrower than the prose rule it backs. Existing hits are frozen where a row says so, so a check stops new cases rather than proving the rule everywhere. When a correction repeats and the rule behind it is only prose, add the check and a row here, or record why no check can hold it.

| Check fails on | Enforced by | Runs in |
|---|---|---|
| A table with owned Money or currency-related property or column names lacks a registered source or a current exclusion, a source is registered outside its owning module, or source entities or priorities repeat or lose the established relative order (#1488) | `CurrencyBoundRowSourceModelTests`, real EF model and module registrations | API integration test project, offline |
| A React hook rule or floating-promise violation in `web/src/**/*.{ts,tsx}` outside the frozen suppressions (#1155) | ESLint, `web/lint/eslint.config.js`; `web/lint/eslint-suppressions.json` | `npm run lint`, CI `web` |
| An `await` or `.then` inside a `useEffect` in non-test files under `web/src/routes` or `web/src/components`, outside the suppressions; use `useLatestLoad` or `usePagedList` instead (#1190) | ESLint `no-restricted-syntax`, same config | `npm run lint`, CI `web` |
| An assignment of `false` to a `.current` property inside the function a `useEffect` returns, in `web/src/**/*.{ts,tsx}`; clear a flag that async continuations read in a `useLayoutEffect` cleanup instead (#1395) | ESLint `no-restricted-syntax`, same config | `npm run lint`, CI `web` |
| An import, `export … from` or `import x = require()`, type-only ones included, in a `.ts` or `.tsx` file, that crosses the API facade (#1482). In non-test code under `web/src/api/cluckwork/`, any relative path other than `../client`, `./<sibling>` or `../../lib/<helper>`, including one that walks through `..` to an allowed name. In `web/src/api/oauth.ts`, `errorReport.ts` and `cluckwork.ts`, any relative path other than `./client`, `./cluckwork/<module>` or `../lib/<helper>`. In non-test code under `web/src` outside `web/src/api/`, a relative or root-relative path in which any `api/` segment is followed by something other than `client`, `cluckwork`, `oauth` or `errorReport` with an optional ending and nothing after it, so a deep import into `api/cluckwork/<file>` fails; and a relative or root-relative path through a `test/` or `tests/` folder, which the rules leave out. Not followed: a dynamic `import()`, a `typeof import()` type, a package path, a bare `src/api/session` or an alias path such as `@/api/session` (no alias exists, and tsc refuses both), a root-relative path inside `web/src/api/` (tsc refuses it, TS2307), a folder nested under `api/cluckwork/` (not supported: its honest `../../client` fails until the rule is extended), `.mts` and `.cts` files (none exist), and a path ESLint cannot see reaching the same file, such as a symlink. A `require()` call fails `@typescript-eslint/no-require-imports` instead. No site is suppressed | ESLint `no-restricted-imports`, same config; rows in `web/lint/structure-rules.test.mjs` | `npm run lint`, `.githooks/pre-commit`, CI `web` |
| A `useTranslation(…)` call, plain or as a member such as `x.useTranslation(…)`, used as a bare statement in non-test `web/src/**/*.{ts,tsx}`; use the `t` it returns (#1482). Not followed: `void useTranslation()`, an optional call (`useTranslation?.()`, `x?.useTranslation()`), a computed member (`x["useTranslation"]()`), a call wrapped in `as` or `!`, and an arrow function that returns the call. Other checks refuse a result assigned and never read (tsc's `noUnusedLocals`), a sequence (`@typescript-eslint/no-unused-expressions`) and an empty destructuring (`no-empty-pattern`). No site is suppressed | `cluckwork/no-bare-use-translation`, a local rule that reports configured selectors as `no-restricted-syntax` does, under its own name so its suppression count is its own; same config and test file | `npm run lint`, `.githooks/pre-commit`, CI `web` |
| The `"Auth.CredentialsSuperseded"` string, or a backtick literal of it with no placeholder, in non-test `web/src/**/*.{ts,tsx}` outside `web/src/api/errors.ts` and the `en`, `es` and `tl` catalogs; import `CREDENTIALS_SUPERSEDED` or `isCredentialsSuperseded` instead, from `api/client`, or from `./errors` inside `web/src/api/`, where `api/client` would make an import cycle (#1482). Not followed: a code built from parts (`"Auth." + "CredentialsSuperseded"`, a template with a placeholder), the code in JSX text or a regex literal, and comments. No site is suppressed | `cluckwork/no-credentials-superseded-literal`, the same local rule; same config and test file | `npm run lint`, `.githooks/pre-commit`, CI `web` |
| A `.ts` or `.tsx` file under `web/src` over 500 lines, or test code (`*.test` or `*.spec` files, any `.ts` or `.tsx` file in a `test/` or `tests/` folder) over 1,500, the `en`, `es` and `tl` catalogs excluded: `FileSizeLimitTests`' limits, met at lint time. Core `max-lines` takes no message, so its error cannot name the way out; `web/AGENTS.md` does (split the file). The 12 `web/src` test files on its legacy list are suppressed; an entry has no size, so `FileSizeLimitTests` holds each to its cap, and ESLint fails on an entry its file no longer needs. Not followed: `.css` files, which only `FileSizeLimitTests` reads, and `.mts` and `.cts` files, which neither reads | ESLint `max-lines`, same config; `web/lint/eslint-suppressions.json` | `npm run lint`, `.githooks/pre-commit`, CI `web` |
| A violation of the facade rule or either `cluckwork/` rule anywhere in `web/src/**/*.{ts,tsx}` when ESLint runs with inline configuration off, so that no `eslint-disable` or `/* eslint … */` comment, in any spelling, can hide one. Not followed: `max-lines`, which a comment can still switch off for a file under its cap; `FileSizeLimitTests` holds every file's cap regardless | A row in `web/lint/structure-rules.test.mjs` | CI `web` |
| A new non-`help` key in `en.ts` with no Help or glossary change, or changed `GLOSSARY.md` term text whose English in-app definition stayed the same; a `Docs-impact: none — <reason>` body line waives both (#1194, see [UI changes](#ui-changes-screenshots-and-verification)) | `.github/scripts/docs-impact.mjs` | **Docs impact** workflow |
| A `GLOSSARY.md` term with neither an in-app entry nor a `SPEC_ONLY` row; the existing `NOT_YET` backlog is pinned (#1193) | `web/src/routes/helpGlossary.test.ts` | Vitest, CI `web` |
| A tracked `.cs`, `.ts`, `.tsx` or `.css` file under `src/` or `web/src/` over 500 lines, or a test file there or any file under `tests/` over 1,500, excluding the migrations tree (`src/Cluckwork.Infrastructure/Persistence/Migrations/`) and the locale catalogs; a listed legacy file fails over its cap (its listed size plus 10% rounded to the nearest line, halves up, at least 50 lines) and once back within its limit (#1153, #1223) | `FileSizeLimitTests` | Application tests, CI |
| A tracked JS or TS source file under `web/src`, including tests, names `@babel/parser`, `@babel/traverse` or `@babel/core` in a literal import, export-from, require, `vi.importActual` or `vi.importMock` specifier outside the two listed style walkers, or a listed walker loses its last such import (#1386) | `web/src/babelWalkerRatchet.test.ts` | Vitest, CI `web` |
| A new C# test type that parses syntax, or takes a `SyntaxTree` or `SyntaxNode` and returns no model, and never queries a `SemanticModel`; legacy types are listed by project and type with their count of non-test methods and of local functions outside test methods, and one fails when its count differs from its row (a real fix raises the row, with the reason in the PR). The helper count does not see anything inside a `[Fact]` or `[Theory]`, or a rule written as a lambda or a data row; the new-scanner detection does not see syntax taken only through a primary constructor or an `IEnumerable<SyntaxNode>` parameter (#1189) | `SpellingScannerRatchetTests` | Application tests, CI |
| In Domain, Application, Infrastructure and Api, outside `UniqueViolation.IsOn(DbUpdateException, string)` of `Cluckwork.Infrastructure`: a reference to `PostgresErrorCodes.UniqueViolation`, a constant `"23505"` (a literal, a const field or local, a concatenation, a constant interpolated string) in a member that reads a `SqlState`, or a call to a `UniqueViolation` method with a string argument that is not a constant or is empty or white space. Attribute arguments are skipped. Not followed: `"23505"` in a member that never reads `SqlState`, a `static readonly` field or a property holding the code, the helper passed as a method group, a primary constructor's base call, and top-level statements that split the read from the constant. No site is suppressed | CW1005, `src/Cluckwork.Analyzers/UniqueViolationAnalyzer.cs` | `dotnet build`, CI |
| A `UniqueViolation.IsOn` call in `src/` whose `constraint` argument is neither a unique index or key of the real EF model nor a `CREATE UNIQUE INDEX` listed in `docs/schema` (the raw-SQL indexes). Not followed: a method group passed as a delegate, and whether the constraint is on the table the caller writes | `UniqueViolationConstraintTests` | Application tests, CI |
| In `src/` (migrations excluded), a non-record class whose widest constructor takes more than 8 parameters, an interface with more than 10 methods, properties and events of its own and inherited from this repo's interfaces (a base from a package the test project does not reference is not counted), or a type declared in more than 1 file; a listed legacy type fails when its count differs from its row and once it is back within the ceiling. Not counted for the constructor ceiling, by design: records and structs (data carriers; no service is either); both still count for the file ceiling | `TypeShapeRatchetTests` | Application tests, CI |
| A member in `src/` that writes `TwoFactorEnabled` or calls one of the two staging methods (`StageProtectedAsync`, `StageRecoveryCodes`, keyed by signature) without first calling `TwoFactorCredentials.RequireTenant` directly in its body (not inside a lambda or local function) with one of its own parameters. Only the two staging methods may call the private `AddRow`. Not followed: a token row added other than through `AddRow`, token-row deletes (`VerifyRecoveryAsync` deletes a used recovery code at sign-in), and a check in a branch or with the member's other `Guid` parameter; a write inside a local function counts where the function is declared, not where it is called | `TwoFactorOwnershipTests` | Application tests, CI |
| A member that adds, deletes or updates passkey rows (an update is a property assignment or an `ExecuteUpdate`; `RegisterAsync`, `RemoveAsync`, `RemoveAllAsync`, `RenameAsync`, `RecordUseAsync` today, a floor of 5) without first calling `PasskeyCredentials.RequireTenant` directly in its body (not inside a lambda or local function) with one of its own parameters. Not held: `StartRegistrationAsync`, which writes a ceremony, and the read-only `ListAsync` and `UsersWithPasskeysAsync`. Not followed: a check in a branch or with the member's other `Guid` parameter; a write inside a local function counts where the function is declared, not where it is called; an `ExecuteUpdate` or `ExecuteDelete` called statically with its arguments named in reverse order | `PasskeyOwnershipTests` | Application tests, CI |
| An EF foreign key (inherited keys included) whose (dependent, principal) column pairs all sit in another key from the same table to the same principal whose extra dependent columns are not nullable, or an exact duplicate in any column order, from the same table and schema, outside the legacy keys listed by schema, table and constraint name; a listed key no longer redundant fails too | `RedundantForeignKeyModelTests` | Application tests, CI |
| An unused `using` in any project's C# source, except the EF migrations tree and generated files (#1187) | IDE0005 at build time, set in `.editorconfig` and `Directory.Build.props` | `dotnet build`, CI |
| An agent's push to `main`, force-push, `src:dst` refspec push or commit on `main` when the harness hook is enabled or git uses `.githooks`, and, from the harness hook only, a PR merge through the REST or GraphQL API, a non-GET `gh api` call on `merges`, `contents`, `git/refs`, `rulesets` or `branches/<b>/protection`, `git send-pack`, `git update-ref` on a main ref, a `git config` write of `alias.*` or `core.hooksPath`, `git push --no-verify`, a git command in the shared checkout (a main worktree with linked worktrees) outside its read, fetch, worktree and branch-listing set and `git pull --ff-only` on a clean `main`, or `git stash` or a shallow fetch anywhere; the guard's parser limits apply (#1158, #1172, #1175, #1205, #1221) | `tools/agent-guard/git_guard.py` (Claude Code and Codex hooks, Pi extension, Hermes plugin); `.githooks/pre-commit` and `.githooks/pre-push` | the agent harness; git; the guard's own tests in CI |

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
- Never commit to `main`. Branch as `feat/…`, `fix/…`, `chore/…`, `docs/…` or `spec/…`.
- The agent command guard, `tools/agent-guard/git_guard.py`, refuses PR merges through the REST or GraphQL API (`gh pr merge` itself runs), force and mirror pushes, refspec pushes, pushes to `main`, commits on `main`, non-GET `gh api` calls on `merges`, `contents`, `git/refs`, `rulesets` or `branches/<b>/protection`, `git send-pack`, `git update-ref` on a main ref, `git config` writes of `alias.*` or `core.hooksPath` in any scope, and `git push --no-verify` (#1221). In the shared checkout, a main worktree that has linked worktrees, it allows only reads, `fetch`, `worktree`, listing and deleting branches, `merge-tree`, `config`, `remote`, and `git pull --ff-only` (optionally `origin main`) when `main` is checked out with no tracked change, and checks each git step of a chain, and it refuses `git stash` and shallow fetches in every worktree, because all of them share one `.git`. Its message gives the allowed form. It runs only where enabled. Claude Code loads it from `.claude/settings.json`. Codex runs it only after you trust it in `/hooks`. Pi loads it only for a trusted project. Hermes needs `git-guard` in `plugins.enabled` and must start from the repo root with `HERMES_ENABLE_PROJECT_PLUGINS=true`.
- The git hooks in `.githooks` (enabled with `git config core.hooksPath .githooks`) are a separate backup. They refuse commits on `main` or in the shared checkout, pushes to `main` and non-fast-forward pushes, but they cannot see `gh pr merge`, and `--no-verify` skips them.
- The PR title is the release note: it becomes the squash commit subject that release-please parses. Use a conventional title (`feat(scope): …`). A bad title drops the changelog entry with a green run.
- Close an issue with `Closes #N` on its own line in the PR body, never in the title. Check what will close with `gh api graphql` on `closingIssuesReferences`.
- Never hand-edit `.release-please-manifest.json` or `version.txt`.
- A package add or bump commits the regenerated `packages.lock.json` files in the same commit. NuGet versions live only in `Directory.Packages.props`.
- If your PR ships work that another open issue claims, amend that issue in the same PR. Leave its body as written, and add an amendment at its top linking to a comment that names what shipped and where, what remains, and which acceptance criteria the shipped code deliberately does not meet. A criterion nobody will implement needs a follow-up issue or a recorded won't-fix.

## graphify

`graphify-out/` holds a knowledge graph of the code. When `graphify-out/graph.json` exists, run `graphify query "<question>"` first for codebase questions; `graphify path "<A>" "<B>"` and `graphify explain "<concept>"` return a focused subgraph. Dirty `graphify-out/` files are not a reason to skip it. Use `graphify-out/wiki/index.md`, when it exists, for broad navigation. Run `graphify update .` periodically, but do not commit its output with unrelated changes.
