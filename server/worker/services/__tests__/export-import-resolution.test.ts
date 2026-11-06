// @vitest-environment node
/**
 * @file export-import-resolution.test.ts
 * @description Guard against the "uncollected dependency" export bug.
 *
 * The export pipeline copies a hand-picked subset of `src/` into each generated
 * site (see file-collector.ts: recursive scans of src/components/public, src/lib/public,
 * src/constants, src/hooks/public, src/types, plus the manifest allowlist for
 * root-level src/lib/*.ts). If a collected file imports a module that is NOT itself
 * collected, the export ships a dangling `@/...` import and the Vite/rolldown build
 * dies at deploy time with `[UNLOADABLE_DEPENDENCY] Could not load ...`.
 *
 * This happened when `src/lib/section-layout-matrix.ts` was added and imported by
 * public components but left off `EXPORT_MANIFEST.rootLibFiles`.
 *
 * This test runs the REAL generator and asserts every `@/...` specifier in every
 * exported .ts/.tsx file resolves to a file that is ALSO in the export — so the
 * next time someone adds an uncollected dependency, CI fails loudly instead of the
 * Railway build failing after merge.
 *
 * It runs for two exports: the blog site and an APP-MODE site (wristbands,
 * notifications, My schedule, a schedule and a page_menu section), because the
 * app-only glue (`src/pages/Manage.tsx`, the app branches of App.tsx / entry-server)
 * is generated from template strings that only exist in the second one (TEST-REGR-3).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { isBuiltin } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { transform } from "esbuild";
import { generateWebapp } from "../webapp-generator.js";
import { pruneUnreachableUiComponents } from "../file-collector.js";
import type { InMemoryFile } from "../../../shared/types.js";
import { appModePageData } from "./app-mode-export-fixture.js";

// webapp-generator reads the VALIDATED worker env (config/env.ts throws at import
// time when DATABASE_URL & friends are absent). Stub it so this suite needs no
// database; R2 unset means media is embedded on disk, which is what we want here.
vi.mock("../../config/env.js", () => ({
  env: { R2_ENDPOINT: "", R2_ACCESS_KEY: "", R2_SECRET_KEY: "" } as Record<string, string | undefined>,
}));


/** A collected source file after type-stripping, ready to scan for runtime imports. */
interface StrippedFile {
  path: string;
  /** JS emitted by esbuild — type-only imports already elided. */
  code: string;
}

/**
 * Strip TypeScript types from a collected file exactly the way the export build
 * does (esbuild/rolldown), so type-only imports — `import type {...}` and value
 * imports used only in type positions like `z.infer<typeof schema>` — are elided
 * and never counted. Only imports that survive into the runtime bundle remain,
 * which are the ones that actually break the build if their target isn't collected.
 */
async function stripTypes(file: InMemoryFile): Promise<StrippedFile> {
  try {
    const result = await transform(file.content, {
      loader: file.path.endsWith(".tsx") ? "tsx" : "ts",
      format: "esm",
    });
    return { path: file.path, code: result.code };
  } catch {
    // If esbuild can't parse it the real build would fail too; fall back to the
    // raw content so we still scan (conservatively) rather than skipping it.
    return { path: file.path, code: file.content };
  }
}

/**
 * Extract every `@/...` module specifier appearing in a quoted string literal.
 * Catches static imports/exports (`from "@/x"`), dynamic imports (`import("@/x")`),
 * and side-effect imports (`import "@/x"`). `@/...` only ever appears as a module
 * specifier in our source, so a bare literal match is safe.
 */
function extractAtImports(content: string): string[] {
  const specifiers: string[] = [];
  const re = /["'](@\/[^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(content)) !== null) {
    const spec = match[1];
    if (spec) specifiers.push(spec);
  }
  return specifiers;
}

/**
 * `@/` maps to `src/` in the exported project (scaffold tsconfig/vite alias).
 * Resolve a specifier the way a bundler would: exact path, common TS extensions,
 * or a directory barrel (index.ts/tsx).
 */
