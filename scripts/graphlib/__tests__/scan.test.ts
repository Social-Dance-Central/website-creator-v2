/**
 * Unit tests for the knowledge scanner.
 *
 * Part 1 exercises extraction against a tiny fixture project in a temp dir
 * (alias unwrap through barrels, JSX calls, inherits/instantiates, endpoint
 * mount prefixes, pg-boss queues, zustand/context detection).
 * Part 2 asserts structural invariants against the real repo scan
 * (deterministic, deduped, barrel-free call targets, known endpoints).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import ts from "typescript";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  detectGlobals,
  extractEndpoints,
  extractFileEdges,
  extractSymbolNodes,
  normalizedSourceHash,
  scanKnowledge,
} from "../scan.ts";
import { rel, runStructural } from "../structural.ts";
import type { FileNode, StructuralResult } from "../structural.ts";
import type { KGEdge, ScanResult } from "../types.ts";

// ---------------------------------------------------------------------------
// Part 1 — fixture project
// ---------------------------------------------------------------------------

interface Fixture {
  dir: string;
  program: ts.Program;
  checker: ts.TypeChecker;
  paths: Map<string, string>; // logical name -> repo-relative-ish path (via rel())
  abs: Map<string, string>;
  fileSet: Set<string>;
  names: Map<string, Set<string>>;
  sf: (name: string) => ts.SourceFile;
}

const FIXTURE_SOURCES: Record<string, string> = {
  "util.ts": [
    "/** Returns the number one. */",
    "export function helper(): number { return 1; }",
    "export class Base {}",
  ].join("\n"),
  "barrel.ts": 'export { helper, Base } from "./util";',
  "widget.tsx": "export const Widget = () => null;",
  "consumer.tsx": [
    'import { helper, Base } from "./barrel";',
    'import { Widget } from "./widget";',
    "export class Sub extends Base {}",
    "export const make = () => new Base();",
    "export const Comp = () => { helper(); helper(); return <Widget />; };",
  ].join("\n"),
  "lazy.ts": [
    "export const lazyCall = async () => {",
    '  const { helper } = await import("./util");',
    "  helper();",
    "};",
  ].join("\n"),
  "store.ts": [
    'import { create } from "zustand";',
    'import { createContext } from "react";',
    "export const useThing = create()(() => ({}));",
    "export const ThingContext = createContext(null);",
  ].join("\n"),
  "routes/things.ts": [
    'import { requireAuth } from "../mw";',
    "declare const router: { get: (...args: unknown[]) => void };",
    'router.get("/things", requireAuth, () => undefined);',
  ].join("\n"),
  "mw.ts": "export const requireAuth = () => undefined;",
  "web-index.ts": [
    'import thingsRouter from "./routes/things";',
    "declare const app: { use: (...args: unknown[]) => void };",
    'app.use("/api/v9", thingsRouter);',
  ].join("\n"),
  "worker.ts": [
    "declare const boss: { work: (...args: unknown[]) => Promise<void> };",
    "export function handle() { return undefined; }",
    'export const register = async () => { await boss.work("do-it", handle); };',
  ].join("\n"),
  "sender.ts": [
    "declare const boss: { send: (...args: unknown[]) => Promise<void> };",
    'export const kick = () => boss.send("do-it", {});',
  ].join("\n"),
  // Queue names are spelled through server/shared/queue-policy.ts, not as literals.
  "queues.ts": [
    "export const QUEUES = {",
    '  doIt: "do-it",',
    '  other: "other-queue",',
    "} as const;",
  ].join("\n"),
  "worker-const.ts": [
    "declare const boss: { work: (...args: unknown[]) => Promise<void> };",
    'import { QUEUES } from "./queues";',
    "export function handleConst() { return undefined; }",
    "export const registerConst = async () => { await boss.work(QUEUES.doIt, handleConst); };",
  ].join("\n"),
  "sender-const.ts": [
    "declare const boss: { send: (...args: unknown[]) => Promise<void> };",
    'import { QUEUES } from "./queues";',
    "export const kickConst = () => boss.send(QUEUES.doIt, {});",
  ].join("\n"),
};

