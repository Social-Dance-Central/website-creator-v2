/**
 * Full-page v2-native JSON export/import.
 *
 * Lets you download the *entire current page* (settings, hero, colors, fonts,
 * footer, CTAs, sections) plus its blog posts as one JSON file, and import that
 * file back into another page — so a real page can be pulled out of one editor/
 * database and reproduced locally.
 *
 * The importer strips identity/system fields and regenerates section ids exactly
 * like the legacy v1 importer ({@link convertV1FullPage}) — it reuses that
 * module's {@link copyKnownPageFields} / {@link remapSectionIdReferences} helpers
 * — but skips the v1→v2 field renames and section splitting, since v2 sections
 * are already native.
 *
 * {@link importFullPage} auto-detects the format: v2 exports (this module) route
 * through {@link convertV2FullPage}; legacy v1 exports fall back to
 * {@link convertV1FullPage}.
 *
 * Pure functions — no side effects, no network. Blog posts are returned with
 * fresh ids but their `page_id` is left untouched: the caller must set it to the
 * target page id (and persist them, since blog posts don't ride `save_full_page`).
 */

import { blogPostSchema } from "@/schemas/blog";
import type { BlogPost, Page } from "@/types";
import type { RawSection } from "@/lib/v1-import";
import { finalizeSectionsWithIdMap } from "@/lib/section-transfer";
import {
  convertV1FullPage,
  copyKnownPageFields,
  isV1FullPage,
  remapSectionIdReferences,
  type FullPageImportResult,
} from "@/lib/v1-page-import";

/** Discriminator identifying a v2-native full-page export payload. */
export const FULL_PAGE_EXPORT_KIND = "full-page-v2";

export interface FullPageExportPayload {
  version: 1;
  kind: typeof FULL_PAGE_EXPORT_KIND;
  /** The in-memory store `Page` (already includes its `sections`). */
  page: Page;
  blogPosts: BlogPost[];
}

/** {@link FullPageImportResult} plus the blog posts carried by a v2 export. */
export interface FullPageImportOutcome extends FullPageImportResult {
  /**
   * Imported blog posts with fresh `id`s (slugs kept). `page_id` is unchanged —
   * the caller must set it to the target page id before persisting.
   */
  blogPosts: BlogPost[];
}

/**
 * Serialize the current page + blog posts to a pretty-printed JSON string. No
 * sanitization needed — the store `Page` already round-trips through `pageSchema`.
 */
export function exportFullPageToJson(page: Page, blogPosts: BlogPost[]): string {
  const payload: FullPageExportPayload = {
    version: 1,
    kind: FULL_PAGE_EXPORT_KIND,
    page,
    blogPosts,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Detect a v2 full-page export: the wrapped `{ kind: "full-page-v2", page }`
 * shape, or any object carrying a nested `page` object. A bare (unwrapped) page
 * object is intentionally NOT matched here — it's indistinguishable from a v1
 * flat page, so {@link importFullPage} routes it through the v1 path (whose
 * field renames are safe no-ops on v2 data).
 */
export function isV2FullPageExport(parsed: unknown): boolean {
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return false;
  const obj = parsed as Record<string, unknown>;
  if (obj.kind === FULL_PAGE_EXPORT_KIND) return true;
  return obj.page !== null && typeof obj.page === "object" && !Array.isArray(obj.page);
}

/**
 * Unwrap a parsed v2 payload into its page object + raw blog posts. Accepts both
 * the wrapped `{ page, blogPosts }` shape and a bare page object.
 */
function unwrapV2FullPage(parsed: unknown): { page: Record<string, unknown>; blogPosts: unknown[] } {
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(
      "Invalid format: expected a full-page export object. For a sections-only file, use the Sections tab → Import.",
    );
  }
  const obj = parsed as Record<string, unknown>;
  const page =
    obj.page !== null && typeof obj.page === "object" && !Array.isArray(obj.page)
      ? (obj.page as Record<string, unknown>)
      : obj;
  const blogPosts = Array.isArray(obj.blogPosts) ? obj.blogPosts : [];
  return { page, blogPosts };
}

/**
 * Validate exported blog posts and assign each a fresh `id` (keeping its slug).
 * Invalid rows are dropped. `page_id` is preserved for the caller to overwrite.
 */
function normalizeBlogPosts(rawPosts: unknown[]): BlogPost[] {
  const out: BlogPost[] = [];
  for (const raw of rawPosts) {
    const result = blogPostSchema.safeParse(raw);
    if (!result.success) continue;
    out.push({ ...result.data, id: crypto.randomUUID() });
  }
  return out;
}

/**
 * Convert a v2-native full-page export (JSON string) into page-field updates,
 * sections (with fresh ids + remapped references) and blog posts. Throws on
 * invalid JSON or an unrecognizable shape.
 */
export function convertV2FullPage(json: string): FullPageImportOutcome {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("Invalid JSON: file could not be parsed.");
  }

  const { page, blogPosts: rawBlogPosts } = unwrapV2FullPage(parsed);

  // Copy known page fields (identity/system fields skipped, bad fields warned).
  const { updates, warnings } = copyKnownPageFields(page);

  // Sections are already v2-native — assign fresh ids + remap intra-section refs.
  const rawSections = Array.isArray(page.sections) ? (page.sections as RawSection[]) : [];
  const { sections, idMap } = finalizeSectionsWithIdMap(rawSections);

  // Rewrite id references outside the section objects (CTA / button targets).
  remapSectionIdReferences(updates, sections, idMap);

  updates.sections = sections;

  return {
    updates: updates as Partial<Page>,
    sectionCount: sections.length,
    warnings,
    blogPosts: normalizeBlogPosts(rawBlogPosts),
  };
}

/**
 * Unified full-page importer: auto-detects a v2 export vs a legacy v1 export.
 * v1 files carry no blog posts, so `blogPosts` is empty for that path. Throws a
 * descriptive Error on invalid JSON or an unrecognized shape.
 */
export function importFullPage(json: string): FullPageImportOutcome {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("Invalid JSON: file could not be parsed.");
  }

  if (isV2FullPageExport(parsed)) {
    return convertV2FullPage(json);
  }
  if (isV1FullPage(parsed)) {
    return { ...convertV1FullPage(json), blogPosts: [] };
  }
  throw new Error(
    "Invalid format: expected a full-page export (v1 or v2). For a sections-only file, use the Sections tab → Import.",
  );
}
