/**
 * @file defaults.ts
 * @description The default section layout, plus `DEFAULT_SECTION_LABELS` — the
 * section-type → display-label map used wherever a section needs a human-readable
 * name before the user renames it. Every export here must have a consumer (a dozen
 * page-style defaults that nothing imported were removed).
 */

import { SECTION_TYPE } from "./section-types";
import type { SectionTypeValue } from "./section-types";

export const DEFAULT_SECTION_LAYOUT = "card" as const;

/**
 * How a new Image carousel section starts: edge to edge, with its title hidden, like the
 * photo strip it is modelled on. The owner can still pick a card layout or show the title.
 */
export const NEW_IMAGE_CAROUSEL_ENVELOPE = {
  layout: "full-width",
  full_width_inset: "none",
  show_title: false,
} as const;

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
  [SECTION_TYPE.STORE]: "Store",
  [SECTION_TYPE.APP_HIGHLIGHT]: "Highlight",
  [SECTION_TYPE.SPOTIFY]: "Spotify",
  [SECTION_TYPE.POLL]: "Poll",
  [SECTION_TYPE.SURVEY]: "Survey",
  [SECTION_TYPE.TICKET_STORE]: "Ticket store",
  [SECTION_TYPE.IMAGE_CAROUSEL]: "Image carousel",
  [SECTION_TYPE.CLASS_SCHEDULE]: "Weekly classes",
  // section-scaffold:default-label
  [SECTION_TYPE.EMPTY]: "Empty Card",
  [SECTION_TYPE.METADATA]: "Page",
};
