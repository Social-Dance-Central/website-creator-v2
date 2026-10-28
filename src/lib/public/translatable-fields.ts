/**
 * @file translatable-fields.ts
 * @description The canonical list of page-level fields that carry per-language translations.
 *
 * Single source of truth shared by:
 *   - `src/schemas/translation.ts` (builds the Zod `translationSchema` from these keys)
 *   - `src/hooks/public/use-public-language.ts` (public merge — bundled into EXPORTED sites)
 *   - `src/contexts/EditorLanguageContext.tsx` ("copy from default" seeding)
 *
 * Kept dependency-free (NO zod import) on purpose: the public hook is collected into exported
 * static sites (see server/worker/services/file-collector.ts — src/lib/public is recursively
 * scanned), so it must not drag the schema/zod into the export bundle.
 *
 * Previous bug this prevents: secondary/cta3/cta4 CTA translations were stored but silently
 * dropped because hand-maintained whitelists drifted from the schema.
 */
export const TRANSLATABLE_PAGE_FIELD_KEYS = [
  "title",
  "tagline",
  "hero_logo_caption",
  "location_text",
  "main_cta_label",
  "main_cta_target",
  "secondary_cta_label",
  "secondary_cta_target",
  "cta3_label",
  "cta3_target",
  "cta4_label",
  "cta4_target",
  "bottom_cta_label",
  "bottom_cta_target",
  "bottom_cta_heading",
  "bottom_cta_description",
  "floating_cta_label",
  "floating_cta_target",
  "business_name",
  "business_tagline",
  "business_description",
  "seo_title",
  "seo_description",
] as const;

export type TranslatablePageFieldKey = (typeof TRANSLATABLE_PAGE_FIELD_KEYS)[number];
