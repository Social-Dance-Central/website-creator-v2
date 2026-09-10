/**
 * Compile source structure, semantic prompts, and review ratchets into an artifact
 * plan. Inputs and outputs are explicit; filesystem effects belong to knowledge-emit.
 * Agent-authored regions remain intact and artifact bytes stay deterministic.
 */
import path from "node:path";
import { ROOT, isTestPath } from "./structural.ts";
import type { FileNode, StructuralResult } from "./structural.ts";
import type { KGEdge, KGNode, PromptMeta, ReviewStatus, ScanResult, SemanticSpanId } from "./types.ts";
import {
  KNOWLEDGE_DIR_REL,
  PROMPTS_DIR_REL,
  computeBlastRadius,
  normalizeMeta,
  parsePromptFile,
  promptPathFor,
  renderPromptFile,
  scaffoldMeta,
  strayContentErrors,
  trackingFor,
} from "./prompts.ts";
import type { AutoSections } from "./prompts.ts";
import { validateKnowledge } from "./validate.ts";

const PART_SCOPES: { file: string; scopes: string[] }[] = [
  { file: "graph.part-01.json", scopes: ["src/components/editor/"] },
  { file: "graph.part-02.json", scopes: ["src/components/public/"] },
  { file: "graph.part-03.json", scopes: ["src/components/"] },
  { file: "graph.part-04.json", scopes: ["src/store/", "src/contexts/", "src/hooks/"] },
  { file: "graph.part-05.json", scopes: ["src/"] },
  { file: "graph.part-06.json", scopes: ["server/"] },
  { file: "graph.part-07.json", scopes: ["scripts/"] },
];

export interface BuildOptions {
  stampPaths: string[];
  /**
   * One-shot migration: carry `verified` forward onto a new hash function. A file whose
   * `reviewed_hash` matches its *legacy* hash was genuinely reviewed at its current
   * content, so re-stamping it re-states an existing fact; anything already stale or
   * unreviewed keeps that status and still needs a human/agent pass.
   */
  restampAll?: boolean;
}

export interface BuildOutcome {
  errors: string[];
  warnings: string[];
  nodeCount: number;
  edgeCount: number;
  fileCount: number;
  staleCount: number;
  unreviewedCount: number;
  /** Test files (`ReviewTracking = "none"`): never stale/unreviewed, not part of the gate. */
  untrackedCount: number;
  ratchet: KnowledgeRatchet;
  ratchetViolations: string[];
  promptsWritten: number;
  promptsDeleted: number;
}

interface KnowledgeRatchet {
  max_stale: number;
  max_unreviewed: number;
  max_empty_purpose: number;
  max_import_cycles: number;
}

interface PromptState {
  meta: PromptMeta;
  spans: Partial<Record<SemanticSpanId, string>>;
  chrome: string[];
  existedText: string | null;
  /** Parse/normalize errors → never rewrite (protects agent content). */
  frozen: boolean;
}

const fileOf = (id: string): string => id.split("::")[0] ?? id;

/**
 * A stamp is a claim that an agent reviewed this file. Refuse the claim when the prompt
 * still holds no knowledge at all — no purpose, no invariants, no danger zones — so
 * `--stamp` can't be used to mark an empty template "verified".
 */
function stampContentGate(relPath: string, state: PromptState): string | null {
  const has = (id: SemanticSpanId): boolean => (state.spans[id] ?? "").trim() !== "";
  if (state.meta.purpose.trim() !== "" || has("invariants") || has("danger-zones")) return null;
  return (
    `--stamp: "${relPath}" has an empty META.purpose and empty <invariants_and_conventions> and ` +
    `<danger_zones> — write at least one sentence of real knowledge in ${promptPathFor(relPath)} before stamping`
  );
}
const CRIT_RANK = new Map([
  ["high", 0],
  ["medium", 1],
  ["low", 2],
]);

