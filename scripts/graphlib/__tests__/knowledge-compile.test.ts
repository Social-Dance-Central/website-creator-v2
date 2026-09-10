// @vitest-environment node
import { describe, expect, it } from "vitest";
import ts from "typescript";
import { compileKnowledge } from "../knowledge-compile.ts";
import { promptPathFor } from "../prompts.ts";
import { extractSymbolNodes, normalizedSourceHash } from "../scan.ts";
import type { FileNode, StructuralResult } from "../structural.ts";
import type { KGEdge, ScanResult } from "../types.ts";

const source = "src/example.ts";
const structural: StructuralResult = {
  nodes: [{ path: source, exports: [], imports: [], importedBy: [] }],
  absFiles: [], fileSet: new Set(),
};
const scan: ScanResult = {
  symbolNodes: [], endpointNodes: [], edges: [], sharedGlobalsByFile: new Map(),
  hashes: new Map([[source, "abcdef123456"]]),
  legacyHashes: new Map([[source, "legacy123456"]]),
  warnings: [],
};

const fileNode = (p: string): FileNode => ({ path: p, exports: [], imports: [], importedBy: [] });
const emptyScan = (hashes: [string, string][], legacyHashes: [string, string][]): ScanResult => ({
  symbolNodes: [], endpointNodes: [], edges: [], sharedGlobalsByFile: new Map(),
  hashes: new Map(hashes), legacyHashes: new Map(legacyHashes), warnings: [],
});

describe("pure knowledge compilation", () => {
  it("keeps input bytes unchanged and reaches the same generated artifact fixed point", () => {
    const files = new Map<string, string>();
    const first = compileKnowledge(structural, scan, { stampPaths: [] }, { files });
    expect(files.size).toBe(0);
    expect(first.outcome.errors).toEqual([]);
    expect(first.artifacts.get(promptPathFor(source))).toContain("No direct test imports detected");
    const second = compileKnowledge(structural, scan, { stampPaths: [] }, { files: first.artifacts });
    expect(second.outcome.promptsWritten).toBe(0);
    for (const [file, content] of second.artifacts) expect(content).toBe(first.artifacts.get(file));
  });

  it("preserves agent semantics and rejects stray notes instead of silently overwriting them", () => {
    const first = compileKnowledge(structural, scan, { stampPaths: [] }, { files: new Map() });
    const original = first.artifacts.get(promptPathFor(source)) ?? "";
    const notes = original.replace("<!-- SEMANTIC:BEGIN invariants -->", "<!-- SEMANTIC:BEGIN invariants -->\nKeep this contract.");
    first.artifacts.set(promptPathFor(source), notes);
    const preserved = compileKnowledge(structural, scan, { stampPaths: [source] }, { files: first.artifacts });
    expect(preserved.artifacts.get(promptPathFor(source))).toContain("Keep this contract.");
    expect(preserved.outcome.unreviewedCount).toBe(0);
    expect(first.artifacts.get(promptPathFor(source))).toBe(notes);

    first.artifacts.set(promptPathFor(source), notes.replace("<owns>", "Unscoped agent note\n<owns>"));
    const rejected = compileKnowledge(structural, scan, { stampPaths: [] }, { files: first.artifacts });
    expect(rejected.outcome.errors.join("\n")).toContain("Unscoped agent note");
    expect(rejected.artifacts.has(promptPathFor(source))).toBe(false);
  });

  it("plans orphan removal and refuses to raise the existing semantic-debt allowance", () => {
    const files = new Map([
      [promptPathFor("src/deleted.ts"), "old prompt"],
      ["docs/codebase-graph/knowledge/ratchet.json", JSON.stringify({
        max_stale: 0, max_unreviewed: 0, max_empty_purpose: 0, max_import_cycles: 0,
      })],
    ]);
    const result = compileKnowledge(structural, scan, { stampPaths: [] }, { files });
    expect(result.deletions).toEqual([promptPathFor("src/deleted.ts")]);
    expect(result.outcome.ratchetViolations).toHaveLength(2);
    expect(result.artifacts.has("docs/codebase-graph/knowledge/ratchet.json")).toBe(false);
    expect(files.has(promptPathFor("src/deleted.ts"))).toBe(true);
  });

  it("keeps invalid prompts frozen and reports a bad stamp target", () => {
    const result = compileKnowledge(structural, scan, { stampPaths: ["src/missing.ts"] }, {
      files: new Map([[promptPathFor(source), "not a prompt"]]),
    });
    expect(result.outcome.errors.join("\n")).toContain("not a scanned source file");
    expect(result.artifacts.has(promptPathFor(source))).toBe(false);
  });
});

