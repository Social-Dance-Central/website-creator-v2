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

/**
 * Per-button animation override (the tri-state "Off / Default / On"). `"on"`
 * forces the button's attention animation on, `"off"` forces it off, and an
 * absent value means "follow the page default" (Button Effects → Animate by
 * default).
 */
export const buttonAnimateSchema = z.enum(["on", "off"]);

export type ButtonStyle = z.infer<typeof buttonStyleSchema>;
export type ButtonActionType = z.infer<typeof buttonActionTypeSchema>;
export type ButtonAnimate = z.infer<typeof buttonAnimateSchema>;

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
    animate: buttonAnimateSchema.optional(),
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

/**
 * Map any stored per-button animation override to the tri-state vocabulary.
 * `"on"`/`"off"` pass through; anything else (incl. the "Default" sentinel) →
 * undefined = follow the page's Animate-by-default setting.
 */
export function normalizeAnimate(v: unknown): ButtonAnimate | undefined {
  if (v === "on" || v === "off") return v;
  return undefined;
}

/**
 * Resolve whether a button should run its attention animation, given its
 * per-button override and the page-global default. Pure so every surface (shared
 * renderer, hero, Bottom/Floating CTA) resolves it identically:
 * `"on"` → always animate, `"off"` → never, absent → follow `defaultOn`.
 */
export function shouldAnimateButton(
  animate: ButtonAnimate | undefined,
  defaultOn: boolean,
): boolean {
  if (animate === "on") return true;
  if (animate === "off") return false;
  return defaultOn;
}

/** Read a Button section's flat `button*` keys into a canonical ButtonConfig. */
export function buttonConfigFromButtonSection(content: Record<string, unknown>): ButtonConfig {
  return {
    label: str(content.buttonLabel),
    type: normalizeActionType(content.buttonType),
    target: str(content.buttonTarget),
    style: normalizeButtonStyle(content.buttonStyle),
    subtitle: str(content.buttonSubtitle),
    animate: normalizeAnimate(content.buttonAnimate),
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
  if ("animate" in cfg) out.buttonAnimate = cfg.animate;
  return out;
}

/**
 * Read a pricing tier's flat `cta*` keys into a canonical ButtonConfig. Pricing
 * historically stored only `ctaLabel` + `ctaTarget` (action type hardcoded to
 * "url"); `ctaType`/`ctaStyle` are the new fields. Subtitle is not used here.
 */
export function buttonConfigFromPricingTier(tier: Record<string, unknown>): ButtonConfig {
  return {
    label: str(tier.ctaLabel),
    type: normalizeActionType(tier.ctaType),
    target: str(tier.ctaTarget),
    style: normalizeButtonStyle(tier.ctaStyle),
    animate: normalizeAnimate(tier.ctaAnimate),
  };
}

/**
 * Inverse of {@link buttonConfigFromPricingTier}: write a (partial) config back
 * to the flat `cta*` keys. Present-key semantics (an explicit `undefined` clears
 * the stored field, e.g. `style: undefined` → "follow the page style").
 */
export function pricingTierFromButtonConfig(cfg: Partial<ButtonConfig>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if ("label" in cfg) out.ctaLabel = cfg.label;
  if ("type" in cfg) out.ctaType = cfg.type;
  if ("target" in cfg) out.ctaTarget = cfg.target;
  if ("style" in cfg) out.ctaStyle = cfg.style;
  if ("animate" in cfg) out.ctaAnimate = cfg.animate;
  return out;
}

/**
 * Read a Links-section link item into a canonical ButtonConfig. A link item's
 * keys (`label`/`type`/`target`/`style`) already match the config vocabulary; the
 * only transform is normalizing the legacy `type` token on read. Subtitle unused.
 */
export function buttonConfigFromLinkItem(link: Record<string, unknown>): ButtonConfig {
  return {
    label: str(link.label),
    type: normalizeActionType(link.type),
    target: str(link.target),
    style: normalizeButtonStyle(link.style),
    animate: normalizeAnimate(link.animate),
  };
}

/**
 * Inverse of {@link buttonConfigFromLinkItem}: write a (partial) config back to a
 * link item's flat keys. Present-key semantics (an explicit `undefined` clears
 * the field, e.g. `style: undefined` → "follow the page style").
 */
export function linkItemFromButtonConfig(cfg: Partial<ButtonConfig>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if ("label" in cfg) out.label = cfg.label;
  if ("type" in cfg) out.type = cfg.type;
  if ("target" in cfg) out.target = cfg.target;
  if ("style" in cfg) out.style = cfg.style;
  if ("animate" in cfg) out.animate = cfg.animate;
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
