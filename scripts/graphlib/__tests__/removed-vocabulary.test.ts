// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  REMOVED_VOCABULARY,
  findRemovedVocabulary,
  formatRemovedVocabularyHit,
  scanRemovedVocabulary,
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

  it("allows history: a line that says `removed in #NNN`", () => {
    expect(findRemovedVocabulary("x.md", "The explicit-save `savePage` was removed in #673.")).toEqual([]);
    // "removed" alone is not enough: the PR number is what makes it history.
    expect(findRemovedVocabulary("x.md", "`savePage` was removed")).toHaveLength(1);
  });

  it("matches whole names only", () => {
    expect(findRemovedVocabulary("x.md", "savePages / mySaveStatus / zundoish")).toEqual([]);
    expect(findRemovedVocabulary("x.md", "the flag-off bundle")).toHaveLength(1);
  });

  it("flags groupRows' removed options bag (#691, ARCH-SCHED-8)", () => {
    const hits = findRemovedVocabulary(
      "x.prompt.md",
      "groups with `groupRows(…, { staggerMinutes: ROW_STAGGER_MAX_MINUTES })`\nGroupRowsOptions\nROW_STAGGER_MAX_MINUTES",
    );
    expect(hits.map((hit) => [hit.line, hit.term, hit.removedIn])).toEqual([
      [1, "staggerMinutes", "#691"],
      [2, "GroupRowsOptions", "#691"],
    ]);
  });

  it("scans prompts, README and AGENTS fully, and non-test source only for inSource names", () => {
    const root = fixture({
      "README.md": "- Zustand + zundo\n",
      "AGENTS.md": "fine\n",
      "docs/codebase-graph/knowledge/file-prompts/src/a.ts.prompt.md": "reproduces Immer's sharing\n",
      "docs/history/old.md": "savePage everywhere\n",
      "src/a.ts": "// the Immer store\nconst k = \"posterTitle\";\n",
      "src/__tests__/a.test.ts": "savePage();\n",
      "src/b.test.ts": "saveStatus;\n",
      "server/shared/x.ts": "// team_glow stays in the schema\n",
    });
    const hits = scanRemovedVocabulary(root).map((h) => `${h.file}:${String(h.line)}:${h.term}`);
    expect(hits).toEqual([
      "docs/codebase-graph/knowledge/file-prompts/src/a.ts.prompt.md:1:Immer",
      "README.md:1:zundo",
      "src/a.ts:2:posterTitle",
    ]);
  });

  it("every entry names the removing PR", () => {
    for (const t of REMOVED_VOCABULARY) expect(t.removedIn).toMatch(/^#\d+$/);
  });

  it("the repository no longer describes removed features (graph:check enforces this on every PR)", () => {
    expect(scanRemovedVocabulary(ROOT).map(formatRemovedVocabularyHit)).toEqual([]);
  });
});
