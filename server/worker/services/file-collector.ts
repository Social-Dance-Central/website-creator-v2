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

const ROOT_COMPONENT_FILES = [
  "src/components/PublicLanding.tsx",
  "src/components/SectionPageContent.tsx",
];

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

  const typeFiles = ["src/types/page.ts", "src/types/blog.ts"];

  for (const typeFile of typeFiles) {
    const fullPath = join(projectRoot, typeFile);
    if (existsSync(fullPath)) {
      try {
        const content = readFileSync(fullPath, "utf8");
        files.push({ path: typeFile, content, encoding: "utf8" });
      } catch (error) {
        console.warn(`Failed to read type file: ${fullPath}`, error);
      }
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
