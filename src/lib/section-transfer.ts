/**
 * Client-side section JSON export/import utilities.
 * Pure functions — no side effects, no network calls.
 */

import { parseSection } from "@/schemas/section";
import { positionalSectionItemIds } from "@shared/page-normalization";
import type { Section } from "@/types";

/** Loosely-typed raw section (pre-validation). Values come straight from JSON. */
export type RawSection = Record<string, unknown>;

export interface SectionExportPayload {
  version: 1;
  sections: Section[];
}

/**
 * Serialize sections to a pretty-printed JSON string.
 */
export function exportSectionsToJson(sections: Section[]): string {
  const payload: SectionExportPayload = {
    version: 1,
    sections,
  };
  return JSON.stringify(payload, null, 2);
}

/** Reference fields that point at another section's id. */
const REFERENCE_FIELDS = ["hidden_parent_id", "parent_section_id"] as const;

/** Recursively sort object keys so equal structures normalize identically. */
function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return Object.keys(obj)
      .sort()
      .reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = sortDeep(obj[k]);
        return acc;
      }, {});
  }
  return value;
}

/** Section fields excluded from the content fingerprint (see sectionContentKey). */
const CONTENT_KEY_OMIT = new Set<string>(["id", "sort_order", ...REFERENCE_FIELDS]);

/**
 * Stable fingerprint of a section's meaningful content — everything EXCEPT its
 * `id`, `sort_order`, and reference fields (`hidden_parent_id`,
 * `parent_section_id`). Ids and references are regenerated on every import
 * (`remapReferencesWithIdMap`), so they legitimately differ between copies and
 * must not defeat de-duplication. Two sections with the same fingerprint are the
 * "same" section for import de-dup purposes.
 */
export function sectionContentKey(section: Section): string {
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(section as Record<string, unknown>)) {
    if (!CONTENT_KEY_OMIT.has(k)) rest[k] = v;
  }
  return JSON.stringify(sortDeep(rest));
}

/**
 * Drop imported sections whose content already exists on the page. The Sections
 * importer ADDS sections to the current page (unlike the full-page importer,
 * which replaces), so without this guard re-importing an export of the same page
 * clones every section with fresh ids and balloons the list on each run. Ids and
 * `sort_order` are ignored (imports always carry fresh ids); only content is
 * compared. Returns the accepted sections and the number skipped.
 */
export function dedupeImportedSections(
  imported: Section[],
  existing: Section[],
): { accepted: Section[]; skipped: number } {
  const seen = new Set(existing.map(sectionContentKey));
  const accepted: Section[] = [];
  for (const section of imported) {
    const key = sectionContentKey(section);
    if (seen.has(key)) continue;
    seen.add(key);
    accepted.push(section);
  }
  return { accepted, skipped: imported.length - accepted.length };
}

/** Safely coerce an id-like value to a string (never produces "[object Object]"). */
function idToString(v: unknown): string | undefined {
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  return undefined;
}

/**
 * Assign a fresh `crypto.randomUUID()` to every section and rewrite reference
 * fields (`hidden_parent_id`, `parent_section_id`) through the old→new id map
 * so anchor↔child linkage survives re-id-ing. Ids are string-coerced before
 * lookup (older exports may carry numeric ids); references that don't resolve to a known
 * section are dropped. Also returns the old→new id map, so callers can remap id
 * references that live outside the section objects — page-level CTA targets,
 * scroll-to-section buttons, etc.
 */
export function remapReferencesWithIdMap(
  rawSections: RawSection[],
): { sections: RawSection[]; idMap: Map<string, string> } {
  const idMap = new Map<string, string>();
  for (const raw of rawSections) {
    const oldId = idToString(raw.id);
    const newId = crypto.randomUUID();
    if (oldId !== undefined) idMap.set(oldId, newId);
    // Stash the assigned id so the second pass can apply it without recomputing.
    (raw as { __newId?: string }).__newId = newId;
  }

  const sections = rawSections.map((raw) => {
    const next: RawSection = { ...raw };
    next.id = (raw as { __newId?: string }).__newId;
    delete (next as { __newId?: string }).__newId;

    for (const field of REFERENCE_FIELDS) {
      const ref = idToString(next[field]);
      if (ref === undefined) continue;
      next[field] = idMap.get(ref) ?? undefined;
    }
    return next;
  });

  return { sections, idMap };
}

