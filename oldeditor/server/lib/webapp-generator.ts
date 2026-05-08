/**
 * @file server/lib/webapp-generator.ts
 * @description Core logic for generating a complete Vite webapp from page data
 */

import { join } from "node:path";
import { readFileSync, existsSync } from "node:fs";
import type { GenerateWebappInput, GenerateWebappOutput, InMemoryFile, DiskFile } from "../types.js";
import { isR2Available } from "./r2.js";
import { createExportDir } from "./export-cache.js";
import {
  collectPublicComponentFiles,
  collectUIComponentFiles,
  collectLibFiles,
  collectHookFiles,
  collectTypeFiles,
  collectStaticAssets,
} from "./file-collector.js";
import { embedMedia } from "./media-embedder.js";
import {
  PACKAGE_JSON,
  RAILPACK_JSON,
  VITE_CONFIG,
  TSCONFIG,
  TSCONFIG_NODE,
  POSTCSS_CONFIG,
  TAILWIND_CONFIG,
  SERVER_JS,
  MAIN_TSX,
  INDEX_PAGE,
  SECTION_PAGE,
  NOT_FOUND_PAGE,
  BLOG_PAGE,
  BLOG_POST_PAGE,
  SITE_CONFIG,
  generateIndexHtml,
  generateAppTsx,
  generateSitemapXml,
  generateRobotsTxt,
} from "../templates/scaffold.js";

/**
 * Get the project root directory
 */
function getProjectRoot(): string {
  // In development, we're in the project root
  // In production, we may need to adjust this
  return process.cwd();
}

/**
 * Recursively sanitize data for export - convert ALL null values to undefined
 * for TypeScript compatibility, and remove undefined entries from objects
 */
export function sanitizeForExport(obj: unknown): unknown {
  if (obj === null) {
    return undefined;
  }
  if (Array.isArray(obj)) {
    return obj.map(sanitizeForExport);
  }
  if (typeof obj === "object" && obj !== null) {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      const sanitized = sanitizeForExport(value);
      if (sanitized !== undefined) {
        result[key] = sanitized;
      }
    }
    return result;
  }
  return obj;
}

/**
 * Extract child pages from sections with navigation_mode === 'page'
 */
export function extractChildPages(pageData: Record<string, unknown>): Array<{ id: number; slug: string; title: string; label: string; section: unknown }> {
  console.log("[extractChildPages] Starting extraction...");
  
  const sections = pageData.sections as Array<Record<string, unknown>> | undefined;
  
  if (!sections) {
    console.log("[extractChildPages] No sections array found");
    return [];
  }
  
  console.log("[extractChildPages] Total sections:", sections.length);
  
  // Log sections with navigation_mode set
  const navModeSections = sections.filter(s => s.navigation_mode);
  console.log("[extractChildPages] Sections with navigation_mode:", 
    navModeSections.map(s => ({
      label: s.label,
      navigation_mode: s.navigation_mode,
      page_slug: s.page_slug,
      show: s.show
    }))
  );
  
  const childPages = sections
    .filter(s => (s.navigation_mode === "page" || (s.navigation_mode === "hidden" && s.hidden_location === "page")) && s.page_slug && s.show !== false)
    .map(section => {
      const title = String(section.label || (section.content as Record<string, unknown>)?.title || "Page");
      return {
        id: Number(section.id),
        slug: String(section.page_slug),
        title,
        label: title,
        section,
      };
    });
  
  console.log("[extractChildPages] Extracted child pages:", childPages.map(p => p.slug));
  
  return childPages;
}

/**
 * Generate pageData.ts file with the actual page data, including child_pages
 * Note: child_pages should already be extracted and included in pageData before calling this
 */
function generatePageDataFile(pageData: Record<string, unknown>): InMemoryFile {
  // child_pages should already be included from extractChildPages called earlier
  const sanitized = sanitizeForExport(pageData) as Record<string, unknown>;
  const content = `// Auto-generated - do not edit
import type { Page } from "@/types/page";

export const pageData: Page = ${JSON.stringify(sanitized, null, 2)} as Page;
`;
  
  return {
    path: "src/data/pageData.ts",
    content,
    encoding: "utf8",
  };
}

/**
 * Generate blogData.ts file with the actual blog data
 */
function generateBlogDataFile(blogData: Array<Record<string, unknown>>): InMemoryFile {
  // Sanitize blog data as well
  const sanitized = blogData.map(post => sanitizeForExport(post));
  const content = `// Auto-generated - do not edit
import type { BlogPost } from "@/types/blog";

export const blogPosts: BlogPost[] = ${JSON.stringify(sanitized, null, 2)} as BlogPost[];

// Alias for backwards compatibility
export const blogData = blogPosts;
`;
  
  return {
    path: "src/data/blogData.ts",
    content,
    encoding: "utf8",
  };
}