describe("--stamp content gate", () => {
  it("refuses to stamp a full-template prompt that holds no knowledge at all", () => {
    // A freshly scaffolded prompt: empty purpose, empty invariants, empty danger zones.
    const scaffolded = compileKnowledge(structural, scan, { stampPaths: [] }, { files: new Map() });
    const gated = compileKnowledge(structural, scan, { stampPaths: [source] }, { files: scaffolded.artifacts });
    expect(gated.outcome.errors.join("\n")).toContain("empty META.purpose");
    expect(gated.outcome.errors.join("\n")).toContain(promptPathFor(source));
    expect(gated.outcome.unreviewedCount).toBe(1);
    expect(gated.artifacts.get(promptPathFor(source))).toContain('"reviewed_hash": "unreviewed"');
  });

  it("accepts the stamp once META.purpose holds a one-line sentence", () => {
    const scaffolded = compileKnowledge(structural, scan, { stampPaths: [] }, { files: new Map() });
    const withPurpose = (scaffolded.artifacts.get(promptPathFor(source)) ?? "").replace(
      '"purpose": ""',
      '"purpose": "Compute example values for the editor."',
    );
    const files = new Map([[promptPathFor(source), withPurpose]]);
    const stamped = compileKnowledge(structural, scan, { stampPaths: [source] }, { files });
    expect(stamped.outcome.errors).toEqual([]);
    expect(stamped.outcome.unreviewedCount).toBe(0);
    expect(stamped.outcome.staleCount).toBe(0);
    expect(stamped.artifacts.get(promptPathFor(source))).toContain('"reviewed_hash": "abcdef123456"');
    expect(stamped.artifacts.get(promptPathFor(source))).toContain('review_status="verified"');
  });
});

describe("--restamp-all (hash-function migration)", () => {
  const kept = "src/kept.ts";
  const moved = "src/moved.ts";
  const never = "src/never.ts";
  const migration: StructuralResult = {
    nodes: [fileNode(kept), fileNode(moved), fileNode(never)],
    absFiles: [], fileSet: new Set(),
  };
  const migrationScan = emptyScan(
    [[kept, "new000000001"], [moved, "new000000002"], [never, "new000000003"]],
    [[kept, "old000000001"], [moved, "old000000002"], [never, "old000000003"]],
  );

  function committedPrompts(): Map<string, string> {
    const scaffolded = compileKnowledge(migration, migrationScan, { stampPaths: [] }, { files: new Map() });
    const withHash = (p: string, hash: string): string =>
      (scaffolded.artifacts.get(promptPathFor(p)) ?? "").replace('"reviewed_hash": "unreviewed"', `"reviewed_hash": "${hash}"`);
    return new Map([
      // Reviewed at exactly its current content under the OLD hash function.
      [promptPathFor(kept), withHash(kept, "old000000001")],
      // Reviewed once, but the source moved on since (stale under the old function too).
      [promptPathFor(moved), withHash(moved, "aaaaaaaaaaaa")],
      // Never reviewed.
      [promptPathFor(never), scaffolded.artifacts.get(promptPathFor(never)) ?? ""],
    ]);
  }

  it("without the flag every legacy-stamped file reads as stale under the new hash", () => {
    const plain = compileKnowledge(migration, migrationScan, { stampPaths: [] }, { files: committedPrompts() });
    expect(plain.outcome.errors).toEqual([]);
    expect(plain.outcome.staleCount).toBe(2);
    expect(plain.outcome.unreviewedCount).toBe(1);
  });

  it("carries a still-valid verified state onto the new hash and leaves stale/unreviewed alone", () => {
    const migrated = compileKnowledge(migration, migrationScan, { stampPaths: [], restampAll: true }, { files: committedPrompts() });
    expect(migrated.outcome.errors).toEqual([]);

    const keptPrompt = migrated.artifacts.get(promptPathFor(kept)) ?? "";
    expect(keptPrompt).toContain('"reviewed_hash": "new000000001"');
    expect(keptPrompt).toContain('review_status="verified"');

    const movedPrompt = migrated.artifacts.get(promptPathFor(moved)) ?? "";
    expect(movedPrompt).toContain('"reviewed_hash": "aaaaaaaaaaaa"');
    expect(movedPrompt).toContain('review_status="stale"');

    const neverPrompt = migrated.artifacts.get(promptPathFor(never)) ?? "";
    expect(neverPrompt).toContain('"reviewed_hash": "unreviewed"');
    expect(neverPrompt).toContain('review_status="unreviewed"');

    expect(migrated.outcome.staleCount).toBe(1);
    expect(migrated.outcome.unreviewedCount).toBe(1);
    expect(migrated.outcome.untrackedCount).toBe(0);

    // The migrated output is a fixed point: a plain rebuild changes nothing.
    const again = compileKnowledge(migration, migrationScan, { stampPaths: [] }, { files: migrated.artifacts });
    expect(again.outcome.promptsWritten).toBe(0);
    expect(again.outcome.staleCount).toBe(1);
  });
});

