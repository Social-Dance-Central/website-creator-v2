// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { KGEdge, KGNode } from "../types.ts";
import { findCycles, validateKnowledge } from "../validate.ts";

const fileNode = (id: string, purpose = "purpose"): KGNode => ({
  id,
  type: "file",
  purpose,
  shared_globals: [],
  language: "ts",
});

const importEdge = (source: string, target: string): KGEdge => ({
  source,
  target,
  relationship: "imports",
  criticality: "medium",
});

describe("knowledge validation semantic debt", () => {
  it("returns deterministic empty-purpose and import-cycle counts", () => {
    const nodes = [fileNode("a.ts", ""), fileNode("b.ts")];
    const result = validateKnowledge(nodes, [importEdge("a.ts", "b.ts"), importEdge("b.ts", "a.ts")]);
    expect(result.emptyPurposeCount).toBe(1);
    expect(result.importCycles).toEqual([["a.ts", "b.ts", "a.ts"]]);
  });

  it("findCycles ignores acyclic imports", () => {
    expect(findCycles(new Map([["a.ts", ["b.ts"]]]))).toEqual([]);
  });
});
