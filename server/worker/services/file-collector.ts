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

// ── Static assets ─────────────────────────────────────────────────────────────

const STATIC_BRANDING_ASSETS = [
  { source: "public/branding/sdc-symbol.png", output: "public/branding/sdc-symbol.png" },
  { source: "public/branding/sdc-logo.png", output: "public/branding/sdc-logo.png" },
  { source: "public/branding/sdc-favicon.png", output: "public/branding/sdc-favicon.png" },
  // Ship a root /favicon.ico too, so crawlers' implicit /favicon.ico probe returns 200
  // instead of the SPA 404 fallback (the <link rel="icon"> in the <head> is resolved
  // separately, but some crawlers still hit /favicon.ico directly). PNG bytes under an
  // .ico name are accepted by all modern browsers/crawlers.
  { source: "public/branding/sdc-favicon.png", output: "public/favicon.ico" },
];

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

// ── Root-level component files ────────────────────────────────────────────────

const ROOT_COMPONENT_FILES: string[] = [];

// ── Component swaps ───────────────────────────────────────────────────────────

const COMPONENT_SWAPS: Record<string, string> = {
  "src/components/public/sections/BlogSection.tsx":
    "src/components/public/sections/BlogSectionExport.tsx",
};

// ── Excluded UI components ────────────────────────────────────────────────────

const EXCLUDED_UI_COMPONENTS = [
  "sonner-static.tsx",
  "calendar-export.tsx",
];

// ── Public exports ────────────────────────────────────────────────────────────

/**
 * Collect public component files — preserves original paths
 */
