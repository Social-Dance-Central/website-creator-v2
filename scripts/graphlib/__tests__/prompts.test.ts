/**
 * Grammar tests for .prompt.md parse/render: roundtrip preservation of META +
 * SEMANTIC spans, marker-abuse rejection, stray-content protection, and the
 * light test-file template.
 */
import { describe, it, expect } from "vitest";
import {
  computeBlastRadius,
  normalizeMeta,
  parsePromptFile,
  renderPromptFile,
  scaffoldMeta,
  strayContentErrors,
} from "../prompts.ts";
import type { AutoSections } from "../prompts.ts";
import type { PromptMeta, SemanticSpanId } from "../types.ts";

const AUTO: AutoSections = {
  language: "ts",
  loc: 42,
  blastRadius: "medium",
  currentHash: "abcdef123456",
  reviewStatus: "verified",
  owns: ["- [fn] doThing (line 3, exported) — Does the thing. [verified]"],
  dependsOn: ["- -> src/lib/utils.ts::cn (calls, medium)"],
  dependedOnBy: ["- <- src/pages/Home.tsx::Home (calls, high)"],
  sharedState: ["- global: zustand:useThing"],
  endpoints: [],
  testFiles: ["- src/lib/__tests__/thing.test.ts"],
  covers: [],
};

function sampleMeta(): PromptMeta {
  return {
    path: "src/lib/thing.ts",
    purpose: "Compute things for the editor.",
    confidence: "verified",
    reviewed_hash: "abcdef123456",
    symbols: { doThing: { purpose: "Does the thing.", confidence: "verified" } },
    edges_extra: [
      { target: "src/store/ui-store.ts", relationship: "shares_data_with", criticality: "medium", note: "reads persisted palette" },
    ],
    edge_overrides: [{ target: "src/lib/utils.ts", relationship: "calls", criticality: "high" }],
  };
}

const SPANS: Partial<Record<SemanticSpanId, string>> = {
  invariants: "- All exported functions are pure.\n- Never throw across this module boundary; return `null` instead.",
  "danger-zones": "Lines 20–30 depend on <input> ordering and `key` stability.",
  "testing-notes": "Run `npx vitest run src/lib/__tests__/thing.test.ts`.",
};

describe("prompt render/parse roundtrip", () => {
  it("preserves META (normalized) and SEMANTIC spans verbatim, including tricky bodies", () => {
    const rendered = renderPromptFile(sampleMeta(), SPANS, AUTO);
    const parsed = parsePromptFile(rendered, "src/lib/thing.ts");
    expect(parsed.errors).toEqual([]);
    const normalized = normalizeMeta(parsed.metaRaw, "src/lib/thing.ts");
    expect(normalized.errors).toEqual([]);
    expect(normalized.meta).toEqual(sampleMeta());
    expect(parsed.spans["invariants"]).toBe(SPANS["invariants"]);
    expect(parsed.spans["danger-zones"]).toBe(SPANS["danger-zones"]);
    expect(parsed.spans["testing-notes"]).toBe(SPANS["testing-notes"]);
    // Fixpoint: re-render from the parsed data → identical bytes.
    const again = renderPromptFile(normalized.meta, parsed.spans, AUTO);
    expect(again).toBe(rendered);
  });

  it("re-render with fresh AUTO drops no agent content (stray guard passes)", () => {
    const rendered = renderPromptFile(sampleMeta(), SPANS, AUTO);
    const parsed = parsePromptFile(rendered, "src/lib/thing.ts");
    const fresherAuto: AutoSections = { ...AUTO, currentHash: "fedcba654321", reviewStatus: "stale", dependsOn: [] };
    const rerendered = renderPromptFile(sampleMeta(), parsed.spans, fresherAuto);
    expect(strayContentErrors(parsed.chrome, rerendered, "src/lib/thing.ts")).toEqual([]);
    expect(rerendered).toContain('review_status="stale"');
  });
});

