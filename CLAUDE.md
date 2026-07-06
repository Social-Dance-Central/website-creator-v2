# Agent guidance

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

## Other conventions

- `oldeditor/` is legacy — never read, modify, or index it.
- The improvement backlog with stable task IDs (S1, D2, R1…) is in `docs/improvement-plan.md`;
  reference these IDs in PRs and tick items off as they land.
