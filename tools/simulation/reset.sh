#!/usr/bin/env bash
#
# tools/simulation/reset.sh — destroy and rebuild the #243 sim stack from
# scratch, then verify it booted, migrated, seeded, and is safely reachable.
#
# #283: the default account/roles/egg grades are static reference data baked
# into the EF migrations themselves — the serving `app` container's own boot
# (migrate-on-startup, unchanged) already provisions them, no Seed:* config
# involved. There is still no admin user after that (no credential is ever
# baked in), so once the container is healthy this script runs the one-shot
# `bootstrap-admin` command (always available in Production, same posture as
# `recover-admin` — no environment override needed), captures the printed
# temporary password, and immediately rotates it via the real
# login+change-password API calls to the STABLE password bootstrap.sh already
# generated into .sim-cast.json — so every other script/k6 persona in this
# harness keeps reading a known, unchanging Owner credential exactly as
# before, and the forced-first-change gate (#283's MustChangePassword) is
# cleared before anything else runs.
#
# #279: simulation FIXTURE seeding is a separate, later one-shot step — once
# the app is up and the admin is provisioned, this script runs `seed
# --profile simulation` as an explicit ONE-SHOT `docker compose run` against
# a non-Production environment (the Program.cs prod-guard refuses the command
# in Production) — same command an operator would type by hand, mirroring
# `seed --profile demo` (#280).
#
# This stack carries TWO farms. After the simulation fixture lands, the script
# provisions `readme-farm` and seeds it with the DEMO profile, because the
# README's dashboard screenshot cannot be captured from the simulation fixture
# at all — see the block that does it for the full reason. Nothing else in this
# harness reads that farm; every k6 persona and every e2e spec but the dashboard
# capture still signs into `default-farm`.
#
# HARD SAFETY RULE: every docker command below runs under the dedicated
# `cluckwork-sim` compose project. Before anything destructive, the project
# name that will actually be used is asserted to equal `cluckwork-sim` and
# the script ABORTS otherwise — the real dev stack
# (deploy/docker-compose.yml) owns a named Postgres volume under the DEFAULT
# compose project, and a `down -v` under any other project risks deleting
# the wrong volume, including the developer's real local database. Never run
# a bare `docker compose down -v` against this stack.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$SCRIPT_DIR/.env.sim"
COMPOSE_FILE="$SCRIPT_DIR/docker-compose.sim.yml"
OUT_DIR="$SCRIPT_DIR/out"
MANIFEST_FILE="$OUT_DIR/manifest.json"
APP_PORT=8081
READY_TIMEOUT_SECONDS=300

if [[ ! -f "$ENV_FILE" ]]; then
  echo "tools/simulation/.env.sim not found — run bootstrap.sh first." >&2
  exit 1
fi

# --- HARD SAFETY GATE (must run before ANY docker command) -----------------
# .env.sim itself sets COMPOSE_PROJECT_NAME=cluckwork-sim, but an operator's
# shell can still override it — so this checks the value that will actually
# be used (the shell env wins over anything in the --env-file), not just
# what the file says.
COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-cluckwork-sim}"
if [[ "$COMPOSE_PROJECT_NAME" != "cluckwork-sim" ]]; then
  echo "ABORT: resolved compose project is '${COMPOSE_PROJECT_NAME}', not 'cluckwork-sim'." >&2
  echo "Refusing to continue — this script's 'down -v' must never run against any" >&2
  echo "project other than the dedicated cluckwork-sim one. The real dev stack" >&2
  echo "(deploy/docker-compose.yml) owns a named Postgres volume under the DEFAULT" >&2
  echo "project; running this under the wrong project risks deleting the wrong" >&2
  echo "volume. Do not override COMPOSE_PROJECT_NAME for this script." >&2
  exit 1
fi
echo "Compose project: ${COMPOSE_PROJECT_NAME} (safety gate passed)."

# #1285 (record 1282 decision 20) — an optional second compose file, passed to
# every compose call; e2e-smoke.yml passes the passkey overlay. verify-harness.sh,
# which runs before the first compose call, checks that it exists.
COMPOSE_FILES=(-f "$COMPOSE_FILE")
[[ -z "${SIM_COMPOSE_OVERLAY:-}" ]] || COMPOSE_FILES+=(-f "$SIM_COMPOSE_OVERLAY")