/**
 * Parse + validate a JSON string into Section[].
 *
 * Accepts the v2 native export shape (`{ version, sections }` or a bare array).
 *
 * Every section receives a fresh `id` and reference fields are remapped so
 * page-anchor / sub-page linkage is preserved. `sort_order` is re-indexed from
 * 0 by position. Throws a descriptive Error on invalid JSON or section shape.
 */
export function parseSectionsFromJson(json: string): Section[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("Invalid JSON: file could not be parsed.");
  }

  let rawSections: RawSection[];

  if (Array.isArray(parsed)) {
    rawSections = parsed.filter(
      (s): s is RawSection => s !== null && typeof s === "object",
    );
  } else if (
    parsed !== null &&
    typeof parsed === "object" &&
    "sections" in parsed &&
    Array.isArray((parsed as Record<string, unknown>).sections)
  ) {
    rawSections = ((parsed as Record<string, unknown>).sections as unknown[]).filter(
      (s): s is RawSection => s !== null && typeof s === "object",
    );
  } else {
    throw new Error(
      "Invalid format: expected an array of sections or an object with a \"sections\" array.",
    );
  }

  if (rawSections.length === 0) {
    throw new Error("No sections found in the file.");
  }

  return finalizeSections(rawSections);
}

/**
 * Turn raw (native) section objects into validated Section[]:
 * assigns fresh ids, remaps references, validates each, and re-indexes
 * `sort_order` by position. Throws if any section fails validation. Returns an
 * empty array for empty input (callers decide whether empty is an error).
 *
 * Shared by {@link parseSectionsFromJson} and the full-page importer.
 */
export function finalizeSections(rawSections: RawSection[]): Section[] {
  return finalizeSectionsWithIdMap(rawSections).sections;
}

/**
 * Like {@link finalizeSections} but also returns the old→new section id map,
 * for callers that need to remap id references outside the section objects
 * (page-level CTA targets, scroll-to-section buttons, etc.).
 *
 * Schedule lists (days, rooms, sessions, …) leave with the ids the published app
 * reads (`positionalSectionItemIds`: the stored id trimmed, else `session-3`…). Both
 * importers write straight into the LIVE collab doc, which is never re-hydrated, so
 * an id-less session left without one would keep a positional id that shifts on the
 * next delete or reorder and move visitors' bookmarks to other sessions (ARCH-SCHED-1).
 * Deterministic, so re-importing the same file still de-duplicates.
 */
export function finalizeSectionsWithIdMap(
  rawSections: RawSection[],
): { sections: Section[]; idMap: Map<string, string> } {
  // Assign fresh ids + remap references before validation (the schema requires
  // string ids, and remapping keeps anchor↔child links intact).
  const { sections: remapped, idMap } = remapReferencesWithIdMap(rawSections);

  const results: Section[] = [];
  const errors: string[] = [];

  for (let i = 0; i < remapped.length; i++) {
    // Inject sort_order before validation (the schema requires a number) — the
    // converter/native shapes don't carry it. Re-indexed by emission order.
    const raw: RawSection = { ...remapped[i], sort_order: i };
    try {
      const section = parseSection(raw) as Section;
      const content = positionalSectionItemIds(section.content as Record<string, unknown>);
      results.push(content === section.content ? section : ({ ...section, content } as Section));
    } catch {
      const rawLabel = raw.label;
      const label =
        typeof rawLabel === "string" && rawLabel.length > 0
          ? rawLabel
          : `#${String(i + 1)}`;
      errors.push(`Section ${label}: invalid shape`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Import failed — ${String(errors.length)} invalid section(s): ${errors.join("; ")}`);
  }

  // Re-index sort_order on the validated sections (by emission order).
  return {
    sections: results.map((s, i) => ({ ...s, sort_order: i })),
    idMap,
  };
}
