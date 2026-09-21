/**
 * @file card-background-migration.ts
 * @description App-shape (client) counterpart of the card-background migration in
 * `server/shared/page-adapter.ts`. Historically a card-grid section's
 * `background_*` was painted onto the CARD box; the card/line split moved that to
 * a dedicated `card_background_*` slot. The DB adapter migrates rows loaded from
 * Supabase, but app-shaped sections that arrive another way — JSON import, a
 * page-export re-import — never pass through it. This applies the same idempotent
 * move on already-app-shaped sections so those paths preserve the original look
 * with no manual editing.
 */

import type { Section } from "@/types";

// Card-grid layouts (2/3/4 cards per row). Line backgrounds on these historically
// painted the card itself.
const CARD_GRID_LAYOUTS = new Set(["card-half", "card-third", "card-quarter"]);

/**
 * Move a card-grid section's in-line `background_*` into `card_background_*`,
 * resetting the line background to default. Idempotent (skips once
 * `card_background_type` is set) and a no-op for non-card-grid layouts or sections
 * with no real background. Single-`card` / `full-width` layouts are never touched.
 */
export function migrateAppSectionCardBackground(section: Section): Section {
  if (!CARD_GRID_LAYOUTS.has(section.layout)) return section;
  const s = section as Section & Record<string, unknown>;
  if (s.card_background_type != null) return section;
  const bt = s.background_type;
  if (!bt || bt === "default") return section;
  return {
    ...section,
    card_background_type: bt,
    card_background_color: s.background_color,
    card_background_image: s.background_image,
    card_background_image_focal: s.background_image_focal,
    card_background_video: s.background_video,
    card_gradient_start: s.gradient_start,
    card_gradient_end: s.gradient_end,
    card_overlay_opacity: s.overlay_opacity,
    // Line background becomes default (nothing behind the card, as before).
    background_type: undefined,
    background_color: undefined,
    background_image: undefined,
    background_image_focal: undefined,
    background_video: undefined,
    gradient_start: undefined,
    gradient_end: undefined,
    overlay_opacity: undefined,
  } as Section;
}

/** Apply {@link migrateAppSectionCardBackground} to every section. */
export function migrateAppSectionsCardBackground(sections: Section[]): Section[] {
  return sections.map(migrateAppSectionCardBackground);
}
