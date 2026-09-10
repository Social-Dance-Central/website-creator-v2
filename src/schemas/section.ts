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
  // section-scaffold:schema-import
} from "./section-content";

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
  /** Optional mobile line-background image — renders instead of background_image
   *  below 768px. Stored in the section `design` jsonb (bg_value holds only one URL). */
  background_image_mobile: z.string().optional(),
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
   *  the editor's DividerSelector only emits that union, but `src/lib/v1-import.ts`
   *  copies `divider_type` verbatim out of v1 pages, so an unknown token can be
   *  persisted. `SectionDivider` already normalizes anything outside the union to
   *  "none" (VALID_TYPES), so a narrow enum here would buy no safety and would
   *  instead knock legacy pages out of the strict `pageSchema` parse. */
  divider_type: z.string().optional(),
  divider_color: z.string().optional(),
  divider_intensity: z.enum(["subtle", "normal", "strong"]).optional(),
  // Vertical spacing AFTER this section (gap to the next one). "minimal" collapses
  // the gap on both sides so the next section reads as one continuous block;
  // "large" opens a deliberately big gap. Unset/"default" = theme spacing.
  spacing_to_next: z.enum(["minimal", "default", "large"]).optional(),
  // Horizontal inset for FULL-WIDTH sections only (ignored for card layouts). Keeps
  // edge-to-edge content off the screen edges. Unset/"none" = edge-to-edge (default);
  // "large" still stays wider than a card. See section-spacing.ts fullWidthInsetClass.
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
  // section-scaffold:section-union
  z.object({ ...baseSectionFields, type: z.literal("empty"), content: emptyContentSchema }),
  z.object({ ...baseSectionFields, type: z.literal("metadata"), content: metadataContentSchema }),
]);

export const unknownSectionSchema = z.object({
  ...baseSectionFields,
  type: z.string(),
  content: z.record(z.unknown()),
});

export function parseSection(
  raw: unknown,
): z.infer<typeof sectionSchema> | z.infer<typeof unknownSectionSchema> {
  const result = sectionSchema.safeParse(raw);
  if (result.success) return result.data;
  return unknownSectionSchema.parse(raw);
}
