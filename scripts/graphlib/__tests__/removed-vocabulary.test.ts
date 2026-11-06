// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  REMOVED_VOCABULARY,
  findRemovedVocabulary,
  formatRemovedVocabularyHit,
  isAllowed,
  isHistoryOf,
  scanRemovedVocabulary,
  sentenceAt,
  type RemovedTerm,
} from "../removed-vocabulary.ts";
import { ROOT } from "../structural.ts";

const roots: string[] = [];
function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), "removed-vocab-"));
  roots.push(root);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), text);
  }
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("removed-vocabulary denylist", () => {
  it("flags a removed name, with the PR that removed it", () => {
    const hits = findRemovedVocabulary("x.prompt.md", "ok line\n- `savePage` throws on failure");
    expect(hits).toEqual([
      expect.objectContaining({ file: "x.prompt.md", line: 2, term: "savePage", removedIn: "#673" }),
    ]);
    const [hit] = hits;
    if (!hit) throw new Error("expected one hit");
    expect(formatRemovedVocabularyHit(hit)).toContain('say "removed in #673"');
  });

  it("allows history: a sentence that says `removed in #NNN`", () => {
    expect(findRemovedVocabulary("x.md", "The explicit-save `savePage` was removed in #673.")).toEqual([]);
    // "removed" alone is not enough: the PR number is what makes it history.
    expect(findRemovedVocabulary("x.md", "`savePage` was removed")).toHaveLength(1);
  });

  it("the marker exempts only its own sentence, and only with the term's own PR", () => {
    // Same line, next sentence: still a claim about today.
    const twoSentences = findRemovedVocabulary("x.md", "`savePage` was removed in #673. Publish calls `saveStatus` first.");
    expect(twoSentences.map((h) => h.term)).toEqual(["saveStatus"]);
    // Another PR's number does not make it history.
    expect(findRemovedVocabulary("x.md", "`savePage` was removed in #668.").map((h) => h.term)).toEqual(["savePage"]);
    // A list of PRs works when it includes the term's own.
    expect(findRemovedVocabulary("x.md", "zundo and `savePage` were removed in #668 and #673.")).toEqual([]);
    expect(isHistoryOf("removed in #673/#674", "#674")).toBe(true);
    expect(sentenceAt("One. Two `x` here. Three.", 9, 12)).toBe("Two `x` here.");
  });

  it("flags the prose people used for removed features, not only identifiers", () => {
    const text = [
      "Publish runs an explicit save first.",
      "the save-status strip shows Saved",
      "see EditorRecovery",
      "the recovery dialog offers the local backup",
      "before enabling the editor flag",
    ].join("\n");
    expect(findRemovedVocabulary("x.md", text).map((h) => `${String(h.line)}:${h.term}`)).toEqual([
      "1:explicit save",
      "2:save-status strip",
      "3:EditorRecovery",
      "4:recovery dialog",
      "4:local draft backup",
      "5:editor flag",
    ]);
  });

  it("allows a legitimate reuse per file, never globally", () => {
    const term: RemovedTerm = {
      term: "markSaved",
      pattern: /\bmarkSaved\b/,
      removedIn: "#673",
      inSource: true,
      allow: { "src/forms/use-form.ts": "an unrelated form hook", "src/legacy/": "a whole folder" },
    };
    expect(isAllowed(term, "src/forms/use-form.ts")).toBe(true);
    expect(isAllowed(term, "src/legacy/a.ts")).toBe(true);
    expect(isAllowed(term, "src/forms/other.ts")).toBe(false);
    expect(findRemovedVocabulary("src/forms/use-form.ts", "markSaved()", [term])).toEqual([]);
    expect(findRemovedVocabulary("src/forms/other.ts", "markSaved()", [term])).toHaveLength(1);
    // Every real allowance says why.
    for (const t of REMOVED_VOCABULARY) for (const reason of Object.values(t.allow ?? {})) expect(reason.length).toBeGreaterThan(10);
  });

  it("matches whole names only", () => {
    expect(findRemovedVocabulary("x.md", "savePages / mySaveStatus / zundoish")).toEqual([]);
    expect(findRemovedVocabulary("x.md", "the flag-off bundle")).toHaveLength(1);
  });

  it("flags groupRows' removed options bag (#691)", () => {
    const hits = findRemovedVocabulary(
      "x.prompt.md",
      "groups with `groupRows(…, { staggerMinutes: ROW_STAGGER_MAX_MINUTES })`\nGroupRowsOptions\nROW_STAGGER_MAX_MINUTES",
    );
    expect(hits.map((hit) => [hit.line, hit.term, hit.removedIn])).toEqual([
      [1, "staggerMinutes", "#691"],
      [2, "GroupRowsOptions", "#691"],
    ]);
  });

  it("scans current prose (docs/**, guides, backend READMEs, skills) fully and non-test source for inSource names", () => {
    const root = fixture({
      "README.md": "- Zustand + zundo\n",
      "AGENTS.md": "fine\n",
      "supabase-app/README.md": "the editor flag\n",
      ".claude/skills/x/SKILL.md": "call savePage\n",
      "docs/codebase-graph/knowledge/file-prompts/src/a.ts.prompt.md": "reproduces Immer's sharing\n",
      "docs/publish-export-pipeline.md": "Publish does an explicit save.\n",
      "docs/history/old.md": "savePage everywhere\n",
      "docs/size-budget-history.md": "the flag-on bundle\n",
      "src/a.ts": "// the Immer store\nconst k = \"posterTitle\";\n",
      "src/__tests__/a.test.ts": "savePage();\n",
      "src/b.test.ts": "saveStatus;\n",
      "server/shared/x.ts": "// teamGlow stays\n",
      "scripts/tool.mjs": "// reads saveStatus\n",
      "scripts/archive/2026-09-x/run.mjs": "savePage();\n",
    });
    const terms = REMOVED_VOCABULARY.map((t) => ({ ...t, allow: undefined }));
    const hits = scanRemovedVocabulary(root, terms).map((h) => `${h.file}:${String(h.line)}:${h.term}`);
    expect(hits).toEqual([
      "README.md:1:zundo",
      "supabase-app/README.md:1:editor flag",
      "docs/codebase-graph/knowledge/file-prompts/src/a.ts.prompt.md:1:Immer",
      "docs/publish-export-pipeline.md:1:explicit save",
      ".claude/skills/x/SKILL.md:1:savePage",
      "src/a.ts:1:Immer",
      "src/a.ts:2:posterTitle",
      "server/shared/x.ts:1:teamGlow",
      "scripts/tool.mjs:1:saveStatus",
    ]);
  });

  it("every entry names the removing PR", () => {
    for (const t of REMOVED_VOCABULARY) expect(t.removedIn).toMatch(/^#\d+$/);
  });

  it("the repository no longer describes removed features (graph:check enforces this on every PR)", () => {
    expect(scanRemovedVocabulary(ROOT).map(formatRemovedVocabularyHit)).toEqual([]);
  });
});
