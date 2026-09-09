// @vitest-environment node
import { describe, expect, it } from "vitest";
import { compileKnowledge } from "../knowledge-compile.ts";
import { promptPathFor } from "../prompts.ts";
import type { StructuralResult } from "../structural.ts";
import type { ScanResult } from "../types.ts";

const source = "src/example.ts";
const structural: StructuralResult = {
  nodes: [{ path: source, loc: 1, exports: [], imports: [], importedBy: [] }],
  routes: [], absFiles: [], fileSet: new Set(),
};
const scan: ScanResult = {
  symbolNodes: [], endpointNodes: [], edges: [], sharedGlobalsByFile: new Map(),
  hashes: new Map([[source, "abcdef123456"]]), warnings: [],
};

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
