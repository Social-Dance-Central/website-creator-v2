#!/usr/bin/env bash
#
# Pre-push gate — the cheap half of CI, run locally before anything leaves the
# machine. Deliberately does NOT run the test suite (about 1 min on a laptop for the
# full run, longer under load); use `npm run test:changed` for that.
#
#   1. npm run graph:check   — codebase-graph freshness (CI's `checks` job)
#   2. npm run typecheck     — tsc -b, check-only (never writes server-dist/)
#   3. eslint --max-warnings 0 over the JS/TS files this branch touches
#
# INSTALLING THE HOOK
#   This repo intentionally has NO `prepare` script: many of us work in shared
#   git worktrees (Conductor workspaces) where .git/hooks is COMMON to every
#   worktree, so an install-time hook write from one workspace silently changes
#   every sibling. Opt in explicitly, once per clone:
#
#       npx simple-git-hooks
#
#   (Config lives under "simple-git-hooks" in package.json. Re-run it after
#   changing that config. To skip the gate for one push: `git push --no-verify`.)
#
set -euo pipefail

npm run graph:check
npm run typecheck

# Lint only what this branch changed. --diff-filter=ACMR drops deletions, which
# would otherwise be handed to eslint as nonexistent paths.
changed_files=$(git diff --name-only --diff-filter=ACMR origin/main...HEAD -- \
  '*.ts' '*.tsx' '*.js' '*.mjs')

if [ -z "$changed_files" ]; then
  echo "pre-push: no added/changed JS/TS files vs origin/main — skipping eslint"
  exit 0
fi

# Respect configured ignores without counting skipped files as lint warnings.
printf '%s\n' "$changed_files" | tr '\n' '\0' | xargs -0 npx eslint --no-warn-ignored --max-warnings 0
