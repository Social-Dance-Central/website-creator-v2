import { SDC_DEFAULTS } from "@/lib/public/brandingDefaults";
import type { EffectiveColors, Page } from "@/types/page";

/**
 * Hook that computes effective color values for a page by merging
 * user-defined colors with SDC brand defaults.
 * 
 * All color properties fall back to defaults when not set by the page owner,
 * ensuring consistent branding across the platform.
 * 
 * @param page - The page object containing user-defined color settings
 * @returns An EffectiveColors object with all resolved color values
 * 
 * @example
 * const colors = useEffectiveColors(page);
 * // colors.primary will be page.color_primary or SDC_DEFAULTS.colors.primary
 */
export const useEffectiveColors = (page: Partial<Page>): EffectiveColors => {
  return {
    logo: page.logo || SDC_DEFAULTS.logo,
    banner: page.banner || SDC_DEFAULTS.banner,
    heroImage: page.hero_image || SDC_DEFAULTS.banner,
    primary: page.color_primary || SDC_DEFAULTS.colors.primary,
    secondary: page.color_secondary || page.color_accent || SDC_DEFAULTS.colors.secondary,
    accent: page.color_accent || SDC_DEFAULTS.colors.accent,
    background: page.color_background || SDC_DEFAULTS.colors.background,
    gradientEnd: page.color_gradient_end || SDC_DEFAULTS.colors.gradientEnd,
    text: page.color_text || SDC_DEFAULTS.colors.text,
    cardBg: page.color_card_background || SDC_DEFAULTS.colors.cardBackground,
    secondaryText: page.color_secondary_text || SDC_DEFAULTS.colors.secondaryText,
    heroOverlay: page.color_hero_overlay || SDC_DEFAULTS.colors.heroOverlay,
    buttonText: page.color_button_text || SDC_DEFAULTS.colors.buttonText,
    link: page.color_link || SDC_DEFAULTS.colors.link,
    footerBg: page.color_footer_background || SDC_DEFAULTS.colors.footerBg,
    glow: page.color_glow || page.color_primary || SDC_DEFAULTS.colors.glow,
    border: page.color_border || SDC_DEFAULTS.colors.border,
  };
};