/**
 * Copy and transform index.css from the source project
 */
function collectIndexCss(projectRoot: string): InMemoryFile | null {
  const cssPath = join(projectRoot, "src/index.css");
  if (existsSync(cssPath)) {
    const content = readFileSync(cssPath, "utf8");
    return {
      path: "src/index.css",
      content,
      encoding: "utf8",
    };
  }
  return null;
}


/**
 * Main webapp generator function
 */
export async function generateWebapp(input: GenerateWebappInput, exportId: string): Promise<GenerateWebappOutput> {
  const files: InMemoryFile[] = [];
  const errors: string[] = [];
  const projectRoot = getProjectRoot();
  const exportDir = createExportDir(exportId);
  
  console.log(`[webapp-generator] Starting generation from ${projectRoot}`);
  
  try {
    // ============================================
    // STEP 1: Add static scaffold files
    // ============================================
    console.log("[webapp-generator] Step 1: Adding scaffold files...");
    
    files.push(
      { path: "package.json", content: PACKAGE_JSON, encoding: "utf8" },
      { path: "railpack.json", content: RAILPACK_JSON, encoding: "utf8" },
      { path: "vite.config.ts", content: VITE_CONFIG, encoding: "utf8" },
      { path: "tsconfig.json", content: TSCONFIG, encoding: "utf8" },
      { path: "tsconfig.node.json", content: TSCONFIG_NODE, encoding: "utf8" },
      { path: "postcss.config.js", content: POSTCSS_CONFIG, encoding: "utf8" },
      { path: "tailwind.config.ts", content: TAILWIND_CONFIG, encoding: "utf8" },
      { path: "server.js", content: SERVER_JS, encoding: "utf8" },
      { path: "src/main.tsx", content: MAIN_TSX, encoding: "utf8" },
      { path: "src/lib/site-config.ts", content: SITE_CONFIG, encoding: "utf8" },
    );
    
    // ============================================
    // STEP 2: Process media - download and rewrite URLs
    // ============================================
    let rewrittenPageData: Record<string, unknown>;
    let rewrittenBlogData: Array<Record<string, unknown>>;
    let mediaFiles: DiskFile[] = [];

    if (isR2Available()) {
      // R2 path: images already have R2 CDN URLs from editor upload.
      // No media download needed — just pass through page data as-is.
      console.log("[webapp-generator] Step 2: R2 configured — skipping media download");
      rewrittenPageData = input.pageData;
      rewrittenBlogData = input.blogData || [];
      // No mediaFiles — images served from R2 CDN
    } else {
      // Fallback: download media to disk (for dev/testing without R2)
      console.log("[webapp-generator] Step 2: Processing media (disk fallback)...");
      const embedResult = await embedMedia(input.pageData, input.blogData || [], exportDir);
      rewrittenPageData = embedResult.rewrittenPageData;
      rewrittenBlogData = embedResult.rewrittenBlogData;
      mediaFiles = embedResult.mediaFiles;
      errors.push(...embedResult.errors);
    }
    
    // ============================================
    // STEP 2b: Extract child_pages BEFORE generating sitemap/data
    // This ensures sitemap includes all child pages
    // ============================================
    console.log("[webapp-generator] Step 2b: Extracting child pages...");
    
    const childPages = extractChildPages(rewrittenPageData);
    const pageDataWithChildren = {
      ...rewrittenPageData,
      child_pages: childPages,
    };
    console.log(`  - Found ${childPages.length} child pages: ${childPages.map(p => p.slug).join(", ") || "(none)"}`);
    
    // ============================================
    // STEP 3: Generate data files with rewritten URLs
    // ============================================
    console.log("[webapp-generator] Step 3: Generating data files...");
    
    // generatePageDataFile expects raw data and extracts child_pages itself,
    // but we already did it - so we pass pageDataWithChildren which has child_pages
    files.push(generatePageDataFile(pageDataWithChildren));
    files.push(generateBlogDataFile(rewrittenBlogData));
    
    // ============================================
    // STEP 4: Generate index.html with SEO
    // ============================================
    console.log("[webapp-generator] Step 4: Generating index.html...");
    
    const indexHtml = generateIndexHtml(pageDataWithChildren, input.siteConfig);
    files.push({ path: "index.html", content: indexHtml, encoding: "utf8" });
    
    // ============================================
    // STEP 4b: Generate sitemap.xml and robots.txt
    // ============================================
    console.log("[webapp-generator] Step 4b: Generating sitemap.xml and robots.txt...");
    
    // Pass pageDataWithChildren which now includes child_pages for sitemap
    const sitemapXml = generateSitemapXml(pageDataWithChildren, rewrittenBlogData);
    if (sitemapXml) {
      files.push({ path: "public/sitemap.xml", content: sitemapXml, encoding: "utf8" });
      console.log("  - Generated sitemap.xml");
    }
    
    const robotsTxt = generateRobotsTxt(pageDataWithChildren);
    files.push({ path: "public/robots.txt", content: robotsTxt, encoding: "utf8" });
    console.log("  - Generated robots.txt");
    
    // ============================================
    // STEP 5: Generate App.tsx and pages
    // ============================================
    console.log("[webapp-generator] Step 5: Generating App and pages...");
    
    const hasBlog = (input.blogData?.length || 0) > 0;
    const appTsx = generateAppTsx(rewrittenPageData, hasBlog);
    files.push({ path: "src/App.tsx", content: appTsx, encoding: "utf8" });
    files.push({ path: "src/pages/Index.tsx", content: INDEX_PAGE, encoding: "utf8" });
    files.push({ path: "src/pages/SectionPage.tsx", content: SECTION_PAGE, encoding: "utf8" });
    files.push({ path: "src/pages/NotFound.tsx", content: NOT_FOUND_PAGE, encoding: "utf8" });
    
    if (hasBlog) {
      files.push({ path: "src/pages/Blog.tsx", content: BLOG_PAGE, encoding: "utf8" });
      files.push({ path: "src/pages/BlogPost.tsx", content: BLOG_POST_PAGE, encoding: "utf8" });
    }
    
    // ============================================
    // STEP 6: Copy component files from filesystem
    // ============================================
    console.log("[webapp-generator] Step 6: Collecting component files...");
    
    const publicComponents = collectPublicComponentFiles(projectRoot);
    files.push(...publicComponents);
    console.log(`  - Collected ${publicComponents.length} public components`);
    
    const uiComponents = collectUIComponentFiles(projectRoot);
    files.push(...uiComponents);
    console.log(`  - Collected ${uiComponents.length} UI components`);
    
    // ============================================
    // STEP 7: Copy lib files
    // ============================================
    console.log("[webapp-generator] Step 7: Collecting lib files...");
    
    const libFiles = collectLibFiles(projectRoot);
    files.push(...libFiles);
    console.log(`  - Collected ${libFiles.length} lib files`);
    
    // ============================================
    // STEP 8: Copy hook files
    // ============================================
    console.log("[webapp-generator] Step 8: Collecting hook files...");
    
    const hookFiles = collectHookFiles(projectRoot);
    files.push(...hookFiles);
    console.log(`  - Collected ${hookFiles.length} hook files`);
    
    // ============================================
    // STEP 9: Copy type files
    // ============================================
    console.log("[webapp-generator] Step 9: Collecting type files...");
    
    const typeFiles = collectTypeFiles(projectRoot);
    files.push(...typeFiles);
    console.log(`  - Collected ${typeFiles.length} type files`);
    
    // ============================================
    // STEP 10: Copy index.css
    // ============================================
    console.log("[webapp-generator] Step 10: Copying index.css...");
    
    const indexCss = collectIndexCss(projectRoot);
    if (indexCss) {
      files.push(indexCss);
    }
    
    // ============================================
    // STEP 11: Collect static branding assets
    // ============================================
    console.log("[webapp-generator] Step 11: Collecting static branding assets...");
    
    const staticAssets = collectStaticAssets(projectRoot);
    files.push(...staticAssets);
    console.log(`  - Collected ${staticAssets.length} branding assets`);
    
    // ============================================
    // STEP 12: Filter out blocked files
    // ============================================
    console.log("[webapp-generator] Step 12: Filtering blocked files...");
    
    const BLOCKED_FILES = [
      "src/hooks/index.tsx",
      "src/hooks/index.ts",
    ];
    
    // Debug: log any hooks/index files that exist
    const hooksIndexFiles = files.filter(f => f.path.includes("hooks/index"));
    if (hooksIndexFiles.length > 0) {
      console.log("[webapp-generator] Found hooks/index files to filter:", hooksIndexFiles.map(f => f.path));
    }
    
    const filteredFiles = files.filter(f => {
      if (BLOCKED_FILES.includes(f.path)) {
        console.log("[webapp-generator] BLOCKING file:", f.path);
        return false;
      }
      return true;
    });
    
    // ============================================
    // DONE
    // ============================================
    console.log(`[webapp-generator] Complete: ${filteredFiles.length} files, ${mediaFiles.length} media files`);
    
    return {
      success: true,
      files: filteredFiles,
      mediaFiles,
      errors: errors.length > 0 ? errors : undefined,
    };
    
  } catch (error) {
    console.error("[webapp-generator] Fatal error:", error);
    return {
      success: false,
      files: [],
      mediaFiles: [],
      errors: [error instanceof Error ? error.message : String(error)],
    };
  }
}
