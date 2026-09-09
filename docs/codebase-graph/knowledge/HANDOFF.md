# Handoff: website-creator-v2 knowledge graph

Instructions for any LLM/agent (Claude, Codex, …) working on this repo with the committed
knowledge graph instead of the full source tree. Trust the graph as a **map, not as source**:
confirm against real code before asserting details the graph doesn't contain.

## Graph format (`codebase-knowledge-graph/v1`, sharded)

- `graph.index.json` lists the parts and their directory scopes; load a part by matching the
  path you care about against `scopes` (longest prefix wins).
- Each part is `{nodes: […], edges: […]}` with **one JSON object per line**.
- Nodes: `{id, type: file|class|function|api_endpoint, purpose, shared_globals[], language,
  parent?, line?, exported?, confidence?, loc?}`. Containment is encoded in the id:
  `src/lib/colors.ts::sanitizeHex` lives in `src/lib/colors.ts`;
  `server/web/routes/media.ts::POST /api/v1/upload-url` and
  `server/worker/index.ts::job:transcode-video` are endpoints.
- Edges: `{source, target, relationship: calls|inherits|imports|instantiates|shares_data_with,
  criticality: high|medium|low, note?}`.
  - `imports` = the literal import target (barrel files kept, test files at `low`).
  - `calls`/`instantiates`/`inherits` = TypeChecker-resolved to the **declaring** file
    (barrels like `src/types/index.ts` are skipped). JSX `<Foo/>` counts as `calls`.
  - `shares_data_with` = coupling through shared mutable state (zustand stores, React contexts,
    supabase client, `server/shared/env.ts`, R2, pg-boss queues).
  - Recall is deliberately < 100%: dynamic dispatch the checker can't resolve emits no edge.
- Purpose `confidence`: `docstring`/`heuristic` are machine drafts; `verified` means an agent
  read the code and its tests; `inferred` means reasoned-from-context.

## Query cookbook

1. **Locate a file's node + children**
   `grep '"id": "src/lib/colors.ts' docs/codebase-graph/knowledge/graph.part-*.json`
   (the trailing-quote-less pattern also returns `::symbol` children).
2. **Locate a symbol by name** (declaration site with line):
   `grep '::sanitizeHex"' docs/codebase-graph/knowledge/graph.part-*.json`
   — or use the structural layer: `grep '"sanitizeHex"' docs/codebase-graph/graph.json`.
3. **Neighbors of X**: outbound = lines matching `"source": "X` ; inbound = `"target": "X`
   (match without `::` to include symbol-level edges via the file prefix).
4. **Execution trace A→B**: BFS from A over `calls` + `imports` edges; report each hop's
   relationship and criticality. Endpoints (`::METHOD /path`, `::job:<queue>`) are entry points;
   pg-boss senders have `calls` edges into `::job:` nodes, whose handlers they `call`.
5. **Impact analysis of changing X**: transitive closure over **inbound** edges of X; list
   affected `api_endpoint` nodes separately — those are user-visible. Shortcut: the file's
   `.prompt.md` `<depended_on_by>` section is this, pre-computed, with a `blast_radius` attribute.
6. **Shared-state audit**: nodes with non-empty `shared_globals` + their `shares_data_with`
   edges. Changes to these names ripple silently — check every coupled file.
7. **Whole-file briefing**: read `docs/codebase-graph/knowledge/file-prompts/<path>.prompt.md`
   — purpose, owned symbols, dependents, shared state, invariants, danger zones, test commands.

## Refactor protocol (mandatory before proposing any diff)

a. Name the target node(s) and quote their `purpose`.
b. List every inbound edge with criticality `high`, and any `shared_globals` overlap with other
   files (cookbook #5/#6, or the target's `.prompt.md`).
c. List affected `api_endpoint` nodes from impact analysis.
d. Read the `<invariants_and_conventions>` and `<danger_zones>` of every file you will touch.
e. Only then propose the change, updating every caller/importer from (b), and run the commands
   in each touched file's `<testing>` section.
f. Never introduce an import cycle (the validator reports them); if a change requires one,
   restructure instead.
g. After editing: update the touched files' META/SEMANTIC prompt content if behavior changed,
   `npm run graph:build -- --stamp <path…>`, and commit `docs/codebase-graph/` with the code.

## Repo facts

- Entry points: `src/main.tsx` → `src/App.tsx` (editor SPA + public renderers),
  `server/web/index.ts` (Express, routers mounted at `/api/v1`),
  `server/worker/index.ts` (pg-boss jobs: `generate-export`, `push-to-github`, `transcode-video`).
- Architecture overview, module wikipedia, and known risks: see `INSIGHTS.md` (same directory).
- Structural layer (exports with line numbers, imports, `importedBy`, route table,
  section renderer ↔ editor matrix): `docs/codebase-graph/CODEMAP.md` + `graph.json`.
- Improvement backlog with stable task IDs: `docs/improvement-plan.md`.
- Coverage caveats: `oldeditor/` is excluded by policy (legacy). Test files carry file nodes and
  `imports` edges only — their coverage relationship is surfaced in each subject file's
  `<testing>` section instead.

## Common change recipes

The canonical step-by-step runbooks live in the repo `CLAUDE.md` (kept next to the code, so
they're the single source and can't drift out of this file):

- **Add a new section type** → `CLAUDE.md` → "Adding a new section type". Fans out across ~7 files
  (constants, two schemas, the renderer + editor `switch` registries, the layout matrix); the two
  switches are NOT type-checked, so `ssg-prerender.test.tsx` (renderer) and
  `SectionEditorRegistry` `registry-exhaustiveness.test.tsx` (editor) are the fail-fast net. Scaffold
  with `npm run new:section <type> "<Label>"`.
- **Editor sidebar/panel UI** → reuse the shared chrome kit first (`CLAUDE.md` → "Editing editor …
  UI"); `docs/editor-chrome-design-system.md` has the "to build X, use Y" catalog.

## Example queries to try first

- "Trace the execution path from `server/web/routes/exports.ts::POST /api/v1/exports` to the
  export ZIP upload." (expect: route → `calls` → `server/worker/index.ts::job:generate-export` →
  worker `calls` → `server/worker/jobs/generate-export.ts::handleGenerateExport` → services)
- "What breaks if I rename `toCSS` in `src/lib/colors.ts`? List affected endpoints."
  (expect: ~20 editor/public component callers via `calls` edges; no endpoints)
- "Which files share mutable state with `src/store/editor-store.ts`?" (cookbook #6)
