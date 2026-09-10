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
  serializeMeta,
  strayContentErrors,
  trackingFor,
} from "../prompts.ts";
import type { AutoSections } from "../prompts.ts";
import type { PromptMeta, SemanticSpanId } from "../types.ts";

const AUTO: AutoSections = {
  language: "ts",
  blastRadius: "medium",
  currentHash: "abcdef123456",
  reviewStatus: "verified",
  owns: ["- [fn] doThing (exported) — Does the thing. [verified]"],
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

  it("does not echo META.purpose into the body and points at HANDOFF.md instead of inlining the protocol", () => {
    const rendered = renderPromptFile(sampleMeta(), SPANS, AUTO);
    expect(rendered.split("Compute things for the editor.")).toHaveLength(2); // META only
    expect(rendered).not.toContain("<!-- AUTO:BEGIN purpose -->");
    expect(rendered).toContain("<!-- SEMANTIC:BEGIN purpose-notes -->");
    expect(rendered).toContain("HANDOFF.md` § Refactor protocol");
    expect(rendered).not.toContain("Before editing this file, read every high-criticality entry");
  });

  it("migrates a legacy full-template prompt (AUTO purpose echo + inlined protocol) without a stray error", () => {
    const rendered = renderPromptFile(sampleMeta(), SPANS, AUTO);
    const legacy = rendered
      .replace(
        "<purpose>\n<!-- SEMANTIC:BEGIN purpose-notes -->",
        "<purpose>\n<!-- AUTO:BEGIN purpose -->\nCompute things for the editor.\n<!-- AUTO:END purpose -->\n<!-- SEMANTIC:BEGIN purpose-notes -->",
      )
      .replace(
        "Follow `docs/codebase-graph/knowledge/HANDOFF.md` § Refactor protocol (applies to every file).",
        "Before editing this file, read every high-criticality entry in <depended_on_by>.\nIf a change would introduce an import cycle, stop and restructure instead.",
      );
    expect(legacy).not.toBe(rendered);
    const parsed = parsePromptFile(legacy, "src/lib/thing.ts");
    expect(parsed.errors).toEqual([]);
    expect(strayContentErrors(parsed.chrome, rendered, "src/lib/thing.ts")).toEqual([]);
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
  const TEST_PATH = "src/lib/__tests__/thing.test.ts";

  it("renders only covers/testing and roundtrips testing-notes", () => {
    const meta = scaffoldMeta(TEST_PATH);
    meta.purpose = "Exercise thing.ts edge cases.";
    const auto: AutoSections = { ...AUTO, covers: ["- src/lib/thing.ts"], endpoints: [] };
    const rendered = renderPromptFile(meta, { "testing-notes": "Slow: builds a fixture program." }, auto);
    expect(rendered).toContain('template="light"');
    expect(rendered).toContain("<covers>");
    expect(rendered).not.toContain("<invariants_and_conventions>");
    expect(rendered).not.toContain("<owns>");
    expect(rendered).not.toContain("<purpose>");
    const parsed = parsePromptFile(rendered, TEST_PATH);
    expect(parsed.errors).toEqual([]);
    expect(parsed.spans["testing-notes"]).toBe("Slow: builds a fixture program.");
  });

  it("is untracked: META has no reviewed_hash and file_context has no current_hash/review_status", () => {
    expect(trackingFor(TEST_PATH)).toBe("none");
    expect(trackingFor("src/lib/thing.ts")).toBe("hash");
    const meta = scaffoldMeta(TEST_PATH);
    meta.purpose = "Exercise thing.ts edge cases.";
    meta.reviewed_hash = "abcdef123456"; // legacy value from an older prompt — must not be re-emitted
    expect(serializeMeta(meta)).not.toContain("reviewed_hash");
    expect(serializeMeta(meta, "hash")).toContain('"reviewed_hash": "abcdef123456"');
    const rendered = renderPromptFile(meta, {}, { ...AUTO, covers: [], endpoints: [] });
    const contextLine = rendered.split("\n").find((l) => l.startsWith("<file_context ")) ?? "";
    expect(contextLine).toContain('template="light"');
    expect(contextLine).not.toContain("current_hash=");
    expect(contextLine).not.toContain("review_status=");
    expect(contextLine).not.toContain("loc=");
    expect(contextLine).not.toContain("blast_radius=");
    // Full template keeps the freshness attrs — but no template carries a line count.
    const full = renderPromptFile(sampleMeta(), SPANS, AUTO).split("\n").find((l) => l.startsWith("<file_context ")) ?? "";
    expect(full).not.toContain("loc=");
    expect(full).toContain('current_hash="abcdef123456"');
    expect(full).toContain('review_status="verified"');
  });

  /** A light-template prompt exactly as older builds rendered it (purpose chrome + AUTO echo). */
  const legacyLight = (extraLines: string[] = []): string =>
    [
      "<!-- prompt-doc v1 | generated by `npm run graph:build` (scripts/graphlib) | edit ONLY the META JSON block and SEMANTIC spans -->",
      "",
      "<!-- META:BEGIN -->",
      "```json",
      '{ "path": "src/lib/__tests__/thing.test.ts", "purpose": "Exercise thing.ts edge cases.", "confidence": "verified", "reviewed_hash": "abcdef123456", "symbols": {}, "edges_extra": [], "edge_overrides": [] }',
      "```",
      "<!-- META:END -->",
      "",
      '<file_context path="src/lib/__tests__/thing.test.ts" language="ts" loc="12" blast_radius="low" current_hash="abcdef123456" review_status="verified" template="light">',
      "",
      "<purpose>",
      "<!-- AUTO:BEGIN purpose -->",
      "Exercise thing.ts edge cases.",
      "<!-- AUTO:END purpose -->",
      "</purpose>",
      "",
      ...extraLines,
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

  it("silently drops the legacy <purpose> chrome and AUTO purpose echo (nothing agent-authored is lost)", () => {
    const parsed = parsePromptFile(legacyLight(), TEST_PATH);
    expect(parsed.errors).toEqual([]);
    // The parser already discards the AUTO echo; only the wrapper tags reach chrome.
    expect(parsed.chrome).toContain("<purpose>");
    expect(parsed.chrome).toContain("</purpose>");
    expect(parsed.chrome.some((l) => l === "Exercise thing.ts edge cases.")).toBe(false);
    const normalized = normalizeMeta(parsed.metaRaw, TEST_PATH);
    expect(normalized.errors).toEqual([]);
    const rerendered = renderPromptFile(normalized.meta, parsed.spans, { ...AUTO, covers: ["- src/lib/thing.ts"], endpoints: [] });
    expect(strayContentErrors(parsed.chrome, rerendered, TEST_PATH)).toEqual([]);
    expect(rerendered).not.toContain("<purpose>");
    expect(rerendered).not.toContain("reviewed_hash");
    expect(rerendered).toContain("Slow: builds a fixture program.");
  });

  it("still hard-errors on a real stray sentence in a legacy light prompt", () => {
    const parsed = parsePromptFile(legacyLight(["This note was typed outside every span.", ""]), TEST_PATH);
    expect(parsed.errors).toEqual([]);
    const normalized = normalizeMeta(parsed.metaRaw, TEST_PATH);
    const rerendered = renderPromptFile(normalized.meta, parsed.spans, { ...AUTO, covers: ["- src/lib/thing.ts"], endpoints: [] });
    const errors = strayContentErrors(parsed.chrome, rerendered, TEST_PATH);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("This note was typed outside every span.");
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
