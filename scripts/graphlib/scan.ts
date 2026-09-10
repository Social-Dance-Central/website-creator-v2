/**
 * scan — deterministic semantic scanner for the knowledge-graph layer.
 *
 * Builds real ts.Programs from the repo's own tsconfigs (identical module
 * resolution to `tsc -b`) and extracts, for substantive (non-test) files:
 *   - symbol nodes: top-level functions/classes, exported or not (JSDoc first
 *     sentence becomes a draft `purpose` with confidence "docstring")
 *   - edges: calls / instantiates / inherits — resolved through the TypeChecker
 *     with alias unwrapping, so calls through barrels (src/types, src/store)
 *     attribute to the declaring file; JSX <Foo/> counts as `calls`
 *   - api_endpoint nodes: Express routes (with their app.use mount prefix) and
 *     pg-boss job registrations (`file::job:<queue>`), plus middleware/handler
 *     and queue-send edges
 *   - shared-state globals (zustand stores, React contexts) fed to
 *     shared-state.ts for derived shares_data_with edges
 *
 * Checker discipline: only getSymbolAtLocation + getAliasedSymbol — never
 * getTypeAtLocation/getResolvedSignature — so no type inference is forced and
 * output stays fast and deterministic. Unresolvable callees simply emit no
 * edge (recall < 100% is deliberate and documented in HANDOFF.md).
 */
import ts from "typescript";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT, isTestPath, lineOf, rel, resolveSpecifier } from "./structural.ts";
import type { StructuralResult } from "./structural.ts";
import type { KGEdge, KGNode, ScanResult } from "./types.ts";
import { deriveSharedState } from "./shared-state.ts";
import type { DetectedGlobal } from "./shared-state.ts";

// ---------------------------------------------------------------------------
// Programs
// ---------------------------------------------------------------------------

interface ProgramBundle {
  program: ts.Program;
  checker: ts.TypeChecker;
}

function parseTsconfig(fileName: string): ts.ParsedCommandLine {
  const configPath = path.join(ROOT, fileName);
  const read = ts.readConfigFile(configPath, (p) => ts.sys.readFile(p));
  if (read.error) {
    throw new Error(`${fileName}: ${ts.flattenDiagnosticMessageText(read.error.messageText, "\n")}`);
  }
  const json = read.config as Record<string, unknown>;
  return ts.parseJsonConfigFileContent(json, ts.sys, ROOT);
}

export function createPrograms(scriptFiles: string[]): {
  app: ProgramBundle;
  server: ProgramBundle;
  scripts: ProgramBundle;
} {
  const app = parseTsconfig("tsconfig.app.json");
  // The check-only twin re-includes server tests, which the emitting config excludes.
  const server = parseTsconfig("tsconfig.server.check.json");
  const mk = (program: ts.Program): ProgramBundle => ({ program, checker: program.getTypeChecker() });
  return {
    app: mk(ts.createProgram({ rootNames: app.fileNames, options: app.options })),
    server: mk(ts.createProgram({ rootNames: server.fileNames, options: server.options })),
    scripts: mk(
      ts.createProgram({
        rootNames: scriptFiles,
        options: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          moduleResolution: ts.ModuleResolutionKind.Bundler,
          allowImportingTsExtensions: true,
          noEmit: true,
          skipLibCheck: true,
        },
      }),
    ),
  };
}

/** Ownership rule: the program whose tsconfig include owns the path extracts that file. */
function bundleFor(
  relPath: string,
  bundles: { app: ProgramBundle; server: ProgramBundle; scripts: ProgramBundle },
): ProgramBundle {
  if (relPath.startsWith("server/")) return bundles.server;
  if (relPath.startsWith("scripts/")) return bundles.scripts;
  return bundles.app;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return !!mods?.some((m) => m.kind === kind);
}

/** First sentence of the node's JSDoc, whitespace-collapsed, or undefined. */
function jsdocPurpose(node: ts.Node): string | undefined {
  const docs = ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc);
  const doc = docs[docs.length - 1];
  if (!doc) return undefined;
  const text = ts.getTextOfJSDocComment(doc.comment);
  if (!text) return undefined;
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (!collapsed) return undefined;
  const cut = collapsed.indexOf(". ");
  const sentence = cut === -1 ? collapsed : collapsed.slice(0, cut + 1);
  return sentence.length > 220 ? sentence.slice(0, 217) + "…" : sentence;
}

function languageOf(relPath: string): string {
  return relPath.endsWith(".tsx") ? "tsx" : "ts";
}