let fx: Fixture;

beforeAll(() => {
  const dir = mkdtempSync(path.join(tmpdir(), "kg-scan-fixture-"));
  mkdirSync(path.join(dir, "routes"), { recursive: true });
  const abs = new Map<string, string>();
  for (const [name, source] of Object.entries(FIXTURE_SOURCES)) {
    const p = path.join(dir, name);
    writeFileSync(p, source);
    abs.set(name, p);
  }
  const program = ts.createProgram({
    rootNames: [...abs.values()],
    options: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      jsx: ts.JsxEmit.ReactJSX,
      noEmit: true,
      skipLibCheck: true,
    },
  });
  const paths = new Map([...abs.entries()].map(([name, p]) => [name, rel(p)]));
  const names = new Map<string, Set<string>>();
  const sf = (name: string): ts.SourceFile => {
    const found = program.getSourceFile(abs.get(name) ?? "");
    if (!found) throw new Error(`fixture source file missing: ${name}`);
    return found;
  };
  for (const name of Object.keys(FIXTURE_SOURCES)) {
    const relPath = paths.get(name) ?? "";
    names.set(relPath, new Set(extractSymbolNodes(sf(name), relPath).map((n) => n.id.slice(relPath.length + 2))));
  }
  fx = {
    dir,
    program,
    checker: program.getTypeChecker(),
    paths,
    abs,
    fileSet: new Set([...abs.values()].map((p) => path.resolve(p))),
    names,
    sf,
  };
});

afterAll(() => {
  rmSync(fx.dir, { recursive: true, force: true });
});

function fxPath(name: string): string {
  const p = fx.paths.get(name);
  if (p === undefined) throw new Error(`unknown fixture: ${name}`);
  return p;
}

function consumerEdges(): KGEdge[] {
  const relPath = fxPath("consumer.tsx");
  return extractFileEdges(fx.sf("consumer.tsx"), {
    checker: fx.checker,
    currentRel: relPath,
    fileSet: fx.fileSet,
    names: fx.names,
  });
}

describe("extractSymbolNodes", () => {
  it("captures functions, classes, arrow consts, JSDoc purposes, and export flags", () => {
    const relPath = fxPath("util.ts");
    const nodes = extractSymbolNodes(fx.sf("util.ts"), relPath);
    expect(nodes.map((n) => n.id)).toEqual([`${relPath}::helper`, `${relPath}::Base`]);
    const helper = nodes[0];
    expect(helper?.purpose).toBe("Returns the number one.");
    expect(helper?.confidence).toBe("docstring");
    expect(helper?.exported).toBe(true);
    expect(nodes[1]?.type).toBe("class");
  });
});

describe("extractFileEdges", () => {
  it("attributes calls through a barrel to the declaring file (alias unwrap)", () => {
    const edges = consumerEdges();
    const helperCalls = edges.filter((e) => e.relationship === "calls" && e.target.endsWith("::helper"));
    expect(helperCalls.length).toBeGreaterThan(0);
    for (const e of helperCalls) {
      expect(e.target).toBe(`${fxPath("util.ts")}::helper`);
      expect(e.source).toBe(`${fxPath("consumer.tsx")}::Comp`);
    }
    expect(edges.some((e) => e.target.startsWith(fxPath("barrel.ts")))).toBe(false);
  });

  it("treats JSX component usage as a calls edge", () => {
    const edges = consumerEdges();
    expect(edges).toContainEqual({
      source: `${fxPath("consumer.tsx")}::Comp`,
      target: `${fxPath("widget.tsx")}::Widget`,
      relationship: "calls",
      criticality: "medium",
    });
  });

  it("resolves `const { fn } = await import()` bindings to the declaring module", () => {
    const relPath = fxPath("lazy.ts");
    const edges = extractFileEdges(fx.sf("lazy.ts"), {
      checker: fx.checker,
      currentRel: relPath,
      fileSet: fx.fileSet,
      names: fx.names,
    });
    expect(edges).toContainEqual({
      source: `${relPath}::lazyCall`,
      target: `${fxPath("util.ts")}::helper`,
      relationship: "calls",
      criticality: "medium",
    });
  });

  it("emits inherits (high) and instantiates edges resolved through the barrel", () => {
    const edges = consumerEdges();
    expect(edges).toContainEqual({
      source: `${fxPath("consumer.tsx")}::Sub`,
      target: `${fxPath("util.ts")}::Base`,
      relationship: "inherits",
      criticality: "high",
    });
    expect(edges).toContainEqual({
      source: `${fxPath("consumer.tsx")}::make`,
      target: `${fxPath("util.ts")}::Base`,
      relationship: "instantiates",
      criticality: "medium",
    });
  });
});

