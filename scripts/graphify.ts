/**
 * graphify — generates the committed, deterministic codebase graph AND the
 * semantic knowledge layer so agents can query docs/codebase-graph/ instead of
 * reading whole source files.
 *
 * Outputs:
 *   docs/codebase-graph/graph.json + CODEMAP.md      structural layer (legacy)
 *   docs/codebase-graph/knowledge/                    knowledge layer:
 *     graph.index.json + graph.part-NN.json           semantic graph (v1, sharded)
 *     file-prompts/**.prompt.md                       per-file context prompts
 *     STALENESS.md + ratchet.json                     review-state gate
 *
 * Deterministic by construction: sorted keys/paths, no timestamps. Prompt
 * files are input AND output — the builder re-renders structure while
 * preserving agent-authored META JSON + SEMANTIC spans (see
 * scripts/graphlib/prompts.ts for the grammar).
 *
 * Run:    npm run graph:build
 * Check:  npm run graph:check              (CI gate: validation + freshness)
 * Stamp:  npm run graph:build -- --stamp <path…>   (mark files re-verified)
 */
import { emitStructural, rel, runStructural, OUT_DIR } from "./graphlib/structural.ts";
import { scanKnowledge } from "./graphlib/scan.ts";
import { buildKnowledge } from "./graphlib/knowledge-emit.ts";

function main() {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const stampPaths: string[] = [];
  const stampIdx = args.indexOf("--stamp");
  if (stampIdx !== -1) {
    for (const a of args.slice(stampIdx + 1)) {
      if (a.startsWith("--")) break;
      stampPaths.push(a);
    }
    if (stampPaths.length === 0) {
      process.stderr.write("graphify: --stamp requires one or more source paths\n");
      process.exitCode = 1;
      return;
    }
  }

  if (check && stampPaths.length > 0) {
    process.stderr.write("graphify: --check cannot be combined with --stamp\n");
    process.exitCode = 1;
    return;
  }

  const structural = runStructural();
  const structuralDifferences = emitStructural(structural, check);
  const scan = scanKnowledge(structural);
  const outcome = buildKnowledge(structural, scan, { stampPaths, check });
  const differences = [...structuralDifferences, ...outcome.differences];

  process.stdout.write(
    `graphify: ${check ? "checked" : "wrote"} ${String(structural.nodes.length)} file nodes and ${String(structural.routes.length)} routes in ${rel(OUT_DIR)}/\n`,
  );
  process.stdout.write(
    `knowledge: ${String(outcome.nodeCount)} nodes, ${String(outcome.edgeCount)} edges; prompts written ${String(outcome.promptsWritten)}, deleted ${String(outcome.promptsDeleted)}; review: ${String(outcome.fileCount - outcome.staleCount - outcome.unreviewedCount)} verified / ${String(outcome.staleCount)} stale / ${String(outcome.unreviewedCount)} unreviewed / ${String(outcome.thinCount)} thin (${String(outcome.testFileCount)} test files graphed without prompts)\n`,
  );
  for (const n of outcome.notices) process.stdout.write(`note: ${n}\n`);
  for (const w of outcome.warnings.slice(0, 15)) process.stderr.write(`warn: ${w}\n`);
  if (outcome.warnings.length > 15) {
    process.stderr.write(`warn: …and ${String(outcome.warnings.length - 15)} more warnings\n`);
  }
  for (const e of outcome.errors) process.stderr.write(`ERROR: ${e}\n`);
  for (const v of outcome.ratchetViolations) process.stderr.write(`RATCHET: ${v}\n`);
  if (check) {
    for (const file of differences) process.stderr.write(`STALE ARTIFACT: ${file}\n`);
  }

  if (outcome.errors.length > 0 || (check && (outcome.ratchetViolations.length > 0 || differences.length > 0))) {
    process.exitCode = 1;
  }
}

main();
