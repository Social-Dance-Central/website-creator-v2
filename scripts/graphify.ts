/**
 * graphify — generates the committed, deterministic codebase knowledge graph so
 * agents can query docs/codebase-graph/knowledge/ instead of reading whole
 * source files.
 *
 * Outputs (all under docs/codebase-graph/knowledge/):
 *   graph.index.json + graph.part-NN.json           semantic graph (v1, sharded; files, symbols, endpoints, edges)
 *   file-prompts/**.prompt.md                       per-file context prompts
 *   STALENESS.md + ratchet.json                     review-state gate
 *
 * Deterministic by construction: sorted keys/paths, no timestamps. Prompt
 * files are input AND output — the builder re-renders structure while
 * preserving agent-authored META JSON + SEMANTIC spans (see
 * scripts/graphlib/prompts.ts for the grammar).
 *
 * Run:    npm run graph:build
 * Check:  npm run graph:check              (CI gate: validation + freshness)
 * Stamp:  npm run graph:build -- --stamp <path…>   (mark files re-verified)
 * Migrate: npm run graph:build -- --restamp-all    (one-shot: after a change to the
 *          hash function, carry every still-valid `verified` state onto the new hash;
 *          stale/unreviewed files keep their status)
 *
 * Freshness hashes are taken over the *normalised* source (comments/formatting
 * stripped); test files are untracked (no reviewed_hash, never stale). Because the
 * hash cannot see wording, every run also runs the wording guards
 * (scripts/graphlib/wording-guards.ts): names of removed features, repo paths that do
 * not exist, and audit IDs outside history — a warning on build, an error under --check.
 */
import { ROOT, runStructural } from "./graphlib/structural.ts";
import { KNOWLEDGE_DIR_REL } from "./graphlib/prompts.ts";
import { scanKnowledge } from "./graphlib/scan.ts";
import { buildKnowledge } from "./graphlib/knowledge-emit.ts";
import { checkFails, wordingProblems } from "./graphlib/wording-guards.ts";

function main() {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const restampAll = args.includes("--restamp-all");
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

  if (check && (stampPaths.length > 0 || restampAll)) {
    process.stderr.write("graphify: --check cannot be combined with --stamp/--restamp-all\n");
    process.exitCode = 1;
    return;
  }

  const structural = runStructural();
  const scan = scanKnowledge(structural);
  const outcome = buildKnowledge(structural, scan, { stampPaths, restampAll, check });
  const differences = outcome.differences;

  process.stdout.write(
    `graphify: ${check ? "checked" : "wrote"} ${String(structural.nodes.length)} files in ${KNOWLEDGE_DIR_REL}/\n`,
  );
  process.stdout.write(
    `knowledge: ${String(outcome.nodeCount)} nodes, ${String(outcome.edgeCount)} edges; prompts written ${String(outcome.promptsWritten)}, deleted ${String(outcome.promptsDeleted)}; review: ${String(outcome.fileCount - outcome.staleCount - outcome.unreviewedCount - outcome.untrackedCount)} verified / ${String(outcome.staleCount)} stale / ${String(outcome.unreviewedCount)} unreviewed / ${String(outcome.untrackedCount)} untracked (tests)\n`,
  );
  for (const w of outcome.warnings.slice(0, 15)) process.stderr.write(`warn: ${w}\n`);
  if (outcome.warnings.length > 15) {
    process.stderr.write(`warn: …and ${String(outcome.warnings.length - 15)} more warnings\n`);
  }
  for (const e of outcome.errors) process.stderr.write(`ERROR: ${e}\n`);
  for (const v of outcome.ratchetViolations) process.stderr.write(`RATCHET: ${v}\n`);
  if (check) {
    for (const file of differences) process.stderr.write(`STALE ARTIFACT: ${file}\n`);
  }
  const wording = wordingProblems(ROOT);
  for (const problem of wording) {
    process.stderr.write(`${check ? problem.kind : `warn: ${problem.kind.toLowerCase()}`}: ${problem.message}\n`);
  }

  if (
    checkFails({
      check,
      errors: outcome.errors.length,
      ratchetViolations: outcome.ratchetViolations.length,
      staleArtifacts: differences.length,
      wordingProblems: wording.length,
    })
  ) {
    process.exitCode = 1;
  }
}

main();
