/**
 * validate — TS port of the codebase-knowledge-graph skill's validator
 * (schema checks are errors; semantic gaps are warnings). Runs inside every
 * `graph:build`; `--check` turns errors into a non-zero exit.
 */
import { isTestPath } from "./structural.ts";
import type { KGEdge, KGNode } from "./types.ts";

const NODE_TYPES = new Set(["file", "class", "function", "api_endpoint"]);
const RELATIONSHIPS = new Set(["calls", "inherits", "imports", "instantiates", "shares_data_with"]);
const CRITICALITY = new Set(["high", "medium", "low"]);
const CONFIDENCE = new Set(["docstring", "heuristic", "verified", "inferred"]);

export interface ValidationResult {
  errors: string[];
  warnings: string[];
  emptyPurposeCount: number;
  importCycles: string[][];
}

export function validateKnowledge(nodes: KGNode[], edges: KGEdge[]): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const ids = new Set<string>();
  for (const n of nodes) {
    if (!n.id) errors.push("node with empty id");
    if (ids.has(n.id)) errors.push(`duplicate node id: ${n.id}`);
    ids.add(n.id);
    if (!NODE_TYPES.has(n.type)) errors.push(`node ${n.id}: invalid type "${n.type}"`);
    if (typeof n.purpose !== "string") errors.push(`node ${n.id}: purpose must be a string`);
    if (!Array.isArray(n.shared_globals)) errors.push(`node ${n.id}: shared_globals must be an array`);
    if (n.confidence !== undefined && !CONFIDENCE.has(n.confidence)) {
      errors.push(`node ${n.id}: invalid confidence "${n.confidence}"`);
    }
    const filePart = n.id.split("::")[0] ?? "";
    if (n.id.includes("::") && n.parent !== filePart) {
      errors.push(`node ${n.id}: parent "${n.parent ?? ""}" does not match id`);
    }
  }

  const importsAdj = new Map<string, string[]>();
  for (const [i, e] of edges.entries()) {
    const label = `edge[${String(i)}] ${e.source} -> ${e.target}`;
    if (!ids.has(e.source)) errors.push(`${label}: dangling source`);
    if (!ids.has(e.target)) errors.push(`${label}: dangling target`);
    if (!RELATIONSHIPS.has(e.relationship)) errors.push(`${label}: invalid relationship "${e.relationship}"`);
    if (!CRITICALITY.has(e.criticality)) errors.push(`${label}: invalid criticality "${e.criticality}"`);
    if (e.relationship === "imports" && !e.source.includes("::") && !e.target.includes("::")) {
      const list = importsAdj.get(e.source) ?? [];
      list.push(e.target);
      importsAdj.set(e.source, list);
    }
  }

  // Unfilled purposes — enrichment debt. Test *files* are counted (their one-line
  // "what this covers" purpose is the whole point of a light-template prompt); the
  // scanner emits no symbol nodes inside test files, so those are skipped.
  let unfilled = 0;
  for (const n of nodes) {
    const filePart = n.id.split("::")[0] ?? n.id;
    if (isTestPath(filePart) && n.id.includes("::")) continue;
    if (n.purpose.trim() === "") unfilled++;
  }
  if (unfilled > 0) warnings.push(`${String(unfilled)} node(s) still have an empty purpose`);

  // Import cycles among file nodes are returned for the committed semantic-debt ratchet.
  const cycles = findCycles(importsAdj);
  for (const c of cycles.slice(0, 10)) warnings.push(`import cycle: ${c.join(" -> ")}`);
  if (cycles.length > 10) warnings.push(`…and ${String(cycles.length - 10)} more import cycles`);

  return { errors, warnings, emptyPurposeCount: unfilled, importCycles: cycles };
}

/** DFS cycle detection over the imports adjacency (deterministic order). */
export function findCycles(adj: Map<string, string[]>): string[][] {
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map<string, number>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const visit = (u: string): void => {
    color.set(u, GRAY);
    stack.push(u);
    for (const v of [...(adj.get(u) ?? [])].sort()) {
      const c = color.get(v) ?? WHITE;
      if (c === GRAY) {
        const start = stack.indexOf(v);
        cycles.push([...stack.slice(start), v]);
      } else if (c === WHITE) {
        visit(v);
      }
    }
    stack.pop();
    color.set(u, BLACK);
  };
  for (const u of [...adj.keys()].sort()) {
    if ((color.get(u) ?? WHITE) === WHITE) visit(u);
  }
  return cycles;
}
