import { z } from "zod";
import {
  aboutContentSchema,
  attributesContentSchema,
  blogContentSchema,
  buttonContentSchema,
  countdownContentSchema,
  detailsContentSchema,
  downloadsContentSchema,
  emptyContentSchema,
  enhancedGalleryContentSchema,
  formContentSchema,
  heroContentSchema,
  highlightsContentSchema,
  htmlBlockContentSchema,
  imageContentSchema,
  infoContentSchema,
  linksContentSchema,
  locationContentSchema,
  metadataContentSchema,
  pricingContentSchema,
  scriptContentSchema,
  shortcodeContentSchema,
  testimonialsContentSchema,
  ticketTailorContentSchema,
  videoContentSchema,
  scheduleContentSchema,
  teamsContentSchema,
  sessionListContentSchema,
  pageMenuContentSchema,
  storeContentSchema,
  appHighlightContentSchema,
  spotifyContentSchema,
  pollContentSchema,
  surveyContentSchema,
  ticketStoreContentSchema,
  imageCarouselContentSchema,
  classScheduleContentSchema,
  // section-scaffold:schema-import
} from "./section-content";
import { focalPointSchema } from "./common";

export const sectionTypeSchema = z.enum([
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
  // section-scaffold:type-enum
  "empty",
  "metadata",
]);

export const sectionLayoutSchema = z.enum([
  "card",
  "card-half",
  "card-third",
  "card-quarter",
  "full-width",
]);
export const backgroundTypeSchema = z.enum(["default", "solid", "gradient", "image", "video"]);
// Card background adds "transparent" (see-through card box); "default" = theme card color.
export const cardBackgroundTypeSchema = z.enum([
  "default",
  "transparent",
  "solid",
  "gradient",
  "image",
  "video",
]);
export const navigationModeSchema = z.enum(["menu", "submenu", "page", "hidden", "external"]);

