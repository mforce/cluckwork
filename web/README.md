# Cluckwork web

The React, Vite and TypeScript single-page app for the Cluckwork JSON API (`Cluckwork.Api`).
Rules for changing this code are in [`AGENTS.md`](AGENTS.md).

## Stack

- [`package.json`](package.json) holds the dependency versions and the scripts.
- TypeScript runs in strict mode.
- Components come from MUI (`@mui/material`). `src/theme/FarmThemeProvider.tsx` builds the theme from the CSS custom properties in `src/styles/tokens.css`, so the stylesheet stays the one source of colour ([decision #674](../docs/decisions/674-ui-component-library.md)).

## Run the dev server

Use Node 26 or later. The root `.nvmrc` pins it, and `engines` in `package.json` enforces it. Keep `engine-strict=true` in `web/.npmrc`: with it, `npm install` fails on an older Node. Without it, npm can rewrite `package-lock.json` instead.

Run these commands from `web/`:

```bash
npm install
npm run dev               # http://localhost:5173
```

The dev server proxies `/api` to the backend ([`vite.config.ts`](vite.config.ts)). The browser sees one origin, so the API needs no CORS configuration for local work.

The proxy target defaults to `http://localhost:8080`, the port that Docker Compose publishes. When the API runs elsewhere, set `VITE_API_TARGET` in the environment or in a gitignored `web/.env` file:

```bash
VITE_API_TARGET=http://localhost:5000 npm run dev
```

For `dotnet run`, use the URL that the API prints at startup. The [Aspire stack](../docs/runbooks/aspire-local-development.md) sets the target itself.

A new database has no user. Create one with the [first admin provisioning runbook](../docs/runbooks/first-admin-provisioning.md).

## Tests

Unit tests use Vitest and Testing Library in jsdom. A test file sits next to the code it covers as `*.test.ts` or `*.test.tsx`. Setup is in `src/test/setup.ts`, and shared helpers live in `src/test/`. Run `npm run test:coverage` locally; CI shards Vitest 2-way with `vitest.shard.config.ts` (`web-tests`) and merges both V8 coverage blobs against `vite.config.ts`'s thresholds (`web`).

- New `web/` code ships with tests in the same PR: components, hooks, utilities and API-layer logic.
- Import `describe`, `it` and `expect` from `vitest` in each test file. Globals are off, so the app's strict TypeScript configuration carries no test-runner ambient types.
- The coverage gate is `test.coverage.thresholds` in [`vite.config.ts`](vite.config.ts): a global floor, and higher floors that hold the fully covered foundation code. Raise the global floor in the same PR that adds a screen's tests.

End-to-end tests are the Playwright suite in [`tools/simulation/ui/`](../tools/simulation/ui/README.md). CI runs it on pull requests that touch `web/`.

## Dialog writes: sessions and idempotency keys

Every dialog write goes through [`src/components/useDialogAction.ts`](src/components/useDialogAction.ts) (#703). `run(scope, async (current) => …)` owns the in-flight guard, the dialog's message slot and the dialog session. `openDialog` and `dismissDialog` are the two edges of a session.

A write can succeed after the user has left its dialog. That success is superseded, and `current()` returns `false` for it. Decide what a superseded success still does one statement at a time:

- The write, the idempotency key rotation and the list refresh are facts about the server. They always run.
- Form resets, the dialog close and the success message belong to the session on screen. They run only when `current()` is `true`.

Two things look like defects and are deliberate.

**The key policies differ by screen** (#703, maintainer decision 2026-09-07). Do not make them the same. Other screens have their own handling, so read a screen's code before you change its writes.

| Screens | The key is cleared | The key is kept, so a retry replays the write |
|---|---|---|
| Inventory, Flocks, Grades, Products | After the write and the refresh after it both succeed. | The write fails, or the refresh after it fails. Products is the exception for an edit that gets a version conflict (409): it clears the key, because the next save is a new request with a new base version. |
| Expenses, History | When the server answers, with success or with any `ApiError`. | The write gets no answer from the server. |
| Stock | When the write succeeds, before its refresh. | The write fails. |

**`usePagedList.runWrite` does not reject when the refresh after the write fails.** `refreshWindow` catches the failed page fetch, sets the hook's own `error` and rows state and returns `{ status: "failed" }`. Only `runWriteWithCommittedRow` rethrows it. So a screen that settles its key on the write's answer is already correct for a write wrapped in `runWrite`. A read that the screen makes itself after the write, such as the Expenses category reload, must catch its own failure and report it to the page. Otherwise that failure is settled as the write's (#706).

## Auth flow

The code is in [`src/api/`](src/api/) and [`src/auth/`](src/auth/).

`login` calls `POST /api/v1/auth/login`. The access token lives in JavaScript memory only, never in `localStorage` or `sessionStorage`. The refresh token is an HttpOnly cookie that the browser attaches itself (#145).

An authenticated request carries the access token as a bearer. On a 401, the client makes one `POST /api/v1/auth/refresh` and retries the request once. The refresh carries the cookie and the `X-Cluckwork-Auth` header, and concurrent 401s in one tab share one refresh. On page load, the app restores the session with a silent refresh against the cookie. When that fails, the router sends the user to `/login`. `logout` revokes the session on the server and expires the cookie.

For a user with two-factor authentication on, a correct password returns a 401 `Auth.SecondFactorRequired` with a short-lived `challenge` ([decision #1274](../docs/decisions/1274-two-factor-authentication.md)). `login()` returns `{ kind: "secondFactor", challenge }` and stores nothing. The Login page keeps the challenge in component state and shows the code step (`SecondFactorStep`). `completeSecondFactor()` posts the challenge and the answer to `POST /api/v1/auth/login/second-factor` through the same sign-in path that `login` uses, and only that answer sets the token and the cookie. A 401 there sends the user back to the password step.

Refresh is serialised across tabs with the Web Locks API (#169). Tabs on the same farm share one refresh cookie, so two tabs that refresh together present the same token. Outside the short grace described below, the server reads the second as a replay, revokes the token family and signs out both tabs. The lock lets one tab refresh at a time, and the next tab then presents the rotated cookie. A refresh that hangs is aborted after a bounded timeout, so it cannot hold the lock forever. The server's reuse detection stays strict. A browser without `navigator.locks` falls back to the per-tab shared refresh only.

The lock cannot close one gap. A tab can close after it sends a refresh and before it receives the rotated cookie, and the lock is then released while the cookie is still stale. The server covers that gap with a short idempotency grace ([design for #176](../docs/superpowers/specs/2026-07-23-idempotent-refresh-design.md)). A token that was just rotated, and whose replacement is still live, gets a fresh token. Outside the grace, the server still applies its replay checks.
