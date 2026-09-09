/**
 * @file server/worker/services/file-collector.ts
 * @description Collects source files from the filesystem for static export
 *
 * Ported from oldeditor/server/lib/file-collector.ts.
 * KEY PRINCIPLE: Keep the same file paths in both editor and export.
 */

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, extname } from "node:path";
import type { InMemoryFile } from "../../shared/types.js";
import { EXPORT_MANIFEST } from "../config/export-manifest.js";
import { getLogger } from "../../shared/logger.js";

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

// ── Manifest path resolution ──────────────────────────────────────────────────

/**
 * Resolve a path declared in EXPORT_MANIFEST, failing loudly when it is missing.
 *
 * Manifest entries are a hand-maintained allowlist; a dangling path means an
 * export exception that silently stopped applying (a swap that never swaps, a
 * root file that never ships). Skipping it produces a subtly wrong site at
 * deploy time, so the collector throws instead and names the offending key.
 *
 * Convention-based recursive directories are NOT routed through here — a public
 * directory that happens to be empty is legitimate.
 */
function resolveManifestPath(
  projectRoot: string,
  manifestKey: string,
  relativePath: string,
): string {
  const fullPath = join(projectRoot, relativePath);
  if (!existsSync(fullPath)) {
    throw new Error(
      `EXPORT_MANIFEST.${manifestKey} points at a file that does not exist: ` +
        `"${relativePath}" (resolved to ${fullPath}). Restore the file or remove the manifest entry.`,
    );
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
 * Collect public component files — preserves original paths
 */
export function collectPublicComponentFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  const componentsDir = join(projectRoot, "src/components/public");
  const collected = collectFilesRecursive(componentsDir, join(projectRoot, "src"));

  for (const { relativePath, absolutePath } of collected) {
    const fullSourcePath = `src/${relativePath}`;
    const swapTarget = EXPORT_MANIFEST.componentSwaps[fullSourcePath];
    // Resolved outside the try so a dangling manifest path escapes instead of
    // being swallowed by the read-failure warning below.
    const swapPath = swapTarget
      ? resolveManifestPath(projectRoot, `componentSwaps["${fullSourcePath}"]`, swapTarget)
      : undefined;

    try {
      let content: string;

      if (swapPath) {
        content = readFileSync(swapPath, "utf8");
        content =
          `import { blogPosts } from "@/data/blogData";\n` +
          content.replace(
            /declare const blogPosts: BlogPost\[\];/g,
            "// blogPosts imported from data",
          );
      } else {
        content = readFileSync(absolutePath, "utf8");
      }

      content = applyImportTransforms(content);

      files.push({
        path: `src/${relativePath}`,
        content,
        encoding: "utf8",
      });
    } catch (error) {
      getLogger().warn({ err: error, absolutePath }, "failed to read component file");
    }
  }

  for (const filePath of EXPORT_MANIFEST.rootComponentFiles as readonly string[]) {
    const fullPath = resolveManifestPath(projectRoot, "rootComponentFiles", filePath);
    try {
      let content = readFileSync(fullPath, "utf8");
      content = applyImportTransforms(content);
      files.push({ path: filePath, content, encoding: "utf8" });
    } catch (error) {
      getLogger().warn({ err: error, fullPath }, "failed to read root component file");
    }
  }

  return files;
}

/**
 * Collect UI component files — swaps sonner and calendar for static versions
 */
export function collectUIComponentFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  const uiDir = join(projectRoot, "src/components/ui");
  const collected = collectFilesRecursive(uiDir, join(projectRoot, "src"));

  for (const { relativePath, absolutePath } of collected) {
    const fileName = relativePath.split("/").pop() ?? "";

    if ((EXPORT_MANIFEST.excludedUiComponents as readonly string[]).includes(fileName)) continue;

    // Resolved outside the try so a dangling manifest path escapes instead of
    // being swallowed by the read-failure warning below.
    const swapSource = EXPORT_MANIFEST.uiSwaps[fileName];
    const swapPath = swapSource
      ? resolveManifestPath(projectRoot, `uiSwaps["${fileName}"]`, swapSource)
      : undefined;

    try {
      if (swapPath) {
        const swapped = readFileSync(swapPath, "utf8");
        files.push({ path: `src/${relativePath}`, content: swapped, encoding: "utf8" });
        continue;
      }

      const content = readFileSync(absolutePath, "utf8");
      files.push({ path: `src/${relativePath}`, content, encoding: "utf8" });
    } catch (error) {
      getLogger().warn({ err: error, absolutePath }, "failed to read UI component file");
    }
  }

  return files;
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
      getLogger().warn({ err: error, absolutePath }, "failed to read lib file");
    }
  }

  return files;
}