const baseSectionFields = {
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
  show: z.boolean(),
  sort_order: z.number(),
  layout: sectionLayoutSchema,
  card_style: z.enum(["default", "borderless"]).optional(),
  /** Slots a card occupies in a 3-up/4-up card-grid row (1 = normal, 2 = wide).
   *  Ignored for non-grid layouts and 2-up rows. */
  card_span: z.union([z.literal(1), z.literal(2)]).optional(),
  title_alignment: z.enum(["left", "center", "right"]).optional(),
  title_heading_level: z.enum(["h1", "h2", "h3"]).optional(),
  title_color: z.string().optional(),
  subtitle_color: z.string().optional(),
  show_title: z.boolean().optional(),
  show_subtitle: z.boolean().optional(),
  // Section (line) background — for card-grid rows this is the band BEHIND the
  // cards; for `card` it's the strip behind the card; for `full-width` the strip.
  background_type: backgroundTypeSchema.optional(),
  background_color: z.string().optional(),
  gradient_start: z.string().optional(),
  gradient_end: z.string().optional(),
  background_image: z.string().optional(),
  /** Crop focus for background_image (0–1, top-left origin). Unset → center.
   *  Stored in the section `design` jsonb. */
  background_image_focal: focalPointSchema,
  /** Optional mobile line-background image — renders instead of background_image
   *  below 768px. Stored in the section `design` jsonb (bg_value holds only one URL). */
  background_image_mobile: z.string().optional(),
  /** Crop focus for background_image_mobile (0–1, top-left origin). Unset → center. */
  background_image_mobile_focal: focalPointSchema,
  /** Show the whole line-background image: the band grows to at least the image's
   *  own height (at its width) instead of cover-cropping it to the content's height.
   *  Unset/false → cover crop (the historical look). Stored in the section `design` jsonb. */
  background_image_whole: z.boolean().optional(),
  background_video: z.string().optional(),
  overlay_opacity: z.number().optional(),
  // Card background — paints the card box only (independent of the section/line
  // background above). "default" = theme card color; "transparent" = see-through.
  // Stored in the section `design` jsonb (see adapters). Ignored for full-width.
  card_background_type: cardBackgroundTypeSchema.optional(),
  card_background_color: z.string().optional(),
  card_gradient_start: z.string().optional(),
  card_gradient_end: z.string().optional(),
  card_background_image: z.string().optional(),
  /** Crop focus for card_background_image (0–1, top-left origin). Unset → center. */
  card_background_image_focal: focalPointSchema,
  card_background_video: z.string().optional(),
  card_overlay_opacity: z.number().optional(),
  /** Transparent card: hide the border AND the shadow/glow effect (keeps the
   *  fill + padding). A simple toggle — default (false) keeps the theme border. */
  card_hide_border: z.boolean().optional(),
  navigation_mode: navigationModeSchema.optional(),
  parent_section_id: z.string().optional(),
  page_slug: z.string().optional(),
  hidden_location: z.enum(["main", "page", "parent"]).optional(),
  hidden_parent_id: z.string().optional(),
  /** Bottom divider shape. Deliberately left as an open `z.string()` rather than
   *  the `none|wave|slant|curve|triangle|glow|shadow` union SectionWrapper reads:
   *  the editor's DividerSelector only emits that union, but older stored pages
   *  may carry an unknown `divider_type` token. `SectionDivider` already normalizes
   *  anything outside the union to "none" (VALID_TYPES), so a narrow enum here would
   *  buy no safety and would instead knock legacy pages out of the strict
   *  `pageSchema` parse. */
  divider_type: z.string().optional(),
  divider_color: z.string().optional(),
  divider_intensity: z.enum(["subtle", "normal", "strong"]).optional(),
  // Vertical spacing AFTER this section (gap to the next one). "minimal" collapses
  // the gap on both sides so the next section reads as one continuous block;
  // "large" opens a deliberately big gap. Unset/"default" = theme spacing.
  spacing_to_next: z.enum(["minimal", "default", "large"]).optional(),
  // Horizontal inset for FULL-WIDTH sections only (ignored for card layouts). Keeps
  // edge-to-edge content off the screen edges. Unset = "small" (the default); an
  // explicit "none" is edge-to-edge; "large" still stays wider than a card. See
  // section-spacing.ts fullWidthInsetClass.
  full_width_inset: z.enum(["none", "small", "large"]).optional(),
};

export const sectionSchema = z.discriminatedUnion("type", [
  z.object({ ...baseSectionFields, type: z.literal("about"), content: aboutContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("highlights"), content: highlightsContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("info"), content: infoContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("attributes"), content: attributesContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("testimonials"), content: testimonialsContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("blog"), content: blogContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("countdown"), content: countdownContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("image"), content: imageContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("video"), content: videoContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("downloads"), content: downloadsContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("links"), content: linksContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("button"), content: buttonContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("enhanced_gallery"), content: enhancedGalleryContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("location"), content: locationContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("details"), content: detailsContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("pricing"), content: pricingContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("form"), content: formContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("ticket_tailor"), content: ticketTailorContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("html_block"), content: htmlBlockContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("script"), content: scriptContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("shortcode"), content: shortcodeContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("hero"), content: heroContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("schedule"), content: scheduleContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("teams"), content: teamsContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("session_list"), content: sessionListContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("page_menu"), content: pageMenuContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("store"), content: storeContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("app_highlight"), content: appHighlightContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("spotify"), content: spotifyContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("poll"), content: pollContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("survey"), content: surveyContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("ticket_store"), content: ticketStoreContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("image_carousel"), content: imageCarouselContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("class_schedule"), content: classScheduleContentSchema }),
  // section-scaffold:section-union
  // Zod 4 infers `z.object({})` as Record<string, never>, which no other section's
  // content assigns to; widen the type only (runtime still strips stray keys) to
  // match the other (passthrough) content types.
  z.object({ ...baseSectionFields, type: z.literal("empty"), content: emptyContentSchema as z.ZodType<Record<string, unknown>> }),
  z.object({ ...baseSectionFields, type: z.literal("metadata"), content: metadataContentSchema }),
]);