const sha12 = (bytes: Buffer | string): string => createHash("sha256").update(bytes).digest("hex").slice(0, 12);

// ---------------------------------------------------------------------------
// Normalised source hashing (freshness signal)
// ---------------------------------------------------------------------------

/**
 * Serialize AST structure and literal text without ordinary comments or formatting.
 * Node boundaries retain automatic-semicolon-insertion semantics (e.g. return followed
 * by a newline). JSX text uses its full source range: getText() strips meaningful
 * leading spaces. Quoted leaves keep token contents separate from structural markers.
 */
export function normalizedSourceText(sf: ts.SourceFile): string {
  const parts: string[] = ["ast-v1:"];
  const walk = (node: ts.Node): void => {
    if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode) return;
    parts.push(`${String(node.kind)}(`);
    const children = node.getChildren(sf);
    if (children.length === 0) {
      const text = ts.isJsxText(node) ? sf.text.slice(node.pos, node.end) : node.getText(sf);
      parts.push(JSON.stringify(text));
    } else {
      for (const child of children) walk(child);
    }
    parts.push(")");
  };
  walk(sf);
  return parts.join("");
}

/** Convenience wrapper for callers (and tests) that only have the file's text. */
export function normalizedSourceHash(text: string, fileName: string): string {
  const sf = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    false,
    fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  return sha12(normalizedSourceText(sf));
}

// ---------------------------------------------------------------------------
// Symbol nodes (top-level functions/classes) + shared-state globals detection
// ---------------------------------------------------------------------------

function isFunctionLike(init: ts.Expression | undefined): boolean {
  return !!init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init));
}

export function extractSymbolNodes(sf: ts.SourceFile, relPath: string): KGNode[] {
  const out: KGNode[] = [];
  const language = languageOf(relPath);
  const push = (name: string, type: "function" | "class", decl: ts.Node, docHost: ts.Node, exported: boolean) => {
    const doc = jsdocPurpose(docHost);
    out.push({
      id: `${relPath}::${name}`,
      type,
      purpose: doc ?? "",
      shared_globals: [],
      language,
      parent: relPath,
      line: lineOf(sf, decl),
      exported,
      confidence: doc !== undefined ? "docstring" : "heuristic",
    });
  };
  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      push(stmt.name.text, "function", stmt, stmt, hasModifier(stmt, ts.SyntaxKind.ExportKeyword));
    } else if (ts.isClassDeclaration(stmt) && stmt.name) {
      push(stmt.name.text, "class", stmt, stmt, hasModifier(stmt, ts.SyntaxKind.ExportKeyword));
    } else if (ts.isVariableStatement(stmt)) {
      const exported = hasModifier(stmt, ts.SyntaxKind.ExportKeyword);
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && isFunctionLike(decl.initializer)) {
          push(decl.name.text, "function", decl, stmt, exported);
        }
      }
    }
  }
  return out;
}

/** Top-level zustand stores and React contexts defined in this file. */
export function detectGlobals(sf: ts.SourceFile, relPath: string): DetectedGlobal[] {
  const zustandFns = new Set<string>();
  const contextFns = new Set<string>();
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
    const pkg = stmt.moduleSpecifier.text;
    const bindings = stmt.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    const isZustand = pkg === "zustand" || pkg.startsWith("zustand/") || pkg === "zundo";
    const isReact = pkg === "react";
    if (!isZustand && !isReact) continue;
    for (const el of bindings.elements) {
      const original = el.propertyName?.text ?? el.name.text;
      if (isZustand && (original === "create" || original === "createStore" || original === "createWithEqualityFn")) {
        zustandFns.add(el.name.text);
      }
      if (isReact && original === "createContext") contextFns.add(el.name.text);
    }
  }
  if (!zustandFns.size && !contextFns.size) return [];

  const out: DetectedGlobal[] = [];
  for (const stmt of sf.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || !decl.initializer || !ts.isCallExpression(decl.initializer)) continue;
      // Peel curried calls: create<T>()(...) → base callee identifier "create".
      let callee: ts.Expression = decl.initializer.expression;
      while (ts.isCallExpression(callee)) callee = callee.expression;
      if (!ts.isIdentifier(callee)) continue;
      if (zustandFns.has(callee.text)) out.push({ path: relPath, global: `zustand:${decl.name.text}` });
      else if (contextFns.has(callee.text)) out.push({ path: relPath, global: `context:${decl.name.text}` });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Edge extraction (calls / instantiates / inherits)
