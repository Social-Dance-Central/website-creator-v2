# Handoff: website-creator-v2 knowledge graph

Instructions for any LLM/agent (Claude, Codex, …) working on this repo with the committed
knowledge graph instead of the full source tree. Trust the graph as a **map, not as source**:
confirm against real code before asserting details the graph doesn't contain.

## Graph format (`codebase-knowledge-graph/v1`, sharded)

- `graph.index.json` lists the parts and their directory scopes; load a part by matching the
  path you care about against `scopes` (longest prefix wins).
- Each part is `{nodes: […], edges: […]}` with **one JSON object per line**.
- Nodes: `{id, type: file|class|function|api_endpoint, purpose, shared_globals[], language,
  parent?, exported?, confidence?}` — deliberately no `line`/`loc` (line-derived numbers would
  churn on comment-only edits). Containment is encoded in the id:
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
- Freshness: a full-template prompt's `reviewed_hash` (and the `current_hash` attribute) is the
  first 12 hex chars of sha256 over the file's **normalised** source — comments, JSDoc, blank
  lines and indentation stripped, string/template contents kept — so reformatting or documenting
  a file never marks it stale; only a token-level change does. Nothing committed derives from line
  numbers or line counts, so such an edit changes no artifact either and `graph:check` stays green
  without a rebuild.
- Test files (`*.test.ts(x)`, anything under `__tests__/`) are **untracked**: their light-template
  prompt has no `reviewed_hash`, no `current_hash`/`review_status`, is never stale or
  unreviewed, and `--stamp` on one is a no-op. Their one-line META `purpose` is still gated by the
  empty-purpose ratchet.

## Query cookbook

1. **Locate a file's node + children**
   `grep '"id": "src/lib/colors.ts' docs/codebase-graph/knowledge/graph.part-*.json`
   (the trailing-quote-less pattern also returns `::symbol` children).
2. **Locate a symbol by name** (declaring file; nodes carry no line number):
   `grep '::sanitizeHex"' docs/codebase-graph/knowledge/graph.part-*.json`, then
   `grep -n 'sanitizeHex' <that file>` for the line — types, interfaces, consts and re-exports
   have no symbol node; locate them with `grep -n 'export .*sanitizeHex' src server scripts`
   (or the editor's LSP).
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
   `npm run graph:build -- --stamp <path…>`, run `npm run graph:check`, and commit
   `docs/codebase-graph/` with the code. Check mode is read-only: it compares planned artifact
   bytes (including missing files and orphan deletions) and never rewrites the worktree.

### Per-file protocol (what every `.prompt.md` `<change_protocol>` points at)

Before editing a file, read every high-criticality entry in its `<depended_on_by>`. Do not
rename or change the signature of exported symbols without updating every inbound
`calls`/`imports` edge listed there. Any change touching names in its `<shared_state>` requires
re-checking every file that shares them. After editing, update that prompt's META/SEMANTIC
content if behaviour changed, re-stamp with `npm run graph:build -- --stamp <file>`, and run the
commands in its `<testing>` section. If a change would introduce an import cycle, stop and
restructure instead. A prompt's own `<!-- SEMANTIC:BEGIN change-protocol -->` span holds only
what is specific to that file on top of this.

## Repo facts

- Coverage boundary: SQL migrations, database grants/RLS, and programs embedded
  inside template strings, and native `.mjs` export programs are not fully represented
  by this TypeScript graph.
  For persistence or authorization changes, inspect the latest applicable SQL
  definitions and their callers. For exported behavior, inspect generated output
  and parity tests as well as the template generator.
- A current `reviewed_hash` (over the normalised source, see "Graph format") establishes source
  freshness. Check META confidence and semantic content separately before relying on a
  behavioral claim.
- Entry points: `src/main.tsx` → `src/App.tsx` (editor SPA + public renderers),
  `server/web/index.ts` (Express, routers mounted at `/api/v1`),
  `server/worker/index.ts` (pg-boss jobs: `generate-export`, `push-to-github`, `transcode-video`).
- Architecture overview, module wikipedia, and known risks: see `INSIGHTS.md` (same directory).
- Reverse dependencies (`importedBy`): every `imports` edge whose `"target"` is the file (cookbook #3),
  or the file's `.prompt.md` `<depended_on_by>`. Routes: the `api_endpoint` nodes (`::METHOD /path`,
  mount prefix included) and each route file's `<endpoints>` prompt section. Section renderer ↔ editor
  pairing: the typed registries `src/components/public/sections/section-loaders.ts` and
  `src/components/editor/section-editors/SectionEditorRegistry.tsx`.
- Improvement backlog with stable task IDs: `docs/improvement-plan.md`.
- Coverage caveats: `oldeditor/` is excluded by policy (legacy). Test files carry file nodes and
  `imports` edges only — their coverage relationship is surfaced in each subject file's
  `<testing>` section instead.

## Common change recipes

The canonical step-by-step runbooks live in the repo `AGENTS.md` (kept next to the code, so
they're the single source and can't drift out of this file):

- **Add a new section type** → `AGENTS.md` → "Add a section type". The generator updates the
  constants, schemas, typed renderer/editor registries, layout matrix, and test scaffold. The
  SSG and editor-registry tests remain the runtime integration net. Scaffold
  with `npm run new:section -- <type> "<Label>"`.
- **Editor sidebar/panel UI** → reuse the shared chrome kit first (`AGENTS.md` → "Reuse the
  editor-chrome kit"); `docs/editor-chrome-design-system.md` has the "to build X, use Y" catalog.

## Example queries to try first

- "Trace the execution path from `server/web/routes/exports.ts::POST /api/v1/exports` to the
  export ZIP upload." (expect: route → `calls` → `server/worker/index.ts::job:generate-export` →
  worker `calls` → `server/worker/jobs/generate-export.ts::handleGenerateExport` → services)
- "What breaks if I rename `toCSS` in `src/lib/colors.ts`? List affected endpoints."
  (expect: ~20 editor/public component callers via `calls` edges; no endpoints)
- "Which files share mutable state with `src/store/editor-store.ts`?" (cookbook #6)