/**
 * Export-safe root-level lib files (in src/lib/, NOT src/lib/public/).
 * Each has been verified to avoid editor-only deps (supabase, zustand, immer,
 * tanstack, @/store, etc.). zod/dompurify are export deps; clsx/tailwind-merge
 * are runtime deps already present in the export.
 */
/**
 * Collect export-safe root-level lib files (src/lib/*.ts).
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
      getLogger().warn({ err: error, fullPath }, "failed to read root lib file");
    }
  }

  return files;
}

/**
 * Export-safe schema files (src/schemas/*.ts). Most schemas are only imported
 * for their TYPES (elided at build), but a few carry pure runtime helpers that
 * exported renderers call. Those must be collected. `button.ts` (shared button
 * config vocabulary + normalizers) is imported at runtime by ButtonSection.
 * Each listed file must be export-safe (zod is an export dep; no editor-only deps).
 */
/**
 * Collect export-safe schema files (src/schemas/*.ts) that carry runtime helpers.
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
      getLogger().warn({ err: error, fullPath }, "failed to read schema file");
    }
  }

  return files;
}

/**
 * Frontend-safe modules from server/shared/ that collected src files import via
 * the `@shared/*` alias. They are emitted under src/shared/ and their imports are
 * rewritten `@shared/` → `@/shared/` (see IMPORT_TRANSFORMS) so the export resolves
 * them through the `@` alias. ONLY dependency-free, browser-safe modules belong
 * here — never server-only shared modules (env, r2-media, page-adapter, github-auth,
 * types with server deps). color-tokens.ts is pure data (no imports);
 * image-variants.ts is pure URL/string helpers (no imports) used by image-cdn.ts.
 */
/**
 * Collect frontend-safe server/shared modules, emitting them under src/shared/.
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
      getLogger().warn({ err: error, fullPath }, "failed to read shared registry file");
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
      getLogger().warn({ err: error, absolutePath }, "failed to read constant file");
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
      getLogger().warn({ err: error, absolutePath }, "failed to read shared component file");
    }
  }

  return files;
}

/**
 * Collect hook files — recursively scans src/hooks/public/, swaps form + mobile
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
      getLogger().warn({ err: error, absolutePath }, "failed to read hook file");
    }
  }

  for (const swap of EXPORT_MANIFEST.hookSwaps) {
    const replacementPath = resolveManifestPath(
      projectRoot,
      `hookSwaps["${swap.sourceRelative}"].replacement`,
      swap.replacement,
    );
    try {
      let content = readFileSync(replacementPath, "utf8");
      content = applyImportTransforms(content);
      if (swap.renameFrom !== undefined && swap.renameTo !== undefined) {
        content = content.replaceAll(swap.renameFrom, swap.renameTo);
      }
      files.push({ path: swap.output, content, encoding: "utf8" });
    } catch (error) {
      getLogger().warn(
        { err: error, replacement: swap.replacement },
        "failed to read hook replacement",
      );
    }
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
      getLogger().warn({ err: error, absolutePath }, "failed to read type file");
    }
  }

  const viteEnvPath = join(projectRoot, "src/vite-env.d.ts");
  if (existsSync(viteEnvPath)) {
    try {
      const content = readFileSync(viteEnvPath, "utf8");
      files.push({ path: "src/vite-env.d.ts", content, encoding: "utf8" });
    } catch (error) {
      getLogger().warn({ err: error }, "failed to read vite-env.d.ts");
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
      getLogger().warn({ err: error, fullPath }, "failed to read static asset");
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
      getLogger().warn({ err: error, absolutePath }, "failed to read font asset");
    }
  }

  return files;
}
