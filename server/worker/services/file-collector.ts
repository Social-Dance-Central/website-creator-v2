/**
 * @file server/worker/services/file-collector.ts
 * @description Collects source files from the filesystem for static export
 *
 * Ported from the v1 editor (`Social-Dance-Central/website-creator`, `server/lib/file-collector.ts`).
 * KEY PRINCIPLE: Keep the same file paths in both editor and export.
 */

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, extname, posix } from "node:path";
import type { InMemoryFile } from "../../shared/types.js";
import { EXPORT_MANIFEST } from "../config/export-manifest.js";

// ── Import transforms ─────────────────────────────────────────────────────────

const IMPORT_TRANSFORMS: [RegExp, string][] = [
  [
    /import .+ from ["']@\/integrations\/supabase\/[^"']+["'];?/g,
    "// Supabase client not available in static export",
  ],
  [
    /import .+ from ["']@\/lib\/supabase\/[^"']+["'];?/g,
    "// Supabase client not available in static export",
  ],
  // The editor resolves `@shared/*` to server/shared/ via a Vite alias, but the
  // export scaffold only knows `@` → src/. Rewrite `@shared/` → `@/shared/` so the
  // frontend-safe shared modules collected under src/shared/ (see
  // collectSharedRegistryFiles) resolve through the `@` alias the export already
  // ships — and so the export-import-resolution guard (which validates `@/...`)
  // covers them. Server-only `@shared/*` modules deliberately aren't collected, so
  // importing one into an exported file surfaces as a loud guard failure.
  [/@shared\//g, "@/shared/"],
];

export function applyImportTransforms(content: string): string {
  let transformed = content;

  // Fix JSX.Element for React 19
  if (transformed.includes("JSX.Element") && !transformed.includes("import type { JSX }")) {
    transformed = transformed.replace(
      /(import\s+.*from\s+['"]react['"];?)/,
      '$1\nimport type { JSX } from "react";',
    );
  }

  for (const [pattern, replacement] of IMPORT_TRANSFORMS) {
    transformed = transformed.replace(pattern, replacement);
  }
  return transformed;
}

/** Resolve a manifest source path, failing before read-error handling can hide missing files. */
function resolveManifestPath(projectRoot: string, field: string, source: string): string {
  const fullPath = join(projectRoot, source);
  if (!existsSync(fullPath)) {
    throw new Error(`EXPORT_MANIFEST.${field} points at a file that does not exist: "${source}"`);
  }
  return fullPath;
}

// ── Recursive file collector ──────────────────────────────────────────────────

function collectFilesRecursive(
  dir: string,
  baseDir: string,
  extensions: string[] = [".ts", ".tsx"],
): { relativePath: string; absolutePath: string }[] {
  const results: { relativePath: string; absolutePath: string }[] = [];

  if (!existsSync(dir)) return results;

  const entries = readdirSync(dir);

  for (const entry of entries) {
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);

    if (stat.isDirectory()) {
      if (entry === "__tests__" || entry === "test" || entry === "node_modules") continue;
      results.push(...collectFilesRecursive(fullPath, baseDir, extensions));
    } else if (extensions.includes(extname(entry))) {
      results.push({
        relativePath: relative(baseDir, fullPath),
        absolutePath: fullPath,
      });
    }
  }

  return results;
}

// ── Public exports ────────────────────────────────────────────────────────────

/**
 * Collect public component files — preserves original paths.
 */
export function collectPublicComponentFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  const componentsDir = join(projectRoot, "src/components/public");
  const collected = collectFilesRecursive(componentsDir, join(projectRoot, "src"));

  for (const { relativePath, absolutePath } of collected) {
    try {
      let content = readFileSync(absolutePath, "utf8");
      content = applyImportTransforms(content);

      files.push({
        path: `src/${relativePath}`,
        content,
        encoding: "utf8",
      });
    } catch (error) {
      throw new Error(`failed to read component file "${absolutePath}"`, { cause: error });
    }
  }

  for (const filePath of EXPORT_MANIFEST.rootComponentFiles) {
    const fullPath = resolveManifestPath(projectRoot, "rootComponentFiles", filePath);
    try {
      let content = readFileSync(fullPath, "utf8");
      content = applyImportTransforms(content);
      files.push({ path: filePath, content, encoding: "utf8" });
    } catch (error) {
      throw new Error(`failed to read root component file "${fullPath}"`, { cause: error });
    }
  }

  return files;
}

/**
 * Collect UI component files — applying `EXPORT_MANIFEST.uiSwaps` /
 * `excludedUiComponents` (both empty today). Returns the whole directory; the
 * generator then calls {@link pruneUnreachableUiComponents} on the assembled export.
 */
export function collectUIComponentFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  const uiDir = join(projectRoot, "src/components/ui");
  const collected = collectFilesRecursive(uiDir, join(projectRoot, "src"));

  for (const { relativePath, absolutePath } of collected) {
    const fileName = relativePath.split("/").pop() ?? "";

    if (EXPORT_MANIFEST.excludedUiComponents.includes(fileName)) continue;

    // Resolve the swap OUTSIDE the read try/catch: a stale manifest entry is a
    // configuration bug that must fail the export, not a read error to warn
    // about. Silently skipping one used to ship the editor-only original (or
    // nothing at all) into the export.
    const swapSource = EXPORT_MANIFEST.uiSwaps[fileName];
    const sourcePath = swapSource === undefined
      ? absolutePath
      : resolveManifestPath(projectRoot, `uiSwaps["${fileName}"]`, swapSource);

    try {
      const content = readFileSync(sourcePath, "utf8");
      files.push({ path: `src/${relativePath}`, content, encoding: "utf8" });
    } catch (error) {
      throw new Error(`failed to read UI component file "${sourcePath}"`, { cause: error });
    }
  }

  return files;
}