// ---------------------------------------------------------------------------

type NamesByFile = Map<string, Set<string>>;

/** Innermost enclosing top-level declaration that has a symbol node, else the file. */
function ownerIdOf(node: ts.Node, relPath: string, names: NamesByFile): string {
  let cur: ts.Node = node;
  while (!ts.isSourceFile(cur.parent)) cur = cur.parent;
  const fileNames = names.get(relPath);
  if (!fileNames) return relPath;
  if ((ts.isFunctionDeclaration(cur) || ts.isClassDeclaration(cur)) && cur.name && fileNames.has(cur.name.text)) {
    return `${relPath}::${cur.name.text}`;
  }
  if (ts.isVariableStatement(cur)) {
    for (const decl of cur.declarationList.declarations) {
      if (
        ts.isIdentifier(decl.name) &&
        fileNames.has(decl.name.text) &&
        decl.pos <= node.pos &&
        node.end <= decl.end
      ) {
        return `${relPath}::${decl.name.text}`;
      }
    }
  }
  return relPath;
}

/** Map a resolved declaration to an existing node id (symbol node, class, or file). */
function declToNodeId(decl: ts.Declaration, declRel: string, names: NamesByFile): string {
  const fileNames = names.get(declRel);
  if (fileNames) {
    if ((ts.isFunctionDeclaration(decl) || ts.isClassDeclaration(decl)) && decl.name && fileNames.has(decl.name.text)) {
      return `${declRel}::${decl.name.text}`;
    }
    if (ts.isVariableDeclaration(decl) && ts.isIdentifier(decl.name) && fileNames.has(decl.name.text)) {
      return `${declRel}::${decl.name.text}`;
    }
    if (
      ts.isMethodDeclaration(decl) ||
      ts.isPropertyDeclaration(decl) ||
      ts.isGetAccessorDeclaration(decl) ||
      ts.isSetAccessorDeclaration(decl) ||
      ts.isConstructorDeclaration(decl)
    ) {
      const cls = decl.parent;
      if (ts.isClassDeclaration(cls) && cls.name && fileNames.has(cls.name.text)) {
        return `${declRel}::${cls.name.text}`;
      }
    }
  }
  return declRel;
}

interface ResolveContext {
  checker: ts.TypeChecker;
  currentRel: string;
  fileSet: Set<string>;
  names: NamesByFile;
}

/**
 * Resolve an expression to a repo-internal node id, or null (external / test /
 * same-file). Endpoint-sourced edges (middleware, job handlers) pass
 * `allowSameFile` — their source is the endpoint node, so a target in the same
 * file is not a self-edge.
 */
function resolveTargetId(expr: ts.Node, ctx: ResolveContext, opts?: { allowSameFile?: boolean }): string | null {
  let sym = ctx.checker.getSymbolAtLocation(expr);
  if (!sym) return null;
  for (let i = 0; i < 10 && (sym.flags & ts.SymbolFlags.Alias) !== 0; i++) {
    const next = ctx.checker.getAliasedSymbol(sym);
    if (next === sym) break;
    sym = next;
  }
  const decl = sym.declarations?.[0];
  if (!decl) return null;
  const abs = path.resolve(decl.getSourceFile().fileName);
  if (!ctx.fileSet.has(abs)) return null; // external package / lib
  const declRel = rel(abs);
  // `const { fn } = await import("./mod")` binds a local BindingElement — chase
  // the dynamic-import specifier to the real declaring module (lazy worker
  // handlers, React on-demand imports).
  if (ts.isBindingElement(decl)) {
    const viaImport = resolveDynamicImportBinding(decl, abs, ctx);
    if (viaImport) return viaImport;
  }
  if ((declRel === ctx.currentRel && !opts?.allowSameFile) || isTestPath(declRel)) return null;
  return declToNodeId(decl, declRel, ctx.names);
}

