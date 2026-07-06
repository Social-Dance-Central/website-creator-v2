import { describe, it, expect } from "vitest";
import { deriveSharedState } from "../shared-state.ts";
import type { KGEdge } from "../types.ts";

const edge = (source: string, target: string, relationship: KGEdge["relationship"]): KGEdge => ({
  source,
  target,
  relationship,
  criticality: "medium",
});

describe("deriveSharedState", () => {
  it("derives calls-based coupling with registry criticality and dedupes per file pair", () => {
    const { edges } = deriveSharedState(
      [],
      [
        edge("src/a.tsx::A", "src/store/editor-store.ts", "calls"),
        edge("src/a.tsx::B", "src/store/editor-store.ts::createEditorStore", "calls"),
        edge("src/b.tsx", "src/store/ui-store.ts", "calls"),
      ],
    );
    expect(edges).toContainEqual({
      source: "src/a.tsx",
      target: "src/store/editor-store.ts",
      relationship: "shares_data_with",
      criticality: "high",
    });
    expect(edges.filter((e) => e.source === "src/a.tsx").length).toBe(1);
    expect(edges).toContainEqual({
      source: "src/b.tsx",
      target: "src/store/ui-store.ts",
      relationship: "shares_data_with",
      criticality: "medium",
    });
  });

  it("uses imports as the coupling basis for env.ts but not for stores", () => {
    const { edges } = deriveSharedState(
      [],
      [
        edge("server/web/index.ts", "server/shared/env.ts", "imports"),
        edge("src/type-only.tsx", "src/store/editor-store.ts", "imports"),
      ],
    );
    expect(edges).toContainEqual({
      source: "server/web/index.ts",
      target: "server/shared/env.ts",
      relationship: "shares_data_with",
      criticality: "medium",
    });
    expect(edges.some((e) => e.source === "src/type-only.tsx")).toBe(false);
  });

  it("skips test-file sources and self-edges, and records detected globals", () => {
    const { edges, globalsByFile } = deriveSharedState(
      [{ path: "src/contexts/Foo.tsx", global: "context:FooContext" }],
      [
        edge("src/store/__tests__/ui-store.test.ts", "src/store/ui-store.ts", "calls"),
        edge("src/store/ui-store.ts::helper", "src/store/ui-store.ts", "calls"),
        edge("src/x.tsx", "src/contexts/Foo.tsx", "calls"),
      ],
    );
    expect(edges).toEqual([
      {
        source: "src/x.tsx",
        target: "src/contexts/Foo.tsx",
        relationship: "shares_data_with",
        criticality: "medium",
      },
    ]);
    expect(globalsByFile.get("src/contexts/Foo.tsx")).toEqual(["context:FooContext"]);
    expect(globalsByFile.get("src/store/editor-store.ts")).toEqual(["zustand:editorStore"]);
  });
});
