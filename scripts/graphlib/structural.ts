/**
 * structural — deterministic file-level scan (file list, exports, imports, importedBy)
 * shared by the knowledge layer (scan.ts, knowledge-compile.ts, prompts.ts, validate.ts).
 * Emits nothing itself; scripts/graphlib/knowledge-emit.ts owns artifact writes.
 */
import ts from "typescript";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const INCLUDE_DIRS = ["src", "server", "scripts"];
const EXCLUDES = [
  "**/node_modules/**",
  "dist/**",
  "server-dist/**",
  "**/*.d.ts",
  // Archived one-off scripts are unmaintained reference material (scripts/archive/README.md).
  "scripts/archive/**",
];

export interface ExportEntry {
  name: string;
  kind: string;
  line: number;
}

export interface ImportEntry {
  from: string; // repo-relative path for internal, package name for external
  external: boolean;
  symbols: string[];
}

export interface FileNode {
  path: string;
  exports: ExportEntry[];
  imports: ImportEntry[];
  importedBy: string[];
}

export function rel(p: string): string {
  return path.relative(ROOT, p).split(path.sep).join("/");
}

export function getOrCreate<K, V>(map: Map<K, V>, key: K, make: () => V): V {
  let v = map.get(key);
  if (v === undefined) {
    v = make();
    map.set(key, v);
  }
  return v;
}

export function collectFiles(): string[] {
  const files = ts.sys.readDirectory(ROOT, [".ts", ".tsx"], EXCLUDES, INCLUDE_DIRS);
  return files.map((f) => path.resolve(f)).sort((a, b) => rel(a).localeCompare(rel(b)));
}

/** Resolve an import specifier to a repo-relative file path, or null if external/unresolvable. */
export function resolveSpecifier(spec: string, fromFile: string, fileSet: Set<string>): string | null {
  let base: string;
  if (spec.startsWith("@/")) {
    base = path.join(ROOT, "src", spec.slice(2));
  } else if (spec.startsWith("@shared/")) {
    // tsconfig.app.json: "@shared/*" -> "./server/shared/*"
    base = path.join(ROOT, "server", "shared", spec.slice("@shared/".length));
  } else if (spec.startsWith(".")) {
    base = path.resolve(path.dirname(fromFile), spec);
  } else {
    return null; // bare package import
  }
  const candidates = [base];
  // Server ESM imports use ".js" suffixes that map to ".ts" sources.
  if (base.endsWith(".js")) candidates.push(base.slice(0, -3) + ".ts", base.slice(0, -3) + ".tsx");
  if (base.endsWith(".jsx")) candidates.push(base.slice(0, -4) + ".tsx");
  candidates.push(base + ".ts", base + ".tsx", path.join(base, "index.ts"), path.join(base, "index.tsx"));
  for (const c of candidates) {
    if (fileSet.has(c)) return rel(c);
  }
  return null;
}

export function lineOf(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function hasExportModifier(node: ts.Node): boolean {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return !!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
}

function hasDefaultModifier(node: ts.Node): boolean {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return !!mods?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
}

export function extractExports(sf: ts.SourceFile): ExportEntry[] {
  const out: ExportEntry[] = [];
  for (const stmt of sf.statements) {
    const line = lineOf(sf, stmt);
    if (ts.isFunctionDeclaration(stmt) && hasExportModifier(stmt)) {
      out.push({
        name: hasDefaultModifier(stmt) ? (stmt.name?.text ?? "default") : (stmt.name?.text ?? "default"),
        kind: hasDefaultModifier(stmt) ? "default function" : "function",
        line,
      });
    } else if (ts.isClassDeclaration(stmt) && hasExportModifier(stmt)) {
      out.push({
        name: stmt.name?.text ?? "default",
        kind: hasDefaultModifier(stmt) ? "default class" : "class",
        line,
      });
    } else if (ts.isInterfaceDeclaration(stmt) && hasExportModifier(stmt)) {
      out.push({ name: stmt.name.text, kind: "interface", line });
    } else if (ts.isTypeAliasDeclaration(stmt) && hasExportModifier(stmt)) {
      out.push({ name: stmt.name.text, kind: "type", line });
    } else if (ts.isEnumDeclaration(stmt) && hasExportModifier(stmt)) {
      out.push({ name: stmt.name.text, kind: "enum", line });
    } else if (ts.isVariableStatement(stmt) && hasExportModifier(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) {
          const isFn =
            decl.initializer &&
            (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer));
          out.push({ name: decl.name.text, kind: isFn ? "function" : "const", line: lineOf(sf, decl) });
        }
      }
    } else if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) {
      const name = ts.isIdentifier(stmt.expression) ? stmt.expression.text : "default";
      out.push({ name, kind: "default", line });
    } else if (ts.isExportDeclaration(stmt)) {
      const fromSuffix = stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)
        ? ` from ${stmt.moduleSpecifier.text}`
        : "";
      if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
        for (const el of stmt.exportClause.elements) {
          out.push({ name: el.name.text, kind: `reexport${fromSuffix ? " (re-export)" : ""}`, line });
        }
      } else if (stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
        out.push({ name: `* from ${stmt.moduleSpecifier.text}`, kind: "reexport", line });
      }
    }
  }
  out.sort((a, b) => a.line - b.line || a.name.localeCompare(b.name));
  return out;
}

