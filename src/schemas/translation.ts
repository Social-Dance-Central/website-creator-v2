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

export const translationSchema = z.object({
  ...pageFieldShape,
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