describe("test files are untracked", () => {
  const testFile = "src/lib/__tests__/thing.test.ts";
  const withTest: StructuralResult = {
    nodes: [fileNode(source), fileNode(testFile)],
    absFiles: [], fileSet: new Set(),
  };
  const testScan = emptyScan(
    [[source, "abcdef123456"], [testFile, "feedfacecafe"]],
    [[source, "legacy123456"], [testFile, "legacyfeedfa"]],
  );

  it("renders no reviewed_hash / current_hash / review_status / loc and reports status untracked", () => {
    const result = compileKnowledge(withTest, testScan, { stampPaths: [] }, { files: new Map() });
    expect(result.outcome.errors).toEqual([]);
    const prompt = result.artifacts.get(promptPathFor(testFile)) ?? "";
    expect(prompt).toContain('template="light"');
    expect(prompt).not.toContain("reviewed_hash");
    expect(prompt).not.toContain("current_hash=");
    expect(prompt).not.toContain("review_status=");
    expect(prompt).not.toContain("loc=");
    expect(prompt).not.toContain("<purpose>");

    // Counted as untracked, not unreviewed — only the source file is unreviewed.
    expect(result.outcome.untrackedCount).toBe(1);
    expect(result.outcome.unreviewedCount).toBe(1);
    const index = JSON.parse(result.artifacts.get("docs/codebase-graph/knowledge/graph.index.json") ?? "{}") as {
      stats: { review_status: Record<string, number> };
    };
    expect(index.stats.review_status).toEqual({ unreviewed: 1, untracked: 1 });

    // No graph node — test or source — carries a line count.
    const part = result.artifacts.get("docs/codebase-graph/knowledge/graph.part-05.json") ?? "";
    expect(part).toContain(`{"id": "${testFile}"`);
    expect(part).toContain(`{"id": "${source}"`);
    expect(part).not.toContain('"loc"');

    const staleness = result.artifacts.get("docs/codebase-graph/knowledge/STALENESS.md") ?? "";
    expect(staleness).toContain("1 tracked files (+ 1 untracked test files = 2 total)");
  });

  it("--stamp on a test path warns and is a no-op (no error, nothing changes)", () => {
    const first = compileKnowledge(withTest, testScan, { stampPaths: [] }, { files: new Map() });
    const stamped = compileKnowledge(withTest, testScan, { stampPaths: [testFile] }, { files: first.artifacts });
    expect(stamped.outcome.errors).toEqual([]);
    expect(stamped.outcome.warnings.some((w) => w.includes(testFile) && w.includes("no-op"))).toBe(true);
    expect(stamped.outcome.promptsWritten).toBe(0);
    expect(stamped.artifacts.get(promptPathFor(testFile))).toBe(first.artifacts.get(promptPathFor(testFile)));
  });

  it("migrates a legacy light-template prompt (purpose chrome + reviewed_hash) without a stray error", () => {
    const legacy = [
      "<!-- prompt-doc v1 | generated by `npm run graph:build` (scripts/graphlib) | edit ONLY the META JSON block and SEMANTIC spans -->",
      "",
      "<!-- META:BEGIN -->",
      "```json",
      JSON.stringify(
        {
          path: testFile,
          purpose: "Exercise thing.ts edge cases.",
          confidence: "verified",
          reviewed_hash: "legacyfeedfa",
          symbols: {},
          edges_extra: [],
          edge_overrides: [],
        },
        null,
        2,
      ),
      "```",
      "<!-- META:END -->",
      "",
      `<file_context path="${testFile}" language="ts" loc="171" blast_radius="low" current_hash="legacyfeedfa" review_status="verified" template="light">`,
      "",
      "<purpose>",
      "<!-- AUTO:BEGIN purpose -->",
      "Exercise thing.ts edge cases.",
      "<!-- AUTO:END purpose -->",
      "</purpose>",
      "",
      "<covers>",
      "<!-- AUTO:BEGIN covers -->",
      "- src/lib/thing.ts",
      "<!-- AUTO:END covers -->",
      "</covers>",
      "",
      "<testing>",
      "<!-- SEMANTIC:BEGIN testing-notes -->",
      "Slow: builds a fixture program.",
      "<!-- SEMANTIC:END testing-notes -->",
      "</testing>",
      "",
      "</file_context>",
      "",
    ].join("\n");
    const result = compileKnowledge(withTest, testScan, { stampPaths: [] }, {
      files: new Map([[promptPathFor(testFile), legacy]]),
    });
    expect(result.outcome.errors).toEqual([]);
    const migrated = result.artifacts.get(promptPathFor(testFile)) ?? "";
    expect(migrated).toContain('"purpose": "Exercise thing.ts edge cases."');
    expect(migrated).toContain("Slow: builds a fixture program.");
    expect(migrated).not.toContain("reviewed_hash");
    expect(migrated).not.toContain("<purpose>");
    expect(result.outcome.promptsWritten).toBe(2);
  });
});