/** Resolve `const { name } = await import("spec")` bindings to `spec::name`. */
function resolveDynamicImportBinding(decl: ts.BindingElement, declAbs: string, ctx: ResolveContext): string | null {
  const pattern = decl.parent;
  const vd = pattern.parent;
  if (!ts.isObjectBindingPattern(pattern) || !ts.isVariableDeclaration(vd) || !vd.initializer) return null;
  let init: ts.Expression = vd.initializer;
  if (ts.isAwaitExpression(init)) init = init.expression;
  if (!ts.isCallExpression(init) || init.expression.kind !== ts.SyntaxKind.ImportKeyword) return null;
  const arg0 = init.arguments[0];
  if (arg0 === undefined || !ts.isStringLiteral(arg0)) return null;
  const targetRel = resolveSpecifier(arg0.text, declAbs, ctx.fileSet);
  if (!targetRel || targetRel === ctx.currentRel || isTestPath(targetRel)) return null;
  const name = decl.propertyName && ts.isIdentifier(decl.propertyName)
    ? decl.propertyName.text
    : ts.isIdentifier(decl.name)
      ? decl.name.text
      : null;
  if (name !== null && ctx.names.get(targetRel)?.has(name)) return `${targetRel}::${name}`;
  return targetRel;
}

export function extractFileEdges(sf: ts.SourceFile, ctx: ResolveContext): KGEdge[] {
  const out: KGEdge[] = [];
  const add = (source: string, target: string, relationship: KGEdge["relationship"], criticality: KGEdge["criticality"]) => {
    out.push({ source, target, relationship, criticality });
  };
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.kind !== ts.SyntaxKind.ImportKeyword) {
      const target = resolveTargetId(node.expression, ctx);
      if (target) add(ownerIdOf(node, ctx.currentRel, ctx.names), target, "calls", "medium");
    } else if (ts.isNewExpression(node)) {
      const target = resolveTargetId(node.expression, ctx);
      if (target) add(ownerIdOf(node, ctx.currentRel, ctx.names), target, "instantiates", "medium");
    } else if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName;
      const intrinsic = ts.isIdentifier(tag) && /^[a-z]/.test(tag.text);
      if (!intrinsic) {
        const target = resolveTargetId(tag, ctx);
        if (target) add(ownerIdOf(node, ctx.currentRel, ctx.names), target, "calls", "medium");
      }
    } else if (ts.isClassDeclaration(node)) {
      for (const clause of node.heritageClauses ?? []) {
        if (clause.token !== ts.SyntaxKind.ExtendsKeyword) continue;
        for (const t of clause.types) {
          const target = resolveTargetId(t.expression, ctx);
          if (target) {
            const source =
              node.name && ctx.names.get(ctx.currentRel)?.has(node.name.text)
                ? `${ctx.currentRel}::${node.name.text}`
                : ctx.currentRel;
            add(source, target, "inherits", "high");
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

// ---------------------------------------------------------------------------
// Endpoints: Express routes (with mount prefixes) + pg-boss queues
// ---------------------------------------------------------------------------

const ROUTE_METHODS = new Set(["get", "post", "put", "patch", "delete", "all"]);
const QUEUE_SEND_METHODS = new Set(["send", "sendAfter", "sendThrottled", "sendDebounced"]);
// Bare-function queue senders: the shared `enqueue(queue, …)` wrapper in
// server/web/services/job-queue.ts, introduced when the routes' direct
// `boss.send(…)` calls were consolidated into one pooled instance (see #325).
const QUEUE_SEND_FUNCTIONS = new Set(["enqueue"]);

/**
 * Queue names are spelled through the `QUEUES` const in server/shared/queue-policy.ts,
 * not as inline string literals, so `boss.work(QUEUES.generateExport)` has to be
 * resolved back to "generate-export" or every `job:` endpoint node disappears
 * from the graph.
 */
function collectQueueConstants(serverSfs: Map<string, ts.SourceFile>): Map<string, string> {
  const byKey = new Map<string, string>();
  const sf = serverSfs.get("server/shared/queue-policy.ts");
  if (!sf) return byKey;
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "QUEUES" &&
      node.initializer
    ) {
      // `export const QUEUES = { ... } as const` — unwrap the assertion.
      let init: ts.Expression = node.initializer;
      while (ts.isAsExpression(init) || ts.isTypeAssertionExpression(init)) init = init.expression;
      if (ts.isObjectLiteralExpression(init)) {
        for (const prop of init.properties) {
          if (
            ts.isPropertyAssignment(prop) &&
            (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) &&
            ts.isStringLiteral(prop.initializer)
          ) {
            byKey.set(prop.name.text, prop.initializer.text);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return byKey;
}

/** Queue name behind an argument: a string literal or `QUEUES.<key>`. */
function queueNameOf(arg: ts.Expression | undefined, queueConstants: Map<string, string>): string | undefined {
  if (arg === undefined) return undefined;
  if (ts.isStringLiteral(arg)) return arg.text;
  if (
    ts.isPropertyAccessExpression(arg) &&
    ts.isIdentifier(arg.expression) &&
    arg.expression.text === "QUEUES"
  ) {
    return queueConstants.get(arg.name.text);
  }
  return undefined;
}

/** `app.use("/prefix", …, someRouter)` → mount prefix per router module path. */
function collectMountPrefixes(structural: StructuralResult, serverSfs: Map<string, ts.SourceFile>): Map<string, string> {
  const prefixes = new Map<string, string>();
  const nodesByPath = new Map(structural.nodes.map((n) => [n.path, n]));
  for (const [relPath, sf] of serverSfs) {
    const fileNode = nodesByPath.get(relPath);
    if (!fileNode) continue;
    const visit = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "use" &&
        node.arguments.length >= 2
      ) {
        const arg0 = node.arguments[0];
        const last = node.arguments[node.arguments.length - 1];
        if (arg0 !== undefined && ts.isStringLiteral(arg0) && last !== undefined && ts.isIdentifier(last)) {
          const imp = fileNode.imports.find((i) => !i.external && i.symbols.includes(last.text));
          if (imp && !prefixes.has(imp.from)) prefixes.set(imp.from, arg0.text);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return prefixes;
}

interface EndpointResult {
  nodes: KGNode[];
  edges: KGEdge[];
}

export function extractEndpoints(
  structural: StructuralResult,
  serverSfs: Map<string, ts.SourceFile>,
  ctxFor: (relPath: string) => ResolveContext,
): EndpointResult {
  const nodes: KGNode[] = [];
  const edges: KGEdge[] = [];
  const prefixes = collectMountPrefixes(structural, serverSfs);

  // --- Express routes ---
  for (const [relPath, sf] of serverSfs) {
    if (!relPath.includes("/routes/")) continue;
    const ctx = ctxFor(relPath);
    const prefix = prefixes.get(relPath) ?? "";
    const visit = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        /^(router|app)$/.test(node.expression.expression.text) &&
        ROUTE_METHODS.has(node.expression.name.text)
      ) {
        const arg0 = node.arguments[0];
        if (arg0 !== undefined && ts.isStringLiteral(arg0)) {
          const method = node.expression.name.text.toUpperCase();
          const id = `${relPath}::${method} ${prefix}${arg0.text}`;
          nodes.push({
            id,
            type: "api_endpoint",
            purpose: "",
            shared_globals: [],
            language: languageOf(relPath),
            parent: relPath,
            line: lineOf(sf, node),
            confidence: "heuristic",
          });
          // Middleware / named-handler edges (auth traceability).
          for (const arg of node.arguments.slice(1)) {
            const expr = ts.isCallExpression(arg) && ts.isIdentifier(arg.expression) ? arg.expression : arg;
            if (ts.isIdentifier(expr)) {
              const target = resolveTargetId(expr, ctx, { allowSameFile: true });
              if (target) edges.push({ source: id, target, relationship: "calls", criticality: "high" });
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  // --- pg-boss queues: pass 1 registrations, pass 2 senders ---
  const queueConstants = collectQueueConstants(serverSfs);
  const jobNodeByQueue = new Map<string, string>();
  for (const [relPath, sf] of serverSfs) {
    const ctx = ctxFor(relPath);
    const visit = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "work"
      ) {
        const queue = queueNameOf(node.arguments[0], queueConstants);
        if (queue !== undefined) {
          const id = `${relPath}::job:${queue}`;
          if (!jobNodeByQueue.has(queue)) {
            jobNodeByQueue.set(queue, id);
            nodes.push({
              id,
              type: "api_endpoint",
              purpose: "",
              shared_globals: [],
              language: languageOf(relPath),
              parent: relPath,
              line: lineOf(sf, node),
              confidence: "heuristic",
            });
          }
          const last = node.arguments[node.arguments.length - 1];
          if (last !== undefined && ts.isIdentifier(last)) {
            const target = resolveTargetId(last, ctx, { allowSameFile: true });
            if (target) edges.push({ source: id, target, relationship: "calls", criticality: "high" });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  for (const [relPath, sf] of serverSfs) {
    const names = ctxFor(relPath).names;
    const visit = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        ((ts.isPropertyAccessExpression(node.expression) &&
          QUEUE_SEND_METHODS.has(node.expression.name.text)) ||
          (ts.isIdentifier(node.expression) &&
            QUEUE_SEND_FUNCTIONS.has(node.expression.text)))
      ) {
        const queue = queueNameOf(node.arguments[0], queueConstants);
        if (queue !== undefined) {
          const jobNode = jobNodeByQueue.get(queue);
          if (jobNode) {
            edges.push({
              source: ownerIdOf(node, relPath, names),
              target: jobNode,
              relationship: "calls",
              criticality: "high",
            });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  return { nodes, edges };
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

export function scanKnowledge(structural: StructuralResult): ScanResult {
  const warnings: string[] = [];
  const scriptFiles = structural.absFiles.filter((f) => rel(f).startsWith("scripts/"));
  const bundles = createPrograms(scriptFiles);

  // Freshness hashes. `hashes` is the normalised (comment/format-insensitive) signal
  // the review gate runs on; `legacyHashes` is the old raw-bytes digest, kept only so
  // `--restamp-all` can carry a still-valid `verified` state across the change.
  const hashes = new Map<string, string>();
  const legacyHashes = new Map<string, string>();
  for (const abs of structural.absFiles) {
    const relPath = rel(abs);
    const bytes = readFileSync(abs);
    legacyHashes.set(relPath, sha12(bytes));
    // Reuse the program's already-parsed tree when it owns the file; parsing every
    // file a second time would roughly double the scan cost.
    const parsed = bundleFor(relPath, bundles).program.getSourceFile(abs);
    hashes.set(
      relPath,
      parsed ? sha12(normalizedSourceText(parsed)) : normalizedSourceHash(bytes.toString("utf8"), relPath),
    );
  }

  // Pass A: symbol nodes, shared-state detection, source files per substantive file.
  const symbolNodes: KGNode[] = [];
  const detected: DetectedGlobal[] = [];
  const names: NamesByFile = new Map();
  const sfByPath = new Map<string, ts.SourceFile>();
  for (const abs of structural.absFiles) {
    const relPath = rel(abs);
    if (isTestPath(relPath)) continue;
    const bundle = bundleFor(relPath, bundles);
    const sf = bundle.program.getSourceFile(abs);
    if (!sf) {
      warnings.push(`file missing from its program (skipped semantics): ${relPath}`);
      continue;
    }
    sfByPath.set(relPath, sf);
    const nodes = extractSymbolNodes(sf, relPath);
    symbolNodes.push(...nodes);
    names.set(relPath, new Set(nodes.map((n) => n.id.slice(relPath.length + 2))));
    detected.push(...detectGlobals(sf, relPath));
  }

  // Pass B: semantic edges per substantive file.
  const rawEdges: KGEdge[] = [];
  for (const [relPath, sf] of sfByPath) {
    const bundle = bundleFor(relPath, bundles);
    rawEdges.push(
      ...extractFileEdges(sf, {
        checker: bundle.checker,
        currentRel: relPath,
        fileSet: structural.fileSet,
        names,
      }),
    );
  }

  // Pass C: file-level import edges from the structural graph (tests included, at low criticality).
  for (const n of structural.nodes) {
    for (const imp of n.imports) {
      if (imp.external) continue;
      rawEdges.push({
        source: n.path,
        target: imp.from,
        relationship: "imports",
        criticality: isTestPath(n.path) ? "low" : "medium",
      });
    }
  }

  // Pass D: endpoints (server files only).
  const serverSfs = new Map([...sfByPath].filter(([p]) => p.startsWith("server/")));
  const endpoints = extractEndpoints(structural, serverSfs, (relPath) => ({
    checker: bundleFor(relPath, bundles).checker,
    currentRel: relPath,
    fileSet: structural.fileSet,
    names,
  }));
  rawEdges.push(...endpoints.edges);

  // Pass E: shared state (registry ∪ detected) → globals + shares_data_with edges.
  const shared = deriveSharedState(detected, rawEdges);
  rawEdges.push(...shared.edges);

  // Dedupe + sort.
  const deduped = new Map<string, KGEdge>();
  for (const e of rawEdges) {
    const key = `${e.source}|${e.target}|${e.relationship}`;
    if (!deduped.has(key)) deduped.set(key, e);
  }
  const edges = [...deduped.values()].sort(
    (a, b) =>
      a.source.localeCompare(b.source) ||
      a.target.localeCompare(b.target) ||
      a.relationship.localeCompare(b.relationship),
  );
  symbolNodes.sort((a, b) => a.id.localeCompare(b.id));
  const endpointNodes = endpoints.nodes.sort((a, b) => a.id.localeCompare(b.id));

  return {
    symbolNodes,
    endpointNodes,
    edges,
    sharedGlobalsByFile: shared.globalsByFile,
    hashes,
    legacyHashes,
    warnings,
  };
}