export function extractImports(sf: ts.SourceFile, absPath: string, fileSet: Set<string>): ImportEntry[] {
  const byTarget = new Map<string, { external: boolean; symbols: Set<string> }>();

  const add = (spec: string, symbols: string[]) => {
    const resolved = resolveSpecifier(spec, absPath, fileSet);
    const key = resolved ?? spec;
    const entry = byTarget.get(key) ?? { external: resolved === null, symbols: new Set<string>() };
    for (const s of symbols) entry.symbols.add(s);
    byTarget.set(key, entry);
  };

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
      const symbols: string[] = [];
      const clause = stmt.importClause;
      if (clause?.name) symbols.push(clause.name.text);
      if (clause?.namedBindings) {
        if (ts.isNamespaceImport(clause.namedBindings)) {
          symbols.push(`* as ${clause.namedBindings.name.text}`);
        } else {
          for (const el of clause.namedBindings.elements) symbols.push(el.propertyName?.text ?? el.name.text);
        }
      }
      add(stmt.moduleSpecifier.text, symbols);
    } else if (
      ts.isExportDeclaration(stmt) &&
      stmt.moduleSpecifier &&
      ts.isStringLiteral(stmt.moduleSpecifier)
    ) {
      add(stmt.moduleSpecifier.text, ["(re-export)"]);
    }
  }

  // Dynamic import("...") calls (e.g. React.lazy section renderers).
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const arg0 = node.arguments[0];
      if (arg0 !== undefined && ts.isStringLiteral(arg0)) add(arg0.text, ["(dynamic)"]);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  return [...byTarget.entries()]
    .map(([from, v]) => ({ from, external: v.external, symbols: [...v.symbols].sort() }))
    .sort((a, b) => a.from.localeCompare(b.from));
}

// ---------------------------------------------------------------------------
// Pipeline entry points (called from scripts/graphify.ts)
// ---------------------------------------------------------------------------

export interface StructuralResult {
  nodes: FileNode[];
  absFiles: string[];
  fileSet: Set<string>;
}

export function isTestPath(relPath: string): boolean {
  return /\.test\.tsx?$/.test(relPath) || relPath.includes("__tests__");
}

export function runStructural(): StructuralResult {
  const absFiles = collectFiles();
  const fileSet = new Set(absFiles);

  const nodes: FileNode[] = [];
  const importEdges = new Map<string, Set<string>>(); // target -> importers

  for (const abs of absFiles) {
    const text = readFileSync(abs, "utf8");
    const relPath = rel(abs);
    const sf = ts.createSourceFile(
      abs,
      text,
      ts.ScriptTarget.Latest,
      true,
      abs.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const imports = extractImports(sf, abs, fileSet);
    for (const imp of imports) {
      if (!imp.external) {
        getOrCreate(importEdges, imp.from, () => new Set<string>()).add(relPath);
      }
    }
    nodes.push({
      path: relPath,
      exports: extractExports(sf),
      imports,
      importedBy: [], // filled below
    });
  }

  for (const n of nodes) {
    n.importedBy = [...(importEdges.get(n.path) ?? [])].sort();
  }

  return { nodes, absFiles, fileSet };
}
