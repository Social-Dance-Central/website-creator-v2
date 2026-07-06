/**
 * graphify — generates a committed, deterministic codebase graph so agents can
 * query docs/codebase-graph/ instead of reading whole source files.
 *
 * Outputs:
 *   docs/codebase-graph/graph.json — machine-queryable per-file nodes (one JSON
 *     object per line, so `grep '"path": "src/..."'` returns the whole node)
 *   docs/codebase-graph/CODEMAP.md — compact index: one line per file with LOC +
 *     exports, plus derived inventories (server routes, section renderer/editor
 *     matrix, stores/hooks/contexts)
 *
 * Deterministic by construction: sorted keys/paths, no timestamps.
 *
 * Run:   npm run graph:build
 * Check: npm run graph:check   (fails if the committed graph is stale)
 *
 * Implementation lives in scripts/graphlib/ (structural = the legacy per-file
 * graph above; knowledge = the semantic codebase-knowledge-graph layer).
 */
import { emitStructural, rel, runStructural, OUT_DIR } from "./graphlib/structural.ts";

function main() {
  const structural = runStructural();
  emitStructural(structural);

  process.stdout.write(
    `graphify: wrote ${String(structural.nodes.length)} file nodes and ${String(structural.routes.length)} routes to ${rel(OUT_DIR)}/\n`,
  );
}

main();
