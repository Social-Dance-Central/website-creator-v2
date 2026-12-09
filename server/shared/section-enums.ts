/**
 * @file server/shared/section-enums.ts
 * @description Client-free VALUE lists for the three section enums that
 *   `save_full_page_service` hard-casts to Postgres enums (`section_type_v2` /
 *   `section_layout_v2` / `section_bg_type_v2`). A section whose type/layout/
 *   bg_type falls outside these sets raises `22P02` and rolls back the WHOLE
 *   save, so the shared save serializer (`save-full-page-payload.ts`) holds such
 *   a section OUT of the payload instead of sending it.
 *
 * SINGLE SOURCE, TWO CONSUMERS. The client Zod schemas in `src/schemas/section.ts`
 * (`sectionTypeSchema` / `sectionLayoutSchema` / `backgroundTypeSchema`) remain the
 * authoritative enum declaration for the editor; these arrays MIRROR their
 * `.options` so the server collab projection (which cannot import `@/` client
 * code) agrees with the client byte-for-byte. A parity test
 * (`src/schemas/__tests__/section-enum-shared-parity.test.ts`) fails CI if the two
 * ever drift — e.g. when `scripts/new-section.ts` adds a type to the Zod enum but
 * not here. Keep them in lock-step; the SQL enums are the ultimate floor (guarded
 * by `section-type-sql-parity.test.ts`).
 */

/** Mirrors `sectionTypeSchema.options` (src/schemas/section.ts). */
export const SECTION_TYPE_VALUES = [
  "about",
  "highlights",
  "info",
  "attributes",
  "testimonials",
  "blog",
  "countdown",
  "image",
  "video",
  "downloads",
  "links",
  "button",
  "enhanced_gallery",
  "location",
  "details",
  "pricing",
  "form",
  "ticket_tailor",
  "html_block",
  "script",
  "shortcode",
  "hero",
  "schedule",
  "teams",
  "session_list",
  "page_menu",
  "store",
  "app_highlight",
  "spotify",
  "poll",
  "survey",
  "ticket_store",
  "image_carousel",
  "class_schedule",
  "empty",
  "metadata",
] as const;

/** Mirrors `sectionLayoutSchema.options` (src/schemas/section.ts). */
export const SECTION_LAYOUT_VALUES = [
  "card",
  "card-half",
  "card-third",
  "card-quarter",
  "full-width",
] as const;

/** Mirrors `backgroundTypeSchema.options` (src/schemas/section.ts). */
export const SECTION_BG_TYPE_VALUES = [
  "default",
  "solid",
  "gradient",
  "image",
  "video",
] as const;