const UI_DIR = "src/components/ui/";
const MODULE_SPECIFIER_RE = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;

const stripTsExt = (path: string): string => path.replace(/\.(?:ts|tsx)$/, "");

/** Resolve an import specifier found in `fromPath` to an extension-less export path, or null for packages. */
function resolveSpecifierBase(fromPath: string, specifier: string): string | null {
  if (specifier.startsWith("@/")) return `src/${specifier.slice(2)}`;
  if (specifier.startsWith(".")) return posix.join(posix.dirname(fromPath), specifier);
  return null;
}

/**
 * Drop `src/components/ui/*` files that nothing else in the export imports.
 *
 * The collector copies the whole ui directory (the editor's shadcn set), but the
 * published site only reaches a subset — the rest (resizable, sheet, tabs, ...) is
 * editor chrome and would ship dead code plus its dependencies (react-resizable-panels)
 * to every customer. Reachability is DERIVED from the import graph of the files that
 * actually ship (roots = every non-ui source file, then transitively the ui files they
 * pull in), so a new public component that starts using a ui primitive keeps it with
 * no manifest edit. Detection is a deliberately conservative text scan: type-only
 * imports and string-literal dynamic imports both count as references.
 */
export function pruneUnreachableUiComponents(files: InMemoryFile[]): InMemoryFile[] {
  const isSource = (f: InMemoryFile) => f.encoding === "utf8" && /\.(?:ts|tsx|js|mjs)$/.test(f.path);
  const uiByBase = new Map<string, InMemoryFile>();
  for (const f of files) {
    if (f.path.startsWith(UI_DIR) && isSource(f)) uiByBase.set(stripTsExt(f.path), f);
  }
  if (uiByBase.size === 0) return files;

  const reachable = new Set<string>();
  const queue: InMemoryFile[] = files.filter((f) => isSource(f) && !uiByBase.has(stripTsExt(f.path)));
  for (let file = queue.pop(); file; file = queue.pop()) {
    for (const match of file.content.matchAll(MODULE_SPECIFIER_RE)) {
      const base = resolveSpecifierBase(file.path, match[1] ?? "");
      const target = base ? uiByBase.get(stripTsExt(base)) : undefined;
      if (target && !reachable.has(target.path)) {
        reachable.add(target.path);
        queue.push(target);
      }
    }
  }

  return files.filter((f) => !uiByBase.has(stripTsExt(f.path)) || reachable.has(f.path));
}

/**
 * Collect lib files — recursively scans src/lib/public/
 */
export function collectLibFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  const libPublicDir = join(projectRoot, "src/lib/public");
  const srcDir = join(projectRoot, "src");
  const collected = collectFilesRecursive(libPublicDir, srcDir);

  for (const { relativePath, absolutePath } of collected) {
    try {
      let content = readFileSync(absolutePath, "utf8");
      content = applyImportTransforms(content);
      files.push({ path: `src/${relativePath}`, content, encoding: "utf8" });
    } catch (error) {
      throw new Error(`failed to read lib file "${absolutePath}"`, { cause: error });
    }
  }

  return files;
}

