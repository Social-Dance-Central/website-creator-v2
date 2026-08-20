/**
 * Full-page import of a legacy v1 page export (the entire `Page` object, i.e.
 * the `page-data.json` payload of a v1 website backup).
 *
 * v2's app `Page` model deliberately mirrors v1's flat field names, so most
 * fields map 1:1. A handful were renamed in v2 (see {@link PAGE_FIELD_RENAMES}).
 * Identity / system fields are never imported — the import applies onto the
 * *current* page, keeping its id, owner, slug and timestamps.
 *
 * Sections are routed through the same v1→v2 converter used by the sections-only
 * importer ({@link convertV1Export} + {@link finalizeSections}), so button+form
 * splits and sub-page linkage work identically.
 *
 * Pure functions — no side effects.
 */

import { pageSchema } from "@/schemas/page";
import type { Page, Section } from "@/types";
import { convertV1Export } from "@/lib/v1-import";
import { finalizeSectionsWithIdMap } from "@/lib/section-transfer";

/** v1 field name → v2 field name (the only fields that were renamed). */
const PAGE_FIELD_RENAMES: Record<string, string> = {
  color_card_background: "color_card",
  color_secondary_text: "color_text_secondary",
  color_footer_background: "color_footer",
  og_image: "seo_image",
};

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

const SECTIONS_ONLY_META = new Set(["exportVersion", "exportDate", "sectionCount", "sections"]);

/** Page fields holding a section id for "scroll to section" CTAs. */
const CTA_TARGET_FIELDS = ["main_cta_target", "bottom_cta_target", "floating_cta_target"] as const;

/**
 * Copy every v2-known page field from `raw` into an updates object, skipping
 * identity/system fields ({@link SKIP_FIELDS}) and validating each field
 * independently via `pageSchema.shape` so a single bad field is dropped (added
 * to `warnings`) rather than failing the whole import. Shared by the v1 and v2
 * full-page importers.
 */
export function copyKnownPageFields(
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
 * `updates` and the `button` sections in place. Shared by the v1 and v2 importers.
 */
export function remapSectionIdReferences(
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
    if (content.buttonType === "scroll" && typeof target === "string" && idMap.has(target)) {
      content.buttonTarget = idMap.get(target);
    }
  }
}

export interface FullPageImportResult {
  /** Page-field updates to merge onto the current page (includes `sections`). */
  updates: Partial<Page>;
  /** Number of v2 sections produced (after v1 splitting). */
  sectionCount: number;
  /** Field names that were present but dropped (unknown to v2 or invalid type). */
  warnings: string[];
}

/**
 * Detect a v1 *full page* export: a non-array object carrying at least one
 * real page-level field (title, colors, hero, fonts, …). A sections-only
 * export (only `exportVersion`/`sectionCount`/`sections`) returns false.
 */
export function isV1FullPage(parsed: unknown): boolean {
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return false;
  }
  const obj = parsed as Record<string, unknown>;
  return Object.keys(pageSchema.shape).some(
    (key) => key in obj && key !== "sections" && !SECTIONS_ONLY_META.has(key),
  );
}

/**
 * Convert a v1 full-page export (JSON string) into page-field updates + sections.
 * Throws on invalid JSON, on a non-full-page shape, or if any section fails
 * validation (via {@link finalizeSections}).
 */
export function convertV1FullPage(json: string): FullPageImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("Invalid JSON: file could not be parsed.");
  }

  if (!isV1FullPage(parsed)) {
    throw new Error(
      "Invalid format: expected a full v1 page export (the page object). For a sections-only file, use the Sections tab → Import.",
    );
  }

  const obj = parsed as Record<string, unknown>;

  // Apply v1→v2 field renames (only when the target isn't already set).
  const raw: Record<string, unknown> = { ...obj };
  for (const [from, to] of Object.entries(PAGE_FIELD_RENAMES)) {
    if (from in raw && !(to in raw)) {
      raw[to] = raw[from];
    }
  }

  // Copy only fields v2 knows, validating each independently so a single bad
  // field is dropped rather than failing the whole import.
  const { updates, warnings } = copyKnownPageFields(raw);

  // Sections: route through the v1 converter (handles button+form splits etc.).
  const rawSections = Array.isArray(raw.sections) ? (raw.sections as unknown[]) : [];
  const { sections, idMap } = finalizeSectionsWithIdMap(
    convertV1Export({ sections: rawSections }),
  );

  // Section ids were regenerated, so id references that live OUTSIDE the section
  // objects must be remapped or they'd dangle.
  remapSectionIdReferences(updates, sections, idMap);

  updates.sections = sections;

  return {
    updates: updates as Partial<Page>,
    sectionCount: sections.length,
    warnings,
  };
}