describe("detectGlobals", () => {
  it("detects top-level zustand stores and React contexts", () => {
    const relPath = fxPath("store.ts");
    const globals = detectGlobals(fx.sf("store.ts"), relPath);
    expect(globals).toEqual([
      { path: relPath, global: "zustand:useThing" },
      { path: relPath, global: "context:ThingContext" },
    ]);
  });
});

describe("extractEndpoints", () => {
  it("prefixes routes with their app.use mount and links middleware + pg-boss queues", () => {
    const indexNode: FileNode = {
      path: fxPath("web-index.ts"),
      exports: [],
      imports: [{ from: fxPath("routes/things.ts"), external: false, symbols: ["thingsRouter"] }],
      importedBy: [],
    };
    const structural: StructuralResult = {
      nodes: [indexNode],
      absFiles: [],
      fileSet: fx.fileSet,
    };
    const serverSfs = new Map<string, ts.SourceFile>([
      [fxPath("web-index.ts"), fx.sf("web-index.ts")],
      [fxPath("routes/things.ts"), fx.sf("routes/things.ts")],
      [fxPath("worker.ts"), fx.sf("worker.ts")],
      [fxPath("sender.ts"), fx.sf("sender.ts")],
    ]);
    const result = extractEndpoints(structural, serverSfs, (currentRel) => ({
      checker: fx.checker,
      currentRel,
      fileSet: fx.fileSet,
      names: fx.names,
    }));

    const routeId = `${fxPath("routes/things.ts")}::GET /api/v9/things`;
    const jobId = `${fxPath("worker.ts")}::job:do-it`;
    expect(result.nodes.map((n) => n.id)).toContain(routeId);
    expect(result.nodes.map((n) => n.id)).toContain(jobId);
    // Middleware edge from the endpoint to requireAuth, at high criticality.
    expect(result.edges).toContainEqual({
      source: routeId,
      target: `${fxPath("mw.ts")}::requireAuth`,
      relationship: "calls",
      criticality: "high",
    });
    // Queue registration links the job node to its handler…
    expect(result.edges).toContainEqual({
      source: jobId,
      target: `${fxPath("worker.ts")}::handle`,
      relationship: "calls",
      criticality: "high",
    });
    // …and senders link to the job node.
    expect(result.edges).toContainEqual({
      source: `${fxPath("sender.ts")}::kick`,
      target: jobId,
      relationship: "calls",
      criticality: "high",
    });
  });

  // Queue names live in server/shared/queue-policy.ts as `QUEUES.<key>` rather than
  // inline literals. Without resolving that property access back to its string,
  // every `job:` endpoint node and every enqueue edge silently disappears from
  // the graph — the scanner only ever saw string literals before.
  it("resolves QUEUES.<key> constants back to the queue name", () => {
    const structural: StructuralResult = {
      nodes: [],
      absFiles: [],
      fileSet: fx.fileSet,
    };
    const serverSfs = new Map<string, ts.SourceFile>([
      // The scanner looks this exact path up to build the key→name table.
      ["server/shared/queue-policy.ts", fx.sf("queues.ts")],
      [fxPath("worker-const.ts"), fx.sf("worker-const.ts")],
      [fxPath("sender-const.ts"), fx.sf("sender-const.ts")],
    ]);
    const result = extractEndpoints(structural, serverSfs, (currentRel) => ({
      checker: fx.checker,
      currentRel,
      fileSet: fx.fileSet,
      names: fx.names,
    }));

    // Node id carries the RESOLVED name ("do-it"), not "QUEUES.doIt".
    const jobId = `${fxPath("worker-const.ts")}::job:do-it`;
    expect(result.nodes.map((n) => n.id)).toContain(jobId);
    expect(result.edges).toContainEqual({
      source: jobId,
      target: `${fxPath("worker-const.ts")}::handleConst`,
      relationship: "calls",
      criticality: "high",
    });
    expect(result.edges).toContainEqual({
      source: `${fxPath("sender-const.ts")}::kickConst`,
      target: jobId,
      relationship: "calls",
      criticality: "high",
    });
  });
});

