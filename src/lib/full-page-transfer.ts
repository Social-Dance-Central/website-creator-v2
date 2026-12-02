/**
 * Full-page JSON export/import.
 *
 * Lets you download the *entire current page* (settings, hero, colors, fonts,
 * footer, CTAs, sections) plus its blog posts as one JSON file, and import that
 * file back into another page — so a real page can be pulled out of one editor/
 * database and reproduced locally.
 *
 * The importer strips identity/system fields and regenerates section ids so the
 * import applies cleanly onto the *current* page (keeping its id, owner, slug and
 * timestamps).
 *
 * Pure functions — no side effects, no network. Blog posts are returned with
 * fresh ids but their `page_id` is left untouched: the caller must set it to the
 * target page id (and persist them, since blog posts are not part of the page's
 * Y.Doc nor of the projection's `save_full_page_service` payload).
 */

import { pageSchema } from "@/schemas/page";
import { blogPostSchema } from "@/schemas/blog";
import type { BlogPost, Page, Section } from "@/types";
import { finalizeSectionsWithIdMap, type RawSection } from "@/lib/section-transfer";
import { withUniqueBackendIds } from "@/lib/editor/section-backend-ids";
import { serializeFullPageExport } from "@shared/page-adapter";
import { positionalSectionItemIds } from "@shared/page-normalization";

/**
 * Fields never copied from the imported file. Identity / system fields plus
 * `slug` (kept from the current page to avoid clobbering its URL or colliding
 * with another page's unique slug) and `sections` (handled separately).
 */
const SKIP_FIELDS = new Set<string>([
  "id",
  "owner_id",
  "created_at",
  "updated_at",
  "page_views",
  "slug",
  "sections",
]);

/** Page fields holding a section id for "scroll to section" CTAs. */
const CTA_TARGET_FIELDS = ["main_cta_target", "bottom_cta_target", "floating_cta_target"] as const;

export interface FullPageImportResult {
  /** Page-field updates to merge onto the current page (includes `sections`). */
  updates: Partial<Page>;
  /** Number of sections produced. */
  sectionCount: number;
  /** Field names that were present but dropped (unknown to v2 or invalid type). */
  warnings: string[];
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
  return serializeFullPageExport(page, blogPosts);
}

/**
 * Copy every v2-known page field from `raw` into an updates object, skipping
 * identity/system fields ({@link SKIP_FIELDS}) and validating each field
 * independently via `pageSchema.shape` so a single bad field is dropped (added
 * to `warnings`) rather than failing the whole import.
 */
function copyKnownPageFields(
  raw: Record<string, unknown>,
): { updates: Record<string, unknown>; warnings: string[] } {
  const shape = pageSchema.shape as Record<
    string,
    { safeParse: (v: unknown) => { success: boolean; data?: unknown } }
  >;
  const updates: Record<string, unknown> = {};
  const warnings: string[] = [];

  for (const key of Object.keys(shape)) {
    if (SKIP_FIELDS.has(key) || !(key in raw)) continue;
    const validator = shape[key];
    if (!validator) continue;
    const result = validator.safeParse(raw[key]);
    if (result.success) {
      updates[key] = result.data;
    } else {
      warnings.push(key);
    }
  }

  return { updates, warnings };
}

/**
 * Section ids are regenerated on import, so id references that live OUTSIDE the
 * section objects must be remapped or they'd dangle: page-level "scroll to
 * section" CTA targets and section-level button scroll targets. Mutates
 * `updates` and the `button` sections in place.
 */
function remapSectionIdReferences(
  updates: Record<string, unknown>,
  sections: Section[],
  idMap: Map<string, string>,
): void {
  for (const field of CTA_TARGET_FIELDS) {
    const v = updates[field];
    if (typeof v === "string" && idMap.has(v)) updates[field] = idMap.get(v);
  }
  for (const section of sections) {
    if (section.type !== "button") continue;
    const content = section.content as Record<string, unknown>;
    const target = content.buttonTarget;
    if (content.buttonType === "scroll-to-section" && typeof target === "string" && idMap.has(target)) {
      content.buttonTarget = idMap.get(target);
    }
  }
}

/**
 * Section translation overrides are keyed by section id
 * (`translations[locale].sections[sectionId]`). Section ids are regenerated on
 * import, so those keys must be remapped too or every translated section would
 * dangle — an override whose section is missing is an orphan, which the shared
 * payload builder and `save_full_page_service` drop, so the translation would be
 * silently lost. Keys with no entry
 * in `idMap` reference a section that isn't in this import and are DROPPED (never
 * kept as a dangling override). Kept overrides get the schedule ids the app reads
 * ({@link withPositionalItemIds}). Mutates `updates.translations` in place.
 */
function remapTranslationSectionIds(
  updates: Record<string, unknown>,
  idMap: Map<string, string>,
): void {
  const translations = updates.translations;
  if (translations === null || typeof translations !== "object") return;
  for (const locale of Object.values(translations as Record<string, unknown>)) {
    if (locale === null || typeof locale !== "object") continue;
    const sections = (locale as Record<string, unknown>).sections;
    if (sections === null || typeof sections !== "object") continue;
    const remapped: Record<string, unknown> = {};
    for (const [oldId, override] of Object.entries(sections as Record<string, unknown>)) {
      const newId = idMap.get(oldId);
      if (newId !== undefined) remapped[newId] = withPositionalItemIds(override);
    }
    (locale as Record<string, unknown>).sections = remapped;
  }
}

/**
 * A locale's section override with the schedule ids the published app reads for that
 * locale (positional per locale list, like the sections themselves).
 */
function withPositionalItemIds(override: unknown): unknown {
  if (override === null || typeof override !== "object" || Array.isArray(override)) return override;
  const content = (override as Record<string, unknown>).content;
  if (content === null || typeof content !== "object" || Array.isArray(content)) return override;
  const next = positionalSectionItemIds(content as Record<string, unknown>);
  return next === content ? override : { ...(override as Record<string, unknown>), content: next };
}

/**
 * Unwrap a parsed payload into its page object + raw blog posts. Accepts both
 * the wrapped `{ page, blogPosts }` shape and a bare page object.
 */
function unwrapFullPage(parsed: unknown): { page: Record<string, unknown>; blogPosts: unknown[] } {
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
 * Convert a full-page export (JSON string) into page-field updates, sections
 * (with fresh ids + remapped references) and blog posts. Throws on invalid JSON
 * or an unrecognizable shape.
 */
export function convertFullPage(json: string): FullPageImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("Invalid JSON: file could not be parsed.");
  }

  const { page, blogPosts: rawBlogPosts } = unwrapFullPage(parsed);

  // Copy known page fields (identity/system fields skipped, bad fields warned).
  const { updates, warnings } = copyKnownPageFields(page);

  // Sections are already v2-native — assign fresh ids + remap intra-section refs.
  const rawSections = Array.isArray(page.sections) ? (page.sections as RawSection[]) : [];
  const { sections, idMap } = finalizeSectionsWithIdMap(rawSections);

  // Rewrite id references outside the section objects (CTA / button targets)
  // and the section-keyed translation overrides.
  remapSectionIdReferences(updates, sections, idMap);
  remapTranslationSectionIds(updates, idMap);

  // The import replaces the page, so only ids repeated inside the file are a clash: a later
  // poll/survey reusing an earlier one's backend id gets its own (the first keeps it).
  updates.sections = withUniqueBackendIds(sections, []);

  return {
    updates: updates as Partial<Page>,
    sectionCount: sections.length,
    warnings,
    blogPosts: normalizeBlogPosts(rawBlogPosts),
  };
}