describe("grammar protection", () => {
  it("rejects marker-like lines inside SEMANTIC spans", () => {
    const spans = { invariants: "legit line\n<!-- AUTO:BEGIN owns -->\nsmuggled" };
    const rendered = renderPromptFile(sampleMeta(), spans, AUTO);
    const parsed = parsePromptFile(rendered, "src/lib/thing.ts");
    expect(parsed.errors.some((e) => e.includes("marker-like line inside SEMANTIC span"))).toBe(true);
  });

  it("flags content typed outside spans as stray (would be dropped)", () => {
    const rendered = renderPromptFile(sampleMeta(), SPANS, AUTO);
    const withStray = rendered.replace("<owns>", "This important note is in the wrong place.\n<owns>");
    const parsed = parsePromptFile(withStray, "src/lib/thing.ts");
    const errors = strayContentErrors(parsed.chrome, rendered, "src/lib/thing.ts");
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain("This important note is in the wrong place.");
  });

  it("reports unknown span ids, duplicates, and unterminated blocks", () => {
    const bad = [
      "<!-- SEMANTIC:BEGIN not-a-real-id -->",
      "<!-- SEMANTIC:END not-a-real-id -->",
      "<!-- SEMANTIC:BEGIN invariants -->",
      "<!-- SEMANTIC:END invariants -->",
      "<!-- SEMANTIC:BEGIN invariants -->",
      "<!-- SEMANTIC:END invariants -->",
      "<!-- SEMANTIC:BEGIN danger-zones -->",
    ].join("\n");
    const parsed = parsePromptFile(bad, "src/lib/thing.ts");
    expect(parsed.errors.some((e) => e.includes('unknown SEMANTIC span id "not-a-real-id"'))).toBe(true);
    expect(parsed.errors.some((e) => e.includes('duplicate SEMANTIC span "invariants"'))).toBe(true);
    expect(parsed.errors.some((e) => e.includes("unterminated"))).toBe(true);
  });

  it("normalizeMeta rejects unknown keys, bad enums, and path mismatches", () => {
    const { errors } = normalizeMeta(
      {
        path: "src/other.ts",
        purpose: "x",
        confidence: "certain",
        typo_key: 1,
        edges_extra: [{ target: "a", relationship: "renders", criticality: "high" }],
      },
      "src/lib/thing.ts",
    );
    expect(errors.some((e) => e.includes('unknown META key "typo_key"'))).toBe(true);
    expect(errors.some((e) => e.includes("META.confidence"))).toBe(true);
    expect(errors.some((e) => e.includes('"src/other.ts" does not match'))).toBe(true);
    expect(errors.some((e) => e.includes('relationship "renders" invalid'))).toBe(true);
  });

  it("accepts symbol shorthand strings as verified purposes", () => {
    const { meta, errors } = normalizeMeta(
      { path: "src/lib/thing.ts", symbols: { doThing: "Does the thing." } },
      "src/lib/thing.ts",
    );
    expect(errors).toEqual([]);
    expect(meta.symbols["doThing"]).toEqual({ purpose: "Does the thing.", confidence: "verified" });
  });
});

describe("light template for test files", () => {
  it("renders only purpose/covers/testing and roundtrips testing-notes", () => {
    const meta = scaffoldMeta("src/lib/__tests__/thing.test.ts");
    meta.purpose = "Exercise thing.ts edge cases.";
    const auto: AutoSections = { ...AUTO, covers: ["- src/lib/thing.ts"], endpoints: [] };
    const rendered = renderPromptFile(meta, { "testing-notes": "Slow: builds a fixture program." }, auto);
    expect(rendered).toContain('template="light"');
    expect(rendered).toContain("<covers>");
    expect(rendered).not.toContain("<invariants_and_conventions>");
    expect(rendered).not.toContain("<owns>");
    const parsed = parsePromptFile(rendered, "src/lib/__tests__/thing.test.ts");
    expect(parsed.errors).toEqual([]);
    expect(parsed.spans["testing-notes"]).toBe("Slow: builds a fixture program.");
  });
});

describe("computeBlastRadius", () => {
  it("classifies high on high-criticality or fan-in ≥5, medium on any inbound, low on leaf", () => {
    expect(computeBlastRadius([])).toBe("low");
    expect(computeBlastRadius([{ criticality: "medium", source: "a.ts" }])).toBe("medium");
    expect(computeBlastRadius([{ criticality: "high", source: "a.ts" }])).toBe("high");
    expect(
      computeBlastRadius(["a", "b", "c", "d", "e"].map((s) => ({ criticality: "low" as const, source: `${s}.ts` }))),
    ).toBe("high");
  });
});
