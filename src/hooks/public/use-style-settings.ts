import type { Page, StyleSettings } from "@/types";

/**
 * Computes style settings from a page object with sensible defaults.
 * Used by public-facing layout components for animations, card styles, and typography.
 */
export function useStyleSettings(page: Partial<Page>): StyleSettings {
  return {
    animationStyle: page.animation_style ?? "normal",
    animationSpeed: page.animation_speed ?? "normal",
    ctaAnimationType: page.cta_animation_type ?? "pulse-glow",
    floatingCtaAnimationType: page.floating_cta_animation_type ?? page.cta_animation_type ?? "pulse-glow",
    bottomCtaAnimationType: page.bottom_cta_animation_type ?? page.cta_animation_type ?? "pulse-glow",
    sectionAnimationType: page.section_animation_type ?? "fade-up",
    cardBorderRadius: page.card_border_radius ?? "large",
    cardShadowIntensity: page.card_shadow_intensity ?? "medium",
    gradientDirection: page.gradient_direction ?? "diagonal",
    buttonStyle: page.button_style ?? "solid",
    fontHeading: page.font_heading ?? "Outfit",
    fontBody: page.font_body ?? "Inter",
  };
}
