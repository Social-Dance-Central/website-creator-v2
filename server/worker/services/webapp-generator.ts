/**
 * @file server/worker/services/webapp-generator.ts
 * @description Core logic for generating a complete Vite webapp from page data
 *
 * Ported from oldeditor/server/lib/webapp-generator.ts
 */

import { join } from "node:path";
import { readFileSync, existsSync } from "node:fs";
import type { GenerateWebappInput, GenerateWebappOutput, InMemoryFile, DiskFile } from "../../shared/types.js";
import {
  collectPublicComponentFiles,
  collectUIComponentFiles,
  collectLibFiles,
  collectRootLibFiles,
  collectSharedRegistryFiles,
  collectSchemaFiles,
  collectConstantFiles,
  collectSharedComponentFiles,
  collectHookFiles,
  collectTypeFiles,
  collectStaticAssets,
  collectFontAssets,
} from "./file-collector.js";
import { embedMedia } from "./media-embedder.js";
import {
  PACKAGE_JSON,
  RAILPACK_JSON,
  VITE_CONFIG,
  TSCONFIG,
  TSCONFIG_NODE,
  generateServerJs,
  canonicalHostFromUrl,
  MAIN_TSX,
  ENTRY_SERVER_TSX,
  PRERENDER_MJS,
  SITE_CONFIG,
  generateIndexHtml,
  generateAppTsx,
  generateSitemapXml,
  generateRobotsTxt,
  generateLlmsTxt,
  INDEX_PAGE,
  SECTION_PAGE,
  NOT_FOUND_PAGE,
  BLOG_PAGE,
  BLOG_POST_PAGE,
} from "../templates/scaffold.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

function getProjectRoot(): string {
  return process.cwd();
}

/**
 * Recursively sanitize data for export — convert null → undefined,
 * remove undefined entries from objects.
 */
