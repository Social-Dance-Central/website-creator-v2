# Agent guidance

## Query the codebase graph before reading source files

A committed, auto-maintained codebase graph lives in `docs/codebase-graph/` — use it to answer
structural questions **without** reading whole source files (it cuts token spend dramatically):

- `docs/codebase-graph/CODEMAP.md` — start here. One line per file (LOC + exports), plus derived
  inventories: server route table (method/path/middleware/file:line), section renderer ↔ editor
  matrix, stores/hooks/contexts.
- `docs/codebase-graph/graph.json` — one JSON object per line per file. Grep the repo-relative
  path to get that file's exports (with line numbers), imports, and `importedBy` (reverse deps):
  - Where is a symbol defined? → `grep '"SafeHtml"' docs/codebase-graph/graph.json` (exports carry `line`)
  - Who uses a file? → grep its path and read the node's `importedBy`
  - What does a file depend on? → same node, `imports`
- Then open only the specific file at the specific `file:line` the graph points to.

## Keeping the graph fresh

- Regenerate after any change to exports/imports/routes: `npm run graph:build`
- CI runs `npm run graph:check` and fails if the committed graph is stale — always run
  `graph:build` and commit `docs/codebase-graph/` alongside code changes.
- The generator is `scripts/graphify.ts` (pure TS compiler API, deterministic output).

## Other conventions

- `oldeditor/` is legacy — never read, modify, or index it.
- The improvement backlog with stable task IDs (S1, D2, R1…) is in `docs/improvement-plan.md`;
  reference these IDs in PRs and tick items off as they land.