/**
 * Collect export-safe root-level lib files (in src/lib/, NOT src/lib/public/).
 *
 * Each entry in `EXPORT_MANIFEST.rootLibFiles` has been verified to avoid
 * editor-only deps (supabase, zustand, immer, tanstack, @/store, …).
 * zod/dompurify are export deps; clsx/tailwind-merge are runtime deps already
 * present in the export.
 */
export function collectRootLibFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];

  for (const libFile of EXPORT_MANIFEST.rootLibFiles) {
    const fullPath = resolveManifestPath(projectRoot, "rootLibFiles", libFile);
    try {
      let content = readFileSync(fullPath, "utf8");
      content = applyImportTransforms(content);
      files.push({ path: libFile, content, encoding: "utf8" });
    } catch (error) {
      throw new Error(`failed to read root lib file "${fullPath}"`, { cause: error });
    }
  }

  return files;
}

/**
 * Collect export-safe schema files (src/schemas/*.ts) that carry runtime helpers.
 *
 * Most schemas are only imported for their TYPES (elided at build), but a few
 * carry pure runtime helpers that exported renderers call; those must be
 * collected. `button.ts` (shared button config vocabulary + normalizers) is
 * imported at runtime by ButtonSection. Each listed file must be export-safe
 * (zod is an export dep; no editor-only deps).
 */
export function collectSchemaFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];

  for (const schemaFile of EXPORT_MANIFEST.rootSchemaFiles) {
    const fullPath = resolveManifestPath(projectRoot, "rootSchemaFiles", schemaFile);
    try {
      let content = readFileSync(fullPath, "utf8");
      content = applyImportTransforms(content);
      files.push({ path: schemaFile, content, encoding: "utf8" });
    } catch (error) {
      throw new Error(`failed to read schema file "${fullPath}"`, { cause: error });
    }
  }

  return files;
}

/**
 * Collect frontend-safe server/shared modules, emitting them under src/shared/.
 *
 * These are the modules collected src files import via the `@shared/*` alias.
 * Their imports are rewritten `@shared/` → `@/shared/` (see IMPORT_TRANSFORMS)
 * so the export resolves them through the `@` alias it already ships. ONLY
 * dependency-free, browser-safe modules belong here — never server-only shared
 * modules (env, r2-media, page-adapter, github-auth, types with server deps).
 * color-tokens.ts is pure data (no imports); image-variants.ts is pure
 * URL/string helpers (no imports) used by image-cdn.ts; session-reminders.ts is pure
 * Intl time-zone math + bookmark keys (no imports) used by schedule.ts and bookmark-sync.ts;
 * app-plugins.ts (the plugin contract, no imports) and app-identity.ts (relative imports of
 * css-color.ts + plain-text.ts, collected alongside) are used by app-config.ts;
 * plain-text.ts is also re-exported by rich-text.ts.
 */
export function collectSharedRegistryFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];

  for (const name of EXPORT_MANIFEST.sharedRegistryFiles) {
    const fullPath = resolveManifestPath(projectRoot, "sharedRegistryFiles", `server/shared/${name}`);
    try {
      let content = readFileSync(fullPath, "utf8");
      content = applyImportTransforms(content);
      files.push({ path: `src/shared/${name}`, content, encoding: "utf8" });
    } catch (error) {
      throw new Error(`failed to read shared registry file "${fullPath}"`, { cause: error });
    }
  }

  return files;
}

/**
 * Collect constant files — recursively scans src/constants/
 */
export function collectConstantFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  const constantsDir = join(projectRoot, "src/constants");
  const srcDir = join(projectRoot, "src");
  const collected = collectFilesRecursive(constantsDir, srcDir);

  for (const { relativePath, absolutePath } of collected) {
    try {
      let content = readFileSync(absolutePath, "utf8");
      content = applyImportTransforms(content);
      files.push({ path: `src/${relativePath}`, content, encoding: "utf8" });
    } catch (error) {
      throw new Error(`failed to read constant file "${absolutePath}"`, { cause: error });
    }
  }

  return files;
}

/**
 * Collect shared component files — recursively scans src/components/shared/
 */
export function collectSharedComponentFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  const sharedDir = join(projectRoot, "src/components/shared");
  const srcDir = join(projectRoot, "src");
  const collected = collectFilesRecursive(sharedDir, srcDir);

  for (const { relativePath, absolutePath } of collected) {
    try {
      let content = readFileSync(absolutePath, "utf8");
      content = applyImportTransforms(content);
      files.push({ path: `src/${relativePath}`, content, encoding: "utf8" });
    } catch (error) {
      throw new Error(`failed to read shared component file "${absolutePath}"`, { cause: error });
    }
  }

  return files;
}

