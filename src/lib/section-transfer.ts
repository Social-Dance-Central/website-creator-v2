/**
 * Client-side section JSON export/import utilities.
 * Pure functions — no side effects, no network calls.
 */

import { parseSection } from "@/schemas/section";
import type { Section } from "@/types";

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

/**
 * Parse + validate a JSON string into Section[].
 * Assigns a fresh `id` (crypto.randomUUID()) to every section and
 * re-indexes `sort_order` starting from 0.
 * Throws a descriptive Error on invalid JSON or invalid section shape.
 */
export function parseSectionsFromJson(json: string): Section[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("Invalid JSON: file could not be parsed.");
  }

  let rawSections: unknown[];

  if (Array.isArray(parsed)) {
    rawSections = parsed;
  } else if (
    parsed !== null &&
    typeof parsed === "object" &&
    "sections" in parsed &&
    Array.isArray((parsed as Record<string, unknown>).sections)
  ) {
    rawSections = (parsed as Record<string, unknown>).sections as unknown[];
  } else {
    throw new Error(
      "Invalid format: expected an array of sections or an object with a \"sections\" array.",
    );
  }

  if (rawSections.length === 0) {
    throw new Error("No sections found in the file.");
  }

  const results: Section[] = [];
  const errors: string[] = [];

  for (let i = 0; i < rawSections.length; i++) {
    const raw = rawSections[i];
    // Assign a fresh id before validation so the schema (which requires id: string) passes.
    const withFreshId =
      raw !== null && typeof raw === "object"
        ? { ...(raw as Record<string, unknown>), id: crypto.randomUUID(), sort_order: i }
        : raw;
    try {
      const section = parseSection(withFreshId);
      results.push(section as Section);
    } catch {
      const label =
        raw !== null && typeof raw === "object" && "label" in (raw as Record<string, unknown>)
          ? String((raw as Record<string, unknown>).label)
          : `#${String(i + 1)}`;
      errors.push(`Section ${label}: invalid shape`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Import failed — ${String(errors.length)} invalid section(s): ${errors.join("; ")}`);
  }

  // Re-index sort_order on the validated sections (parseSection may not preserve it)
  return results.map((s, i) => ({ ...s, sort_order: i }));
}
