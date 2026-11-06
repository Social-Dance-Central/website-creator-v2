#!/usr/bin/env bash
#
# One-command local CONTAINER stack: build + run the web editor and export/publish
# worker and collaboration service as Docker containers, wired to the local Supabase CLI stack, with the Yjs
# editor flag ON so save/publish can be tested end-to-end.
#
# Idempotent and NON-INTERACTIVE — safe to re-run and safe for an agent to run
# unattended. It:
#   1. Preflights docker + the Supabase CLI.
#   2. Runs `npm run setup:local` (brings Supabase up + seeds admin user + demo page).
#   3. Pulls the live local keys from `supabase status` and exports the names that
#      docker-compose.yml substitutes.
#   4. `docker compose up --build -d` (web builds the image; worker/collab reuse it).
#   5. Waits for the web and collaboration containers to become healthy.
#
# Usage:  ./scripts/stack-up.sh [admin-email]
# See:    docs/LOCAL_DOCKER_STACK.md
#
set -euo pipefail

cd "$(dirname "$0")/.."   # repo root, regardless of where we're invoked from

EMAIL="${1:-rodrigo@rodrigomompo.com}"
WEB_URL="http://localhost:8095"
COLLAB_URL="http://localhost:1234"

# ── 1. Preflight ───────────────────────────────────────────────────────────
if ! command -v supabase >/dev/null 2>&1; then
  echo "✗ Supabase CLI not found. Install it:  brew install supabase/tap/supabase" >&2
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  echo "✗ Docker isn't running. Start Docker Desktop, then re-run this script." >&2
  exit 1
fi

# ── 2. Bring up Supabase + seed (idempotent) ───────────────────────────────
echo "→ Bringing up local Supabase + seeding admin user + demo page…"
npm run setup:local -- "$EMAIL"

# ── 3. Pull live keys from the running stack and export for compose ─────────
echo "→ Reading live Supabase keys from 'supabase status'…"
eval "$(supabase status -o env | sed 's/^/export /')"
: "${PUBLISHABLE_KEY:?supabase did not report PUBLISHABLE_KEY — is the stack healthy?}"
: "${SERVICE_ROLE_KEY:?}"
export SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY"
export SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY"

# ── 4. Build + run the containers ──────────────────────────────────────────
echo "→ Building + starting web, worker, and collaboration containers…"
docker compose up --build -d

# A `supabase start` during setup:local can restart the DB under a worker container
# left running from a previous `up` — pg-boss holds a direct connection to :54322 and
# does not always auto-recover, so bounce the worker for a clean reconnect. Harmless on
# a fresh run (it just restarted the freshly-started worker).
echo "→ Bouncing the worker for a clean pg-boss reconnect…"
docker compose restart worker >/dev/null

# ── 5. Wait for the web container to become healthy ────────────────────────
echo -n "→ Waiting for web health"
ready=""
for _ in $(seq 1 60); do
  if curl -sf "$WEB_URL/api/v1/health" >/dev/null 2>&1; then
    ready="yes"; echo " — ready."; break
  fi
  echo -n "."
  sleep 2
done
if [[ -z "$ready" ]]; then
  echo
  echo "✗ Web did not become healthy in time. Recent logs:" >&2
  docker compose logs --tail 40 web >&2 || true
  exit 1
fi

echo -n "→ Waiting for collaboration health"
collab_ready=""
for _ in $(seq 1 60); do
  if curl -sf "$COLLAB_URL/" >/dev/null 2>&1; then
    collab_ready="yes"; echo " — ready."; break
  fi
  echo -n "."
  sleep 2
done
if [[ -z "$collab_ready" ]]; then
  echo
  echo "✗ Collaboration service did not become healthy in time. Recent logs:" >&2
  docker compose logs --tail 40 collab >&2 || true
  exit 1
fi

MAILPIT_URL_EFFECTIVE="${MAILPIT_URL:-${INBUCKET_URL:-http://127.0.0.1:54324}}"

echo
echo "✓ Local container stack is up."
echo "    Editor:        $WEB_URL/dev/editor"
echo "    Sign in:       $WEB_URL/sign-in   (admin: $EMAIL)"
echo "    Magic-link:    $MAILPIT_URL_EFFECTIVE   (the login email lands here)"
echo "    Collab editor: ws://localhost:1234 (VITE_COLLAB_URL baked into the client bundle)"
echo "    Exports:       ./.local-exports  (publish writes here — no real R2/GitHub)"
echo
echo "  Containers:"
docker compose ps
echo
echo "  Tear down with:  npm run stack:down   (add --all to also stop Supabase)"
