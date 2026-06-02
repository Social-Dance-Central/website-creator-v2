/**
 * @file server/lib/file-collector.ts
 * @description Collects source files from the filesystem - preserves original paths for parity
 * 
 * KEY PRINCIPLE: Keep the same file paths in both editor and export.
 * This eliminates path transformation bugs entirely.
 */

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, extname } from "node:path";
import type { InMemoryFile } from "../types.js";

/**
 * Static branding assets to include in every export
 * These are bundled to ensure exports are fully self-contained
 */
const STATIC_BRANDING_ASSETS = [
  { source: "public/branding/sdc-symbol.png", output: "public/branding/sdc-symbol.png" },
  { source: "public/branding/sdc-logo.png", output: "public/branding/sdc-logo.png" },
  { source: "public/branding/sdc-favicon.png", output: "public/branding/sdc-favicon.png" },
  { source: "public/branding/flag-ca.png", output: "public/branding/flag-ca.png" },
];

/**
 * Minimal import transforms - only essential swaps, no path rewriting
 */
const IMPORT_TRANSFORMS: [RegExp, string][] = [
  // Supabase clients - remove ANY import from supabase paths for static export
  [/import .+ from ["']@\/integrations\/supabase\/[^"']+["'];?/g,
   '// Supabase client not available in static export'],
  [/import .+ from ["']@\/lib\/supabase\/[^"']+["'];?/g,
   '// Supabase client not available in static export'],
];

/**
 * Apply import transforms to file content
 * Also handles React 19 compatibility fixes
 */
