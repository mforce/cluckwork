---
name: verify
description: Launch, doctor, drive and capture evidence from the real Cluckwork app (the .NET API serving the built React SPA) to verify a change end-to-end in a real browser. Reach for it when a PR changes what a user sees or does, before claiming a UI change works, and for the before/after screenshots AGENTS.md requires.
---

# Verifying Cluckwork at runtime

Cluckwork's user surface is the web SPA (`web/`) served by the API. Verify it on the
**simulation stack**: a Production-config app with Postgres and Redis in the `cluckwork-sim`
compose project, seeded with a deterministic fixture and driven by the Playwright harness
in `tools/simulation/ui/`. The dev-server path at the end is for debugging, not evidence.

Read `features/README.md` for the per-feature map before driving anything: a proof that
takes one convenient entry point is incomplete when the map lists others.

Paths are from the repo root, with two exceptions: `capture.sh` and `features/` sit beside
this file, and a bare spec name such as `csp-nonce.spec.ts` is under
`tools/simulation/ui/specs/`.

## Launch

Run these from the checkout you want to build. For screenshot evidence, start from a clean
committed checkout.

```sh
bash tools/simulation/bootstrap.sh   # once per checkout: writes the git-ignored .env.sim and .sim-cast.json
bash tools/simulation/reset.sh       # wipe, rebuild the image, migrate, seed both farms, self-check (about 5 min)
```

Those two files hold credentials. Never print their contents or paste them into a command
line, log or PR; the harness, `capture.sh` and the MCP client read them for you. If
`docker` fails with permission denied on its socket, run the command as
`sg docker -c '<command>'`.

Run `reset.sh` in the background and wait for the process to exit; never end a turn to wait
on it. The stack is ready when it exits 0, and its last line then starts with `Farms:`. A
failed reset exits non-zero and never prints that line, so wait on the exit, not on the
line, and read the output for the step that failed.

**Two farms come up.** `default-farm` is the simulation fixture: about 100 catalog flocks
that never file, so the Dashboard's Today list is many pages of unrecorded rows
(`features/dashboard.md` gives the page sizes) and the
fortnight strip has no complete day. `readme-farm` ("Meadowlark") is the demo profile: two
houses, one with today's draft and one unrecorded today, and seeded orders. **Capture
screenshots on `readme-farm`**; drive write flows on `default-farm`, as the smoke specs do.

**Isolation: there is exactly one stack.** Both farms live in one compose project on
`127.0.0.1:8081`, and `reset.sh` deletes its volumes. Never run `reset.sh` while another
agent is driving or capturing; check with the doctor first and coordinate through the
coordinator. A capture only reads the stack, so captures can share it. A smoke run writes:
it leaves flocks and customers named `E2E …` that sort ahead of the seeded rows. Capture
before you run the suite, and do not run the suite while another agent is capturing.

## Doctor

Check stack readiness before driving whenever anything looks off.

```sh
docker ps --filter name=cluckwork-sim --format "{{.Names}} {{.Status}}"         # app, db, redis healthy
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8081/health/ready    # 200
ls tools/simulation/.sim-cast.json tools/simulation/.env.sim                    # both present in THIS checkout
```

Use `capture.sh` for screenshots. It checks the running SPA's build SHA against the
committed checkout before each frame, and it refuses a checkout with uncommitted source. If
the stamp is missing or different, coordinate a reset from the intended checkout before
retrying. When driving manually, compare `#root`'s `data-build-sha` in the browser with
`git rev-parse HEAD`. This checks the compiled SPA only, not the API.

## Drive

Use the harness, not a scratch `playwright-core` script. Its fixtures sign in through the
real login form with the cast's credentials, respect the farm clock, and run in two
projects: `chromium` at 1280x720 and `chromium-phone` at 390x844, partitioned by the
`@phone` tag. `tools/simulation/ui/README.md` has the suite's rules and timings.

```sh
cd tools/simulation/ui
npm test                                                              # the whole smoke suite: several minutes, writes E2E rows
npx playwright test specs/owner.spec.ts --project=chromium            # one spec
npx playwright test specs/phone.spec.ts --project=chromium-phone      # the phone project
```

Inside a spec, the handles that matter:

- `import { test, expect } from "../src/fixtures"` gives `page`, `signIn(member)`, `farm`
  (timezone), `nav` (desktop shell), `phone` (tab bar and More sheet at 390).
- Personas from `../src/cast`: `owner()`, `castMember("Manager")`,
  `unrestrictedWorker()`, `restrictedWorker()`, `readmeFarmOwner()` (the demo farm), and
  `twoFactorOwner()`, a second Owner of `default-farm` with two-factor on, whose sign-in
  takes a code from `../src/totp.ts`. `owner()` has no two-factor and needs no code.
  Never type a credential; never print one.
- Labels through `tEn("<ns>:<key>")` from `../src/i18n`, never hardcoded English:
  `tEn("dailyEntry:flockLabel")`.
