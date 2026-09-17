#!/usr/bin/env bash
#
# Tear down the local container stack (web + worker). By default the Supabase CLI
# stack is LEFT RUNNING so a subsequent `npm run stack:up` is fast and the seeded
# data survives. Pass `--all` to also stop Supabase.
#
# Usage:  ./scripts/stack-down.sh [--all]
# See:    docs/LOCAL_DOCKER_STACK.md
#
set -euo pipefail

cd "$(dirname "$0")/.."   # repo root, regardless of where we're invoked from

echo "→ Stopping web + worker containers…"
docker compose down

if [[ "${1:-}" == "--all" ]]; then
  echo "→ --all: stopping the local Supabase stack too…"
  supabase stop || true
  echo "✓ Everything stopped."
else
  echo "✓ Containers stopped. Supabase left running (use --all to stop it too)."
fi