compose() {
  docker compose -p "$COMPOSE_PROJECT_NAME" --env-file "$ENV_FILE" "${COMPOSE_FILES[@]}" "$@"
}

read_env_value() {
  local key="$1"
  grep -E "^${key}=" "$ENV_FILE" | tail -n1 | cut -d'=' -f2-
}

# Rotates a freshly provisioned Owner off the one-time password its verb printed
# and onto the stable one .sim-cast.json carries, through the REAL login +
# change-password endpoints — the same pair the SPA's first-login "Set your
# password" screen uses. Proving the login also proves the temporary password
# actually reached the account, and change-password clears #283's
# MustChangePassword gate before anything else in this script runs.
#
# One function, two callers: the default farm's bootstrap-admin Owner and the
# README-capture farm's provision-account Owner. They differ only by farm code,
# and a second copy of a credential-rotation block is exactly the duplication
# that drifts on the half nobody re-reads.
rotate_owner_password() {
  FARM_CODE="$1" OWNER_EMAIL="$2" TEMP_PASSWORD="$3" FINAL_PASSWORD="$4" \
    APP_PORT="$APP_PORT" python3 - <<'PY'
import json
import os
import sys
import urllib.request
import uuid

base = f"http://127.0.0.1:{os.environ['APP_PORT']}/api/v1/auth"
farm_code = os.environ["FARM_CODE"]
email = os.environ["OWNER_EMAIL"]
temp_password = os.environ["TEMP_PASSWORD"]
final_password = os.environ["FINAL_PASSWORD"]


def post(path, body, token=None, idempotency_key=None):
    req = urllib.request.Request(
        f"{base}{path}",
        data=json.dumps(body).encode(),
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    if idempotency_key:
        req.add_header("Idempotency-Key", idempotency_key)
    try:
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as exc:
        # The status and title only: a failed login's body can carry a sign-in
        # challenge (#1274), which is a credential.
        try:
            problem = json.loads(exc.read())
        except ValueError:
            problem = None
        title = problem.get("title") if isinstance(problem, dict) else None
        print(f"FAILED: POST {path} -> {exc.code} {title}", file=sys.stderr)
        sys.exit(1)


login = post("/login", {"farmCode": farm_code, "email": email, "password": temp_password})
post(
    "/change-password",
    {"currentPassword": temp_password, "newPassword": final_password},
    token=login["accessToken"],
    idempotency_key=str(uuid.uuid4()),
)
print(f"Owner {email} ({farm_code}) rotated onto the stable .sim-cast.json password.")
PY
}

# #1281 — a second Owner of the farm, with two-factor on. The main Owner adds
# them through the Users route, and they turn two-factor on through the real
# step-up, start and confirm routes, as a person would. They go into the
# cast file as `twoFactorOwner`, with their `totpKey`, outside `cast`, whose
# size k6's baseline depends on. k6's auth smoke, the verify client and the
# two-factor Playwright spec sign them in with codes. The main Owner stays
# unenrolled: an Owner passes the gate only during the grace period, which
# starts afresh at every reset, so the rest of the suite signs in with no code.
# #1285 — while passkeys are on (the passkeys-e2e overlay), they also register
# a passkey made by passkey.py, which goes into the cast file as
# `twoFactorOwner.passkey` for the Playwright passkey spec.
add_enrolled_owner() {
  # Its own line, so a failed lookup stops the reset (set -e ignores a failure
  # inside an environment prefix).
  local origin
  origin="$(passkey_origin)"
  FARM_CODE="$1" OWNER_EMAIL="$2" OWNER_PASSWORD="$3" CAST_FILE="$4" \
    APP_PORT="$APP_PORT" SIM_DIR="$SCRIPT_DIR" PASSKEY_ORIGIN="$origin" python3 - <<'PY'
import json
import os
import secrets
import sys
import urllib.request
import uuid
from urllib.parse import urlsplit

base = f"http://127.0.0.1:{os.environ['APP_PORT']}/api/v1"
farm_code = os.environ["FARM_CODE"]


def post(path, body, token=None, step_up=None, host=None):
    req = urllib.request.Request(
        f"{base}{path}",
        data=json.dumps(body).encode(),
        method="POST",
        headers={"Content-Type": "application/json", "Idempotency-Key": str(uuid.uuid4())},
    )
    # A passkey ceremony is bound to the request's host, which must be the
    # origin's host: the browser reaches the app through the TLS proxy.
    if host:
        req.add_header("Host", host)
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    if step_up:
        req.add_header("X-Cluckwork-Step-Up", step_up)
    try:
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as exc:
        # The status and title only: a failed login's body can carry a sign-in
        # challenge (#1274), which is a credential.
        try:
            problem = json.loads(exc.read())
        except ValueError:
            problem = None
        title = problem.get("title") if isinstance(problem, dict) else None
        print(f"FAILED: POST {path} -> {exc.code} {title}", file=sys.stderr)
        sys.exit(1)


def sign_in(email, password):
    return post("/auth/login", {"farmCode": farm_code, "email": email, "password": password})["accessToken"]


def step_up(token, password):
    return post("/auth/step-up", {"password": password}, token=token)["token"]


owner_password = os.environ["OWNER_PASSWORD"]
owner_token = sign_in(os.environ["OWNER_EMAIL"], owner_password)

sys.path.insert(0, os.environ["SIM_DIR"])
import totp

cast_file = os.environ["CAST_FILE"]
with open(cast_file) as f:
    cast = json.load(f)
email = f"sim-owner-2fa@{cast['emailDomain']}"
password = f"Aa1!{secrets.token_urlsafe(18)}"
post("/users", {"email": email, "password": password, "role": "Admin", "name": "Two-factor Owner"},
     token=owner_token, step_up=step_up(owner_token, owner_password))
token = sign_in(email, password)
key = post("/auth/two-factor/start", {}, token=token, step_up=step_up(token, password))["key"]
confirmed = post("/auth/two-factor/confirm", {"code": totp.code(key)}, token=token)

cast["twoFactorOwner"] = {"email": email, "password": password, "role": "Owner", "totpKey": key}

origin = os.environ["PASSKEY_ORIGIN"]
if origin:
    import passkey

    # The confirm ended the older session. A recovery code steps up, because
    # the authenticator code just confirmed cannot be used again.
    token = confirmed["accessToken"]
    grant = post("/auth/step-up", {"password": password, "code": confirmed["recoveryCodes"][0]}, token=token)["token"]
    host = urlsplit(origin).netloc
    ceremony = post("/auth/passkeys/options", {}, token=token, host=host)
    credential, entry = passkey.attest(ceremony["options"], origin)
    post("/auth/passkeys", {"ceremony": ceremony["ceremony"], "credential": credential, "name": "Sim passkey"},
         token=token, step_up=grant, host=host)
    cast["twoFactorOwner"]["passkey"] = entry
with open(cast_file, "w") as f:
    json.dump(cast, f, indent=2)
    f.write("\n")
print(f"Owner {email} ({farm_code}) added with two-factor on{' and a passkey' if origin else ''}; "
      f"the key is in {os.path.basename(cast_file)}.")
PY
}

# #1285 — the passkey origin the app really gets, empty while passkeys are off.
passkey_origin() {
  compose config --format json | python3 -c \
    'import json, sys; print(json.load(sys.stdin)["services"]["app"]["environment"].get("Passkeys__Origins__0") or "")'
}

# Signs in with the STABLE password and reports how much production data the farm
# holds. Two jobs in one round trip, both of which the caller needs: the login
# answers "does .sim-cast.json still match this database", and the flock count
# answers "is there anything here to photograph". A seed that reports
# AlreadySeeded exits 0 while proving neither.
verify_owner_farm() {
  FARM_CODE="$1" OWNER_EMAIL="$2" OWNER_PASSWORD="$3" MIN_FLOCKS="$4" \
    APP_PORT="$APP_PORT" python3 - <<'PY'
import json
import os
import sys
import urllib.request

base = f"http://127.0.0.1:{os.environ['APP_PORT']}/api/v1"
farm_code = os.environ["FARM_CODE"]
email = os.environ["OWNER_EMAIL"]
password = os.environ["OWNER_PASSWORD"]
min_flocks = int(os.environ["MIN_FLOCKS"])

req = urllib.request.Request(
    f"{base}/auth/login",
    data=json.dumps({"farmCode": farm_code, "email": email, "password": password}).encode(),
    method="POST",
    headers={"Content-Type": "application/json"},
)
try:
    with urllib.request.urlopen(req) as resp:
        token = json.loads(resp.read())["accessToken"]
except urllib.error.HTTPError as exc:
    print(
        f"FAILED: {email} cannot sign in to '{farm_code}' ({exc.code}) — .sim-cast.json and "
        f"the database disagree. Regenerate and reseed: bash tools/simulation/bootstrap.sh "
        f"--force && bash tools/simulation/reset.sh",
        file=sys.stderr,
    )
    sys.exit(1)

flocks_req = urllib.request.Request(
    f"{base}/flocks?includeArchived=true", headers={"Authorization": f"Bearer {token}"}
)
with urllib.request.urlopen(flocks_req) as resp:
    flocks = json.loads(resp.read())

if len(flocks) < min_flocks:
    print(
        f"FAILED: farm '{farm_code}' holds {len(flocks)} flock(s), expected at least "
        f"{min_flocks} — the demo seed did not land.",
        file=sys.stderr,
    )
    sys.exit(1)

print(f"farm '{farm_code}' OK: Owner signs in, {len(flocks)} flocks.")
PY
}

echo "== Sim reset: project ${COMPOSE_PROJECT_NAME} =="

# Self-check FIRST, before the destructive `down -v` and the image rebuild
# below (#370). Every one of the four breakages that left this harness unable
# to boot merged main was a config or logic defect visible without starting
# anything — so catching them here costs ~0.1s and saves wiping a volume and
# rebuilding an image only to fail five minutes later at /health/ready, which
# is exactly how they were actually found.
#
# Resolved from THIS script's own location, never from an ambient SIM_DIR: an
# exported SIM_DIR pointing at another checkout would verify that harness and
# then wipe this one (PR #371 review). Same class of ambient-override bug the
# verifier itself was just fixed for — reintroduced one line into the caller.
bash "$SCRIPT_DIR/verify-harness.sh"
VITE_BUILD_SHA="$(bash "$SCRIPT_DIR/build-sha.sh")"
export VITE_BUILD_SHA

echo "-- down -v (cluckwork-sim volumes only) --"
compose down -v --remove-orphans

# The app container bind-mounts this dir (./out:/app/sim-cast) and writes
# manifest.json into it as root. Docker auto-creates a bind-mount target
# that doesn't already exist on the host, and does so as root — which then
# blocks any HOST-side process (canary.spec.ts's `mkdir out/canary-vitals`,
# run outside Docker) from creating anything under it. Creating it here,
# as this script's own (non-root) user, before compose ever touches it,
# means Docker reuses the existing directory instead of auto-vivifying a
# root-owned one — the container still writes manifest.json as root, but
# the directory itself stays owned by whoever ran this script.
mkdir -p "$OUT_DIR"
# codex review, PR #430: `mkdir -p` alone is a no-op on a directory that
# ALREADY exists, regardless of who owns it — so a dev box that hit this
# bug before this fix landed (./out auto-vivified root-owned by an earlier
# run) would stay broken forever, silently. Repair that case too, but only
# when actually needed: `-w` gates the Docker round-trip to the (rare)
# broken case instead of running it on every reset. That gate also matters
# for a second reason (codex review, PR #430 round 2): under rootless
# Docker / userns-remap, the container's UID 0 doing this chown does not
# map straight to the host UID we pass in — it can fail, or worse, leave
# ./out owned by some remapped/subordinate UID instead of actually fixing
# it. Skipping the helper whenever ./out is already host-writable keeps
# that failure mode out of the common path entirely. Residual: if you ARE
# on rootless/userns-remapped Docker and ./out genuinely is broken, this
# repair may not produce a correctly host-owned directory — remove
# tools/simulation/out by hand (so mkdir -p above recreates it fresh, as
# your own user) rather than relying on this chown in that setup.
if [[ ! -w "$OUT_DIR" ]]; then
  echo "-- ./out is not writable by $(id -un) — repairing ownership via Docker --"
  docker run --rm -v "$OUT_DIR:/out" alpine chown -R "$(id -u):$(id -g)" /out
fi

echo "-- config -q (validate before build) --"
compose config -q

# CLUCKWORK_SIM_REUSE_IMAGE=1 (CI only): e2e-smoke.yml has already built and
# tagged cluckwork-sim-app:latest via buildx against a layer cache shared with
# ci.yml's image job, so compose must not rebuild over it. `up` without
# `--build` still builds a MISSING image for a build:-only service, so a cold
# run works either way; the default (unset) keeps the always-rebuild behavior
# every local flow relies on.
if [[ "${CLUCKWORK_SIM_REUSE_IMAGE:-0}" == "1" ]]; then
  echo "-- up -d (reusing pre-built cluckwork-sim-app:latest) --"
  compose up -d
else
  echo "-- up -d --build --"
  compose up -d --build
fi

# --- Wait for /health/ready (covers boot + migration + the base seed) -----
echo "-- waiting up to ${READY_TIMEOUT_SECONDS}s for /health/ready --"
deadline=$(($(date +%s) + READY_TIMEOUT_SECONDS))
until curl -fsS -o /dev/null "http://127.0.0.1:${APP_PORT}/health/ready"; do
  if (( $(date +%s) >= deadline )); then
    echo "TIMEOUT waiting for /health/ready after ${READY_TIMEOUT_SECONDS}s." >&2
    compose logs app --tail=200 >&2 || true
    exit 1
  fi
  sleep 3
done
echo "/health/ready -> 200."

# --- Preflight 1: plain HTTP root is 200, not a 307 HTTPS redirect ---------
echo "-- preflight: GET / is 200 (no HTTPS redirect on plain HTTP) --"
root_status="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${APP_PORT}/")"
if [[ "$root_status" != "200" ]]; then
  echo "FAILED: GET / returned ${root_status} (expected 200 — a 307 would mean an" >&2
  echo "unwanted HTTPS redirect on plain HTTP)." >&2
  exit 1
