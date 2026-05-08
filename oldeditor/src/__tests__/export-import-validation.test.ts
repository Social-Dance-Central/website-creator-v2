/**
 * @file CI validation test for the export pipeline
 *
 * Verifies that every @/ import in files collected for export resolves to
 * another collected or scaffold-generated file. This prevents the class of
 * bug where a new file is added to src/hooks/public/ or src/lib/public/ but
 * imports something outside the export boundary.
 */

// @vitest-environment node

import { describe, it, expect } from "vitest";
import { readdirSync, statSync, readFileSync, existsSync } from "node:fs";
import { join, extname, relative } from "node:path";

// ── helpers ──────────────────────────────────────────────────────────

const PROJECT_ROOT = join(__dirname, "../..");

/** Recursively collect files from a directory (mirrors file-collector logic) */
function collectFiles(
  dir: string,
  extensions = [".ts", ".tsx"]
): string[] {
  const results: string[] = [];
  if (!existsSync(dir)) return results;

  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);

    if (stat.isDirectory()) {
      if (entry === "__tests__" || entry === "test" || entry === "node_modules") continue;
      results.push(...collectFiles(full, extensions));
    } else if (extensions.includes(extname(entry))) {
      results.push(full);
    }
  }
  return results;
}

/** Convert absolute path → @/ import specifier (without extension) */
function toImportSpecifier(absPath: string): string {
  const rel = relative(join(PROJECT_ROOT, "src"), absPath);
  // Remove extension
  const withoutExt = rel.replace(/\.(tsx?|jsx?)$/, "");
  return `@/${withoutExt}`;
}

/** Parse all `from "@/..."` imports from file content */
function parseImports(content: string): string[] {
  const imports: string[] = [];
  // Match: from "@/..." or from '@/...'
  const regex = /from\s+["'](@\/[^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    imports.push(match[1]);
  }
  return imports;
}

// ── build the set of all exported file specifiers ────────────────────

function buildExportedFileSet(): Set<string> {
  const specifiers = new Set<string>();

  // 1. Scanned directories (same as file-collector)
  const scannedDirs = [
    join(PROJECT_ROOT, "src/hooks/public"),
    join(PROJECT_ROOT, "src/lib/public"),
    join(PROJECT_ROOT, "src/components/public"),
    join(PROJECT_ROOT, "src/components/ui"),
  ];

  for (const dir of scannedDirs) {
    for (const file of collectFiles(dir)) {
      specifiers.add(toImportSpecifier(file));
    }
  }

  // 2. Root-level component files
  const rootComponents = [
    "src/components/PublicLanding.tsx",
    "src/components/SectionPageContent.tsx",
  ];
  for (const rel of rootComponents) {
    const abs = join(PROJECT_ROOT, rel);
    if (existsSync(abs)) {
      specifiers.add(toImportSpecifier(abs));
    }
  }

  // 3. Type files (@ alias maps to src/, so @/types/page → src/types/page.ts)
  const typeSpecifiers = [
    "@/types/page",
    "@/types/blog",
  ];
  for (const s of typeSpecifiers) {
    specifiers.add(s);
  }

  // 4. Scaffold-generated files (not on disk, created at export time)
  const generatedSpecifiers = [
    "@/data/pageData",
    "@/data/blogData",
    "@/lib/site-config",
  ];
  for (const s of generatedSpecifiers) {
    specifiers.add(s);
  }

  return specifiers;
}

/** Resolve an import specifier against the known set, handling index files */
function resolves(specifier: string, knownSet: Set<string>): boolean {
  if (knownSet.has(specifier)) return true;
  // Try /index (directory imports)
  if (knownSet.has(`${specifier}/index`)) return true;
  return false;
}

// ── the test ─────────────────────────────────────────────────────────

describe("Export pipeline import validation", () => {
  it("all @/ imports in exported files resolve to other exported or generated files", () => {
    const exportedSet = buildExportedFileSet();

    // Collect all files that are part of the export
    const scannedDirs = [
      join(PROJECT_ROOT, "src/hooks/public"),
      join(PROJECT_ROOT, "src/lib/public"),
      join(PROJECT_ROOT, "src/components/public"),
      join(PROJECT_ROOT, "src/components/ui"),
    ];

    const rootComponents = [
      join(PROJECT_ROOT, "src/components/PublicLanding.tsx"),
      join(PROJECT_ROOT, "src/components/SectionPageContent.tsx"),
    ];

    const allFiles: string[] = [];
    for (const dir of scannedDirs) {
      allFiles.push(...collectFiles(dir));
    }
    for (const f of rootComponents) {
      if (existsSync(f)) allFiles.push(f);
    }

    // Also check the export-swap files (they replace public files at export time)
    const swapDir = join(PROJECT_ROOT, "src/hooks/export-swaps");
    allFiles.push(...collectFiles(swapDir));

    const unresolved: { file: string; importPath: string }[] = [];

    for (const filePath of allFiles) {
      const content = readFileSync(filePath, "utf8");
      const imports = parseImports(content);
      const relFile = relative(PROJECT_ROOT, filePath);

      for (const imp of imports) {
        // Skip imports stripped by import transforms at export time
        if (imp.startsWith("@/integrations/")) continue;
        if (imp.startsWith("@/lib/supabase/")) continue;

        if (!resolves(imp, exportedSet)) {
          unresolved.push({ file: relFile, importPath: imp });
        }
      }
    }

    if (unresolved.length > 0) {
      const details = unresolved
        .map((u) => `  ${u.file}  →  ${u.importPath}`)
        .join("\n");
      expect.fail(
        `Found ${unresolved.length} unresolved @/ import(s) in exported files:\n${details}\n\n` +
          "If a file was added to src/hooks/public/ or src/lib/public/, make sure " +
          "everything it imports is also inside those directories (or is a scaffold-generated file)."
      );
    }
  });

  it("src/hooks/public/ directory exists and contains hook files", () => {
    const dir = join(PROJECT_ROOT, "src/hooks/public");
    expect(existsSync(dir)).toBe(true);
    const files = collectFiles(dir);
    expect(files.length).toBeGreaterThan(0);
  });

  it("src/lib/public/ directory exists and contains lib files", () => {
    const dir = join(PROJECT_ROOT, "src/lib/public");
    expect(existsSync(dir)).toBe(true);
    const files = collectFiles(dir);
    expect(files.length).toBeGreaterThan(0);
  });
});