// ---------------------------------------------------------------------------
// Part 2 — invariants over the real repository
// ---------------------------------------------------------------------------

describe("scanKnowledge on the real repo", () => {
  let scan: ScanResult;

  beforeAll(() => {
    scan = scanKnowledge(runStructural());
  }, 120_000);

  it("produces unique node ids and no dangling edge endpoints", () => {
    const ids = new Set<string>();
    for (const n of [...scan.symbolNodes, ...scan.endpointNodes]) {
      expect(ids.has(n.id)).toBe(false);
      ids.add(n.id);
    }
    // Edge endpoints must be known symbol/endpoint ids or file paths.
    const fileIds = new Set<string>();
    for (const id of ids) fileIds.add(id.split("::")[0] ?? id);
    for (const e of scan.edges) {
      for (const end of [e.source, e.target]) {
        const ok = ids.has(end) || !end.includes("::");
        expect(ok, `edge endpoint should be a node id or file path: ${end}`).toBe(true);
      }
    }
  });

  it("dedupes edges by (source, target, relationship)", () => {
    const seen = new Set<string>();
    for (const e of scan.edges) {
      const key = `${e.source}|${e.target}|${e.relationship}`;
      expect(seen.has(key), `duplicate edge: ${key}`).toBe(false);
      seen.add(key);
    }
  });

  it("never targets re-export barrels with calls edges (alias unwrap)", () => {
    const barrels = ["src/types/index.ts", "src/store/index.ts"];
    for (const barrel of barrels) {
      const calls = scan.edges.filter(
        (e) => e.relationship === "calls" && (e.target === barrel || e.target.startsWith(`${barrel}::`)),
      );
      expect(calls, `calls should skip barrel ${barrel}`).toEqual([]);
    }
  });

  it("finds the known API endpoints and pg-boss queues with mount prefixes", () => {
    const ids = scan.endpointNodes.map((n) => n.id);
    expect(ids).toContain("server/web/routes/health.ts::GET /api/v1/health");
    expect(ids.filter((id) => id.includes("::job:")).length).toBeGreaterThanOrEqual(3);
    // The worker registers these via QUEUES.* (server/shared/queue-policy.ts), so this
    // also guards the constant resolution end-to-end on the real repo.
    for (const queue of [
      "generate-export",
      "push-to-github",
      "transcode-video",
      "generate-image-variants",
    ]) {
      expect(ids, queue).toContain(`server/worker/index.ts::job:${queue}`);
    }
    // Route senders reach the transcode queue.
    expect(scan.edges).toContainEqual({
      source: "server/web/routes/media.ts",
      target: "server/worker/index.ts::job:transcode-video",
      relationship: "calls",
      criticality: "high",
    });
  });

  it("derives shares_data_with edges into the registry singletons", () => {
    const shares = scan.edges.filter((e) => e.relationship === "shares_data_with");
    expect(shares.length).toBeGreaterThan(0);
    expect(shares.every((e) => !e.source.includes("::") && !e.target.includes("::"))).toBe(true);
    expect(shares.some((e) => e.target === "src/store/ui-store.ts")).toBe(true);
  });

  it("skips symbol and call extraction for test files", () => {
    expect(scan.symbolNodes.some((n) => /\.test\.tsx?$/.test(n.id) || n.id.includes("__tests__"))).toBe(false);
    const semantic = scan.edges.filter((e) => e.relationship !== "imports");
    expect(
      semantic.some((e) => /\.test\.tsx?(::|$)/.test(e.source) || e.source.includes("__tests__")),
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Part 3 — normalised freshness hash
// ---------------------------------------------------------------------------

describe("normalizedSourceHash", () => {
  const base = [
    "import { cn } from './utils';",
    "export function add(a: number, b: number): number {",
    "  return a + b;",
    "}",
    'export const label = "hello world";',
    "export const Widget = () => <div className={cn('x')}>{label}</div>;",
    "",
  ].join("\n");
  const hash = (text: string, file = "src/thing.tsx"): string => normalizedSourceHash(text, file);

  it.each([
    ["return newline", "function f() { return value }", "function f() { return\nvalue }"],
    ["return multiline comment", "function f() { return /* note */ value }", "function f() { return /*\n*/ value }"],
    ["postfix versus prefix", "let a = 1, b = 2; a++\nb", "let a = 1, b = 2; a\n++b"],
    ["leading JSX space", "const x = <div>hello</div>", "const x = <div> hello</div>"],
    ["whitespace-only JSX", "const x = <div><b /> <i /></div>", "const x = <div><b /><i /></div>"],
    ["template whitespace", "const x = `hello ${name}`", "const x = ` hello ${name}`"],
    ["regex whitespace", "const x = /hello world/", "const x = /hello  world/"],
  ])("detects behavior changes from %s", (_name, before, after) => {
    expect(hash(before)).not.toBe(hash(after));
  });

  it("ignores comments, JSDoc, blank lines and re-indentation", () => {
    const expected = hash(base);
    const withLineComment = base.replace("  return a + b;", "  // sum them\n  return a + b; // trailing");
    const withBlockComment = base.replace("export const label", "/* rename me */ export const label");
    const withJsDoc = base.replace("export function add", "/**\n * Adds two numbers.\n * @param a first\n */\nexport function add");
    const withBlankLines = base.replace("}\n", "}\n\n\n\n");
    const reindented = base.replace("  return a + b;", "\t\t\treturn a + b;").replace("): number {", "): number\n{");
    const trailingWhitespace = base.split("\n").map((l) => l + "   ").join("\n");
    for (const variant of [withLineComment, withBlockComment, withJsDoc, withBlankLines, reindented, trailingWhitespace]) {
      expect(variant).not.toBe(base);
      expect(hash(variant)).toBe(expected);
    }
  });

  it("changes when an identifier or a string literal's whitespace changes", () => {
    const expected = hash(base);
    expect(hash(base.replace("function add", "function sum"))).not.toBe(expected);
    expect(hash(base.replace('"hello world"', '"hello  world"'))).not.toBe(expected);
    expect(hash(base.replace('"hello world"', '"hello world "'))).not.toBe(expected);
    expect(hash(base.replace("a + b", "a - b"))).not.toBe(expected);
  });

  it("is a 12-hex-char digest and is stable across calls", () => {
    expect(hash(base)).toMatch(/^[0-9a-f]{12}$/);
    expect(hash(base)).toBe(hash(base));
    expect(hash("export const x = 1;\n", "src/x.ts")).toMatch(/^[0-9a-f]{12}$/);
  });
});