export interface KnowledgeInputs {
  /** Existing prompt and ratchet bytes, keyed by repository-relative path. */
  files: ReadonlyMap<string, string>;
}

export interface KnowledgeCompilation {
  artifacts: Map<string, string>;
  deletions: string[];
  outcome: BuildOutcome;
}

/** Compile deterministic artifacts without reading or writing the filesystem. */
export function compileKnowledge(
  structural: StructuralResult,
  scan: ScanResult,
  opts: BuildOptions,
  inputs: KnowledgeInputs,
): KnowledgeCompilation {
  const errors: string[] = [];
  const warnings: string[] = [...scan.warnings];
  const artifacts = new Map<string, string>();
  const deletions: string[] = [];

  const stampSet = new Set(opts.stampPaths.map(normalizeStampPath));
  const badStamps = [...stampSet].filter((p) => !structural.nodes.some((n) => n.path === p));
  for (const p of badStamps) errors.push(`--stamp: "${p}" is not a scanned source file`);

  // ---- Phase 1: load/parse existing prompts (or scaffold) -----------------
  const prompts = new Map<string, PromptState>();
  for (const node of structural.nodes) {
    const text = inputs.files.get(promptPathFor(node.path));
    let state: PromptState;
    if (text !== undefined) {
      const parsed = parsePromptFile(text, node.path);
      const normalized = normalizeMeta(parsed.metaRaw, node.path);
      const fileErrors = [...parsed.errors, ...normalized.errors];
      errors.push(...fileErrors);
      state = {
        meta: normalized.meta,
        spans: parsed.spans,
        chrome: parsed.chrome,
        existedText: text,
        frozen: fileErrors.length > 0,
      };
    } else {
      state = { meta: scaffoldMeta(node.path), spans: {}, chrome: [], existedText: null, frozen: false };
    }
    if (stampSet.has(node.path)) {
      if (trackingFor(node.path) === "none") {
        warnings.push(
          `--stamp: "${node.path}" is a test file — test prompts are not hash-tracked, so stamping is a no-op`,
        );
      } else {
        const gate = stampContentGate(node.path, state);
        if (gate) errors.push(gate);
        else state.meta.reviewed_hash = scan.hashes.get(node.path) ?? state.meta.reviewed_hash;
      }
    } else if (
      opts.restampAll === true &&
      trackingFor(node.path) === "hash" &&
      state.meta.reviewed_hash !== "unreviewed" &&
      state.meta.reviewed_hash === scan.legacyHashes.get(node.path)
    ) {
      state.meta.reviewed_hash = scan.hashes.get(node.path) ?? state.meta.reviewed_hash;
    }
    prompts.set(node.path, state);
  }

  // ---- Phase 2: compile nodes ---------------------------------------------
  const reviewStatusOf = (p: string): ReviewStatus => {
    if (trackingFor(p) === "none") return "untracked";
    const meta = prompts.get(p)?.meta;
    const current = scan.hashes.get(p);
    if (!meta || meta.reviewed_hash === "unreviewed") return "unreviewed";
    return meta.reviewed_hash === current ? "verified" : "stale";
  };

  const fileNodes: KGNode[] = structural.nodes.map((n) => {
    const meta = prompts.get(n.path)?.meta;
    return {
      id: n.path,
      type: "file",
      purpose: meta?.purpose ?? "",
      shared_globals: scan.sharedGlobalsByFile.get(n.path) ?? [],
      language: n.path.endsWith(".tsx") ? "tsx" : "ts",
      confidence: meta?.confidence ?? "heuristic",
    };
  });

  const orphanSymbols: string[] = [];
  const overrideSymbols = (nodes: KGNode[]): KGNode[] =>
    nodes.map((n) => {
      const filePart = fileOf(n.id);
      const name = n.id.slice(filePart.length + 2);
      const symMeta = prompts.get(filePart)?.meta.symbols[name];
      if (!symMeta) return n;
      return { ...n, purpose: symMeta.purpose, confidence: symMeta.confidence };
    });
  const symbolNodes = overrideSymbols(scan.symbolNodes);
  const endpointNodes = overrideSymbols(scan.endpointNodes);

  // Orphan META.symbols keys — reported, kept in META. Names that match a
  // structural EXPORT (const/type/interface — kinds the scanner doesn't emit
  // as symbol nodes) are legitimate documentation, not orphans.
  const knownChildNames = new Map<string, Set<string>>();
  for (const n of [...scan.symbolNodes, ...scan.endpointNodes]) {
    const filePart = fileOf(n.id);
    const set = knownChildNames.get(filePart) ?? new Set<string>();
    set.add(n.id.slice(filePart.length + 2));
    knownChildNames.set(filePart, set);
  }
  const exportedNames = new Map(structural.nodes.map((n) => [n.path, new Set(n.exports.map((e) => e.name))]));
  for (const [p, state] of prompts) {
    for (const name of Object.keys(state.meta.symbols)) {
      if (!knownChildNames.get(p)?.has(name) && !exportedNames.get(p)?.has(name)) {
        orphanSymbols.push(`${p} :: ${name}`);
      }
    }
  }
  orphanSymbols.sort();
  if (orphanSymbols.length) {
    errors.push(`${String(orphanSymbols.length)} META.symbols entr(y/ies) no longer match a scanned symbol (see STALENESS.md)`);
  }

  const allNodes = [...fileNodes, ...symbolNodes, ...endpointNodes].sort((a, b) => a.id.localeCompare(b.id));
  const idSet = new Set(allNodes.map((n) => n.id));

  // ---- Phase 3: edges (scan ⊕ edges_extra, then edge_overrides) ------------
  const edgeMap = new Map<string, KGEdge>();
  const keyOf = (e: KGEdge): string => `${e.source}|${e.target}|${e.relationship}`;
  for (const e of scan.edges) edgeMap.set(keyOf(e), { ...e });
  for (const [p, state] of prompts) {
    for (const extra of state.meta.edges_extra) {
      if (!idSet.has(extra.target)) {
        errors.push(`${promptPathFor(p)}: edges_extra target "${extra.target}" is not a known node id`);
        continue;
      }
      const edge: KGEdge = {
        source: p,
        target: extra.target,
        relationship: extra.relationship,
        criticality: extra.criticality,
        ...(extra.note !== undefined && extra.note !== "" ? { note: extra.note } : {}),
      };
      edgeMap.set(keyOf(edge), edge); // agent-declared beats scanner on collision
    }
  }
  const unmatchedOverrides: string[] = [];
  for (const [p, state] of prompts) {
    for (const o of state.meta.edge_overrides) {
      let matched = false;
      for (const e of edgeMap.values()) {
        if (fileOf(e.source) !== p || e.relationship !== o.relationship) continue;
        const targetMatches = o.target.includes("::") ? e.target === o.target : fileOf(e.target) === o.target;
        if (targetMatches) {
          e.criticality = o.criticality;
          matched = true;
        }
      }
      if (!matched) unmatchedOverrides.push(`${p}: ${o.relationship} -> ${o.target}`);
    }
  }
  unmatchedOverrides.sort();
  if (unmatchedOverrides.length) {
    errors.push(`${String(unmatchedOverrides.length)} edge_override(s) matched no edge (see STALENESS.md)`);
  }
  const allEdges = [...edgeMap.values()].sort(
    (a, b) =>
      a.source.localeCompare(b.source) ||
      a.target.localeCompare(b.target) ||
      a.relationship.localeCompare(b.relationship),
  );

  // ---- Phase 4: validate ----------------------------------------------------
  const validation = validateKnowledge(allNodes, allEdges);
  errors.push(...validation.errors);
  warnings.push(...validation.warnings);

  // ---- Phase 5: render prompts ---------------------------------------------
  const childrenByFile = new Map<string, KGNode[]>();
  for (const n of [...symbolNodes, ...endpointNodes]) {
    const filePart = fileOf(n.id);
    const list = childrenByFile.get(filePart) ?? [];
    list.push(n);
    childrenByFile.set(filePart, list);
  }
  // Declaration order. `line` is an in-memory ordering key only — it is never rendered
  // or serialized (a comment-only edit would otherwise rewrite committed bytes).
  for (const list of childrenByFile.values()) list.sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || a.id.localeCompare(b.id));

  const inbound = new Map<string, KGEdge[]>();
  const outbound = new Map<string, KGEdge[]>();
  for (const e of allEdges) {
    const s = fileOf(e.source);
    const t = fileOf(e.target);
    if (s === t) continue;
    outbound.set(s, [...(outbound.get(s) ?? []), e]);
    inbound.set(t, [...(inbound.get(t) ?? []), e]);
  }

  const structuralByPath = new Map(structural.nodes.map((n) => [n.path, n]));
  let promptsWritten = 0;
  for (const node of structural.nodes) {
    const state = prompts.get(node.path);
    if (!state) continue;
    const auto = computeAutoSections(node, {
      children: childrenByFile.get(node.path) ?? [],
      inbound: inbound.get(node.path) ?? [],
      outbound: outbound.get(node.path) ?? [],
      sharedGlobals: scan.sharedGlobalsByFile.get(node.path) ?? [],
      currentHash: scan.hashes.get(node.path) ?? "unknown",
      reviewStatus: reviewStatusOf(node.path),
      structuralNode: structuralByPath.get(node.path),
    });
    const rendered = renderPromptFile(state.meta, state.spans, auto);
    if (state.existedText !== null) {
      const stray = strayContentErrors(state.chrome, rendered, node.path);
      if (stray.length) {
        errors.push(...stray);
        continue; // never rewrite a file whose content we would drop
      }
    }
    if (state.frozen) continue;
    artifacts.set(promptPathFor(node.path), rendered);
    if (state.existedText !== rendered) promptsWritten++;
  }

  // ---- Phase 6: delete orphaned prompts ------------------------------------
  const expected = new Set(structural.nodes.map((n) => promptPathFor(n.path)));
  for (const p of inputs.files.keys()) {
    if (p.startsWith(`${PROMPTS_DIR_REL}/`) && p.endsWith(".prompt.md") && !expected.has(p)) {
      deletions.push(p);
    }
  }
  deletions.sort();
  const promptsDeleted = deletions.length;

  // ---- Phase 7: emit graph parts + index ------------------------------------
  const partFor = (filePath: string): string => {
    let best: { file: string; len: number } | null = null;
    for (const part of PART_SCOPES) {
      for (const scope of part.scopes) {
        if (filePath.startsWith(scope) && (best === null || scope.length > best.len)) {
          best = { file: part.file, len: scope.length };
        }
      }
    }
    return best?.file ?? PART_SCOPES[PART_SCOPES.length - 1]?.file ?? "graph.part-07.json";
  };
  const nodesByPart = new Map<string, KGNode[]>();
  const edgesByPart = new Map<string, KGEdge[]>();
  for (const n of allNodes) {
    const part = partFor(fileOf(n.id));
    nodesByPart.set(part, [...(nodesByPart.get(part) ?? []), n]);
  }
  for (const e of allEdges) {
    const part = partFor(fileOf(e.source));
    edgesByPart.set(part, [...(edgesByPart.get(part) ?? []), e]);
  }
  for (const part of PART_SCOPES) {
    const nodes = nodesByPart.get(part.file) ?? [];
    const edges = edgesByPart.get(part.file) ?? [];
    const nodeLines = nodes.map((n) => "  " + serializeNode(n)).join(",\n");
    const edgeLines = edges.map((e) => "  " + serializeEdge(e)).join(",\n");
    const body = [
      "{",
      `"$schema-note": "codebase-knowledge-graph/v1 part — one node/edge per line; grep '\\"id\\": \\"<repo-path>' or read HANDOFF.md",`,
      `"part": ${JSON.stringify(part.file)},`,
      `"scopes": ${JSON.stringify(part.scopes)},`,
      `"nodes": [`,
      nodeLines,
      "],",
      `"edges": [`,
      edgeLines,
      "]",
      "}",
      "",
    ].join("\n");
    artifacts.set(`${KNOWLEDGE_DIR_REL}/${part.file}`, body);
  }

  const nodesByType = countBy(allNodes, (n) => n.type);
  const edgesByRel = countBy(allEdges, (e) => e.relationship);
  const reviewCounts = countBy(structural.nodes, (n) => reviewStatusOf(n.path));
  const staleFiles = structural.nodes.filter((n) => reviewStatusOf(n.path) === "stale").map((n) => n.path);
  const unreviewedFiles = structural.nodes.filter((n) => reviewStatusOf(n.path) === "unreviewed").map((n) => n.path);
  const untrackedCount = structural.nodes.filter((n) => reviewStatusOf(n.path) === "untracked").length;

  const index = {
    schema: "codebase-knowledge-graph/v1-sharded",
    generated_by: "scripts/graphify.ts (npm run graph:build)",
    id_conventions:
      "containment is encoded in ids: 'path.ts' = file, 'path.ts::Name' = top-level symbol, 'path.ts::METHOD /route' and 'path.ts::job:<queue>' = endpoints",
    edge_semantics:
      "imports = literal import target (barrels kept); calls/instantiates/inherits = checker-resolved to the declaring file (barrels skipped); JSX usage = calls; shares_data_with = coupling through shared mutable state",
    parts: PART_SCOPES.map((p) => ({
      file: p.file,
      scopes: p.scopes,
      node_count: (nodesByPart.get(p.file) ?? []).length,
      edge_count: (edgesByPart.get(p.file) ?? []).length,
    })),
    stats: {
      files: structural.nodes.length,
      nodes_by_type: nodesByType,
      edges_by_relationship: edgesByRel,
      review_status: reviewCounts,
      semantic_debt: {
        empty_purposes: validation.emptyPurposeCount,
        import_cycles: validation.importCycles.length,
        orphaned_symbols: orphanSymbols.length,
        unmatched_edge_overrides: unmatchedOverrides.length,
      },
    },
  };
  artifacts.set(`${KNOWLEDGE_DIR_REL}/graph.index.json`, JSON.stringify(index, null, 2) + "\n");

  // ---- Phase 8: staleness report + ratchet ----------------------------------
  const ratchetPath = `${KNOWLEDGE_DIR_REL}/ratchet.json`;
  const ratchetText = inputs.files.get(ratchetPath);
  let ratchet: KnowledgeRatchet = {
    max_stale: 0,
    max_unreviewed: unreviewedFiles.length,
    max_empty_purpose: validation.emptyPurposeCount,
    max_import_cycles: validation.importCycles.length,
  };
  if (ratchetText !== undefined) {
    try {
      const raw = JSON.parse(ratchetText) as Partial<KnowledgeRatchet>;
      ratchet = {
        max_stale: typeof raw.max_stale === "number" ? raw.max_stale : 0,
        max_unreviewed: typeof raw.max_unreviewed === "number" ? raw.max_unreviewed : 0,
        max_empty_purpose:
          typeof raw.max_empty_purpose === "number"
            ? raw.max_empty_purpose
            : validation.emptyPurposeCount,
        max_import_cycles:
          typeof raw.max_import_cycles === "number"
            ? raw.max_import_cycles
            : validation.importCycles.length,
      };
    } catch {
      errors.push(`${KNOWLEDGE_DIR_REL}/ratchet.json: invalid JSON`);
    }
  } else {
    artifacts.set(ratchetPath, JSON.stringify(ratchet, null, 2) + "\n");
  }
  const ratchetViolations: string[] = [];
  if (staleFiles.length > ratchet.max_stale) {
    ratchetViolations.push(
      `stale prompts: ${String(staleFiles.length)} > allowed ${String(ratchet.max_stale)} — re-verify + re-stamp the stale files (see STALENESS.md) or raise the allowance deliberately`,
    );
  }
  if (unreviewedFiles.length > ratchet.max_unreviewed) {
    ratchetViolations.push(
      `unreviewed prompts: ${String(unreviewedFiles.length)} > allowed ${String(ratchet.max_unreviewed)}`,
    );
  }
  if (validation.emptyPurposeCount > ratchet.max_empty_purpose) {
    ratchetViolations.push(
      `empty purposes: ${String(validation.emptyPurposeCount)} > allowed ${String(ratchet.max_empty_purpose)} — document new substantive nodes before merging`,
    );
  }
  if (validation.importCycles.length > ratchet.max_import_cycles) {
    ratchetViolations.push(
      `import cycles: ${String(validation.importCycles.length)} > allowed ${String(ratchet.max_import_cycles)} — extract the shared dependency instead`,
    );
  }

  artifacts.set(
    `${KNOWLEDGE_DIR_REL}/STALENESS.md`,
    renderStaleness({
      staleFiles,
      unreviewedFiles,
      orphanSymbols,
      unmatchedOverrides,
      ratchet,
      emptyPurposeCount: validation.emptyPurposeCount,
      importCycleCount: validation.importCycles.length,
      reviewedHashOf: (p) => prompts.get(p)?.meta.reviewed_hash ?? "unreviewed",
      currentHashOf: (p) => scan.hashes.get(p) ?? "unknown",
      totalFiles: structural.nodes.length,
      untrackedCount,
    }),
  );

  const outcome: BuildOutcome = {
    errors,
    warnings,
    nodeCount: allNodes.length,
    edgeCount: allEdges.length,
    fileCount: structural.nodes.length,
    staleCount: staleFiles.length,
    unreviewedCount: unreviewedFiles.length,
    untrackedCount,
    ratchet,
    ratchetViolations,
    promptsWritten,
    promptsDeleted,
  };
  return { artifacts, deletions, outcome };
}