fi
echo "GET / -> 200."

# --- Preflight 2: pg_stat_statements is preloaded and queryable ------------
echo "-- preflight: pg_stat_statements --"
PGDB="$(read_env_value POSTGRES_DB)"
PGUSER="$(read_env_value POSTGRES_USER)"
compose exec -T db psql -U "$PGUSER" -d "$PGDB" -v ON_ERROR_STOP=1 \
  -c "CREATE EXTENSION IF NOT EXISTS pg_stat_statements;" \
  -c "SELECT count(*) FROM pg_stat_statements;" >/dev/null
echo "pg_stat_statements OK."

# --- First-run admin (#283): bootstrap-admin, then rotate off the printed --
# one-time password to the STABLE credential .sim-cast.json already carries.
# Always a fresh create here — reset.sh just did `down -v`, so the account
# never has an Owner yet; the "already provisioned" no-op branch never fires
# in this script's flow.
echo "-- bootstrap-admin (one-shot, first-run Owner) --"
SEED_ADMIN_EMAIL="$(read_env_value SIM_ADMIN_EMAIL)"
SEED_ADMIN_PASSWORD="$(read_env_value SIM_ADMIN_PASSWORD)"
BOOTSTRAP_OUTPUT="$(compose run --rm app bootstrap-admin --email "$SEED_ADMIN_EMAIL")"
# REDACTED on the way to the terminal. bootstrap-admin prints
# "Temporary password: <value>" on stdout by design (#283 — stdout only, never
# the logger), and this script needs that value; it does NOT need to re-print it.
# Echoing it raw put a live credential into every CI log of the E2E workflow,
# unmasked and retained (PR #392 review). The value is still captured below and
# rotated off seconds later — but a log is forever and a rotation is not
# retroactive.
# Matched ANYWHERE on the line, not anchored to the start: a log-level prefix or
# any indentation added to bootstrap-admin's output would slip past `^` and leak
# the value this redaction exists to hide.
printf '%s\n' "$BOOTSTRAP_OUTPUT" | sed 's/Temporary password: .*/Temporary password: <redacted>/'
TEMP_PASSWORD="$(printf '%s\n' "$BOOTSTRAP_OUTPUT" | sed -n 's/^Temporary password: //p')"
if [[ -z "$TEMP_PASSWORD" ]]; then
  echo "FAILED: could not find a 'Temporary password: ' line in bootstrap-admin's output." >&2
  exit 1
