# Agent guidance

## Running the app locally

The whole editor runs on your machine against a **local Supabase stack** (Postgres + Auth +
Storage + Studio + Mailpit in Docker) — no remote project needed. Two commands:

```bash
npm run setup:local   # idempotent: starts Supabase, writes .env, seeds admin user + demo page
npm run dev:local     # boots the Express+Vite web server on http://localhost:8080
```

- **Prereqs:** Docker running + Supabase CLI (`brew install supabase/tap/supabase`).
  `setup:local` fails fast with an install hint if either is missing.
- **Run headless:** start `npm run dev:local` in the background, then poll readiness with
  `curl -fsS http://localhost:8080/api/v1/health`.
- **Check state without re-bootstrapping:** `supabase status`. After `supabase db reset`,
  re-seed with `npm run setup:local` (seeding is done by `scripts/seed-local.sh`, not a
  `seed.sql`).
- **Magic-link auth (no real email locally):** emails are captured by **Mailpit**. To sign in
  headlessly, fetch the newest message from its REST API
  (`GET http://127.0.0.1:54324/api/v1/messages`) and follow the link inside.
- Full walkthrough + optional publish/export worker: `docs/LOCAL_DEVELOPMENT.md`.

## Query the codebase graph before reading source files

A committed, auto-maintained codebase graph + knowledge layer lives in `docs/codebase-graph/` —
use it to answer structural AND semantic questions **without** reading whole source files
(it cuts token spend dramatically). Query order:

1. `docs/codebase-graph/knowledge/HANDOFF.md` — how to traverse the knowledge graph: query
   cookbook (locate / neighbors / execution trace / impact analysis / shared-state audit) and the
   mandatory refactor protocol.
2. `docs/codebase-graph/knowledge/INSIGHTS.md` — architecture overview, per-module wikipedia,
   known risks. Read this before working in an unfamiliar area.
3. **Before editing any file**, read its context prompt:
   `docs/codebase-graph/knowledge/file-prompts/<path>.prompt.md` — purpose, owned symbols,
   dependents (blast radius), shared state, invariants, danger zones, and the exact test commands.
4. `docs/codebase-graph/knowledge/graph.part-*.json` — semantic nodes/edges (one per line):
   `grep '"id": "src/lib/colors.ts' docs/codebase-graph/knowledge/graph.part-*.json` returns the
   file node + its symbol/endpoint children; edges carry `calls|inherits|imports|instantiates|
   shares_data_with` + criticality. `graph.index.json` maps paths → part files.
5. `docs/codebase-graph/CODEMAP.md` / `graph.json` — structural layer: per-file LOC + exports
   (with line numbers), imports, `importedBy`, route table, renderer ↔ editor matrix.
6. Then open only the specific file at the specific `file:line` the graph points to.

## Keeping the graph + knowledge layer fresh

- Regenerate after any code change: `npm run graph:build` — it re-renders every artifact
  (structural graph, knowledge parts, prompt AUTO sections, STALENESS.md) deterministically.
- CI runs `npm run graph:check` and fails if anything under `docs/codebase-graph/` is stale,
  invalid, or exceeds the staleness allowance in `knowledge/ratchet.json` — always run
  `graph:build` and commit `docs/codebase-graph/` alongside code changes.
- **After changing a file's behavior**: update its `.prompt.md` — the META JSON block (purpose,
  symbols) and SEMANTIC spans (invariants, danger-zones, testing-notes) are yours to edit; AUTO
  spans are regenerated (never edit them; stray content outside the editable regions is a build
  error). Then re-stamp: `npm run graph:build -- --stamp <path…>`.
- A file whose source changed without a re-stamp shows as **stale** in
  `knowledge/STALENESS.md`; CI fails when stale/unreviewed counts exceed `ratchet.json`.
- The generator is `scripts/graphify.ts` + `scripts/graphlib/` (pure TS compiler API,
  deterministic output). The grammar/contract is documented in
  `.claude/skills/codebase-knowledge-graph/SKILL.md`.

## Editing editor (sidebar/panel) UI? Reuse the shared chrome kit first

The editor's sidebar has a **shared design-system kit** — reuse it before hand-rolling any control,
field, list, or disclosure group. Before writing editor UI, read, in order:

1. `docs/editor-chrome-design-system.md` — token layers (editor `--chrome-*` vs site tokens) **and the
   component catalog** ("to build X, use Y"): `FieldRow`, `PanelGroup`/`PanelList`/`ObjectRow`,
   `ChromeSwitchRow`/`ChromeSegmented`/`ChromeSlider`/`ChromeUpload`/`ChromeItemList`, `ColorField`,
   `DatePair`, `LinkTargetField`, `ButtonConfigEditor`, … (all in `src/components/editor/shared/`).
