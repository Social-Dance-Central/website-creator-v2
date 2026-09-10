/**
 * Shared types for the knowledge-graph layer (schema `codebase-knowledge-graph/v1`,
 * from the codebase-knowledge-graph skill — see .claude/skills/codebase-knowledge-graph/).
 *
 * Node ids encode containment: `path/to/file.ts` for files,
 * `path/to/file.ts::Name` for top-level declarations, and
 * `path/to/file.ts::METHOD /route` / `path/to/file.ts::job:<queue>` for endpoints.
 * Edges stay purely semantic.
 */

export type NodeType = "file" | "class" | "function" | "api_endpoint";

export type Relationship =
  | "calls"
  | "inherits"
  | "imports"
  | "instantiates"
  | "shares_data_with";

export type Criticality = "high" | "medium" | "low";

/**
 * docstring = purpose taken from the code's own JSDoc; heuristic = scanner guess;
 * verified = an agent read the code (and tests) and confirmed; inferred = an agent
 * reasoned from context without full certainty.
 */
export type Confidence = "docstring" | "heuristic" | "verified" | "inferred";

export interface KGNode {
  id: string;
  type: NodeType;
  purpose: string;
  shared_globals: string[];
  // Optional additive fields (consumers must ignore fields they don't recognize).
  language?: string;
  parent?: string;
  /**
   * 1-based declaration line, in-memory only: it orders a file's `<owns>`/`<endpoints>`
   * bullets and is never serialized. Committed artifacts carry no line numbers or line
   * counts, so a comment-only edit (same normalised hash) changes no committed byte.
   */
  line?: number;
  exported?: boolean;
  confidence?: Confidence;
}

export interface KGEdge {
  source: string;
  target: string;
  relationship: Relationship;
  criticality: Criticality;
  /** Optional free-text annotation, used by agent-declared `edges_extra`. */
  note?: string;
}

/**
 * How a file's semantic annotations are kept honest.
 *
 * `hash` — full-template source files: the prompt records a `reviewed_hash` of the
 * file's *normalised* source (comments and formatting stripped), so the CI gate can
 * tell "an agent reviewed this exact behaviour" from "the behaviour moved on".
 * `none` — light-template test files: their prompt states what the test covers, which
 * is a description rather than a reviewed claim about behaviour. Tracking them would
 * rotate a hash line in `docs/` on every test edit for no reviewer benefit.
 */
export type ReviewTracking = "hash" | "none";

/** Review state of a file's semantic annotations relative to its current source. */
export type ReviewStatus = "verified" | "stale" | "unreviewed" | "untracked";

/** Agent-editable data embedded in a prompt file's META JSON block. */
export interface PromptMeta {
  path: string;
  /** One verb-first sentence; the file node's `purpose`. */
  purpose: string;
  confidence: Confidence;
  /**
   * First 12 hex chars of sha256 over the file's *normalised* source when last
   * reviewed, or "unreviewed". Omitted entirely on light-template (test) prompts,
   * which are `ReviewTracking = "none"`.
   */
  reviewed_hash: string;
  /** Per-symbol purposes, keyed by the symbol-node name part (after `::`). */
  symbols: Record<string, { purpose: string; confidence: Confidence }>;
  /** Extra semantic edges the scanner cannot derive (source defaults to this file). */
  edges_extra: { target: string; relationship: Relationship; criticality: Criticality; note?: string }[];
  /** Criticality overrides for scanner-derived edges out of this file. */
  edge_overrides: { target: string; relationship: Relationship; criticality: Criticality }[];
}

/** Ids of the agent-authored spans preserved verbatim across rebuilds. */
export const SEMANTIC_SPAN_IDS = [
  "purpose-notes",
  "invariants",
  "danger-zones",
  "testing-notes",
  "change-protocol",
] as const;

export type SemanticSpanId = (typeof SEMANTIC_SPAN_IDS)[number];

/** Parsed representation of a committed .prompt.md file. */
export interface PromptDoc {
  meta: PromptMeta;
  spans: Record<SemanticSpanId, string>;
}

/** Everything the deterministic scan learns about the repo. */
export interface ScanResult {
  /** Top-level function/class nodes for substantive (non-test) files. */
  symbolNodes: KGNode[];
  /** Express routes + pg-boss job registrations. */
  endpointNodes: KGNode[];
  /** calls / instantiates / inherits / imports / derived shares_data_with. */
  edges: KGEdge[];
  /** Detected + registry shared-state globals, keyed by defining file path. */
  sharedGlobalsByFile: Map<string, string[]>;
  /** First 12 hex chars of sha256 over each file's normalised source, keyed by repo-relative path. */
  hashes: Map<string, string>;
  /**
   * Pre-normalisation hashes (raw file bytes) for the same files. Only used by
   * `--restamp-all` to migrate a still-valid `verified` state forward onto the new
   * hash instead of forcing every file to be re-reviewed.
   */
  legacyHashes: Map<string, string>;
  /** Non-fatal scanner diagnostics (unresolved config, files missing from programs…). */
  warnings: string[];
}