describe("comment-only edits are gate-neutral", () => {
  // The freshness hash already ignores comments; this guards the *artifacts*: nothing
  // committed may derive from line numbers or line counts, or a pure documentation
  // edit would still rewrite a prompt/shard line and fail `graph:check`.
  const file = "src/lib/slug.ts";
  const bare = [
    "export function isReservedSlug(s: string): boolean {",
    '  return s === "admin";',
    "}",
    "export const generateSlug = (s: string): string => s.toLowerCase();",
    "",
  ].join("\n");
  // Leading line comment + a JSDoc block + a trailing comment: every declaration moves
  // down, the line count grows, the normalised hash does not change.
  const documented = [
    "// verifier: comment-only edit (leading)",
    "/**",
    " * Reserved-slug check.",
    " */",
    ...bare.split("\n"),
    "// verifier: comment-only edit (trailing)",
    "",
  ].join("\n");
  const scanOf = (text: string): ScanResult => {
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    return {
      symbolNodes: extractSymbolNodes(sf, file),
      endpointNodes: [],
      edges: [],
      sharedGlobalsByFile: new Map(),
      hashes: new Map([[file, normalizedSourceHash(text, file)]]),
      legacyHashes: new Map(),
      warnings: [],
    };
  };
  const slugStructural: StructuralResult = { nodes: [fileNode(file)], absFiles: [], fileSet: new Set() };

  it("adding comment/JSDoc lines changes no committed byte once the file is verified", () => {
    const before = scanOf(bare);
    const after = scanOf(documented);
    expect(after.hashes.get(file)).toBe(before.hashes.get(file));
    // The scanner still sees the declarations move (in-memory ordering key only).
    expect(before.symbolNodes.map((n) => n.line)).toEqual([1, 4]);
    expect(after.symbolNodes.map((n) => n.line)).toEqual([5, 8]);

    // Review the file: purpose + symbol purposes, then stamp against the bare source.
    const scaffolded = compileKnowledge(slugStructural, before, { stampPaths: [] }, { files: new Map() });
    const reviewed = (scaffolded.artifacts.get(promptPathFor(file)) ?? "")
      .replace('"purpose": ""', '"purpose": "Build and validate URL slugs."')
      .replace('"symbols": {}', '"symbols": { "isReservedSlug": "Reserved-slug check.", "generateSlug": "Lowercase a slug." }');
    const stamped = compileKnowledge(slugStructural, before, { stampPaths: [file] }, { files: new Map([[promptPathFor(file), reviewed]]) });
    expect(stamped.outcome.errors).toEqual([]);
    expect(stamped.outcome.staleCount).toBe(0);
    const committed = stamped.artifacts;

    // Rebuild against the documented source: identical plan, nothing to write.
    const rebuilt = compileKnowledge(slugStructural, after, { stampPaths: [] }, { files: committed });
    expect(rebuilt.outcome.errors).toEqual([]);
    expect(rebuilt.outcome.staleCount).toBe(0);
    expect(rebuilt.outcome.promptsWritten).toBe(0);
    // ratchet.json is emitted once (when absent) and is input-only afterwards.
    const ratchet = "docs/codebase-graph/knowledge/ratchet.json";
    expect([...rebuilt.artifacts.keys()].sort()).toEqual([...committed.keys()].filter((k) => k !== ratchet).sort());
    for (const [p, content] of rebuilt.artifacts) expect(content, p).toBe(committed.get(p));

    // And the reason it holds: no line-derived metadata anywhere in the artifacts.
    const prompt = committed.get(promptPathFor(file)) ?? "";
    expect(prompt).not.toMatch(/\bloc=/);
    expect(prompt).not.toMatch(/\(line \d+/);
    expect(prompt).toContain("- [fn] isReservedSlug (exported) — Reserved-slug check. [verified]");
    const part = committed.get("docs/codebase-graph/knowledge/graph.part-05.json") ?? "";
    expect(part).not.toContain('"line"');
    expect(part).not.toContain('"loc"');
  });
});

describe("shard line format", () => {
  it("spaces every key as `\"key\": value` so the documented id/source/target greps match", () => {
    const a = "src/a.ts";
    const b = "src/b.ts";
    const two: StructuralResult = { nodes: [fileNode(a), fileNode(b)], absFiles: [], fileSet: new Set() };
    const edge: KGEdge = { source: a, target: b, relationship: "imports", criticality: "medium", note: "barrel" };
    const withEdge: ScanResult = { ...emptyScan([[a, "aaaaaaaaaaaa"], [b, "bbbbbbbbbbbb"]], []), edges: [edge] };
    const result = compileKnowledge(two, withEdge, { stampPaths: [] }, { files: new Map() });
    expect(result.outcome.errors).toEqual([]);
    const lines = (result.artifacts.get("docs/codebase-graph/knowledge/graph.part-05.json") ?? "").split("\n");
    expect(lines).toContain(
      '  {"id": "src/a.ts", "type": "file", "purpose": "", "shared_globals": [], "language": "ts", "confidence": "heuristic"},',
    );
    expect(lines).toContain(
      '  {"source": "src/a.ts", "target": "src/b.ts", "relationship": "imports", "criticality": "medium", "note": "barrel"}',
    );
    // The recipes in AGENTS.md / HANDOFF.md cookbook #1 and #3, verbatim.
    expect(lines.filter((l) => l.includes('"id": "src/a.ts'))).toHaveLength(1);
    expect(lines.filter((l) => l.includes('"source": "src/a.ts'))).toHaveLength(1);
    expect(lines.filter((l) => l.includes('"target": "src/b.ts'))).toHaveLength(1);
  });
});