export function collectPublicComponentFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  const componentsDir = join(projectRoot, "src/components/public");
  const collected = collectFilesRecursive(componentsDir, join(projectRoot, "src"));

  for (const { relativePath, absolutePath } of collected) {
    try {
      const fullSourcePath = `src/${relativePath}`;
      const swapTarget = COMPONENT_SWAPS[fullSourcePath];

      let content: string;

      if (swapTarget) {
        const swapPath = join(projectRoot, swapTarget);
        if (existsSync(swapPath)) {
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
      console.warn(`Failed to read: ${absolutePath}`, error);
    }
  }

  for (const filePath of ROOT_COMPONENT_FILES) {
    const fullPath = join(projectRoot, filePath);
    if (existsSync(fullPath)) {
      try {
        let content = readFileSync(fullPath, "utf8");
        content = applyImportTransforms(content);
        files.push({ path: filePath, content, encoding: "utf8" });
      } catch (error) {
        console.warn(`Failed to read root component: ${fullPath}`, error);
      }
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
    try {
      const fileName = relativePath.split("/").pop() ?? "";

      if (EXCLUDED_UI_COMPONENTS.includes(fileName)) continue;

      if (relativePath.endsWith("sonner.tsx")) {
        const staticSonnerPath = join(projectRoot, "src/components/ui/sonner-static.tsx");
        if (existsSync(staticSonnerPath)) {
          const content = readFileSync(staticSonnerPath, "utf8");
          files.push({ path: "src/components/ui/sonner.tsx", content, encoding: "utf8" });
        }
        continue;
      }

      if (relativePath.endsWith("calendar.tsx")) {
        const exportCalendarPath = join(projectRoot, "src/components/ui/calendar-export.tsx");
        if (existsSync(exportCalendarPath)) {
          const content = readFileSync(exportCalendarPath, "utf8");
          files.push({ path: "src/components/ui/calendar.tsx", content, encoding: "utf8" });
        }
        continue;
      }

      const content = readFileSync(absolutePath, "utf8");
      files.push({ path: `src/${relativePath}`, content, encoding: "utf8" });
    } catch (error) {
      console.warn(`Failed to read UI component: ${absolutePath}`, error);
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
      console.warn(`Failed to read lib file: ${absolutePath}`, error);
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
const ROOT_LIB_FILES = [
  "src/lib/utils.ts",
  "src/lib/colors.ts",
  "src/lib/logger.ts",
  "src/lib/storage.ts",
  "src/lib/cookie-consent.ts",
  "src/lib/meta-pixel.ts",
  "src/lib/google-tags.ts",
  "src/lib/sanitize.ts",
  "src/lib/section-layout-matrix.ts",
];

/**
 * Collect export-safe root-level lib files (src/lib/*.ts).
 */
export function collectRootLibFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];

  for (const libFile of ROOT_LIB_FILES) {
    const fullPath = join(projectRoot, libFile);
    if (existsSync(fullPath)) {
      try {
        let content = readFileSync(fullPath, "utf8");
        content = applyImportTransforms(content);
        files.push({ path: libFile, content, encoding: "utf8" });
      } catch (error) {
        console.warn(`Failed to read root lib file: ${fullPath}`, error);
      }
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
const ROOT_SCHEMA_FILES = ["src/schemas/button.ts"];

/**
 * Collect export-safe schema files (src/schemas/*.ts) that carry runtime helpers.
 */
export function collectSchemaFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];

  for (const schemaFile of ROOT_SCHEMA_FILES) {
    const fullPath = join(projectRoot, schemaFile);
    if (existsSync(fullPath)) {
      try {
        let content = readFileSync(fullPath, "utf8");
        content = applyImportTransforms(content);
        files.push({ path: schemaFile, content, encoding: "utf8" });
      } catch (error) {
        console.warn(`Failed to read schema file: ${fullPath}`, error);
      }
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
const SHARED_REGISTRY_FILES = ["color-tokens.ts", "image-variants.ts"];

/**
 * Collect frontend-safe server/shared modules, emitting them under src/shared/.
 */
export function collectSharedRegistryFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];

  for (const name of SHARED_REGISTRY_FILES) {
    const fullPath = join(projectRoot, "server/shared", name);
    if (existsSync(fullPath)) {
      try {
        let content = readFileSync(fullPath, "utf8");
        content = applyImportTransforms(content);
        files.push({ path: `src/shared/${name}`, content, encoding: "utf8" });
      } catch (error) {
        console.warn(`Failed to read shared registry file: ${fullPath}`, error);
      }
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
      console.warn(`Failed to read constant file: ${absolutePath}`, error);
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
      console.warn(`Failed to read shared component file: ${absolutePath}`, error);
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
      if (relativePath === "hooks/public/useFormSubmit.ts") continue;
      if (relativePath === "hooks/public/use-mobile.tsx") continue;

      let content = readFileSync(absolutePath, "utf8");
      content = applyImportTransforms(content);
      files.push({ path: `src/${relativePath}`, content, encoding: "utf8" });
    } catch (error) {
      console.warn(`Failed to read hook file: ${absolutePath}`, error);
    }
  }

  const staticFormSubmitPath = join(
    projectRoot,
    "src/hooks/export-swaps/useFormSubmitStatic.ts",
  );
  if (existsSync(staticFormSubmitPath)) {
    try {
      let content = readFileSync(staticFormSubmitPath, "utf8");
      content = applyImportTransforms(content);
      files.push({
        path: "src/hooks/public/useFormSubmit.ts",
        content: content.replace(/useFormSubmitStatic/g, "useFormSubmit"),
        encoding: "utf8",
      });
    } catch (error) {
      console.warn("Failed to read static form submit hook", error);
    }
  }

  const staticMobilePath = join(
    projectRoot,
    "src/hooks/export-swaps/use-mobile-static.tsx",
  );
  if (existsSync(staticMobilePath)) {
    try {
      let content = readFileSync(staticMobilePath, "utf8");
      content = applyImportTransforms(content);
      files.push({ path: "src/hooks/public/use-mobile.tsx", content, encoding: "utf8" });
    } catch (error) {
      console.warn("Failed to read static use-mobile hook", error);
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
      console.warn(`Failed to read type file: ${absolutePath}`, error);
    }
  }

  const viteEnvPath = join(projectRoot, "src/vite-env.d.ts");
  if (existsSync(viteEnvPath)) {
    try {
      const content = readFileSync(viteEnvPath, "utf8");
      files.push({ path: "src/vite-env.d.ts", content, encoding: "utf8" });
    } catch (error) {
      console.warn("Failed to read vite-env.d.ts", error);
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

  for (const asset of STATIC_BRANDING_ASSETS) {
    const fullPath = join(projectRoot, asset.source);
    if (existsSync(fullPath)) {
      try {
        const content = readFileSync(fullPath);
        files.push({
          path: asset.output,
          content: content.toString("base64"),
          encoding: "base64",
        });
      } catch (error) {
        console.warn(`Failed to read static asset: ${fullPath}`, error);
      }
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
      console.warn(`Failed to read font asset: ${absolutePath}`, error);
    }
  }

  return files;
}
