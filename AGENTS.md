# Repository guide for coding agents

This is the canonical contributor guide for every coding agent. Agent-specific files such as
`CLAUDE.md` must point here instead of duplicating these instructions.

## Continuous integration policy

**`lint`, `test`, and `coverage` run on `main`/`prod` pushes only — never on pull requests.**
This is a deliberate, owner-approved cost decision (2026-09-10): CI minutes for the sharded test
matrix, the coverage merge, and lint are spent post-merge, not on every PR push. Pull requests are
still gated by the lightweight `checks` job (typecheck, `graph:check`, build, size-limit, `npm
audit`) and by `database-security`.

Rules for agents:

- **Do not re-enable `lint`, `test`, or `coverage` on `pull_request`.** The owner accepted the
  trade-off that PRs don't run these; run the full suite locally before handoff instead.
- The gating is job-level `if: github.event_name == 'push'` in `.github/workflows/ci.yml`, chosen
  on purpose: a job skipped by a job-level `if:` still reports a check run that branch protection
  treats as success, so PRs stay mergeable. Do not convert this to `on:`/`paths` filtering, which
  would leave required checks pending and block merges.
- `docs/production-readiness-audit.md` finding **A-7** and `docs/improvement-plan.md`'s PR-CI note
  describe this as **Accepted / won't-fix**, not an open finding. Do not "fix" them by adding
  PR-time testing.
- If a task genuinely appears to require PR-time testing, surface it to the owner for sign-off
  rather than silently reverting this policy.

## Running the app locally

The editor runs against a local Supabase stack (Postgres, Auth, Storage, Studio, and Mailpit):

```bash
npm run setup:local   # idempotent: starts Supabase, writes .env, seeds demo data
npm run dev:local     # Express + Vite on http://localhost:8080
```

- Prerequisites: Node 24, Docker, and the Supabase CLI (`brew install supabase/tap/supabase`).
- Check an existing stack with `supabase status`; rerun `npm run setup:local` after a database reset.
- For headless readiness checks, poll `http://localhost:8080/api/v1/health`.
- Local sign-in links are captured by Mailpit at `http://127.0.0.1:54324`; headless clients can
  fetch the newest message from `GET http://127.0.0.1:54324/api/v1/messages`.
- See `docs/LOCAL_DEVELOPMENT.md` for the full workflow and optional export worker.

## Navigate with the committed codebase graph

Treat the graph as a map, not as source. Confirm behavioral claims against the real code.

1. Read `docs/codebase-graph/knowledge/HANDOFF.md` for queries and the refactor protocol.
2. Use `docs/codebase-graph/knowledge/graph.index.json` to select a graph shard.
3. Before editing a source file, read its matching prompt under
   `docs/codebase-graph/knowledge/file-prompts/`.
4. Use `docs/codebase-graph/CODEMAP.md` and `graph.json` for structural navigation.
5. Open only the source and tests needed to confirm the graph's claims.

After changing source behavior, update the prompt's editable META/SEMANTIC regions and run:

```bash
npm run graph:build -- --stamp <changed-source-paths...>
npm run graph:check
```

Never edit generated AUTO spans. The maintenance contract is in
`.agents/skills/codebase-knowledge-graph/SKILL.md`.

## Reuse the editor-chrome kit

Before adding editor sidebar or panel UI, read `docs/editor-chrome-design-system.md`. Reuse the
components in `src/components/editor/shared/` instead of hand-rolling equivalent controls. The
detailed interaction and accessibility contracts are in `docs/editor-chrome-panel-system.md` and
`docs/editor-chrome-control-set.md`. Deep-import components; there is intentionally no barrel.

## Add a section type

Run the generator, then implement the generated TODOs:

```bash
npm run new:section -- <type> "<Label>" --icon <LucideIcon> --category <category>
```

The generator writes architecture-compatible renderer, editor, and test files and updates the
section constants, defaults, schemas, typed renderer/editor registries, and exhaustive layout
matrix. It refuses existing types/files and validates every insertion point before writing, so a
validation failure leaves the repository unchanged.

After filling in the section's content fields and UI, run the targeted commands printed by the
generator, followed by the full validation suite. New editor UI must use the shared chrome kit.

## Add a color or theme token

Start at `server/shared/color-tokens.ts`; `COLOR_TOKENS` drives the page schema, effective-color
type, database adapters, and public color-resolution hook. Then:

1. Add the token's default to `SDC_DEFAULTS.colors` in
   `src/lib/public/branding-defaults.ts` (compiler-enforced).
2. If it needs a CSS variable, add it to `buildThemeVars` in
   `src/lib/public/theme-vars.ts`.
3. Consume that variable in the appropriate renderer or stylesheet.

The last two steps are manual: a token can save, load, and typecheck without painting anything.
Keep `server/shared/color-tokens.ts` dependency-free and browser-safe because editor, server, and
static-export code all consume it.

## General conventions

- Preserve user changes in a dirty worktree and avoid unrelated edits.
- Prefer narrow domain imports over adding more dependencies on broad barrel files.
- Keep public/export code free of editor/server-only dependencies.
- Add or update tests with behavioral changes.
- Keep current architecture documentation separate from completed implementation history.
