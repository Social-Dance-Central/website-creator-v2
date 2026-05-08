/**
 * @file useStyleSettings.ts
 * @description Hook that computes style settings from page data.
 * Eliminates duplicated style settings objects across components.
 */

import type { Page } from "@/types/page";

export interface StyleSettings {
  animationStyle: string;
  animationSpeed: string;
  ctaAnimationType: string;
  sectionAnimationType: string;
  cardBorderRadius: string;
  cardShadowIntensity: string;
  gradientDirection: string;
  buttonStyle: string;
  fontHeading: string;
  fontBody: string;
}

/**
 * Computes style settings from a page object with sensible defaults.
 * Used by PublicLanding, SectionPage, and BlogPost components.
 */
export const useStyleSettings = (page: Partial<Page>): StyleSettings => {
  return {
    animationStyle: page.animation_style || "normal",
    animationSpeed: page.animation_speed || "normal",
    ctaAnimationType: page.cta_animation_type || "pulse-glow",
    sectionAnimationType: page.section_animation_type || "fade-up",
    cardBorderRadius: page.card_border_radius || "large",
    cardShadowIntensity: page.card_shadow_intensity || "medium",
    gradientDirection: page.gradient_direction || "diagonal",
    buttonStyle: page.button_style || "solid",
    fontHeading: page.font_heading || "Outfit",
    fontBody: page.font_body || "Inter",
  };
};