fi
echo "bootstrap-admin -> Owner created; rotating off the printed temporary password."

rotate_owner_password "default-farm" "$SEED_ADMIN_EMAIL" "$TEMP_PASSWORD" "$SEED_ADMIN_PASSWORD"

# --- Simulation seed: explicit one-shot command (#279) ---------------------
# The serving `app` container (started above) never boot-seeds simulation
# data and stays Production throughout. `seed --profile simulation` runs
# here as a SEPARATE, short-lived container via `compose run --rm` — it
# inherits the `app` service's image, environment, and the `./out:/app/
# sim-cast` volume (so the manifest lands on the host below), but with
# ASPNETCORE_ENVIRONMENT overridden to Development just for this one-shot
# process: Program.cs's prod guard refuses `seed --profile simulation` in
# Production (verified separately — see README), so Production must never
# be the environment this command runs under.
#
# --user 0: the image runs as the non-root `app` user (uid 1654, #267 image
# hardening) so the PRODUCTION serving container drops root. But this throwaway
# one-shot must write its completion manifest to the ./out bind mount, which
# Docker creates root-owned — so uid 1654 gets EACCES and the manifest preflight
# below fails. Overriding just this short-lived seed container back to root
# restores the pre-#267 write (./out was always root-owned; the serving `app`
# above stays non-root). Keep --user 0 here or reset breaks at the manifest step.
echo "-- seed --profile simulation (one-shot, non-Production, root for ./out write) --"
if ! compose run --rm --user 0 -e ASPNETCORE_ENVIRONMENT=Development app \
    seed --profile simulation; then
  echo "FAILED: 'seed --profile simulation' exited non-zero." >&2
  exit 1