export const unknownSectionSchema = z.object({
  ...baseSectionFields,
  type: z.string(),
  content: z.record(z.string(), z.unknown()),
});

export function parseSection(
  raw: unknown,
): z.infer<typeof sectionSchema> | z.infer<typeof unknownSectionSchema> {
  const result = sectionSchema.safeParse(raw);
  if (result.success) return result.data;
  return unknownSectionSchema.parse(raw);
}

// ---------------------------------------------------------------------------
// Quarantined sections (loss-free load — D2)
// ---------------------------------------------------------------------------

/** Stamped `true` on a section that failed even the lenient {@link unknownSectionSchema}
 *  parse at load (non-object content, missing base fields, etc.). */
export const QUARANTINE_FLAG_KEY = "__quarantined" as const;
/** Holds the raw section row verbatim so nothing is lost, and the degraded-load
 * "Download draft" (`SaveRecovery`) can surface the original bytes.
 * @internal read by the Yjs materialization test (production writes the literal key in
 * `server/shared/page-normalization.ts`). */
export const QUARANTINE_RAW_KEY = "__rawSection" as const;

/**
 * The shape of a quarantined section: an {@link unknownSectionSchema} augmented with
 * a `__quarantined` flag and the raw row (`__rawSection`) verbatim. Rather than DROP
 * a section that fails every other parse — silent data loss a save would make
 * permanent — the loader wraps it in this shape. It renders read-only (the renderer
 * reads content defensively) and is held OUT of the save payload (see
 * `buildSaveFullPagePayload` in `server/shared/save-full-page-payload.ts`), so
 * the untouched server row is preserved rather than tombstoned.
 */
export const quarantinedSectionSchema = z.object({
  ...baseSectionFields,
  type: z.string(),
  content: z.record(z.string(), z.unknown()),
  [QUARANTINE_FLAG_KEY]: z.literal(true),
  [QUARANTINE_RAW_KEY]: z.unknown(),
});

/** Narrow an arbitrary section-ish value to a quarantined section. */
export function isQuarantinedSection(section: unknown): boolean {
  return (
    section !== null &&
    typeof section === "object" &&
    (section as Record<string, unknown>)[QUARANTINE_FLAG_KEY] === true
  );
}

/**
 * Wrap a section row that failed {@link parseSection} in a quarantined shape,
 * preserving the raw verbatim under {@link QUARANTINE_RAW_KEY}. Keeps the original
 * (enum-valid) id/type/layout when present; synthesizes only what the raw truly
 * lacks — a stable index-based id when there is no string id — so the section still
 * flows through the store and renderer without being lost.
 */
export function quarantineSection(
  raw: unknown,
  fallbackIndex: number,
): z.infer<typeof quarantinedSectionSchema> {
  const obj = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawId = obj.id;
  const id = typeof rawId === "string" && rawId.length > 0 ? rawId : `quarantined-section-${String(fallbackIndex)}`;
  const layout = sectionLayoutSchema.safeParse(obj.layout).success
    ? (obj.layout as z.infer<typeof sectionLayoutSchema>)
    : "full-width";
  const content =
    obj.content !== null && typeof obj.content === "object" && !Array.isArray(obj.content)
      ? (obj.content as Record<string, unknown>)
      : {};
  return {
    id,
    label: typeof obj.label === "string" ? obj.label : "Unreadable section",
    show: typeof obj.show === "boolean" ? obj.show : true,
    sort_order: typeof obj.sort_order === "number" ? obj.sort_order : fallbackIndex,
    layout,
    type: typeof obj.type === "string" ? obj.type : "empty",
    content,
    [QUARANTINE_FLAG_KEY]: true,
    [QUARANTINE_RAW_KEY]: raw,
  };
}
