import { z } from "zod";
import {
  TRANSLATABLE_PAGE_FIELD_KEYS,
  type TranslatablePageFieldKey,
} from "@/lib/public/translatable-fields";

// Page-level translatable fields are all optional strings, built from the shared key list so the
// schema, the public merge, and the editor "copy from default" can never drift out of sync.
const pageFieldShape = Object.fromEntries(
  TRANSLATABLE_PAGE_FIELD_KEYS.map((key) => [key, z.string().optional()] as const),
) as Record<TranslatablePageFieldKey, z.ZodOptional<z.ZodString>>;

// Section content overrides are a per-section-id partial patch of translatable string
// fields — declared as a NAMED, all-optional, `.loose()` schema (rather than the
// looser `z.record(z.unknown())`) purely to give IDE/type-checking visibility into the
// known translatable keys. It MUST stay all-optional and `.loose()`:
//   - Legacy / not-yet-migrated content keys (and every section-content item array —
//     e.g. FAQ/testimonial/gallery item lists, whose stable ids are backfilled in-place
//     by `stableTranslationItemIds` in server/shared/page-normalization.ts) live inside
//     this same `content` bag and must round-trip untouched via passthrough.
//   - `content` is validated here WITHOUT knowing the owning section's `type` (translation
//     overrides are keyed only by section id at parse time, the type lives on the section
//     itself) — so this deliberately does NOT discriminate by section type the way
//     `sectionContentSchemaMap` (section-content.ts) does for the primary content.
//   - An override can NEVER be allowed to fail this (or the outer strict `translationSchema`)
//     parse: `pageSchema` is strict, and failing it demotes the WHOLE page to the lenient
//     read path (`lenientPageSchema`), which is a much bigger loss of validation than
//     leaving one field unlisted here. Hence `.loose()` + every field optional.
const sectionContentOverrideSchema = z.object({
  title: z.string().optional(),
  text: z.string().optional(),
  caption: z.string().optional(),
  altText: z.string().optional(),
  subtitle: z.string().optional(),
  // Page-node (metadata) content: the visible page title's subtitle.
  page_subtitle: z.string().optional(),
  buttonLabel: z.string().optional(),
  buttonSubtitle: z.string().optional(),
  formTitle: z.string().optional(),
  formDescription: z.string().optional(),
  submitLabel: z.string().optional(),
  successMessage: z.string().optional(),
  resetLabel: z.string().optional(),
  // Countdown / gallery-overlay / raw-block translatable text fields (section-content.ts).
  countdownExpiredText: z.string().optional(),
  enhancedGalleryOverlayText: z.string().optional(),
  htmlContent: z.string().optional(),
  scriptContent: z.string().optional(),
  shortcodeContent: z.string().optional(),
}).loose();

export const translationSchema = z.object({
  ...pageFieldShape,
  // Section content overrides keyed by section id (as string).
  // Validated at merge time against the specific section content schema.
  sections: z.record(
    z.string(),
    z.object({
      label: z.string().optional(),
      description: z.string().optional(),
      content: sectionContentOverrideSchema.optional(),
    }),
  ).optional(),
});