export function applyImportTransforms(content: string): string {
  let transformed = content;
  
  // Fix JSX.Element for React 19 - add import if file uses JSX.Element
  if (transformed.includes("JSX.Element") && !transformed.includes("import type { JSX }")) {
    // Add the import after the first "react" import
    transformed = transformed.replace(
      /(import\s+.*from\s+['"]react['"];?)/,
      '$1\nimport type { JSX } from "react";'
    );
  }
  
  // Apply minimal transforms
  for (const [pattern, replacement] of IMPORT_TRANSFORMS) {
    transformed = transformed.replace(pattern, replacement);
  }
  return transformed;
}

/**
 * Recursively collect all files from a directory
 */
function collectFilesRecursive(
  dir: string,
  baseDir: string,
  extensions: string[] = [".ts", ".tsx"]
): { relativePath: string; absolutePath: string }[] {
  const results: { relativePath: string; absolutePath: string }[] = [];
  
  if (!existsSync(dir)) return results;
  
  const entries = readdirSync(dir);
  
  for (const entry of entries) {
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    
    if (stat.isDirectory()) {
      // Skip test directories and __tests__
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

/**
 * Root-level component files that need to be collected separately
 * (re-exports and standalone components outside of public/)
 */
const ROOT_COMPONENT_FILES = [
  "src/components/PublicLanding.tsx",
  "src/components/SectionPageContent.tsx",
];

/**
 * Component swaps for export - replace editor components with static versions
 */
const COMPONENT_SWAPS: Record<string, string> = {
  "src/components/public/sections/BlogSection.tsx": "src/components/public/sections/BlogSectionExport.tsx",
};

/**
 * Collect public component files - preserves original paths
 * Files stay at src/components/public/... in export
 */
export function collectPublicComponentFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  const componentsDir = join(projectRoot, "src/components/public");
  
  // Collect all files from src/components/public (including seo/ subdirectory)
  const collected = collectFilesRecursive(componentsDir, join(projectRoot, "src"));
  
  for (const { relativePath, absolutePath } of collected) {
    try {
      // Check if this file should be swapped with a static version
      const fullSourcePath = `src/${relativePath}`;
      const swapTarget = COMPONENT_SWAPS[fullSourcePath];
      
      let content: string;
      
      if (swapTarget) {
        // Use the static version instead
        const swapPath = join(projectRoot, swapTarget);
        if (existsSync(swapPath)) {
          content = readFileSync(swapPath, "utf8");
          // For the export versions, inject the blogData import
          content = `import { blogPosts } from "@/data/blogData";\n` + 
            content.replace(/declare const blogPosts: BlogPost\[\];/g, '// blogPosts imported from data');
        } else {
          content = readFileSync(absolutePath, "utf8");
        }
      } else {
        content = readFileSync(absolutePath, "utf8");
      }
      
      content = applyImportTransforms(content);
      
      // KEEP ORIGINAL PATH - no transformation!
      files.push({
        path: `src/${relativePath}`,
        content,
        encoding: "utf8",
      });
    } catch (error) {
      console.warn(`Failed to read: ${absolutePath}`, error);
    }
  }
  
  // Also collect root-level component files (PublicLanding, SectionPageContent)
  for (const filePath of ROOT_COMPONENT_FILES) {
    const fullPath = join(projectRoot, filePath);
    if (existsSync(fullPath)) {
      try {
        let content = readFileSync(fullPath, "utf8");
        content = applyImportTransforms(content);
        files.push({
          path: filePath,
          content,
          encoding: "utf8",
        });
      } catch (error) {
        console.warn(`Failed to read root component: ${fullPath}`, error);
      }
    }
  }
  
  return files;
}

/**
 * Editor-only UI components that should NOT be included in exports
 * These components use dependencies not available in exported sites
 */
const EXCLUDED_UI_COMPONENTS = [
  "sonner-static.tsx",   // Internal swap file, not exported directly
  "calendar-export.tsx", // Internal swap file, not exported directly
];

/**
 * Collect UI component files
 * Replaces sonner.tsx with sonner-static.tsx to remove next-themes dependency
 */
export function collectUIComponentFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  const uiDir = join(projectRoot, "src/components/ui");
  
  const collected = collectFilesRecursive(uiDir, join(projectRoot, "src"));
  
  for (const { relativePath, absolutePath } of collected) {
    try {
      const fileName = relativePath.split("/").pop() || "";
      
      // Skip excluded editor-only components
      if (EXCLUDED_UI_COMPONENTS.includes(fileName)) {
        continue;
      }
      
      // Skip sonner.tsx - we'll use the static version
      if (relativePath.endsWith("sonner.tsx")) {
        // Use the static version instead
        const staticSonnerPath = join(projectRoot, "src/components/ui/sonner-static.tsx");
        if (existsSync(staticSonnerPath)) {
          const content = readFileSync(staticSonnerPath, "utf8");
          files.push({
            path: "src/components/ui/sonner.tsx", // Export as sonner.tsx
            content,
            encoding: "utf8",
          });
        }
        continue;
      }
      
      // Skip calendar.tsx - we'll use the export version (v9-compatible)
      if (relativePath.endsWith("calendar.tsx")) {
        const exportCalendarPath = join(projectRoot, "src/components/ui/calendar-export.tsx");
        if (existsSync(exportCalendarPath)) {
          const content = readFileSync(exportCalendarPath, "utf8");
          files.push({
            path: "src/components/ui/calendar.tsx", // Export as calendar.tsx
            content,
            encoding: "utf8",
          });
        }
        continue;
      }
      
      const content = readFileSync(absolutePath, "utf8");
      // UI components don't need transforms, they're already using correct paths
      files.push({
        path: `src/${relativePath}`,
        content,
        encoding: "utf8",
      });
    } catch (error) {
      console.warn(`Failed to read UI component: ${absolutePath}`, error);
    }
  }
  
  return files;
}

/**
 * Collect lib files needed for export
 * Recursively scans src/lib/public/ — no allowlist needed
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
      files.push({
        path: `src/${relativePath}`,
        content,
        encoding: "utf8",
      });
    } catch (error) {
      console.warn(`Failed to read lib file: ${absolutePath}`, error);
    }
  }

  return files;
}

/**
 * Collect hook files needed for export
 * Recursively scans src/hooks/public/ — no allowlist needed
 * Swaps useFormSubmit with static version (no Supabase dependency)
 */
export function collectHookFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  const hooksPublicDir = join(projectRoot, "src/hooks/public");
  const srcDir = join(projectRoot, "src");

  const collected = collectFilesRecursive(hooksPublicDir, srcDir);

  for (const { relativePath, absolutePath } of collected) {
    try {
      // Skip files replaced by static swaps below
      if (relativePath === "hooks/public/useFormSubmit.ts") continue;
      if (relativePath === "hooks/public/use-mobile.tsx") continue;

      let content = readFileSync(absolutePath, "utf8");
      content = applyImportTransforms(content);
      files.push({
        path: `src/${relativePath}`,
        content,
        encoding: "utf8",
      });
    } catch (error) {
      console.warn(`Failed to read hook file: ${absolutePath}`, error);
    }
  }

  // Use static version of useFormSubmit (no Supabase)
  const staticFormSubmitPath = join(projectRoot, "src/hooks/export-swaps/useFormSubmitStatic.ts");
  if (existsSync(staticFormSubmitPath)) {
    try {
      let content = readFileSync(staticFormSubmitPath, "utf8");
      content = applyImportTransforms(content);
      // Export as useFormSubmit.ts to match imports
      files.push({
        path: "src/hooks/public/useFormSubmit.ts",
        content: content.replace(/useFormSubmitStatic/g, "useFormSubmit"),
        encoding: "utf8",
      });
    } catch (error) {
      console.warn(`Failed to read static form submit hook`, error);
    }
  }

  // Use static version of use-mobile (no PreviewViewportContext)
  const staticMobilePath = join(projectRoot, "src/hooks/export-swaps/use-mobile-static.tsx");
  if (existsSync(staticMobilePath)) {
    try {
      let content = readFileSync(staticMobilePath, "utf8");
      content = applyImportTransforms(content);
      files.push({
        path: "src/hooks/public/use-mobile.tsx",
        content,
        encoding: "utf8",
      });
    } catch (error) {
      console.warn(`Failed to read static use-mobile hook`, error);
    }
  }

  return files;
}

/**
 * Collect type definition files
 */
export function collectTypeFiles(projectRoot: string): InMemoryFile[] {
  const files: InMemoryFile[] = [];
  
  const typeFiles = [
    "src/types/page.ts",
    "src/types/blog.ts",
  ];
  
  for (const typeFile of typeFiles) {
    const fullPath = join(projectRoot, typeFile);
    if (existsSync(fullPath)) {
      try {
        const content = readFileSync(fullPath, "utf8");
        files.push({
          path: typeFile,
          content,
          encoding: "utf8",
        });
      } catch (error) {
        console.warn(`Failed to read type file: ${fullPath}`, error);
      }
    }
  }
  
  // Add vite-env.d.ts for import.meta.env support
  const viteEnvPath = join(projectRoot, "src/vite-env.d.ts");
  if (existsSync(viteEnvPath)) {
    try {
      const content = readFileSync(viteEnvPath, "utf8");
      files.push({
        path: "src/vite-env.d.ts",
        content,
        encoding: "utf8",
      });
    } catch (error) {
      console.warn(`Failed to read vite-env.d.ts`, error);
    }
  } else {
    // Create a minimal vite-env.d.ts if it doesn't exist
    files.push({
      path: "src/vite-env.d.ts",
      content: '/// <reference types="vite/client" />\n',
      encoding: "utf8",
    });
  }
  
  return files;
}

/**
 * Collect static branding assets for export
 * These are binary files (images) that need to be base64 encoded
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