export function sanitizeForExport(obj: unknown): unknown {
  if (obj === null) return undefined;
  if (Array.isArray(obj)) return obj.map(sanitizeForExport);
  if (typeof obj === "object") {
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
 * Extract child pages from sections with navigation_mode === 'page' or
 * navigation_mode === 'hidden' with hidden_location === 'page'.
 */
export function extractChildPages(
  pageData: Record<string, unknown>,
): Array<{ id: number; slug: string; title: string; label: string; noindex: boolean; section: unknown }> {
  console.log("[extractChildPages] Starting extraction...");

  const sections = pageData.sections as Array<Record<string, unknown>> | undefined;

  if (!sections) {
    console.log("[extractChildPages] No sections array found");
    return [];
  }

  console.log("[extractChildPages] Total sections:", sections.length);

  const childPages = sections
    .filter(
      (s) =>
        (s.navigation_mode === "page" ||
          (s.navigation_mode === "hidden" && s.hidden_location === "page")) &&
        s.page_slug &&
        s.show !== false,
    )
    .map((section) => {
      const contentTitle = (section.content as Record<string, unknown> | undefined)?.title;
      const rawTitle =
        typeof section.label === "string" ? section.label :
        typeof contentTitle === "string" ? contentTitle :
        "Page";
      const title = rawTitle;
      // Only honor the per-page noindex when Advanced SEO is enabled. Mirrors
      // isAdvancedSeoEnabled() in src/lib/public/subpage-head.ts (kept inline here
      // because the worker runtime does not import from the client `src/` tree).
      const content = section.content as Record<string, unknown> | undefined;
      const advancedSeo =
        typeof content?.advanced_seo === "boolean"
          ? content.advanced_seo
          : Boolean(content?.seo_title || content?.seo_description || content?.noindex);
      const noindex = advancedSeo && content?.noindex === true;
      return {
        id: Number(section.id),
        slug: String(section.page_slug),
        title,
        label: title,
        noindex,
        section,
      };
    });

  console.log("[extractChildPages] Extracted child pages:", childPages.map((p) => p.slug));

  return childPages;
}

/**
 * Collect the site's configured form-notification recipients — one per form section's
 * `content.notificationEmail`. Baked into the exported server.js as an allowlist so the
 * submit-form handler only ever sends to an address the site owner configured (closing the
 * open-relay hole). Includes per-language overrides for each form section because the public
 * renderer merges translated section content before submitting. Normalized
 * (trimmed/lowercased) and deduped; child-page sections are already part of the sections array.
 */
export function extractFormRecipients(pageData: Record<string, unknown>): string[] {
  const sections = pageData.sections as Array<Record<string, unknown>> | undefined;
  if (!Array.isArray(sections)) return [];

  const recipients = new Set<string>();
  const formSectionIds = new Set<string>();
  const addRecipient = (value: unknown) => {
    if (typeof value === "string" && value.trim()) {
      recipients.add(value.trim().toLowerCase());
    }
  };

  for (const section of sections) {
    if (section.type !== "form") continue;
    const sectionId = section.id;
    if (typeof sectionId === "string" || typeof sectionId === "number") {
      formSectionIds.add(sectionId.toString());
    }
    const content = section.content as Record<string, unknown> | undefined;
    addRecipient(content?.notificationEmail);
  }

  const translations = pageData.translations;
  if (translations && typeof translations === "object" && !Array.isArray(translations)) {
    for (const translation of Object.values(translations)) {
      if (!translation || typeof translation !== "object" || Array.isArray(translation)) continue;
      const translatedSections = (translation as Record<string, unknown>).sections;
      if (!translatedSections || typeof translatedSections !== "object" || Array.isArray(translatedSections)) {
        continue;
      }
      for (const [sectionId, translatedSection] of Object.entries(translatedSections)) {
        if (!formSectionIds.has(sectionId) || !translatedSection || typeof translatedSection !== "object") {
          continue;
        }
        const content = (translatedSection as Record<string, unknown>).content;
        if (content && typeof content === "object" && !Array.isArray(content)) {
          addRecipient((content as Record<string, unknown>).notificationEmail);
        }
      }
    }
  }

  return Array.from(recipients);
}

// ── Data file generators ──────────────────────────────────────────────────────

function generatePageDataFile(pageData: Record<string, unknown>): InMemoryFile {
  const sanitized = sanitizeForExport(pageData) as Record<string, unknown>;
  const content = `// Auto-generated - do not edit
import type { Page } from "@/types";

export const pageData: Page = ${JSON.stringify(sanitized, null, 2)} as Page;
`;
  return { path: "src/data/pageData.ts", content, encoding: "utf8" };
}

function generateBlogDataFile(blogData: Array<Record<string, unknown>>): InMemoryFile {
  const sanitized = blogData.map((post) => sanitizeForExport(post));
  const content = `// Auto-generated - do not edit
import type { BlogPost } from "@/types";

export const blogPosts: BlogPost[] = ${JSON.stringify(sanitized, null, 2)} as BlogPost[];

// Alias for backwards compatibility
export const blogData = blogPosts;
`;
  return { path: "src/data/blogData.ts", content, encoding: "utf8" };
}

function collectIndexCss(projectRoot: string): InMemoryFile | null {
  const cssPath = join(projectRoot, "src/index.css");
  if (existsSync(cssPath)) {
    const content = readFileSync(cssPath, "utf8");
    return { path: "src/index.css", content, encoding: "utf8" };
  }
  return null;
}

// ── R2 availability check ─────────────────────────────────────────────────────

function isR2Available(): boolean {
  return !!(
    process.env.R2_ENDPOINT &&
    process.env.R2_ACCESS_KEY &&
    process.env.R2_SECRET_KEY
  );
}

// ── Main export ───────────────────────────────────────────────────────────────

/**
 * Generate all static site files from page data.
 * Returns in-memory text files and disk-backed media files.
 */
export async function generateWebapp(
  input: GenerateWebappInput,
  exportDir: string,
): Promise<GenerateWebappOutput> {
  const files: InMemoryFile[] = [];
  const errors: string[] = [];
  const projectRoot = getProjectRoot();

  console.log(`[webapp-generator] Starting generation from ${projectRoot}`);

  try {
    // ── Step 1: Scaffold files ────────────────────────────────────────────────
    console.log("[webapp-generator] Step 1: Adding scaffold files...");

    // Bake the canonical host into server.js so it 301-redirects apex↔www onto the
    // single URL the editor's Canonical URL points at (same precedence as index.html:
    // siteConfig.canonicalUrl first, then the page's canonical_url). "" = no redirect.
    const canonicalHost = canonicalHostFromUrl(
      input.siteConfig?.canonicalUrl ?? input.pageData.canonical_url,
    );

    files.push(
      { path: "package.json", content: PACKAGE_JSON, encoding: "utf8" },
      { path: "railpack.json", content: RAILPACK_JSON, encoding: "utf8" },
      { path: "vite.config.ts", content: VITE_CONFIG, encoding: "utf8" },
      { path: "tsconfig.json", content: TSCONFIG, encoding: "utf8" },
      { path: "tsconfig.node.json", content: TSCONFIG_NODE, encoding: "utf8" },
      { path: "src/main.tsx", content: MAIN_TSX, encoding: "utf8" },
      // Static-prerender build inputs: entry-server.tsx is SSR-built and driven by
      // prerender.mjs during `npm run build` to fill #root with real HTML.
      { path: "src/entry-server.tsx", content: ENTRY_SERVER_TSX, encoding: "utf8" },
      { path: "prerender.mjs", content: PRERENDER_MJS, encoding: "utf8" },
      { path: "src/lib/site-config.ts", content: SITE_CONFIG, encoding: "utf8" },
    );

    // ── Step 2: Media ─────────────────────────────────────────────────────────
    let rewrittenPageData: Record<string, unknown>;
    let rewrittenBlogData: Array<Record<string, unknown>>;
    let mediaFiles: DiskFile[] = [];

    if (isR2Available()) {
      console.log("[webapp-generator] Step 2: R2 configured — skipping media download");
      rewrittenPageData = input.pageData;
      rewrittenBlogData = input.blogData ?? [];
    } else {
      console.log("[webapp-generator] Step 2: Processing media (disk fallback)...");
      const embedResult = await embedMedia(input.pageData, input.blogData ?? [], exportDir);
      rewrittenPageData = embedResult.rewrittenPageData;
      rewrittenBlogData = embedResult.rewrittenBlogData;
      mediaFiles = embedResult.mediaFiles;
      errors.push(...embedResult.errors);
    }

    // ── Step 2b: Extract child pages ──────────────────────────────────────────
    console.log("[webapp-generator] Step 2b: Extracting child pages...");

    const childPages = extractChildPages(rewrittenPageData);
    const pageDataWithChildren = { ...rewrittenPageData, child_pages: childPages };
    console.log(
      `  - Found ${childPages.length.toString()} child pages: ${childPages.map((p) => p.slug).join(", ") || "(none)"}`,
    );

    // server.js is generated here (not in Step 1) because its canonical-host redirect
    // must NOT touch noindexed pages — e.g. an ads landing that has to keep serving on
    // its campaign domain (a cross-domain 301 can get the ad rejected). Those paths are
    // derived from the child pages just extracted and baked in as the redirect's default
    // exclude list (still overridable at runtime via the CANONICAL_HOST_EXCLUDE env var).
    const canonicalHostExclude = childPages
      .filter((p) => p.noindex)
      .map((p) => `/${p.slug}`);
    // The submit-form handler will only send to one of these baked-in recipients (from each
    // form section's notificationEmail), so it cannot be abused as an open relay.
    const allowedRecipients = extractFormRecipients(pageDataWithChildren);
    files.push({
      path: "server.js",
      content: generateServerJs(canonicalHost, canonicalHostExclude, allowedRecipients),
      encoding: "utf8",
    });

    // ── Step 3: Data files ────────────────────────────────────────────────────
    console.log("[webapp-generator] Step 3: Generating data files...");

    files.push(generatePageDataFile(pageDataWithChildren));
    files.push(generateBlogDataFile(rewrittenBlogData));

    // ── Step 4: index.html ────────────────────────────────────────────────────
    console.log("[webapp-generator] Step 4: Generating index.html...");

    const indexHtml = generateIndexHtml(pageDataWithChildren, input.siteConfig ?? {});
    files.push({ path: "index.html", content: indexHtml, encoding: "utf8" });

    // ── Step 4b: Sitemap + robots.txt ─────────────────────────────────────────
    console.log("[webapp-generator] Step 4b: Generating sitemap.xml and robots.txt...");

    const sitemapXml = generateSitemapXml(
      pageDataWithChildren,
      rewrittenBlogData,
      input.siteConfig ?? {},
    );
    if (sitemapXml) {
      files.push({ path: "public/sitemap.xml", content: sitemapXml, encoding: "utf8" });
      console.log("  - Generated sitemap.xml");
    }

    const robotsTxt = generateRobotsTxt(pageDataWithChildren, input.siteConfig ?? {});
    files.push({ path: "public/robots.txt", content: robotsTxt, encoding: "utf8" });
    console.log("  - Generated robots.txt");

    const llmsTxt = generateLlmsTxt(pageDataWithChildren, rewrittenBlogData);
    files.push({ path: "public/llms.txt", content: llmsTxt, encoding: "utf8" });
    console.log("  - Generated llms.txt");

    // ── Step 5: App.tsx + pages ───────────────────────────────────────────────
    console.log("[webapp-generator] Step 5: Generating App and pages...");

    const hasBlog = (input.blogData?.length ?? 0) > 0;
    const appTsx = generateAppTsx(rewrittenPageData, hasBlog);
    files.push({ path: "src/App.tsx", content: appTsx, encoding: "utf8" });
    files.push({ path: "src/pages/Index.tsx", content: INDEX_PAGE, encoding: "utf8" });
    files.push({ path: "src/pages/SectionPage.tsx", content: SECTION_PAGE, encoding: "utf8" });
    files.push({ path: "src/pages/NotFound.tsx", content: NOT_FOUND_PAGE, encoding: "utf8" });

    if (hasBlog) {
      files.push({ path: "src/pages/Blog.tsx", content: BLOG_PAGE, encoding: "utf8" });
      files.push({ path: "src/pages/BlogPost.tsx", content: BLOG_POST_PAGE, encoding: "utf8" });
    }

    // ── Step 6: Public components ─────────────────────────────────────────────
    console.log("[webapp-generator] Step 6: Collecting component files...");

    const publicComponents = collectPublicComponentFiles(projectRoot);
    files.push(...publicComponents);
    console.log(`  - Collected ${publicComponents.length.toString()} public components`);

    const uiComponents = collectUIComponentFiles(projectRoot);
    files.push(...uiComponents);
    console.log(`  - Collected ${uiComponents.length.toString()} UI components`);

    const sharedComponents = collectSharedComponentFiles(projectRoot);
    files.push(...sharedComponents);
    console.log(`  - Collected ${sharedComponents.length.toString()} shared components`);

    // ── Step 7: Lib files ─────────────────────────────────────────────────────
    console.log("[webapp-generator] Step 7: Collecting lib files...");

    const libFiles = collectLibFiles(projectRoot);
    files.push(...libFiles);
    console.log(`  - Collected ${libFiles.length.toString()} lib files`);

    const rootLibFiles = collectRootLibFiles(projectRoot);
    files.push(...rootLibFiles);
    console.log(`  - Collected ${rootLibFiles.length.toString()} root lib files`);

    const sharedRegistryFiles = collectSharedRegistryFiles(projectRoot);
    files.push(...sharedRegistryFiles);
    console.log(`  - Collected ${sharedRegistryFiles.length.toString()} shared registry files`);

    const schemaFiles = collectSchemaFiles(projectRoot);
    files.push(...schemaFiles);
    console.log(`  - Collected ${schemaFiles.length.toString()} schema files`);

    const constantFiles = collectConstantFiles(projectRoot);
    files.push(...constantFiles);
    console.log(`  - Collected ${constantFiles.length.toString()} constant files`);

    // ── Step 8: Hook files ────────────────────────────────────────────────────
    console.log("[webapp-generator] Step 8: Collecting hook files...");

    const hookFiles = collectHookFiles(projectRoot);
    files.push(...hookFiles);
    console.log(`  - Collected ${hookFiles.length.toString()} hook files`);

    // ── Step 9: Type files ────────────────────────────────────────────────────
    console.log("[webapp-generator] Step 9: Collecting type files...");

    const typeFiles = collectTypeFiles(projectRoot);
    files.push(...typeFiles);
    console.log(`  - Collected ${typeFiles.length.toString()} type files`);

    // ── Step 10: index.css ────────────────────────────────────────────────────
    console.log("[webapp-generator] Step 10: Copying index.css...");

    const indexCss = collectIndexCss(projectRoot);
    if (indexCss) files.push(indexCss);

    // ── Step 11: Static branding assets ───────────────────────────────────────
    console.log("[webapp-generator] Step 11: Collecting static branding assets...");

    const staticAssets = collectStaticAssets(projectRoot);
    files.push(...staticAssets);
    console.log(`  - Collected ${staticAssets.length.toString()} branding assets`);

    const fontAssets = collectFontAssets(projectRoot);
    files.push(...fontAssets);
    console.log(`  - Collected ${fontAssets.length.toString()} font assets`);

    // ── Step 12: Filter blocked files ─────────────────────────────────────────
    console.log("[webapp-generator] Step 12: Filtering blocked files...");

    const BLOCKED_FILES = ["src/hooks/index.tsx", "src/hooks/index.ts"];

    const filteredFiles = files.filter((f) => {
      if (BLOCKED_FILES.includes(f.path)) {
        console.log("[webapp-generator] BLOCKING file:", f.path);
        return false;
      }
      return true;
    });

    console.log(
      `[webapp-generator] Complete: ${filteredFiles.length.toString()} files, ${mediaFiles.length.toString()} media files`,
    );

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
