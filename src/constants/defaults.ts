/**
 * @file defaults.ts
 * @description Default values for page/section styling and layout fields
 * (fonts, animation, card/button style, section layout, page status/language),
 * plus `DEFAULT_SECTION_LABELS` — the section-type → display-label map used
 * wherever a section needs a human-readable name before the user renames it.
 */

import { SECTION_TYPE } from "./section-types";
import type { SectionTypeValue } from "./section-types";

export const DEFAULT_FONT_HEADING = "Outfit";
export const DEFAULT_FONT_BODY = "Inter";

export const DEFAULT_ANIMATION_STYLE = "normal";
export const DEFAULT_ANIMATION_SPEED = "normal";
export const DEFAULT_CTA_ANIMATION = "pulse-glow";
export const DEFAULT_SECTION_ANIMATION = "fade-up";
export const DEFAULT_CARD_BORDER_RADIUS = "large";
export const DEFAULT_CARD_SHADOW_INTENSITY = "medium";
export const DEFAULT_GRADIENT_DIRECTION = "diagonal";
export const DEFAULT_BUTTON_STYLE = "solid";

export const DEFAULT_SECTION_LAYOUT = "card" as const;
export const DEFAULT_HERO_LAYOUT = "centered" as const;
export const DEFAULT_HERO_HEIGHT = "full" as const;
export const DEFAULT_PAGE_STATUS = "draft" as const;
export const DEFAULT_LANGUAGE = "en";
export const DEFAULT_BLOG_LAYOUT = "grid" as const;
export const DEFAULT_BLOG_POST_COUNT = 6;

export const DEFAULT_SECTION_LABELS: Record<SectionTypeValue, string> = {
  [SECTION_TYPE.ABOUT]: "About",
  [SECTION_TYPE.HIGHLIGHTS]: "Highlights",
  [SECTION_TYPE.INFO]: "FAQ",
  [SECTION_TYPE.ATTRIBUTES]: "Features",
  [SECTION_TYPE.TESTIMONIALS]: "Testimonials",
  [SECTION_TYPE.BLOG]: "Blog",
  [SECTION_TYPE.COUNTDOWN]: "Countdown",
  [SECTION_TYPE.IMAGE]: "Image",
  [SECTION_TYPE.VIDEO]: "Video",
  [SECTION_TYPE.DOWNLOADS]: "Downloads",
  [SECTION_TYPE.LINKS]: "Links",
  [SECTION_TYPE.BUTTON]: "Button",
  [SECTION_TYPE.ENHANCED_GALLERY]: "Enhanced Gallery",
  [SECTION_TYPE.LOCATION]: "Location",
  [SECTION_TYPE.DETAILS]: "Details",
  [SECTION_TYPE.PRICING]: "Pricing",
  [SECTION_TYPE.FORM]: "Contact Form",
  [SECTION_TYPE.TICKET_TAILOR]: "TicketTailor",
  [SECTION_TYPE.HTML_BLOCK]: "HTML Block",
  [SECTION_TYPE.SCRIPT]: "Script",
  [SECTION_TYPE.SHORTCODE]: "Shortcode",
  [SECTION_TYPE.HERO]: "Hero",
  [SECTION_TYPE.SCHEDULE]: "Schedule",
  [SECTION_TYPE.TEAMS]: "Teams",
  [SECTION_TYPE.SESSION_LIST]: "Session list",
  [SECTION_TYPE.PAGE_MENU]: "Page menu",
  // section-scaffold:default-label
  [SECTION_TYPE.EMPTY]: "Empty Card",
  [SECTION_TYPE.METADATA]: "Page",
};
