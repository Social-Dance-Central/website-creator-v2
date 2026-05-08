/**
 * @file getDefaultPage.ts
 * @description Default page factory for PublicLanding when no page data exists
 */

import type { Page } from "@/types/page";
import { SDC_DEFAULTS } from "@/lib/public/brandingDefaults";

export function getDefaultPage(): Page {
  return {
    id: "default",
    owner_id: "",
    title: "Social Dance Central",
    tagline: "Your Dance Journey Starts Here",
    status: "published",
    logo: SDC_DEFAULTS.logo,
    favicon: SDC_DEFAULTS.favicon,
    hero_image: SDC_DEFAULTS.banner,
    hero_background_type: "image",
    color_primary: SDC_DEFAULTS.colors.primary,
    color_accent: SDC_DEFAULTS.colors.accent,
    color_background: SDC_DEFAULTS.colors.background,
    color_text: SDC_DEFAULTS.colors.text,
    color_card_background: SDC_DEFAULTS.colors.cardBackground,
    color_gradient_end: SDC_DEFAULTS.colors.gradientEnd,
    sections: [],
    social_links: [],
  };
}