function resolves(spec: string, present: Set<string>): boolean {
  const base = `src/${spec.slice(2)}`; // drop leading "@/"
  const candidates = [
    base, // already carries an extension (e.g. "@/index.css")
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.d.ts`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ];
  return candidates.some((candidate) => present.has(candidate));
}

/** The generator inputs the guard runs over. */
const EXPORT_CASES: Array<{ name: string; input: Parameters<typeof generateWebapp>[0]; expectedFiles: string[] }> = [
  {
    name: "blog site",
    input: {
      // Empty sections — collectors scan the filesystem, not page data, so the
      // full set of exported component/lib/hook files is collected regardless.
      pageData: { sections: [] },
      // One blog post forces hasBlog → Blog/BlogPost pages + BlogSection swap are
      // included, maximizing the import surface we validate. No image URLs → no network.
      blogData: [
        { id: 1, slug: "sample", title: "Sample", excerpt: "x", content: "x", date: "2026-01-01" },
      ],
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "test-anon-key",
      siteConfig: {},
    },
    expectedFiles: ["src/pages/Blog.tsx"],
  },
  {
    name: "app-mode site (wristbands, notifications, schedule, page_menu)",
    input: {
      pageData: appModePageData(),
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "test-anon-key",
      siteConfig: {},
    },
    // Manage.tsx is a template string pushed only when the wristbands plugin is ready.
    expectedFiles: ["src/pages/Manage.tsx", "public/sw.js", "public/manifest.webmanifest"],
  },
];

describe.each(EXPORT_CASES)("export import resolution guard: $name", ({ input, expectedFiles }) => {
  let files: InMemoryFile[];
  let stripped: StrippedFile[];
  let tmpDir: string;

  beforeAll(async () => {
    // generateWebapp() only touches disk via the media embedder, which (with no
    // image URLs in the input) just mkdir's <exportDir>/media. Point it at a temp dir.
    tmpDir = mkdtempSync(join(tmpdir(), "export-import-guard-"));

    const output = await generateWebapp(input, tmpDir);

    expect(output.success).toBe(true);
    files = output.files;

    stripped = await Promise.all(
      files
        .filter(
          (f) =>
            f.encoding === "utf8" &&
            /\.tsx?$/.test(f.path) &&
            !f.path.endsWith(".d.ts") &&
            // `.railway/*.ts` is Railway Config-as-Code (see EXPORT_RAILWAY_IAC),
            // already .dockerignore'd and resolved only by the Railway CLI on a
            // manual `railway config apply` — never by the Vite/rolldown build or
            // the Docker runtime. Its `railway/iac` import is intentionally NOT in
            // the exported package.json, so it must not be scanned by these
            // runtime-import guards.
            !f.path.startsWith(".railway/"),
        )
        .map(stripTypes),
    );
  });

  afterAll(() => {
    if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  });

  it("declares every collected runtime package in the maintained export allowlist", () => {
    const manifest = JSON.parse(files.find(file => file.path === "package.json")?.content ?? "{}");
    const allowed = new Set(Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }));
    const missing: string[] = [];
    for (const file of stripped) {
      const imports = file.code.matchAll(/(?:from\s*|import\s*\(?)["']([^"']+)["']/g);
      for (const match of imports) {
        const specifier = match[1];
        if (!specifier || isBuiltin(specifier) || /^[./]/.test(specifier) || specifier.startsWith("@/") || specifier.startsWith("node:")) continue;
        const name = specifier.startsWith("@") ? specifier.split("/").slice(0, 2).join("/") : specifier.split("/")[0];
        if (!name || !allowed.has(name)) missing.push(`${file.path}: ${specifier}`);
      }
    }
    expect(missing).toEqual([]);
    expect(files.some(file => file.path === "package-lock.json")).toBe(true);
    expect(allowed.has("pino")).toBe(false);
    expect(allowed.has("sharp")).toBe(false);
  });

  /**
   * Dependencies that legitimately survive into the exported package.json
   * without appearing as a bare import specifier in any generated
   * .ts/.tsx/.js/.mjs file. Each entry must be justified — an unjustified one is
   * exactly the dead weight this ratchet exists to catch.
   */
  const RUNTIME_ONLY_DEPENDENCIES: Record<string, string> = {
    // CSS-only: src/index.css does `@import "tw-animate-css";`, which Tailwind
    // resolves at build time. Nothing imports it from JS.
    "tw-animate-css": "imported by src/index.css via @import, never from JS",
  };

  // The inverse of the guard above: that one proves every import is declared,
  // this one proves every declared runtime dependency is actually imported.
  // server/worker/export-package/package.json is hand-maintained, so a package
  // that stops being used stays in the exported site's install (and its lockfile)
  // forever — extra install time, extra CVE surface, and it hides whether a real
  // editor-only dep is still being kept out.
  it("ships no runtime dependency that the generated sources never import", () => {
    const manifest = JSON.parse(files.find(file => file.path === "package.json")?.content ?? "{}") as {
      dependencies?: Record<string, string>;
    };
    const dependencies = Object.keys(manifest.dependencies ?? {});
    // Sanity: the fixture really did produce a populated export.
    expect(dependencies.length).toBeGreaterThan(5);

    const imported = new Set<string>();
    const specifierRe = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;
    for (const file of files) {
      if (file.encoding === "base64") continue;
      if (!/\.(?:ts|tsx|js|mjs)$/.test(file.path)) continue;
      let match: RegExpExecArray | null;
      while ((match = specifierRe.exec(file.content)) !== null) {
        const specifier = match[1] ?? "";
        if (/^[./]/.test(specifier) || specifier.startsWith("@/") || specifier.startsWith("node:")) continue;
        imported.add(specifier.startsWith("@") ? specifier.split("/").slice(0, 2).join("/") : specifier.split("/")[0] ?? "");
      }
    }

    const unimported = dependencies.filter(
      (dep) => !imported.has(dep) && !(dep in RUNTIME_ONLY_DEPENDENCIES),
    );
    expect(
      unimported,
      `Unused export dependencies: ${unimported.join(", ")}. Remove them from ` +
        "server/worker/export-package/package.json (and re-resolve its lockfile), or " +
        "add them to RUNTIME_ONLY_DEPENDENCIES here with the reason they cannot appear " +
        "as a JS import.",
    ).toEqual([]);

    // Every allowance must still be a real dependency (no stale exemptions).
    for (const allowed of Object.keys(RUNTIME_ONLY_DEPENDENCIES)) {
      expect(dependencies, `stale RUNTIME_ONLY entry: ${allowed}`).toContain(allowed);
    }
  });

  // DEAD-HYG-3: the collector copies all of src/components/ui, but the editor-only
  // primitives (resizable, sheet, tabs, ...) are unreachable from public code. The
  // generator derives the shipped set from the import graph, so nothing here is a
  // maintained list: a ui file survives iff another exported file imports it.
  it("ships only the src/components/ui primitives the export imports", () => {
    const ui = files.map((f) => f.path).filter((p) => p.startsWith("src/components/ui/"));
    expect(ui.length).toBeGreaterThan(0);
    expect(pruneUnreachableUiComponents(files).length, "a second prune pass removed more files").toBe(files.length);

    const importers = files.filter((f) => f.encoding === "utf8" && /\.(?:tsx?|m?js)$/.test(f.path) && !f.path.startsWith("src/components/ui/"));
    for (const path of ui) {
      const name = path.slice("src/components/ui/".length).replace(/\.tsx?$/, "");
      expect(
        importers.some((f) => f.content.includes(`components/ui/${name}"`) || f.content.includes(`components/ui/${name}'`)),
        `${path} is shipped but no non-ui exported file imports it`,
      ).toBe(true);
    }
    // The audit's canonical examples of editor-only chrome must never ride along.
    const shipped = new Set(ui);
    for (const dead of ["resizable", "sheet", "tabs", "dropdown-menu", "tooltip"]) {
      expect(shipped.has(`src/components/ui/${dead}.tsx`), `${dead}.tsx shipped`).toBe(false);
    }
    const manifest = JSON.parse(files.find((f) => f.path === "package.json")?.content ?? "{}");
    expect(Object.keys(manifest.dependencies ?? {})).not.toContain("react-resizable-panels");
  });

  it("produces a non-trivial set of exported files", () => {
    expect(files.length).toBeGreaterThan(20);
    const present = new Set(files.map((file) => file.path));
    for (const path of expectedFiles) expect(present, `missing generated file ${path}`).toContain(path);
  });

  it("resolves every runtime @/ import in every exported TS/TSX file to a collected file", () => {
    const present = new Set(files.map((f) => f.path));
    const problems: string[] = [];

    for (const file of stripped) {
      for (const spec of extractAtImports(file.code)) {
        if (!resolves(spec, present)) {
          problems.push(`${file.path}  →  ${spec}`);
        }
      }
    }

    expect(
      problems,
      `Exported files import modules that are NOT collected into the export.\n` +
        `Each line is "<importing file>  →  <unresolved specifier>".\n` +
        `Fix by collecting the missing module (e.g. add a root-level src/lib/*.ts to ` +
        `EXPORT_MANIFEST.rootLibFiles, or move it under a recursively-scanned dir ` +
        `like src/lib/public/).\n\n` +
        problems.join("\n"),
    ).toEqual([]);
  });

  it("leaves no @shared/ specifier in exported runtime code", () => {
    // The editor resolves `@shared/*` (→ server/shared/) via a Vite alias the export
    // does not ship. file-collector rewrites `@shared/` → `@/shared/` and collects the
    // frontend-safe shared modules under src/shared/. If a NEW `@shared/...` import
    // ever survives into exported runtime code, the export build would fail to resolve
    // it — fail here instead, loudly, at CI time.
    const re = /["'](@shared\/[^"']+)["']/g;
    const problems: string[] = [];

    for (const file of stripped) {
      let match: RegExpExecArray | null;
      while ((match = re.exec(file.code)) !== null) {
        if (match[1]) problems.push(`${file.path}  →  ${match[1]}`);
      }
    }

    expect(
      problems,
      `Exported files contain unresolvable "@shared/..." imports.\n` +
        `The export only ships the "@" → src/ alias. Either add the import's transform ` +
        `(@shared/ → @/shared/ is already applied via IMPORT_TRANSFORMS) and collect the ` +
        `module via collectSharedRegistryFiles in file-collector.ts, or stop importing a ` +
        `server-only @shared module from an exported src/ file.\n\n` +
        problems.join("\n"),
    ).toEqual([]);
  });
});