fi
echo "seed --profile simulation -> exit 0."

# --- Preflight 3: seeder manifest is complete with the expected user count -
echo "-- preflight: sim manifest (${MANIFEST_FILE}) --"
if [[ ! -f "$MANIFEST_FILE" ]]; then
  echo "FAILED: ${MANIFEST_FILE} does not exist (SimulationDataSeeder should have" >&2
  echo "written it to Simulation__CredentialOutputPath, mounted at ./out on the host)." >&2
  exit 1
fi

EXPECTED_USERS=$(( \
  1 \
  + $(read_env_value Simulation__Managers) \
  + $(read_env_value Simulation__Sales) \
  + $(read_env_value Simulation__Workers) \
  + $(read_env_value Simulation__ReadOnly) \
))

MANIFEST_FILE="$MANIFEST_FILE" EXPECTED_USERS="$EXPECTED_USERS" python3 - <<'PY'
import json
import os
import sys

path = os.environ["MANIFEST_FILE"]
expected_users = int(os.environ["EXPECTED_USERS"])

with open(path) as f:
    manifest = json.load(f)

if manifest.get("complete") is not True:
    print(f"FAILED: manifest 'complete' is {manifest.get('complete')!r}, expected True.", file=sys.stderr)
    sys.exit(1)

actual_users = manifest.get("counts", {}).get("usersTotal")
if actual_users != expected_users:
    print(
        f"FAILED: manifest counts.usersTotal is {actual_users!r}, expected {expected_users}.",
        file=sys.stderr,
    )
    sys.exit(1)

