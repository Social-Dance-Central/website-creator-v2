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
    // Heading color is independent of body text: titles use color_heading when set,
    // otherwise fall back to the main text color (so untouched pages look unchanged).
    heading: page.color_heading ?? page.color_text ?? SDC_DEFAULTS.colors.heading,
    cardBg: page.color_card ?? SDC_DEFAULTS.colors.cardBackground,
    cardText: page.color_card_text ?? page.color_text ?? SDC_DEFAULTS.colors.cardText,
    surface: page.color_surface ?? SDC_DEFAULTS.colors.surface,
    secondaryText: page.color_text_secondary ?? SDC_DEFAULTS.colors.secondaryText,
    heroOverlay: page.color_hero_overlay ?? SDC_DEFAULTS.colors.heroOverlay,
    buttonText: page.color_button_text ?? SDC_DEFAULTS.colors.buttonText,
    link: page.color_link ?? page.color_primary ?? SDC_DEFAULTS.colors.link,
    footerBg: page.color_footer ?? SDC_DEFAULTS.colors.footerBg,
    nav: page.color_nav ?? page.color_background ?? SDC_DEFAULTS.colors.nav,
    navText: page.color_nav_text ?? page.color_text ?? SDC_DEFAULTS.colors.navText,
    // Glow halo: honor an explicit color_glow (so the editor's Glow picker and v1
    // imports work), otherwise track the primary brand color, then the SDC default.
    glow: page.color_glow ?? page.color_primary ?? SDC_DEFAULTS.colors.glow,
    border: page.color_border ?? SDC_DEFAULTS.colors.border,
  };
}