2. `docs/editor-chrome-panel-system.md` — the field model (§9) + accessibility contract (§10); the
   source the kit's docstrings cite as `§9.2`, `§10`, etc.
3. `docs/editor-chrome-control-set.md` — the per-control specs (`§3.1–§3.5`, board `18c/18d`).

`PagesPanel`/`SectionsPanel` are the reference implementations. There is no barrel — deep-import each
component by path.

## Adding a new section type

Section types fan out across ~7 files. Scaffold the two component files first, then do
the wiring — **`npm run new:section <type> "<Label>"`** creates the renderer + editor +
test stubs and prints this same checklist. Two of the steps are `switch` statements that
are **not** type-checked (a missing `case` compiles green and renders an "Unknown …"
fallback at runtime), so the tests below — not `tsc` — are the safety net.

1. `src/constants/section-types.ts` — add to `SECTION_TYPE` **and** `SECTION_TYPES`.
2. `src/constants/defaults.ts` — add to `DEFAULT_SECTION_LABELS` (`Record<SectionType,…>`,
   compiler-enforced — a miss is a build error).
3. `src/schemas/section-content.ts` — define `<type>ContentSchema` (all-optional fields) **and**
   register it in `sectionContentSchemaMap` (compiler-enforced complete).
4. `src/schemas/section.ts` — add to `sectionTypeSchema` enum **and** the `sectionSchema` union.
5. **`src/components/public/sections/SectionRenderer.tsx`** — add the `loadSection` loader, the
   `lazy()` const, and a `case` wiring real content props (via `str()`/`num()`/`arr()`), **not**
   `{section}`. *Not type-checked* → omission renders "Unknown section type" on the published
   site; caught by `src/components/public/__tests__/ssg-prerender.test.tsx`.
6. **`src/components/editor/section-editors/SectionEditorRegistry.tsx`** — add the lazy import and
   a `case`. *Not type-checked* → omission shows "No editor available" in the inspector; caught by
   `src/components/editor/section-editors/__tests__/registry-exhaustiveness.test.tsx`.
7. `src/lib/section-layout-matrix.ts` — add an `ALLOWED_LAYOUTS` entry (`NARROW_OK`/`WIDE_ONLY`).
   Omitting it silently permits **all** layouts.
8. Verify + restamp: `npm test`, then `npm run graph:build -- --stamp <the two new component files>`.

Naming convention: `<Pascal>Section.tsx` (renderer) + `<Pascal>Editor.tsx` (editor). A few older
sections deviate (`BlogSectionEditor`, `HeroSectionEditor`, `HeroBlockSection`) — follow the
convention above for new types. Build the editor UI from the shared chrome kit (see the section
above), not hand-rolled controls.

## Adding a new color / theme token

Color tokens fan out from one registry — start at **`server/shared/color-tokens.ts`**. Most of the
chain is registry-driven and updates automatically, but two links are manual and a miss is a
**silent no-op**: the value round-trips through save/load and type-checks green, yet never paints
(a documented past failure mode).

1. `server/shared/color-tokens.ts` — add one entry to `COLOR_TOKENS` (`eff` camelCase name, `db`
   `color_*` key, `def` default-value key, optional `fb` fallback chain). This single source
   **auto-drives** the next four:
   - `src/schemas/page.ts` — the page schema's `color_*` fields (`...colorFields`).
   - `src/types/index.ts` — the `EffectiveColors` type keys.
   - `src/lib/supabase/adapters.ts` (write) + `server/shared/page-adapter.ts` (read) — the
     save/load round-trip, via `SETTINGS_JSONB_FIELDS` (spreads `COLOR_DB_KEYS`).
   - `src/hooks/public/use-effective-colors.ts` — resolution (page value → `fb` chain → default).
2. `src/lib/public/branding-defaults.ts` — add the `def` key's value to `SDC_DEFAULTS.colors`.
   **Compiler-enforced**: the hook indexes `SDC_DEFAULTS.colors[t.def]`, so a missing/typo'd `def`
   fails to compile.
3. **`src/lib/public/theme-vars.ts`** — if the token needs a dedicated CSS variable, add it to
   `buildThemeVars` (e.g. `"--x": toCSS(colors.eff)`). *Not automatic.*
4. **Renderers / `index.css`** — consume the new `--x` var wherever it should paint. *Not automatic.*

Steps 1–2 make the token round-trip and type-check green; **skipping 3–4 is the silent no-op** — the
token saves and loads but never affects the rendered page.

## Other conventions

- The improvement backlog with stable task IDs (S1, D2, R1…) is in `docs/improvement-plan.md`;
  reference these IDs in PRs and tick items off as they land.