print(f"manifest OK: complete=true, counts.usersTotal={actual_users}.")
PY

# --- A second Owner with two-factor on (#1281) -----------------------------
# After the manifest check, which counts only the users the seeder made.
echo "-- a second Owner, with two-factor on (#1281) --"
add_enrolled_owner "default-farm" "$SEED_ADMIN_EMAIL" "$SEED_ADMIN_PASSWORD" "$SCRIPT_DIR/.sim-cast.json"

# --- The README-capture farm: a SECOND farm, demo-seeded --------------------
#
# WHY IT EXISTS, because it is not obvious and will otherwise be deleted as
# clutter: the root README embeds a dashboard screenshot, and the simulation
# fixture above cannot produce one. That fixture seeds ~100 catalog flocks which
# are placed, active and never file, so every day owes a count nobody filed, no
# day is complete, the trend strip has no peak to scale against and draws
# fourteen identical 2% floor stubs. The product rule is right and the fixture's
# counts are pinned by the picker-paging specs, k6 and the e2e suite — so the
# fixture stays and the capture moves to a farm shaped like a real small one.
# The demo profile is exactly that shape: two houses, one of them deliberately
# unrecorded today, which is the "no entry" alarm state the README caption
# describes.
#
# Its timezone is Simulation__TimeZoneId, not a literal: two farms on one stack
# disagreeing about what day it is would make every farm-clock spec's answer
# depend on which farm it happened to ask.
README_FARM_CODE="$(read_env_value README_FARM_CODE)"
README_FARM_NAME="$(read_env_value README_FARM_NAME)"
README_OWNER_EMAIL="$(read_env_value README_OWNER_EMAIL)"
README_OWNER_PASSWORD="$(read_env_value README_OWNER_PASSWORD)"
README_FARM_TIMEZONE="$(read_env_value Simulation__TimeZoneId)"

