/**
 * Compile source structure, semantic prompts, and review ratchets into an artifact
 * plan. Inputs and outputs are explicit; filesystem effects belong to knowledge-emit.
 * Agent-authored regions remain intact and artifact bytes stay deterministic.
 *
 * Test files (see `isTestPath`) are half-citizens on purpose: they keep file nodes
 * (`kind: "test"`) and `imports` edges so subjects keep their covered-by lists and the
 * shards stay navigable, but they own no `.prompt.md` and are excluded from every
 * review count (verified/stale/unreviewed/thin). Prompt-worthy prose belongs on the
 * subject, not on 300-odd near-empty spec prompts.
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
  semanticProseBytes,
  strayContentErrors,
  THIN_PROSE_MIN_BYTES,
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
}

export interface BuildOutcome {
  errors: string[];
  warnings: string[];
  /** Informational, non-failing messages (e.g. `--stamp` on a test path). */
  notices: string[];
  nodeCount: number;
  edgeCount: number;
  /** Source (prompt-owning) files only; test files are counted separately. */
  fileCount: number;
  testFileCount: number;
  staleCount: number;
  unreviewedCount: number;
  thinCount: number;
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
  /** Source prompts with < THIN_PROSE_MIN_BYTES of semantic prose. Ratchets down only. */
  max_thin_source_prompts: number;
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
  const notices: string[] = [];
  const artifacts = new Map<string, string>();
  const deletions: string[] = [];

  // Test files stay in the graph but own no prompt and no review bookkeeping.
  const sourceNodes = structural.nodes.filter((n) => !isTestPath(n.path));
  const testNodeCount = structural.nodes.length - sourceNodes.length;

  const scannedPaths = new Set(structural.nodes.map((n) => n.path));
  const stampSet = new Set(opts.stampPaths.map(normalizeStampPath));
  for (const p of stampSet) {
    if (!scannedPaths.has(p)) {
      errors.push(`--stamp: "${p}" is not a scanned source file`);
    } else if (isTestPath(p)) {
      // Deliberate no-op: agents habitually stamp the test they just touched.
      notices.push(`--stamp: "${p}" is a test file — test files carry no prompt, nothing to stamp (no-op)`);
    }
  }

  // ---- Phase 1: load/parse existing prompts (or scaffold) -----------------
  const prompts = new Map<string, PromptState>();
  for (const node of sourceNodes) {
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
      state.meta.reviewed_hash = scan.hashes.get(node.path) ?? state.meta.reviewed_hash;
    }
    prompts.set(node.path, state);
  }

  // ---- Phase 2: compile nodes ---------------------------------------------
  const reviewStatusOf = (p: string): ReviewStatus => {
    const meta = prompts.get(p)?.meta;
    const current = scan.hashes.get(p);
    if (!meta || meta.reviewed_hash === "unreviewed") return "unreviewed";
    return meta.reviewed_hash === current ? "verified" : "stale";
  };

  const fileNodes: KGNode[] = structural.nodes.map((n) => {
    const test = isTestPath(n.path);
    const meta = prompts.get(n.path)?.meta;
    return {
      id: n.path,
      type: "file",
      purpose: test ? testFilePurpose(n) : (meta?.purpose ?? ""),
      shared_globals: scan.sharedGlobalsByFile.get(n.path) ?? [],
      ...(test ? { kind: "test" as const } : {}),
      language: n.path.endsWith(".tsx") ? "tsx" : "ts",
      loc: n.loc,
      confidence: test ? ("heuristic" as const) : (meta?.confidence ?? "heuristic"),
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
  for (const node of sourceNodes) {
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

  // ---- Phase 6: delete orphaned prompts (incl. every legacy test prompt) ----
  const expected = new Set(sourceNodes.map((n) => promptPathFor(n.path)));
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
  const reviewCounts = countBy(sourceNodes, (n) => reviewStatusOf(n.path));
  const staleFiles = sourceNodes.filter((n) => reviewStatusOf(n.path) === "stale").map((n) => n.path);
  const unreviewedFiles = sourceNodes.filter((n) => reviewStatusOf(n.path) === "unreviewed").map((n) => n.path);

  // Prose quality: hash freshness proves a prompt was re-stamped, not that it says
  // anything. Measure the agent-authored spans a reader actually gains from.
  const proseBytesOf = new Map<string, number>(
    sourceNodes.map((n) => [n.path, semanticProseBytes(prompts.get(n.path)?.spans ?? {})]),
  );
  const thinFiles = sourceNodes
    .map((n) => n.path)
    .filter((p) => (proseBytesOf.get(p) ?? 0) < THIN_PROSE_MIN_BYTES);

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
      /** Prompt-owning source files; test files are graphed but not reviewed. */
      files: sourceNodes.length,
      test_files: testNodeCount,
      nodes_by_type: nodesByType,
      edges_by_relationship: edgesByRel,
      review_status: reviewCounts,
      semantic_debt: {
        empty_purposes: validation.emptyPurposeCount,
        import_cycles: validation.importCycles.length,
        orphaned_symbols: orphanSymbols.length,
        unmatched_edge_overrides: unmatchedOverrides.length,
        thin_source_prompts: thinFiles.length,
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
    max_thin_source_prompts: thinFiles.length,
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
        max_thin_source_prompts:
          typeof raw.max_thin_source_prompts === "number"
            ? raw.max_thin_source_prompts
            : thinFiles.length,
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
  if (thinFiles.length > ratchet.max_thin_source_prompts) {
    ratchetViolations.push(
      `thin source prompts: ${String(thinFiles.length)} > allowed ${String(ratchet.max_thin_source_prompts)} — a new or edited prompt has under ${String(THIN_PROSE_MIN_BYTES)} bytes of purpose-notes/invariants/danger-zones prose (see STALENESS.md); write the semantics instead of only re-stamping`,
    );
  }

  artifacts.set(
    `${KNOWLEDGE_DIR_REL}/STALENESS.md`,
    renderStaleness({
      staleFiles,
      unreviewedFiles,
      thinFiles,
      orphanSymbols,
      unmatchedOverrides,
      ratchet,
      emptyPurposeCount: validation.emptyPurposeCount,
      importCycleCount: validation.importCycles.length,
      reviewedHashOf: (p) => prompts.get(p)?.meta.reviewed_hash ?? "unreviewed",
      currentHashOf: (p) => scan.hashes.get(p) ?? "unknown",
      proseBytesOf: (p) => proseBytesOf.get(p) ?? 0,
      totalFiles: sourceNodes.length,
      testFiles: testNodeCount,
    }),
  );

  const outcome: BuildOutcome = {
    errors,
    warnings,
    notices,
    nodeCount: allNodes.length,
    edgeCount: allEdges.length,
    fileCount: sourceNodes.length,
    testFileCount: testNodeCount,
    staleCount: staleFiles.length,
    unreviewedCount: unreviewedFiles.length,
    thinCount: thinFiles.length,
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
      const exported = n.exported ? ", exported" : "";
      const purpose = n.purpose ? ` — ${n.purpose}` : " — (purpose not filled)";
      return `- [${tag}] ${name} (line ${String(n.line ?? 0)}${exported})${purpose} [${n.confidence ?? "heuristic"}]`;
    });
  const endpoints = inputs.children
    .filter((n) => n.type === "api_endpoint")
    .map((n) => {
      const name = n.id.slice(relPath.length + 2);
      return `- ${name} (line ${String(n.line ?? 0)})${n.purpose ? ` — ${n.purpose}` : " — (purpose not filled)"}`;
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

  // The covered-by list is the only place test files are documented — they own no prompt.
  const testFiles = (inputs.structuralNode?.importedBy ?? []).filter((p) => isTestPath(p));

  return {
    language: relPath.endsWith(".tsx") ? "tsx" : "ts",
    loc: node.loc,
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
  };
}

/**
 * Deterministic purpose for a test file node. Test files own no prompt, so their
 * purpose is derived from what they import rather than maintained by an agent.
 */
function testFilePurpose(node: FileNode): string {
  const subjects = node.imports.filter((i) => !i.external && !isTestPath(i.from)).map((i) => i.from);
  if (subjects.length === 0) return "Test file; no internal subject imports resolved.";
  const extra = subjects.length > 3 ? `, +${String(subjects.length - 3)} more` : "";
  return `Test file covering ${subjects.slice(0, 3).join(", ")}${extra}.`;
}

// ---------------------------------------------------------------------------
// Serialization helpers
// ---------------------------------------------------------------------------

/** Fixed key order so committed bytes are stable; `{"id": "` spacing keeps nodes grep-able. */
function serializeNode(n: KGNode): string {
  const ordered: Record<string, unknown> = { id: n.id, type: n.type, purpose: n.purpose, shared_globals: n.shared_globals };
  if (n.kind !== undefined) ordered["kind"] = n.kind;
  if (n.language !== undefined) ordered["language"] = n.language;
  if (n.parent !== undefined) ordered["parent"] = n.parent;
  if (n.line !== undefined) ordered["line"] = n.line;
  if (n.exported !== undefined) ordered["exported"] = n.exported;
  if (n.confidence !== undefined) ordered["confidence"] = n.confidence;
  if (n.loc !== undefined) ordered["loc"] = n.loc;
  return JSON.stringify(ordered).replace('{"id":', '{"id": ');
}

function serializeEdge(e: KGEdge): string {
  const ordered: Record<string, unknown> = {
    source: e.source,
    target: e.target,
    relationship: e.relationship,
    criticality: e.criticality,
  };
  if (e.note !== undefined) ordered["note"] = e.note;
  return JSON.stringify(ordered).replace('{"source":', '{"source": ');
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
  thinFiles: string[];
  orphanSymbols: string[];
  unmatchedOverrides: string[];
  ratchet: KnowledgeRatchet;
  emptyPurposeCount: number;
  importCycleCount: number;
  reviewedHashOf: (p: string) => string;
  currentHashOf: (p: string) => string;
  proseBytesOf: (p: string) => number;
  totalFiles: number;
  testFiles: number;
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
  lines.push(">");
  lines.push(
    "> Counts cover **source files only**. Test files are graphed (`kind: \"test\"` nodes + `imports` edges,",
  );
  lines.push("> listed in each subject's `<testing>` span) but own no prompt and no review state.");
  lines.push("");
  const verified = s.totalFiles - s.staleFiles.length - s.unreviewedFiles.length;
  lines.push(
    `**${String(verified)}** verified · **${String(s.staleFiles.length)}** stale (allowed ${String(s.ratchet.max_stale)}) · **${String(s.unreviewedFiles.length)}** unreviewed (allowed ${String(s.ratchet.max_unreviewed)}) · ${String(s.totalFiles)} source files total (+ ${String(s.testFiles)} test files, no prompts)`,
  );
  lines.push(
    `**Semantic debt:** ${String(s.emptyPurposeCount)} empty purposes (allowed ${String(s.ratchet.max_empty_purpose)}) · ${String(s.importCycleCount)} import cycles (allowed ${String(s.ratchet.max_import_cycles)}) · ${String(s.thinFiles.length)} thin prompts (allowed ${String(s.ratchet.max_thin_source_prompts)})`,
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
  lines.push(
    `## Thin prompts (under ${String(THIN_PROSE_MIN_BYTES)} bytes of purpose-notes + invariants + danger-zones)`,
  );
  lines.push("");
  lines.push(
    "These prompts are fresh but say little: reading them is not yet cheaper than reading the file.",
  );
  lines.push("Fixing one is a ratchet-lowering PR — write the semantics, then lower `max_thin_source_prompts`.");
  lines.push("");
  if (s.thinFiles.length === 0) lines.push("(none)");
  for (const p of s.thinFiles) lines.push(`- ${p} (${String(s.proseBytesOf(p))} bytes)`);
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
