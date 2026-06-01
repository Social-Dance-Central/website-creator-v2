import { SDC_DEFAULTS } from "@/lib/public/branding-defaults";
import type { EffectiveColors, Page } from "@/types";

/**
 * Computes effective color values for a page by merging user-defined colors
 * with SDC brand defaults.
 *
 * All color properties fall back to defaults when not set by the page owner,
 * ensuring consistent branding across the platform.
 */
export function useEffectiveColors(page: Partial<Page>): EffectiveColors {
  return {
    logo: page.logo ?? SDC_DEFAULTS.logo,
    banner: page.banner ?? SDC_DEFAULTS.banner,
    heroImage: page.hero_image ?? SDC_DEFAULTS.banner,
    primary: page.color_primary ?? SDC_DEFAULTS.colors.primary,
    secondary: page.color_secondary ?? page.color_accent ?? SDC_DEFAULTS.colors.secondary,
    accent: page.color_accent ?? SDC_DEFAULTS.colors.accent,
    background: page.color_background ?? SDC_DEFAULTS.colors.background,
    gradientEnd: page.color_gradient_end ?? SDC_DEFAULTS.colors.gradientEnd,
    text: page.color_text ?? SDC_DEFAULTS.colors.text,
    cardBg: page.color_card ?? SDC_DEFAULTS.colors.cardBackground,
    secondaryText: page.color_text_secondary ?? SDC_DEFAULTS.colors.secondaryText,
    heroOverlay: page.color_hero_overlay ?? SDC_DEFAULTS.colors.heroOverlay,
    buttonText: page.color_button_text ?? SDC_DEFAULTS.colors.buttonText,
    link: page.color_link ?? page.color_primary ?? SDC_DEFAULTS.colors.link,
    footerBg: page.color_footer ?? SDC_DEFAULTS.colors.footerBg,
    // Glow is a halo of the brand color: always track the primary theme color so
    // it never diverges from the design. A stale `color_glow` (e.g. carried over
    // from a v1 import or a preset) must not override the page's primary. Falls
    // back to color_glow / the SDC default only when no primary is set.
    glow: page.color_primary ?? page.color_glow ?? SDC_DEFAULTS.colors.glow,
    border: page.color_border ?? SDC_DEFAULTS.colors.border,
  };
}
