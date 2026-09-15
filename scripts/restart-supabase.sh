#!/usr/bin/env bash
#
# Restart the local Supabase CLI stack (e.g. after editing supabase/config.toml) and
# then bounce the worker container so pg-boss re-establishes its direct connection to
# Postgres :54322 — the worker holds a raw pool that does NOT auto-recover when the DB
# container restarts out from under it. Local data is preserved (docker volume).
#
# Usage:  ./scripts/restart-supabase.sh
# See:    docs/LOCAL_DOCKER_STACK.md
#
set -euo pipefail

cd "$(dirname "$0")/.."   # repo root

if ! docker info >/dev/null 2>&1; then
  echo "✗ Docker isn't running. Start Docker Desktop, then re-run." >&2
  exit 1
fi

echo "→ Restarting local Supabase (data preserved via volume)…"
supabase stop
supabase start

# Only bounce the worker if the container stack is actually up.
if docker compose ps --status running --services 2>/dev/null | grep -qx worker; then
  echo "→ Bouncing the worker for a clean pg-boss reconnect…"
  docker compose restart worker >/dev/null
  # Confirm it reconnected.
  for _ in $(seq 1 15); do
    if docker compose logs worker --since 30s 2>/dev/null | grep -qiE "pg-boss connected|listening for jobs"; then
      echo "✓ Worker reconnected to Postgres."
      break
    fi
    sleep 2
  done
else
  echo "ℹ Worker container not running — skipping the bounce (start the stack with npm run stack:up)."
fi

echo "✓ Supabase restarted. If you changed [auth] site_url/redirect URLs, request a fresh magic link."