- `commitNamedPicker(page, tEn("dailyEntry:flockLabel"), "Sim House A")` from `../src/dom`
  drives the searchable picker; `selectOptionContaining(select, needle)` for plain selects.
- Anything about `inert` or the accessibility tree goes through CDP in `../src/ax.ts`;
  Playwright's own APIs do not model `inert`.
- Feature-specific locators are in that feature's file under `features/`.

A throwaway spec for a one-off proof goes under `tools/simulation/ui/specs-screenshots/`
with a name ending in
`screenshots.spec.ts` (that config's `testMatch`) and is deleted before you commit.
`capture.sh` writes and removes one for you.

## Evidence

Proof standards, in order of how often they are skipped:

1. **Exercise the real user path.** Sign in through the form, navigate by the nav or the
   URL, click the control the user clicks. No test-only endpoints, no internal setters.
2. **Capture the action and the resulting state**, not only the final screen: a Draft row
   after saving, the stock lot after a write-off, the order after a payment.
3. **Verify side effects** alongside the pixels: the API's row through
   `GET /api/v1/...` with the persona's token, or the next screen that reads it (History for
   an adjusted entry, Stock for an allocated order).
4. **Screenshots are 1:1**: viewport only, device scale factor 1, no full-page smears of
   sticky bars, from a stack rebuilt at the head under review. Before frames come from
   `origin/main` rebuilt the same way.
5. **Post one frame per distinct state**, at 1280x800 light. Add the 390x844 or dark frame of
   a state only where its layout or theme visibly differs from the 1280 light frame. Within
   the before frames, and separately within the after frames, skip a frame that differs from
   one already posted only in text, such as a second step-up dialog with another title. A
   changed existing screen always keeps its before and after pair, even when only its text
   changed. Aim for about 12 frames or fewer per PR; the maintainer reads every one (#1395
   posted 28).
6. **Where it goes**: `/tmp/<slug>/{before,after}-<width>-<theme>.png`. Attach to the PR with
   `gh pr comment <N> -R mforce/cluckwork --attach './after-1280-light.png#After, 1280 light'`;
   never commit images to a branch (a branch is deletable and takes the evidence with it).
   Also record console errors (`page.on("pageerror")`, CSP refusals) in the PR comment when
   they appear; `csp-nonce.spec.ts` shows the assertion.

`capture.sh` does 4 and writes the files for 6. It captures all four viewport and theme
frames so you can compare them; post only the ones rule 5 keeps:

```sh
tools/verify/capture.sh <slug> [route] [farm] [prefix]
# examples
tools/verify/capture.sh 883-after /            readme          # Dashboard, four frames
tools/verify/capture.sh 888-after /daily-entry readme
tools/verify/capture.sh 888      /daily-entry readme before   # on a stack built from main
```

Capture reads the running stack. It publishes frames only after all four captures pass.
It deletes the prefix's frames from any earlier run first, so a missing or mismatched
stamp leaves no frames for that prefix. The script logs console errors and does not say
what caused them. A `401 (Unauthorized)` resource error that you identify as the sign-in
page's session probe on a fresh browser context is expected. Identify and report every
other error.

## Cleanup

- Remove any throwaway spec you wrote under `tools/simulation/ui/specs-screenshots/` and any scratch files in
  the worktree (`git status --short` must be empty of your leftovers before the commit).
- Leave the stack up unless you started it for yourself and nobody else is driving it. To
  take it down, run this from the root of the checkout that started it:

  ```sh
  docker compose -p cluckwork-sim --env-file tools/simulation/.env.sim \
    -f tools/simulation/docker-compose.sim.yml down -v
  ```

  If the stack was started with `SIM_COMPOSE_OVERLAY`, add `-f "$SIM_COMPOSE_OVERLAY"`.
  Never run a bare `docker compose down -v`: without the project it can delete another
  stack's database volume. Never kill by process name.
- Evidence survives cleanup: `/tmp/<slug>/` stays, and the attached PR comment is the
  durable copy.

## The dev-server path (debugging, not evidence)

Useful when you need hot reload or a debugger, not for proofs. `CONTRIBUTING.md` (Local
development) is the source for setup, including the JWT signing keypair a fresh clone needs.

First check that no Aspire AppHost is running: `pgrep -af 'Cluckwork\.AppHost'` prints
nothing when none is. Aspire's Postgres is a different database with a generated
credential, and its API and Vite default to the ports below, so do not run both
(`docs/runbooks/aspire-local-development.md`).

```sh
docker compose -f deploy/docker-compose.dev.yml up -d --wait                    # Postgres 5432
ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://127.0.0.1:8080 \
  dotnet run --project src/Cluckwork.Api --no-launch-profile                     # API; unset environment means Production and a failed boot
cd web && npm run dev                                                            # Vite on 5173, proxies /api
```

A fresh database has no Owner: provision one per
`docs/runbooks/first-admin-provisioning.md` and use the password it prints. API writes need
`Authorization: Bearer` and an `Idempotency-Key: $(uuidgen)` header. Teardown: stop the two
processes you started, then `docker compose -f deploy/docker-compose.dev.yml down`.