echo "-- provision-account ${README_FARM_CODE} (one-shot, README capture farm) --"
# Same redaction as bootstrap-admin above, and for the same reason:
# provision-account prints "Temporary password: <value>" on stdout by design, and
# this script needs the value but must never echo it into a CI log.
#
# stderr is folded into the capture so the already-exists branch can read the
# verb's own failure code rather than guessing from an exit status.
if PROVISION_OUTPUT="$(compose run --rm app provision-account \
      --slug "$README_FARM_CODE" \
      --name "$README_FARM_NAME" \
      --owner-email "$README_OWNER_EMAIL" \
      --timezone "$README_FARM_TIMEZONE" 2>&1)"; then
  printf '%s\n' "$PROVISION_OUTPUT" | sed 's/Temporary password: .*/Temporary password: <redacted>/'
  README_TEMP_PASSWORD="$(printf '%s\n' "$PROVISION_OUTPUT" | sed -n 's/^Temporary password: //p')"
  if [[ -z "$README_TEMP_PASSWORD" ]]; then
    echo "FAILED: could not find a 'Temporary password: ' line in provision-account's output." >&2
    exit 1
  fi
  rotate_owner_password "$README_FARM_CODE" "$README_OWNER_EMAIL" \
    "$README_TEMP_PASSWORD" "$README_OWNER_PASSWORD"
else
  printf '%s\n' "$PROVISION_OUTPUT" | sed 's/Temporary password: .*/Temporary password: <redacted>/'
  # This script's own flow reaches here never: `down -v` ran at the top, so the
  # farm cannot already exist — the same reasoning the bootstrap-admin block
  # states for its "already provisioned" no-op. The branch is here because
  # provision-account's duplicate behaviour is NOT a no-op like
  # bootstrap-admin's: it exits 1 with Provision.SlugTaken* and prints no
  # password, so a hand-run of this section against a live stack would otherwise
  # abort on a farm that is already correct. Converging needs the credential to
  # still work, which is the one thing the exit code does not say — so ask.
  if printf '%s' "$PROVISION_OUTPUT" | grep -q 'Provision.SlugTaken'; then
    echo "-- ${README_FARM_CODE} already exists; checking the stable credential still works --"
    verify_owner_farm "$README_FARM_CODE" "$README_OWNER_EMAIL" "$README_OWNER_PASSWORD" 0
  else
    echo "FAILED: 'provision-account --slug ${README_FARM_CODE}' exited non-zero." >&2
    exit 1
  fi
fi

# No `--user 0` here, unlike the simulation seed above: the demo profile writes
# no completion manifest, so this one-shot never touches the ./out bind mount and
# the image's non-root `app` user is enough. ASPNETCORE_ENVIRONMENT is still
# overridden — DemoDataSeeder is not registered in Production.
echo "-- seed --profile demo --farm-code ${README_FARM_CODE} (one-shot, non-Production) --"
if ! compose run --rm -e ASPNETCORE_ENVIRONMENT=Development app \
    seed --profile demo --farm-code "$README_FARM_CODE"; then
  echo "FAILED: 'seed --profile demo --farm-code ${README_FARM_CODE}' exited non-zero." >&2
  exit 1
fi
echo "seed --profile demo --farm-code ${README_FARM_CODE} -> exit 0."

# --- Preflight 4: the capture farm is signable and populated ---------------
# Exit 0 above covers the fresh path but not the converging one: a seed that
# finds flocks already there reports AlreadySeeded, which is a success. Three
# flocks is the demo fixture's own count (two active houses plus the depleted
# 2025 batch).
echo "-- preflight: ${README_FARM_CODE} is signable and populated --"
verify_owner_farm "$README_FARM_CODE" "$README_OWNER_EMAIL" "$README_OWNER_PASSWORD" 3

echo "== Sim reset complete: cluckwork-sim is up, migrated, seeded, and verified. =="
echo "App:      http://127.0.0.1:${APP_PORT}/"
echo "Manifest: ${MANIFEST_FILE}"
echo "Cast:     $(dirname "$ENV_FILE")/.sim-cast.json"
echo "Farms:    default-farm (simulation fixture), ${README_FARM_CODE} (demo, README capture)"
