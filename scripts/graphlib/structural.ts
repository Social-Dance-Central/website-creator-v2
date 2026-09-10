/**
 * structural — the original graphify pipeline (file nodes, imports/exports,
 * routes, CODEMAP) moved verbatim out of scripts/graphify.ts so the knowledge
 * phase can reuse its collection/resolution helpers.
 *
 * IMPORTANT: the bytes of docs/codebase-graph/graph.json and CODEMAP.md are a
 * committed, CI-diffed contract — do not change emission logic here without
 * regenerating and reviewing the diff.
 */
import ts from "typescript";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncArtifacts } from "./artifact-io.ts";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const OUT_DIR = path.join(ROOT, "docs", "codebase-graph");

const INCLUDE_DIRS = ["src", "server", "scripts"];
const EXCLUDES = [
  "**/node_modules/**",
  "dist/**",
  "server-dist/**",
  "**/*.d.ts",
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
  loc: number;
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
// Derived inventories for CODEMAP.md
// ---------------------------------------------------------------------------

export interface RouteEntry {
  file: string;
  method: string;
  routePath: string;
  middleware: string[];
  line: number;
}

/** AST-based extraction of `router.<method>("/path", mw1, mw2, handler)` calls. */
export function extractRoutes(sf: ts.SourceFile, filePath: string): RouteEntry[] {
  const routes: RouteEntry[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      /^(router|app)$/.test(node.expression.expression.text) &&
      /^(get|post|put|patch|delete|use|all)$/.test(node.expression.name.text)
    ) {
      const arg0 = node.arguments[0];
      if (arg0 !== undefined && ts.isStringLiteral(arg0)) {
        const middleware: string[] = [];
        for (const arg of node.arguments.slice(1)) {
          if (ts.isIdentifier(arg)) middleware.push(arg.text);
          else if (ts.isCallExpression(arg) && ts.isIdentifier(arg.expression))
            middleware.push(`${arg.expression.text}(…)`);
          else middleware.push("handler");
        }
        routes.push({
          file: filePath,
          method: node.expression.name.text.toUpperCase(),
          routePath: arg0.text,
          middleware,
          line: lineOf(sf, node),
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return routes;
}

function buildCodemap(nodes: FileNode[], routes: RouteEntry[]): string {
  const lines: string[] = [];
  lines.push("# CODEMAP — codebase index (auto-generated by `npm run graph:build`)");
  lines.push("");
  lines.push("> **Agents: query this file and `graph.json` before opening source files.**");
  lines.push("> `graph.json` has one JSON object per line per file — `grep '\"path\": \"src/lib/colors.ts\"' graph.json`");
  lines.push("> returns that file's exports (with line numbers), imports, and `importedBy` (reverse deps).");
  lines.push("> Do NOT edit by hand; regenerate with `npm run graph:build`.");
  lines.push("");

  // --- Server route inventory ---
  lines.push("## Server routes");
  lines.push("");
  lines.push("| Method | Path | Middleware | File |");
  lines.push("|---|---|---|---|");
  const sortedRoutes = [...routes].sort(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line,
  );
  for (const r of sortedRoutes) {
    const mw = r.middleware.slice(0, -1); // last arg is the handler
    lines.push(
      `| ${r.method} | \`${r.routePath}\` | ${mw.length ? mw.join(", ") : "—"} | ${r.file}:${String(r.line)} |`,
    );
  }
  lines.push("");

  // --- Section renderer <-> editor matrix ---
  lines.push("## Section renderer ↔ editor matrix");
  lines.push("");
  const renderers = new Map<string, string>();
  const editors = new Map<string, string>();
  for (const n of nodes) {
    const base = path.basename(n.path);
    if (n.path.startsWith("src/components/public/sections/") && base.endsWith("Section.tsx"))
      renderers.set(base.replace(/Section\.tsx$/, ""), n.path);
    if (n.path.startsWith("src/components/editor/section-editors/") && base.endsWith("Editor.tsx")) {
      // Normalize "BlogSectionEditor" -> "Blog" so it pairs with "BlogSection.tsx";
      // the hero editor pairs with the HeroBlock renderer (see hero section type).
      let key = base.replace(/Editor\.tsx$/, "").replace(/Section$/, "");
      if (key === "Hero") key = "HeroBlock";
      editors.set(key, n.path);
    }
  }
  const keys = [...new Set([...renderers.keys(), ...editors.keys()])].sort();
  lines.push("| Section | Public renderer | Editor |");
  lines.push("|---|---|---|");
  for (const k of keys) {
    lines.push(`| ${k} | ${renderers.get(k) ?? "—"} | ${editors.get(k) ?? "—"} |`);
  }
  lines.push("");

  // --- Stores / hooks / contexts ---
  for (const [title, prefix] of [
    ["Stores", "src/store/"],
    ["Hooks", "src/hooks/"],
    ["Contexts", "src/contexts/"],
  ] as const) {
    const group = nodes.filter((n) => n.path.startsWith(prefix) && !/\.test\.tsx?$/.test(n.path));
    if (!group.length) continue;
    lines.push(`## ${title}`);
    lines.push("");
    for (const n of group) {
      lines.push(`- \`${n.path}\` — ${n.exports.map((e) => e.name).join(", ") || "(no exports)"}`);
    }
    lines.push("");
  }

  // --- Per-directory file index ---
  lines.push("## Files by directory");
  lines.push("");
  lines.push("Format: `file — LOC — exports`. Test files marked with 🧪.");
  lines.push("");
  const byDir = new Map<string, FileNode[]>();
  for (const n of nodes) {
    getOrCreate(byDir, path.dirname(n.path), () => []).push(n);
  }
  for (const [dir, group] of [...byDir.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    lines.push(`### ${dir}/`);
    lines.push("");
    for (const n of group) {
      const test = /\.test\.tsx?$/.test(n.path) ? " 🧪" : "";
      const names = n.exports.map((e) => e.name);
      const extra = names.length > 10 ? `, +${String(names.length - 10)} more` : "";
      const shown = names.slice(0, 10).join(", ") + extra;
      lines.push(`- ${path.basename(n.path)}${test} — ${String(n.loc)} LOC — ${shown || "(no exports)"}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Pipeline entry points (called from scripts/graphify.ts)
// ---------------------------------------------------------------------------

export interface StructuralResult {
  nodes: FileNode[];
  routes: RouteEntry[];
  absFiles: string[];
  fileSet: Set<string>;
}

/**
 * Test-ish paths: specs plus the shared harness/fixture directories they import.
 *
 * These files are still scanned — they keep file nodes and `imports` edges, so every
 * subject file's `<testing>` covered-by list and the CODEMAP stay complete — but they
 * carry no `.prompt.md` and no review/staleness bookkeeping (see knowledge-compile).
 */
export function isTestPath(relPath: string): boolean {
  return (
    /\.(test|spec)\.tsx?$/.test(relPath) ||
    relPath.includes("__tests__") ||
    relPath.startsWith("src/test/") ||
    relPath.startsWith("server/test/")
  );
}

export function runStructural(): StructuralResult {
  const absFiles = collectFiles();
  const fileSet = new Set(absFiles);

  const nodes: FileNode[] = [];
  const allRoutes: RouteEntry[] = [];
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
      loc: text.split("\n").length,
      exports: extractExports(sf),
      imports,
      importedBy: [], // filled below
    });
    if (relPath.startsWith("server/") && relPath.includes("/routes/") && !isTestPath(relPath)) {
      allRoutes.push(...extractRoutes(sf, relPath));
    }
  }

  for (const n of nodes) {
    n.importedBy = [...(importEdges.get(n.path) ?? [])].sort();
  }

  return { nodes, routes: allRoutes, absFiles, fileSet };
}

export function renderStructural(result: StructuralResult): Map<string, string> {
  const { nodes, routes } = result;
  const artifacts = new Map<string, string>();

  // graph.json: one node per line for grep-ability.
  const jsonLines = nodes.map((n) => "  " + JSON.stringify(n).replace('{"path":', '{"path": '));
  artifacts.set(
    "docs/codebase-graph/graph.json",
    `{\n"$schema-note": "generated by scripts/graphify.ts — one file-node per line; grep the repo-relative path",\n"fileCount": ${String(nodes.length)},\n"files": [\n${jsonLines.join(",\n")}\n]\n}\n`,
  );

  artifacts.set("docs/codebase-graph/CODEMAP.md", buildCodemap(nodes, routes) + "\n");
  return artifacts;
}

export function emitStructural(result: StructuralResult, check = false): string[] {
  return syncArtifacts(ROOT, renderStructural(result), [], check);
}
