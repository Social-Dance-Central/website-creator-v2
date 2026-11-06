// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { findAuditIds, scanAuditIds } from "../audit-ids.ts";
import {
  NOT_IN_TREE,
  expandBraces,
  findBrokenPathReferences,
  findWrongFileHeader,
  indexFiles,
  scanPathReferences,
} from "../path-references.ts";
import { ROOT } from "../structural.ts";
import { checkFails, wordingProblems } from "../wording-guards.ts";

const roots: string[] = [];
function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), "wording-guards-"));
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

const repo = indexFiles([
  "src/hooks/editor/use-editor-publish.ts",
  "src/hooks/editor/__tests__/use-editor-publish.test.ts",
  "src/lib/media-upload.ts",
  "server/tools/core.mjs",
  "supabase-app/migrations/0002_wristband_ids.sql",
]);

describe("path references", () => {
  it("flags a repo path or a test file name that no longer exists", () => {
    const text = [
      "Run: `npx vitest run src/hooks/editor/__tests__/use-editor-publish.test.ts src/hooks/editor/__tests__/use-editor-publish.collab.test.ts`",
      "- Run with EditorRecovery.test.tsx: these cover presentation.",
      "see core.mjs and src/hooks/editor/",
    ].join("\n");
    expect(findBrokenPathReferences("x.prompt.md", text, repo).map((h) => `${String(h.line)}:${h.reference}`)).toEqual([
      "1:src/hooks/editor/__tests__/use-editor-publish.collab.test.ts",
      "2:EditorRecovery.test.tsx",
    ]);
  });

  it("accepts module specifiers, numbered prefixes, braces and listed non-tree names; skips patterns and prose slashes", () => {
    const text = [
      "`src/lib/media-upload` and supabase-app/migrations/0002",
      "src/hooks/editor/{use-editor-publish.ts,__tests__/}",
      "src/hooks/*.ts, server/worker/templates/server/<name>.mjs, docs/history/…",
      "the exported src/data/pageData.ts and src/shared/image-variants.ts",
      "src/server and scripts/handlers in prose",
      "path/to/file.ts::Name",
    ].join("\n");
    expect(findBrokenPathReferences("x.md", text, repo)).toEqual([]);
    expect(findBrokenPathReferences("x.md", "src/hooks/editor/{use-editor-publish.ts,gone.ts}", repo).map((h) => h.reference)).toEqual([
      "src/hooks/editor/gone.ts",
    ]);
    expect(expandBraces("a/{b,c}/{d,e}.ts")).toEqual(["a/b/d.ts", "a/b/e.ts", "a/c/d.ts", "a/c/e.ts"]);
    for (const reason of Object.values(NOT_IN_TREE)) expect(reason.length).toBeGreaterThan(10);
  });

  it("flags a @file header that outlived a rename (and ignores prose after @file)", () => {
    expect(findWrongFileHeader("src/a/x.test.ts", "/**\n * @file y.collab.test.ts\n */")).toEqual([
      expect.objectContaining({ line: 2, reference: "y.collab.test.ts" }),
    ]);
    expect(findWrongFileHeader("src/a/x.test.ts", "/**\n * @file x.test.ts\n */")).toEqual([]);
    expect(findWrongFileHeader("src/a/x.test.ts", "/**\n * @file Regression coverage for ports.\n */")).toEqual([]);
  });

  it("scans the same current prose as removed-vocabulary, never the history logs", () => {
    const root = fixture({
      "AGENTS.md": "see src/gone.ts\n",
      "docs/guide.md": "see src/also-gone.ts\n",
      "docs/history/old.md": "see src/ancient.ts\n",
      "src/real.ts": "/** @file real.ts */\n",
    });
    expect(scanPathReferences(root, ["AGENTS.md", "docs/guide.md", "docs/history/old.md", "src/real.ts"]).map((h) => h.reference)).toEqual([
      "src/gone.ts",
      "src/also-gone.ts",
    ]);
  });
});

describe("audit IDs", () => {
  it("flags the reused finding-ID families, not PR numbers or other words", () => {
    const text = 'it("keys the limit per user (SEC-PUB-2)")\n// #691 keeps ROW_STAGGER\n// ARCH-SCHED-1/-3 and APP-CONSIST-12';
    expect(findAuditIds("x.test.ts", text).map((h) => `${String(h.line)}:${h.id}`)).toEqual([
      "1:SEC-PUB-2",
      "3:ARCH-SCHED-1",
      "3:APP-CONSIST-12",
    ]);
  });

  it("reads tests and source, not docs/history or archived scripts", () => {
    const root = fixture({
      "src/__tests__/a.test.ts": 'it("x (TEST-REGR-1)")\n',
      "server/b.ts": "// DEAD-HYG-6\n",
      "docs/history/report.md": "SEC-APP-1\n",
      "scripts/archive/2026-09-x/run.mjs": "// SEC-PUB-4\n",
    });
    expect(scanAuditIds(root).map((h) => h.file).sort()).toEqual(["server/b.ts", "src/__tests__/a.test.ts"]);
  });
});

describe("graph:check exit decision", () => {
  const clean = { check: true, errors: 0, ratchetViolations: 0, staleArtifacts: 0, wordingProblems: 0 };
  it("fails --check on any wording problem, ratchet violation or stale artifact", () => {
    expect(checkFails(clean)).toBe(false);
    expect(checkFails({ ...clean, wordingProblems: 1 })).toBe(true);
    expect(checkFails({ ...clean, ratchetViolations: 1 })).toBe(true);
    expect(checkFails({ ...clean, staleArtifacts: 1 })).toBe(true);
    expect(checkFails({ ...clean, errors: 1 })).toBe(true);
  });
  it("a plain build only warns about wording", () => {
    expect(checkFails({ ...clean, check: false, wordingProblems: 3, staleArtifacts: 2 })).toBe(false);
    expect(checkFails({ ...clean, check: false, errors: 1 })).toBe(true);
  });
  it("graphify.ts takes its exit code from checkFails and the wording guards", async () => {
    const { readFileSync } = await import("node:fs");
    const cli = readFileSync(path.join(ROOT, "scripts", "graphify.ts"), "utf8");
    expect(cli).toMatch(/checkFails\(\{[\s\S]*wordingProblems: wording\.length/);
    expect(cli).toContain("process.exitCode = 1");
  });
});

describe("the repository today", () => {
  it("has no removed vocabulary, missing path or audit ID outside history (graph:check enforces this on every PR)", () => {
    expect(wordingProblems(ROOT).map((p) => `${p.kind}: ${p.message}`)).toEqual([]);
  });
});