// ---------------------------------------------------------------------------
// AUTO section computation
// ---------------------------------------------------------------------------

interface AutoInputs {
  children: KGNode[];
  inbound: KGEdge[];
  outbound: KGEdge[];
  sharedGlobals: string[];
  currentHash: string;
  reviewStatus: ReviewStatus;
  structuralNode: FileNode | undefined;
}

function edgeLines(edges: KGEdge[], direction: "in" | "out"): string[] {
  const seen = new Set<string>();
  const lines: string[] = [];
  const sorted = [...edges].sort(
    (a, b) =>
      (CRIT_RANK.get(a.criticality) ?? 3) - (CRIT_RANK.get(b.criticality) ?? 3) ||
      a.relationship.localeCompare(b.relationship) ||
      (direction === "out" ? a.target.localeCompare(b.target) : a.source.localeCompare(b.source)),
  );
  for (const e of sorted) {
    if (e.relationship === "shares_data_with") continue; // rendered in <shared_state>
    if (direction === "in" && isTestPath(fileOf(e.source))) continue; // rendered in <testing>
    const other = direction === "out" ? e.target : e.source;
    const key = `${other}|${e.relationship}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const arrow = direction === "out" ? "->" : "<-";
    lines.push(`- ${arrow} ${other} (${e.relationship}, ${e.criticality})${e.note ? ` — ${e.note}` : ""}`);
  }
  if (lines.length > 40) {
    const extra = lines.length - 40;
    return [...lines.slice(0, 40), `- …and ${String(extra)} more — query the graph parts for the full list`];
  }
  return lines;
}

function computeAutoSections(node: FileNode, inputs: AutoInputs): AutoSections {
  const relPath = node.path;
  const inboundNonTest = inputs.inbound.filter((e) => !isTestPath(fileOf(e.source)));
  const owns = inputs.children
    .filter((n) => n.type === "function" || n.type === "class")
    .map((n) => {
      const name = n.id.slice(relPath.length + 2);
      const tag = n.type === "class" ? "class" : "fn";
      const exported = n.exported ? " (exported)" : "";
      const purpose = n.purpose ? ` — ${n.purpose}` : " — (purpose not filled)";
      return `- [${tag}] ${name}${exported}${purpose} [${n.confidence ?? "heuristic"}]`;
    });
  const endpoints = inputs.children
    .filter((n) => n.type === "api_endpoint")
    .map((n) => {
      const name = n.id.slice(relPath.length + 2);
      return `- ${name}${n.purpose ? ` — ${n.purpose}` : " — (purpose not filled)"}`;
    });

  const sharedState: string[] = inputs.sharedGlobals.map((g) => `- global: ${g}`);
  for (const e of [...inputs.outbound, ...inputs.inbound]) {
    if (e.relationship !== "shares_data_with") continue;
    const isOut = fileOf(e.source) === relPath;
    sharedState.push(
      `- shares_data_with ${isOut ? "->" : "<-"} ${isOut ? e.target : e.source} (${e.criticality})${e.note ? ` — ${e.note}` : ""}`,
    );
  }
  const dedupedShared = [...new Set(sharedState)].sort();

  const testFiles = (inputs.structuralNode?.importedBy ?? []).filter((p) => isTestPath(p));
  const covers = isTestPath(relPath)
    ? (inputs.structuralNode?.imports ?? [])
        .filter((i) => !i.external && !isTestPath(i.from))
        .map((i) => `- ${i.from}`)
    : [];

  return {
    language: relPath.endsWith(".tsx") ? "tsx" : "ts",
    blastRadius: computeBlastRadius(inboundNonTest),
    currentHash: inputs.currentHash,
    reviewStatus: inputs.reviewStatus,
    owns,
    dependsOn: edgeLines(inputs.outbound, "out"),
    dependedOnBy: edgeLines(inputs.inbound, "in"),
    sharedState: dedupedShared,
    endpoints,
    testFiles: testFiles.length
      ? testFiles.map((p) => `- ${p}`)
      : ["No direct test imports detected; transitive coverage is not measured here."],
    covers,
  };
}

// ---------------------------------------------------------------------------
// Serialization helpers
// ---------------------------------------------------------------------------

/**
 * One JSON object per line with `"key": value` spacing on EVERY key, so the documented
 * greps (`"id": "<path>`, `"source": "<path>`, `"target": "<path>`) all match. Keys keep
 * their insertion order, which the callers fix, so committed bytes are stable.
 */
function flatJson(ordered: Record<string, unknown>): string {
  return `{${Object.entries(ordered)
    .map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(", ")}}`;
}

/** Fixed key order. `line` is deliberately not emitted: it churns on comment-only edits. */
function serializeNode(n: KGNode): string {
  const ordered: Record<string, unknown> = { id: n.id, type: n.type, purpose: n.purpose, shared_globals: n.shared_globals };
  if (n.language !== undefined) ordered["language"] = n.language;
  if (n.parent !== undefined) ordered["parent"] = n.parent;
  if (n.exported !== undefined) ordered["exported"] = n.exported;
  if (n.confidence !== undefined) ordered["confidence"] = n.confidence;
  return flatJson(ordered);
}

function serializeEdge(e: KGEdge): string {
  const ordered: Record<string, unknown> = {
    source: e.source,
    target: e.target,
    relationship: e.relationship,
    criticality: e.criticality,
  };
  if (e.note !== undefined) ordered["note"] = e.note;
  return flatJson(ordered);
}

function countBy<T>(items: T[], key: (t: T) => string): Record<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const k = key(item);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return Object.fromEntries([...counts.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

function normalizeStampPath(p: string): string {
  const abs = path.isAbsolute(p) ? p : path.resolve(ROOT, p);
  return path.relative(ROOT, abs).split(path.sep).join("/");
}

// ---------------------------------------------------------------------------
// STALENESS.md
// ---------------------------------------------------------------------------

interface StalenessInputs {
  staleFiles: string[];
  unreviewedFiles: string[];
  orphanSymbols: string[];
  unmatchedOverrides: string[];
  ratchet: KnowledgeRatchet;
  emptyPurposeCount: number;
  importCycleCount: number;
  reviewedHashOf: (p: string) => string;
  currentHashOf: (p: string) => string;
  totalFiles: number;
  untrackedCount: number;
}

function renderStaleness(s: StalenessInputs): string {
  const lines: string[] = [];
  lines.push("# Knowledge staleness report (auto-generated by `npm run graph:build`)");
  lines.push("");
  lines.push(
    "> A file is **stale** when its source changed after its prompt was last verified (`reviewed_hash` ≠ current),",
  );
  lines.push(
    "> and **unreviewed** when no agent has verified it yet. Re-verify a file's `.prompt.md` semantics, then stamp it:",
  );
  lines.push("> `npm run graph:build -- --stamp <path…>`. CI fails when counts exceed `ratchet.json`.");
  lines.push("");
  lines.push(
    "> Hashes are taken over the **normalised** source — comments, formatting and blank lines are stripped first —",
  );
  lines.push(
    "> so reformatting or documenting a file never marks it stale; only a token-level change does. Prompts and graph",
  );
  lines.push(
    "> parts carry no line numbers or line counts, so such an edit changes no committed artifact either. **Test files",
  );
  lines.push(
    "> are untracked**: their prompt states what the test covers rather than a reviewed claim about behaviour, so they",
  );
  lines.push(
    "> carry no `reviewed_hash`, never go stale, and are excluded from the counts below. `--stamp` on a test path is",
  );
  lines.push("> a no-op. Their purposes are still gated by the empty-purpose ratchet.");
  lines.push("");
  const tracked = s.totalFiles - s.untrackedCount;
  const verified = tracked - s.staleFiles.length - s.unreviewedFiles.length;
  lines.push(
    `**${String(verified)}** verified · **${String(s.staleFiles.length)}** stale (allowed ${String(s.ratchet.max_stale)}) · **${String(s.unreviewedFiles.length)}** unreviewed (allowed ${String(s.ratchet.max_unreviewed)}) · ${String(tracked)} tracked files (+ ${String(s.untrackedCount)} untracked test files = ${String(s.totalFiles)} total)`,
  );
  lines.push(
    `**Semantic debt:** ${String(s.emptyPurposeCount)} empty purposes (allowed ${String(s.ratchet.max_empty_purpose)}) · ${String(s.importCycleCount)} import cycles (allowed ${String(s.ratchet.max_import_cycles)})`,
  );
  lines.push("");
  lines.push("## Stale");
  lines.push("");
  if (s.staleFiles.length === 0) lines.push("(none)");
  for (const p of s.staleFiles) lines.push(`- ${p} (reviewed ${s.reviewedHashOf(p)} ≠ current ${s.currentHashOf(p)})`);
  lines.push("");
  lines.push("## Unreviewed");
  lines.push("");
  if (s.unreviewedFiles.length === 0) lines.push("(none)");
  for (const p of s.unreviewedFiles) lines.push(`- ${p}`);
  lines.push("");
  lines.push("## Orphaned META.symbols entries (symbol no longer in scan)");
  lines.push("");
  if (s.orphanSymbols.length === 0) lines.push("(none)");
  for (const o of s.orphanSymbols) lines.push(`- ${o}`);
  lines.push("");
  lines.push("## edge_overrides that matched no edge");
  lines.push("");
  if (s.unmatchedOverrides.length === 0) lines.push("(none)");
  for (const o of s.unmatchedOverrides) lines.push(`- ${o}`);
  lines.push("");
  return lines.join("\n");
}
