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

const spec = "src/__tests__/example.test.ts";
const withTest: StructuralResult = {
  ...structural,
  nodes: [
    { path: source, loc: 1, exports: [], imports: [], importedBy: [spec] },
    {
      path: spec,
      loc: 9,
      exports: [],
      imports: [{ from: source, external: false, symbols: ["thing"] }],
      importedBy: [],
    },
  ],
};
const scanWithTest: ScanResult = {
  ...scan,
  edges: [{ source: spec, target: source, relationship: "imports", criticality: "low" }],
  hashes: new Map([[source, "abcdef123456"], [spec, "0f0f0f0f0f0f"]]),
};
const RATCHET_PATH = "docs/codebase-graph/knowledge/ratchet.json";
const part = (result: { artifacts: Map<string, string> }): string =>
  result.artifacts.get("docs/codebase-graph/knowledge/graph.part-05.json") ?? "";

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

describe("test files are graphed but own no prompt", () => {
  it("emits no prompt for a test path while keeping its node, its edge, and the subject's covered-by list", () => {
    const result = compileKnowledge(withTest, scanWithTest, { stampPaths: [] }, { files: new Map() });
    expect(result.outcome.errors).toEqual([]);
    expect(result.artifacts.has(promptPathFor(spec))).toBe(false);
    expect(result.artifacts.has(promptPathFor(source))).toBe(true);

    // The test still exists in the graph, marked as such, with its imports edge intact.
    expect(part(result)).toContain(`{"id": "${spec}"`);
    expect(part(result)).toContain(`{"id": "${spec}","type":"file","purpose":"Test file covering ${source}.","shared_globals":[],"kind":"test"`);
    expect(part(result)).toContain(`{"source": "${spec}","target":"${source}","relationship":"imports"`);
    // …and its subject documents it in the generated <testing> span.
    expect(result.artifacts.get(promptPathFor(source))).toContain(`- ${spec}`);
  });

  it("deletes a legacy test prompt and excludes tests from review counts", () => {
    const files = new Map([[promptPathFor(spec), "stale legacy test prompt"]]);
    const result = compileKnowledge(withTest, scanWithTest, { stampPaths: [] }, { files });
    expect(result.deletions).toEqual([promptPathFor(spec)]);
    expect(result.outcome.fileCount).toBe(1);
    expect(result.outcome.testFileCount).toBe(1);
    expect(result.outcome.unreviewedCount).toBe(1); // the source file only
    const staleness = result.artifacts.get("docs/codebase-graph/knowledge/STALENESS.md") ?? "";
    expect(staleness).toContain("1 source files total (+ 1 test files, no prompts)");
    expect(staleness).not.toContain(spec);
  });

  it("treats --stamp on a test path as a no-op notice, not an error", () => {
    const result = compileKnowledge(withTest, scanWithTest, { stampPaths: [spec] }, { files: new Map() });
    expect(result.outcome.errors).toEqual([]);
    expect(result.outcome.notices.join("\n")).toContain("nothing to stamp (no-op)");
    expect(result.artifacts.has(promptPathFor(spec))).toBe(false);
  });
});

describe("thin-prompt ratchet", () => {
  const ratchetWith = (max: number): Map<string, string> =>
    new Map([[RATCHET_PATH, JSON.stringify({
      max_stale: 0, max_unreviewed: 0, max_empty_purpose: 0, max_import_cycles: 0,
      max_thin_source_prompts: max,
    })]]);

  it("counts a promptless source file as thin and fails when it exceeds the allowance", () => {
    const result = compileKnowledge(structural, scan, { stampPaths: [] }, { files: ratchetWith(0) });
    expect(result.outcome.thinCount).toBe(1);
    expect(result.outcome.ratchetViolations.join("\n")).toContain("thin source prompts: 1 > allowed 0");
    expect(result.artifacts.get("docs/codebase-graph/knowledge/STALENESS.md")).toContain(`- ${source} (0 bytes)`);
  });

  it("stops counting a prompt once its semantic spans carry real prose", () => {
    const seed = compileKnowledge(structural, scan, { stampPaths: [] }, { files: new Map() });
    const filled = (seed.artifacts.get(promptPathFor(source)) ?? "").replace(
      "<!-- SEMANTIC:BEGIN invariants -->",
      `<!-- SEMANTIC:BEGIN invariants -->\n${"- Callers must pass an absolute path. ".repeat(8)}`,
    );
    const files = ratchetWith(0);
    files.set(promptPathFor(source), filled);
    const result = compileKnowledge(structural, scan, { stampPaths: [] }, { files });
    expect(result.outcome.thinCount).toBe(0);
    expect(result.outcome.ratchetViolations.join("\n")).not.toContain("thin source prompts");
    expect(result.artifacts.get("docs/codebase-graph/knowledge/STALENESS.md")).toContain("0 thin prompts (allowed 0)");
  });

  it("ignores testing-notes padding, which is a command line rather than semantics", () => {
    const seed = compileKnowledge(structural, scan, { stampPaths: [] }, { files: new Map() });
    const padded = (seed.artifacts.get(promptPathFor(source)) ?? "").replace(
      "<!-- SEMANTIC:BEGIN testing-notes -->",
      `<!-- SEMANTIC:BEGIN testing-notes -->\n${"npx vitest run src/example.test.ts ".repeat(20)}`,
    );
    const files = ratchetWith(0);
    files.set(promptPathFor(source), padded);
    expect(compileKnowledge(structural, scan, { stampPaths: [] }, { files }).outcome.thinCount).toBe(1);
  });
});
