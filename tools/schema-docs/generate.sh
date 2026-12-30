#!/usr/bin/env bash
# #417 — generate (or verify) the committed PostgreSQL schema docs in docs/schema/.
#
#   tools/schema-docs/generate.sh                   regenerate docs/schema/ in place
#   tools/schema-docs/generate.sh --check           regenerate into a temp dir and diff
#                                                   against the committed docs; exit 1
#                                                   on any difference (CI staleness gate)
#   tools/schema-docs/generate.sh --check --no-build  skip `dotnet build` (CI after Build)
#   tools/schema-docs/generate.sh --pull-only       pre-pull pinned Postgres and tbls images
#
# Mechanism: start an ephemeral digest-pinned Postgres, apply the repository
# migrations with the existing `migrate` CLI verb, run digest-pinned tbls
# against the migrated database, tear everything down. The migrate step runs
# on the HOST (it needs the published localhost port); tbls runs as a
# container on a private docker network (it reaches Postgres by container
# name) — two deliberately different network paths.
#
# Rationale, pins, and maintenance rules: docs/decisions/417-schema-docs.md
set -euo pipefail

cd "$(dirname "$0")/../.."

# Keep in lockstep with every other copy of this pin — enforced by
# ContainerImagePinTests.PostgresImagePin_IsOneIdenticalStringAcrossEveryTrackedFile.
POSTGRES_IMAGE="postgres:18.4-trixie@sha256:3a82e1f56c8f0f5616a11103ac3d47e632c3938698946a7ad26da0df1334744a"
# tbls v1.95.0. Digest-pinned (repo convention for third-party images); not
# Dependabot-tracked — bumped manually, and the --check diff catches any
# output change a bump introduces. See the decision doc.
TBLS_IMAGE="ghcr.io/k1low/tbls@sha256:5d194e7baa9d14e740ee41f29985b8cb7601926fca019a4bb0c34b8c937bd8cb"

MODE="generate"
NO_BUILD=0
PULL_ONLY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --check) MODE="check" ;;
    --no-build) NO_BUILD=1 ;;
    --pull-only) PULL_ONLY=1 ;;
    *)
      echo "Usage: tools/schema-docs/generate.sh [--check] [--no-build] | --pull-only" >&2
      exit 2
      ;;
  esac
  shift
done

if [ "$PULL_ONLY" -eq 1 ]; then
  if [ "$MODE" = "check" ] || [ "$NO_BUILD" -eq 1 ]; then
    echo "Error: --pull-only cannot be combined with --check or --no-build." >&2
    exit 2
  fi
  docker image inspect "$POSTGRES_IMAGE" >/dev/null 2>&1 || docker pull -q "$POSTGRES_IMAGE" >/dev/null
  docker image inspect "$TBLS_IMAGE" >/dev/null 2>&1 || docker pull -q "$TBLS_IMAGE" >/dev/null
  exit 0
fi

APP_DLL="src/Cluckwork.Api/bin/Release/net11.0/Cluckwork.Api.dll"
if [ "$NO_BUILD" -eq 1 ] && [ ! -f "$APP_DLL" ]; then
  echo "Error: $APP_DLL not found; omit --no-build or build Release first." >&2
  exit 1
fi

NET="schema-docs-net-$$"
PG="schema-docs-pg-$$"
TMP_OUT=""
cleanup() {
  docker rm -fv "$PG" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
  if [ -n "$TMP_OUT" ]; then rm -rf "$TMP_OUT"; fi
}
trap cleanup EXIT

# Ephemeral, runtime-generated credentials — never committed, never reused.
PGPW="$(openssl rand -hex 16)"

docker network create "$NET" >/dev/null
docker run -d --name "$PG" --network "$NET" \
  -e POSTGRES_USER=cluckwork -e POSTGRES_PASSWORD="$PGPW" -e POSTGRES_DB=cluckwork \
  -p 127.0.0.1:0:5432 \
  "$POSTGRES_IMAGE" >/dev/null

# Same 60s readiness budget as ci.yml's smoke test uses for this image.
for i in $(seq 1 30); do
  if docker exec "$PG" pg_isready -h 127.0.0.1 -U cluckwork -d cluckwork >/dev/null 2>&1; then break; fi
  if [ "$i" = 30 ]; then echo "Postgres never became ready" >&2; exit 1; fi
  sleep 2
done

PORT="$(docker inspect -f '{{ (index (index .NetworkSettings.Ports "5432/tcp") 0).HostPort }}' "$PG")"

# Build by default so a local invocation never reuses a stale assembly after a
# migration is added. CI passes --no-build right after its own Release build.
if [ "$NO_BUILD" -eq 0 ]; then
  dotnet build Cluckwork.slnx --configuration Release
fi

# Testing environment — the same one the integration-test factory uses, and
# for the same reason: not Development (which would pull the developer's
# user-secrets into the run and break clean-checkout parity), not Production
# (whose serving guards and TLS floor don't apply to a one-off local
# migrate). The host still boots, so it needs a JWT keypair — an ephemeral
# one, mirroring ci.yml's migrate step.
JWT_PRIV="$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 2>/dev/null)"
JWT_PUB="$(printf '%s' "$JWT_PRIV" | openssl rsa -pubout 2>/dev/null)"

ASPNETCORE_ENVIRONMENT=Testing \
Database__Provider=Postgres \
ConnectionStrings__Default="Host=127.0.0.1;Port=${PORT};Database=cluckwork;Username=cluckwork;Password=${PGPW}" \
Jwt__PrivateKeyPem="$JWT_PRIV" \
Jwt__PublicKeyPem="$JWT_PUB" \
Jwt__Issuer=schema-docs Jwt__Audience=schema-docs \
dotnet "$APP_DLL" migrate

DSN="postgres://cluckwork:${PGPW}@${PG}:5432/cluckwork?sslmode=disable"

run_tbls() { # $1 = extra volume args (may be empty), $2 = docPath override (may be empty)
  # --rm-dist, never --force: --force overwrites but does NOT delete pages of
  # dropped/renamed tables, leaving a stale file no regeneration can clear.
  # --user: the image runs as root; without this the generated files end up
  # root-owned on Linux hosts.
  # shellcheck disable=SC2086
  docker run --rm --network "$NET" --user "$(id -u):$(id -g)" \
    -v "$PWD:/work" $1 -w /work \
    "$TBLS_IMAGE" doc --rm-dist "$DSN" $2
}

if [ "$MODE" = "generate" ]; then
  run_tbls "" ""
  echo "Generated docs/schema/ — commit it alongside the migration that changed the schema."
else
  TMP_OUT="$(mktemp -d)"
  run_tbls "-v ${TMP_OUT}:/schema-check" "/schema-check"
  # A generation that silently produced nothing must never read as "up to
  # date" — README.md is the one file every tbls run emits.
  if [ ! -f "$TMP_OUT/README.md" ]; then
    echo "Schema-docs generation produced no output — refusing to compare." >&2
    exit 1
  fi
  if ! diff -r docs/schema "$TMP_OUT" >/dev/null 2>&1; then
    echo "docs/schema/ is STALE — it does not match what the migrations produce." >&2
    echo "Regenerate with: tools/schema-docs/generate.sh" >&2
    diff -r docs/schema "$TMP_OUT" >&2 || true
    exit 1
  fi
  echo "docs/schema/ is up to date."
fi
