# Cluckwork web

The React, Vite and TypeScript single-page app for the Cluckwork JSON API (`Cluckwork.Api`).
Rules for changing this code are in [`AGENTS.md`](AGENTS.md).

## Stack

- [`package.json`](package.json) is the source for dependency versions and for the script list. This guide does not repeat them.
- TypeScript runs in strict mode ([`tsconfig.app.json`](tsconfig.app.json)).
- Components come from MUI (`@mui/material`). [`src/theme/FarmThemeProvider.tsx`](src/theme/FarmThemeProvider.tsx) builds the theme from the CSS custom properties in [`src/styles/tokens.css`](src/styles/tokens.css), so the stylesheet stays the one source of colour ([decision #674](../docs/decisions/674-ui-component-library.md)).

## Run the dev server

Use Node 26 or later and npm 11 or later. The root `.nvmrc` pins Node, and `engines` in `package.json` sets both floors. Keep `engine-strict=true` in [`.npmrc`](.npmrc): with it, `npm install` fails on an older Node. Without it, npm installs anyway and can rewrite `package-lock.json`.

Run every command in this guide from `web/`.

```bash
npm install
npm run dev               # http://localhost:5173
```

The dev server proxies `/api` to the backend ([`vite.config.ts`](vite.config.ts)). The browser sees one origin, so the API needs no CORS configuration for local work.

- The proxy target defaults to `http://localhost:8080`, the port that [`deploy/docker-compose.yml`](../deploy/docker-compose.yml) publishes.
- To use another target, set `VITE_API_TARGET`. A process variable (`VITE_API_TARGET=http://localhost:5000 npm run dev`) wins over a value in a gitignored `web/.env` file. For `dotnet run`, use the URL that the API prints at startup.
- The Aspire AppHost sets `VITE_API_TARGET` and `PORT` for you ([Aspire local development](../docs/runbooks/aspire-local-development.md)). When `PORT` is set, the dev server uses that port and refuses any other.

[`src/test/viteConfig.test.ts`](src/test/viteConfig.test.ts) holds the target order and the port rule.

A new database has no user. Create the first admin with the [first admin provisioning runbook](../docs/runbooks/first-admin-provisioning.md). It prints a one-time password and the farm code, and sign-in needs both.

`npm run lint` uses its own install in `web/lint/`. Run `npm ci --prefix lint` once before it ([`AGENTS.md`](AGENTS.md#lint)).

## Tests

Unit tests use Vitest and Testing Library in jsdom. A test file sits next to the code it covers as `*.test.ts` or `*.test.tsx`. [`src/test/setup.ts`](src/test/setup.ts) runs before each file, and shared helpers live in `src/test/`. CI runs `npm run test:coverage` in the `web` job of [`ci.yml`](../.github/workflows/ci.yml).

Requirements that no check holds for you:

- New `web/` code ships with Vitest tests in the same PR. This covers components, hooks, utilities and API-layer logic ([`CONTRIBUTING.md`](../CONTRIBUTING.md#tests)).
- Import `describe`, `it` and `expect` from `vitest` in each test file. Globals are off, so the app's strict TypeScript configuration carries no test-runner ambient types.
- When a PR adds tests for a screen, raise the global coverage floor in the same PR.

The coverage gate is `test.coverage.thresholds` in [`vite.config.ts`](vite.config.ts). It has a global floor set just under the measured numbers, and higher per-path floors for the foundation: `src/auth`, `src/lib`, `src/farm` and the HTTP client modules in `src/api`. The file holds the current numbers and the history of each change.

End-to-end tests are the Playwright suite in [`tools/simulation/ui/`](../tools/simulation/ui/README.md). It drives the built app against a seeded stack, and [`e2e-smoke.yml`](../.github/workflows/e2e-smoke.yml) runs it on pull requests that touch `web/`.

## Dialog writes: sessions and idempotency keys

Every dialog write goes through [`src/components/useDialogAction.ts`](src/components/useDialogAction.ts). `run(scope, async (current) => …)` owns three things: the in-flight guard, the dialog's message slot, and the dialog session. `openDialog` and `dismissDialog` each end the session on screen.

A write can succeed after the user has left its dialog. That success is superseded, and `current()` returns `false` for it. Decide what a superseded success still does one statement at a time:

- The write, the idempotency key handling and the list refresh are facts about the server. Run them always.
- Form resets, the dialog close and the success message belong to the session on screen. Run them only when `current()` is `true`.

[`useDialogAction.test.ts`](src/components/useDialogAction.test.ts) holds the session rules, and [decision #703](../docs/decisions/703-dialog-session-scope-types.md) records the scope typing.

### Key policies differ by screen, on purpose

Screens do not share one idempotency key policy (#703, maintainer decision 2026-09-07). Do not make them the same, and read a screen's own code and tests before you change its writes. The table covers the seven screens that decision named. Other screens have their own handling.

| Screens | The key is cleared | The key is kept, so a retry replays the same write |
|---|---|---|
| Inventory, Flocks, Grades, Products | After the write and the refresh after it both succeed (`commit`). | The write fails, or the refresh after it fails. |
| Expenses, History | As soon as the server answers, with success or with any `ApiError` (`settleKey`). | Only when the write gets no answer from the server. |
| Stock | As soon as the write succeeds, before its refresh. | The write fails in any way. A failed refresh after a successful write does not keep the key. |

Tests that hold each row:

- "keeps the create key when the write lands but the refresh fails, so the retry replays it" in `FlocksPage.test.tsx`, `GradesPage.test.tsx` and `ProductsPage.test.tsx`, and "keeps the same key when the post-write refresh fails, so a retry replays the write" in `InventoryPage.test.tsx`.
- "spends the key on a server rejection (ApiError), so an edited resubmit is a fresh request" in `ExpensesPage.test.tsx`.
- "rotates the key once the write succeeds, even if the refresh after it fails" and "keeps the same idempotency key across a retry after a failure" in `StockPage.test.tsx`.

### A failed refresh after `usePagedList.runWrite` does not reject

In [`src/components/usePagedList.ts`](src/components/usePagedList.ts), `refreshWindow` catches a failed page fetch. It sets the hook's own `error` and rows state and returns `{ status: "failed" }`. `runWrite` ignores that result, so it rejects only when the write itself throws. Only `runWriteWithCommittedRow` rethrows a failed refresh.

Two consequences:

- A screen that settles its key on the write's answer is already correct for a write wrapped in `runWrite`.
- A read that the screen makes itself after the write must catch its own failure and report it to the page. Otherwise the failure counts as the write's failure. The Expenses category reload does this, and "spends the toggle's key when the update lands but the categories reload fails" in `ExpensesPage.test.tsx` holds it (#706).

## Auth flow

The code is in `src/api/` ([`session.ts`](src/api/session.ts), [`refresh.ts`](src/api/refresh.ts), [`authCookieLock.ts`](src/api/authCookieLock.ts), [`request.ts`](src/api/request.ts)) and [`src/auth/tokenStore.ts`](src/auth/tokenStore.ts). [`src/api/client.test.ts`](src/api/client.test.ts) holds most of the behaviour below.

### Tokens

- `login` posts to `POST /api/v1/auth/login`.
- The access token lives in JavaScript memory only, never in `localStorage` or `sessionStorage` (#145).
- The refresh token is an HttpOnly cookie. The browser sends it, and JavaScript cannot read it.
- `logout` clears the in-memory token first, then asks the server to revoke the session and expire the cookie.

### Refresh and retry

- An authenticated request carries the access token as a bearer.
- On a 401, the client makes one `POST /api/v1/auth/refresh` and resends the request once. A write is resent with the same idempotency key and body.
- The refresh carries the cookie and the `X-Cluckwork-Auth` header. A cross-site simple request cannot set that header, so it is the CSRF check beside the cookie's `SameSite=Strict`.
- Concurrent 401s in one tab share one refresh.
- When the refresh is refused, or the resent request gets a 401, the session ends and the caller sees the original 401.
- On page load, memory is empty, so the app tries one silent refresh. When it fails, the router sends the user to `/login`.

### Second factor

For a user with two-factor authentication on, a correct password returns a 401 `Auth.SecondFactorRequired` with a short-lived `challenge` ([decision #1274](../docs/decisions/1274-two-factor-authentication.md)).

- `login()` returns `{ kind: "secondFactor", challenge, … }` and stores nothing.
- The Login page keeps the challenge in component state only and shows `SecondFactorStep`.
- `completeSecondFactor()` posts the challenge and the answer to `POST /api/v1/auth/login/second-factor` through the same sign-in path that `login` uses. Only that answer sets the token and the cookie.
- A 401 at this step, or a suspended farm, sends the user back to the password step. Any other refusal keeps the user on the code step.

### Refresh across tabs

All tabs share the one refresh cookie. Without coordination, two tabs that refresh together present the same token. The server reads the second as a replay, revokes the token family and signs out both tabs.

- The Web Locks API lets one tab refresh at a time (#169). The next tab then presents the rotated cookie. Login and the user's own password change take the same lock.
- A refresh that hangs is aborted after `REFRESH_TIMEOUT_MS` (15 seconds), so it cannot hold the lock and block the other tabs.
- A browser without `navigator.locks` falls back to the per-tab shared refresh, with no guarantee across tabs.
- The server's reuse detection stays strict. Do not relax it to cover a client race.

The lock leaves one gap. A tab can close after it sends a refresh and before it receives the rotated cookie. The lock is then released while the cookie still holds the old token. The server covers that gap with a short grace (#176, `RefreshReuseGraceSeconds`, default 10): a token rotated within the grace whose replacement is still the live one gets a fresh token. Every other reuse of a rotated token still revokes the family. The rule is in [`RefreshTokenRotation.cs`](../src/Cluckwork.Infrastructure/Modules/Access/Identity/RefreshTokenRotation.cs), its design is in [the idempotent refresh design](../docs/superpowers/specs/2026-07-23-idempotent-refresh-design.md), and [`RefreshTokenFlowTests.cs`](../tests/Cluckwork.Api.IntegrationTests/RefreshTokenFlowTests.cs) holds it.