/**
 * Collect hook files — recursively scans src/hooks/public/, applying
 * `EXPORT_MANIFEST.hookSwaps` (empty today).
 */
export function collectHookFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  const hooksPublicDir = join(projectRoot, "src/hooks/public");
  const srcDir = join(projectRoot, "src");
  const collected = collectFilesRecursive(hooksPublicDir, srcDir);

  for (const { relativePath, absolutePath } of collected) {
    try {
      if (EXPORT_MANIFEST.hookSwaps.some((swap) => swap.sourceRelative === relativePath)) continue;

      let content = readFileSync(absolutePath, "utf8");
      content = applyImportTransforms(content);
      files.push({ path: `src/${relativePath}`, content, encoding: "utf8" });
    } catch (error) {
      throw new Error(`failed to read hook file "${absolutePath}"`, { cause: error });
    }
  }

  for (const swap of EXPORT_MANIFEST.hookSwaps) {
    // Fail loudly: a missing replacement means the ORIGINAL hook was skipped
    // above and nothing took its place, so the export would ship a dangling
    // import that only surfaces at deploy-time build.
    const replacementPath = resolveManifestPath(
      projectRoot,
      `hookSwaps["${swap.sourceRelative}"].replacement`,
      swap.replacement,
    );
    let content = readFileSync(replacementPath, "utf8");
    content = applyImportTransforms(content);
    if (swap.renameFrom && swap.renameTo) {
      content = content.replaceAll(swap.renameFrom, swap.renameTo);
    }
    files.push({ path: swap.output, content, encoding: "utf8" });
  }

  return files;
}

/**
 * Collect type definition files
 */
export function collectTypeFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];

  // v2 keeps all shared types in the barrel src/types/index.ts (+ any other
  // .ts files in src/types/). Collect every .ts file under src/types/.
  const typesDir = join(projectRoot, "src/types");
  const collected = collectFilesRecursive(typesDir, join(projectRoot, "src"));

  for (const { relativePath, absolutePath } of collected) {
    try {
      let content = readFileSync(absolutePath, "utf8");
      content = applyImportTransforms(content);
      files.push({ path: `src/${relativePath}`, content, encoding: "utf8" });
    } catch (error) {
      throw new Error(`failed to read type file "${absolutePath}"`, { cause: error });
    }
  }

  const viteEnvPath = join(projectRoot, "src/vite-env.d.ts");
  if (existsSync(viteEnvPath)) {
    try {
      const content = readFileSync(viteEnvPath, "utf8");
      files.push({ path: "src/vite-env.d.ts", content, encoding: "utf8" });
    } catch (error) {
      throw new Error(`failed to read vite-env.d.ts at "${viteEnvPath}"`, { cause: error });
    }
  } else {
    files.push({
      path: "src/vite-env.d.ts",
      content: '/// <reference types="vite/client" />\n',
      encoding: "utf8",
    });
  }

  return files;
}

/**
 * Collect static branding assets — base64 encoded binary files
 */
export function collectStaticAssets(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];

  for (const asset of EXPORT_MANIFEST.staticAssets) {
    const fullPath = resolveManifestPath(projectRoot, "staticAssets", asset.source);
    try {
      const content = readFileSync(fullPath);
      files.push({
        path: asset.output,
        content: content.toString("base64"),
        encoding: "base64",
      });
    } catch (error) {
      throw new Error(`failed to read static asset "${fullPath}"`, { cause: error });
    }
  }

  return files;
}

/**
 * Collect font assets — base64 encoded binary font files from public/fonts/.
 * src/index.css references these via @font-face (e.g. /fonts/Unbounded-VariableFont.ttf),
 * so they must be bundled or the export falls back to system fonts.
 */
export function collectFontAssets(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  const fontsDir = join(projectRoot, "public/fonts");

  if (!existsSync(fontsDir)) return files;

  const collected = collectFilesRecursive(fontsDir, fontsDir, [
    ".ttf",
    ".woff",
    ".woff2",
  ]);

  for (const { relativePath, absolutePath } of collected) {
    try {
      const content = readFileSync(absolutePath);
      files.push({
        path: `public/fonts/${relativePath}`,
        content: content.toString("base64"),
        encoding: "base64",
      });
    } catch (error) {
      throw new Error(`failed to read font asset "${absolutePath}"`, { cause: error });
    }
  }

  return files;
}
