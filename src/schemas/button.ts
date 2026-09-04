/**
 * @file button.ts
 * @description Canonical, pure (no React) button-configuration vocabulary shared
 * by the Hero CTAs and the standalone Button section.
 *
 * Two surfaces historically stored button config with different field names and
 * slightly different enums:
 *  - Button section: flat `buttonLabel` / `buttonType` / `buttonTarget` /
 *    `buttonStyle` / `buttonSubtitle` keys, with legacy `buttonStyle: "primary"`
 *    and `buttonType: "scroll"`.
 *  - Hero: per-slot flat keys (`main_cta_*`, `secondary_cta_*`, `cta3_*`,
 *    `cta4_*`) with `*_type: "scroll-to-section"`.
 *
 * This module defines a single `ButtonConfig` shape plus tolerant normalizers /
 * adapters that read from and write back to each surface's flat keys, so old and
 * new stored data both resolve to the canonical vocabulary on read.
 */
import { z } from "zod";

/** Superset of every button visual style. Legacy `"primary"` maps to `"solid"`. */
export const buttonStyleSchema = z.enum(["solid", "outline", "secondary", "gradient"]);

/** Button action types. Legacy `"scroll"` maps to `"scroll-to-section"`. */
export const buttonActionTypeSchema = z.enum(["url", "whatsapp", "scroll-to-section"]);

export type ButtonStyle = z.infer<typeof buttonStyleSchema>;
export type ButtonActionType = z.infer<typeof buttonActionTypeSchema>;

/**
 * Canonical per-button configuration. `.passthrough()` so future per-button
 * fields round-trip without a schema bump. Alignment is intentionally NOT here:
 * it stays section-level (Button section) or is derived from layout (hero).
 */
export const buttonConfigSchema = z
  .object({
    label: z.string().optional(),
    type: buttonActionTypeSchema.optional(),
    target: z.string().optional(),
    style: buttonStyleSchema.optional(),
    subtitle: z.string().optional(),
  })
  .passthrough();

export type ButtonConfig = z.infer<typeof buttonConfigSchema>;

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

/**
 * Map any stored style value to the canonical superset. Legacy `"primary"` →
 * `"solid"`; solid/outline/secondary/gradient pass through; anything else →
 * undefined (renderer then falls back to the global button style).
 */
export function normalizeButtonStyle(v: unknown): ButtonStyle | undefined {
  if (v === "primary") return "solid";
  if (v === "solid" || v === "outline" || v === "secondary" || v === "gradient") return v;
  return undefined;
}

/**
 * Map any stored action-type value to the canonical vocabulary. Legacy
 * `"scroll"` → `"scroll-to-section"`; url/whatsapp/scroll-to-section pass
 * through; anything else → undefined.
 */
export function normalizeActionType(v: unknown): ButtonActionType | undefined {
  if (v === "scroll") return "scroll-to-section";
  if (v === "url" || v === "whatsapp" || v === "scroll-to-section") return v;
  return undefined;
}

/** Read a Button section's flat `button*` keys into a canonical ButtonConfig. */
export function buttonConfigFromButtonSection(content: Record<string, unknown>): ButtonConfig {
  return {
    label: str(content.buttonLabel),
    type: normalizeActionType(content.buttonType),
    target: str(content.buttonTarget),
    style: normalizeButtonStyle(content.buttonStyle),
    subtitle: str(content.buttonSubtitle),
  };
}

/**
 * Inverse of {@link buttonConfigFromButtonSection}: write a (partial) config back
 * to the flat `button*` keys. Only PRESENT keys are emitted so a patch stays a
 * patch — but a key explicitly set to undefined IS emitted (as undefined), which
 * clears the stored field (e.g. style: undefined → "follow the page style").
 */
export function buttonConfigToButtonSection(cfg: Partial<ButtonConfig>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if ("label" in cfg) out.buttonLabel = cfg.label;
  if ("type" in cfg) out.buttonType = cfg.type;
  if ("target" in cfg) out.buttonTarget = cfg.target;
  if ("style" in cfg) out.buttonStyle = cfg.style;
  if ("subtitle" in cfg) out.buttonSubtitle = cfg.subtitle;
  return out;
}

/** Ordered hero CTA slot key prefixes (main + up to 3 extra). */
export const HERO_CTA_SLOT_PREFIXES = ["main_cta", "secondary_cta", "cta3", "cta4"] as const;

/** Read a single hero CTA slot's flat fields (given its key prefix) into a config. */
export function heroButtonConfigFromPage(
  page: Record<string, unknown>,
  prefix: string,
): ButtonConfig {
  return {
    label: str(page[`${prefix}_label`]),
    type: normalizeActionType(page[`${prefix}_type`]),
    target: str(page[`${prefix}_target`]),
    style: normalizeButtonStyle(page[`${prefix}_style`]),
  };
}

/** Read all four hero CTA slots (main/secondary/cta3/cta4) into ButtonConfig[]. */
export function heroButtonsFromPage(page: Record<string, unknown>): ButtonConfig[] {
  return HERO_CTA_SLOT_PREFIXES.map((prefix) => heroButtonConfigFromPage(page, prefix));
}

/**
 * Write a (partial) config back to a hero slot's flat fields given its key
 * prefix. Only PRESENT keys are emitted (patch semantics); a key explicitly set
 * to undefined is emitted as undefined, which clears the stored field.
 */
export function heroButtonToPageFields(
  prefix: string,
  cfg: Partial<ButtonConfig>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if ("label" in cfg) out[`${prefix}_label`] = cfg.label;
  if ("type" in cfg) out[`${prefix}_type`] = cfg.type;
  if ("target" in cfg) out[`${prefix}_target`] = cfg.target;
  if ("style" in cfg) out[`${prefix}_style`] = cfg.style;
  return out;
}
