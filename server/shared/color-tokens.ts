/**
 * @file server/shared/color-tokens.ts
 * @description SINGLE SOURCE OF TRUTH for the page color tokens.
 *
 *   Every color a page owner can set is described once here, and the rest of the
 *   codebase derives its lists from this registry instead of hand-syncing them:
 *     - the Zod page schema color fields        (src/schemas/page.ts)
 *     - the read adapter's settings extraction   (server/shared/page-adapter.ts)
 *     - the write adapter's settingsFields        (src/lib/supabase/adapters.ts)
 *     - the EffectiveColors -> color mapping      (src/hooks/public/use-effective-colors.ts)
 *     - the EffectiveColors type                  (src/types/index.ts)
 *
 *   This module is intentionally dependency-free (pure data) so it is usable from
 *   BOTH the editor (src, Vite build, via the `@shared` alias) and the worker
 *   (server, NodeNext tsc build, via a relative `./color-tokens.js` import). In
 *   particular it must NOT import `SDC_DEFAULTS` from `src/` — the `def` key is a
 *   plain string here and the default-value lookup is validated at the point of
 *   use in the editor hook (indexing SDC_DEFAULTS.colors[def] fails to compile if
 *   a `def` is not a real default key).
 */

export interface ColorTokenDescriptor {
  /** EffectiveColors property name (camelCase). */
  readonly eff: string;
  /** DB column / settings-jsonb key (the `color_*` form). */
  readonly db: string;
  /** Key into `SDC_DEFAULTS.colors` used as the final fallback value. */
  readonly def: string;
  /**
   * Other page `color_*` keys tried (in order) before falling back to `def`.
   * Mirrors the `??` fallback chains the editor relied on historically.
   */
  readonly fb?: readonly string[];
}

/**
 * The color-token registry. Order is not significant. Adding a new color token
 * = add one entry here + one default value in SDC_DEFAULTS.colors (+ one line in
 * buildThemeVars if it needs a dedicated CSS variable).
 */
export const COLOR_TOKENS = [
  { eff: "primary", db: "color_primary", def: "primary" },
  { eff: "secondary", db: "color_secondary", def: "secondary", fb: ["color_accent"] },
  { eff: "accent", db: "color_accent", def: "accent" },
  { eff: "background", db: "color_background", def: "background" },
  { eff: "gradientStart", db: "color_gradient_start", def: "gradientStart", fb: ["color_primary"] },
  { eff: "gradientEnd", db: "color_gradient_end", def: "gradientEnd" },
  { eff: "text", db: "color_text", def: "text" },
  { eff: "heading", db: "color_heading", def: "heading", fb: ["color_text"] },
  { eff: "cardBg", db: "color_card", def: "cardBackground" },
  { eff: "cardText", db: "color_card_text", def: "cardText", fb: ["color_text"] },
  { eff: "surface", db: "color_surface", def: "surface" },
  { eff: "secondaryText", db: "color_text_secondary", def: "secondaryText" },
  { eff: "heroOverlay", db: "color_hero_overlay", def: "heroOverlay" },
  { eff: "buttonText", db: "color_button_text", def: "buttonText" },
  { eff: "link", db: "color_link", def: "link", fb: ["color_primary"] },
  { eff: "footerBg", db: "color_footer", def: "footerBg" },
  { eff: "nav", db: "color_nav", def: "nav", fb: ["color_background"] },
  { eff: "navText", db: "color_nav_text", def: "navText", fb: ["color_text"] },
  // Navbar personalisation colours (Branding → Navbar). Their fallback chains
  // reproduce the runtime defaults the navbar used before promotion: the CTA and
  // progress bar track the primary colour, CTA text tracks the nav background, and
  // the link hover colour tracks the nav text colour.
  { eff: "navHover", db: "color_nav_hover", def: "navHover", fb: ["color_nav_text", "color_text"] },
  { eff: "navCta", db: "color_nav_cta", def: "navCta", fb: ["color_primary"] },
  { eff: "navCtaText", db: "color_nav_cta_text", def: "navCtaText", fb: ["color_nav", "color_background"] },
  { eff: "navProgress", db: "color_nav_progress", def: "navProgress", fb: ["color_primary"] },
  { eff: "glow", db: "color_glow", def: "glow", fb: ["color_primary"] },
  { eff: "border", db: "color_border", def: "border" },
] as const satisfies readonly ColorTokenDescriptor[];

/** All page `color_*` keys — used by the read/write adapters. */
export const COLOR_DB_KEYS: readonly string[] = COLOR_TOKENS.map((t) => t.db);
