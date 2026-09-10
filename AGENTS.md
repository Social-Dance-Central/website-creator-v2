# Repository guide for coding agents

This is the canonical contributor guide for every coding agent. Agent-specific files such as
`CLAUDE.md` must point here instead of duplicating these instructions.

See [`docs/GLOSSARY.md`](docs/GLOSSARY.md) for terms used throughout this guide (chrome vs site
tokens, Surface A/B, panels, sections, and more).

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
4. For structural navigation (a file's symbols and endpoints, its importers, routes) grep the shards:
   `grep '"id": "<repo-path>' docs/codebase-graph/knowledge/graph.part-*.json` and
   `grep '"target": "<repo-path>' …` (HANDOFF.md query cookbook #1-#5).
5. Open only the source and tests needed to confirm the graph's claims.

After changing source behavior, update the prompt's editable META/SEMANTIC regions and run:

```bash
npm run graph:build -- --stamp <changed-source-paths...>
npm run graph:check
```

Never edit generated AUTO spans. The maintenance contract is in
`.claude/skills/codebase-knowledge-graph/SKILL.md` (`.agents/skills` is a symlink alias to
`.claude/skills`).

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

## Verify a UI change visually

Use the dev-only harness instead of standing up the full local stack when you just need to look at
editor chrome. `src/pages/DevEditorPreview.tsx` mounts `EditorLayout` against an in-memory sample
page with an admin session already set — no Supabase and no auth required for this route.

```bash
npm run dev   # Express + Vite on http://localhost:8080; no Supabase/.env needed for /dev/editor
```

Open `http://localhost:8080/dev/editor?tab=design&chrome-theme=dark` and screenshot it with the
chrome-devtools tools. Query params (read the file for the exact list):

- `?tab=<content|pages|sections|blog|design|analytics|settings|advanced>` — deep-link a sidebar tab
- `?chrome-theme=dark|light` — preview the chrome dark/light toggle
- `?open=<scope>:<groupId>` — pre-open one `PanelList` group, e.g. `?open=personalise:Main hero section`
- `?gallery=N&layout=&fit=` — inject a large enhanced-gallery section to eyeball progressive loading
- `?tickettailor=1` — inject a below-the-fold TicketTailor section (override with `&tt_url=`)

The sample page is intentionally Forest-green themed but keeps a stale blue `color_glow`, so any
accidental fallback to a default/blue token is immediately visible as a color that doesn't belong.
The route only exists when `import.meta.env.DEV` is true and is never reachable in production.

## General conventions

- Preserve user changes in a dirty worktree and avoid unrelated edits.
- Prefer narrow domain imports over adding more dependencies on broad barrel files.
- Keep public/export code free of editor/server-only dependencies.
- Module boundaries are lint-enforced: `src/` may import only `@shared/color-tokens`,
  `@shared/image-variants`, or `@shared/page-adapter` from `server/shared`; public/export-safe
  directories (`src/components/public`, `src/lib/public`, `src/hooks/public`,
  `src/components/shared`) may not import the store, editor code, Supabase, zustand/zundo/immer, or
  tanstack.
- `npm run test:changed` runs only the tests affected versus `origin/main`. A mistyped path now
  fails instead of silently passing (`passWithNoTests` is off for this script).
- Add or update tests with behavioral changes.
- Keep current architecture documentation separate from completed implementation history.

## Before you push

Run, in order:

```bash
npm run typecheck
npm run lint
npm run graph:check
npx vitest run <changed-test-files>   # targeted run while iterating
npm test                              # full suite before opening the PR
```

The `pre-push` git hook (`npx simple-git-hooks`, run once after cloning) runs `graph:check`,
`typecheck`, and `eslint` on changed files automatically.
