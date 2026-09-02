import { z } from "zod";

export const translationSchema = z.object({
  title: z.string().optional(),
  tagline: z.string().optional(),
  location_text: z.string().optional(),
  main_cta_label: z.string().optional(),
  main_cta_target: z.string().optional(),
  secondary_cta_label: z.string().optional(),
  secondary_cta_target: z.string().optional(),
  cta3_label: z.string().optional(),
  cta3_target: z.string().optional(),
  cta4_label: z.string().optional(),
  cta4_target: z.string().optional(),
  bottom_cta_label: z.string().optional(),
  bottom_cta_target: z.string().optional(),
  bottom_cta_heading: z.string().optional(),
  bottom_cta_description: z.string().optional(),
  floating_cta_label: z.string().optional(),
  floating_cta_target: z.string().optional(),
  business_name: z.string().optional(),
  business_tagline: z.string().optional(),
  business_description: z.string().optional(),
  seo_title: z.string().optional(),
  seo_description: z.string().optional(),
  // Section content overrides keyed by section id (as string).
  // Validated at merge time against the specific section content schema.
  sections: z.record(
    z.object({
      label: z.string().optional(),
      description: z.string().optional(),
      content: z.record(z.unknown()).optional(),
    }),
  ).optional(),
});
