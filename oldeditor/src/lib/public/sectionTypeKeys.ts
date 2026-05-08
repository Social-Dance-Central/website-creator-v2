/**
 * @file sectionTypeKeys.ts
 * @description Section type constants to replace magic strings throughout the codebase.
 * Use these constants instead of hardcoded strings for type safety and maintainability.
 */

export const SECTION_TYPES = {
  ABOUT: "about",
  LOCATION: "location",
  HIGHLIGHTS: "highlights",
  DETAILS: "details",
  GALLERY: "gallery",
  IMAGE: "image",
  LINKS: "links",
  INFO: "info",
  ATTRIBUTES: "attributes",
  HTML_BLOCK: "html_block",
  SCRIPT: "script",
  VIDEO: "video",
  TESTIMONIALS: "testimonials",
  PRICING: "pricing",
  FORM: "form",
  DOWNLOADS: "downloads",
  BLOG: "blog",
  BUTTON: "button",
  TICKET_TAILOR: "ticket_tailor",
  COUNTDOWN: "countdown",
  SHORTCODE: "shortcode",
  ENHANCED_GALLERY: "enhanced_gallery",
} as const;

export type SectionTypeKey = typeof SECTION_TYPES[keyof typeof SECTION_TYPES];

/**
 * Section type metadata for UI display
 */
export const SECTION_TYPE_INFO: Record<SectionTypeKey, { label: string; category: string }> = {
  [SECTION_TYPES.ABOUT]: { label: "About", category: "Content" },
  [SECTION_TYPES.HIGHLIGHTS]: { label: "Highlights", category: "Content" },
  [SECTION_TYPES.INFO]: { label: "FAQ", category: "Content" },
  [SECTION_TYPES.ATTRIBUTES]: { label: "Features", category: "Content" },
  [SECTION_TYPES.TESTIMONIALS]: { label: "Testimonials", category: "Content" },
  [SECTION_TYPES.GALLERY]: { label: "Gallery", category: "Media" },
  [SECTION_TYPES.IMAGE]: { label: "Image", category: "Media" },
  [SECTION_TYPES.VIDEO]: { label: "Video", category: "Media" },
  [SECTION_TYPES.LINKS]: { label: "Links", category: "Media" },
  [SECTION_TYPES.DOWNLOADS]: { label: "Downloads", category: "Media" },
  [SECTION_TYPES.BUTTON]: { label: "Button", category: "Media" },
  [SECTION_TYPES.LOCATION]: { label: "Location", category: "Venue" },
  [SECTION_TYPES.DETAILS]: { label: "Details", category: "Venue" },
  [SECTION_TYPES.PRICING]: { label: "Pricing", category: "Commerce" },
  [SECTION_TYPES.FORM]: { label: "Contact Form", category: "Commerce" },
  [SECTION_TYPES.TICKET_TAILOR]: { label: "TicketTailor", category: "Commerce" },
  [SECTION_TYPES.HTML_BLOCK]: { label: "HTML Block", category: "Embed" },
  [SECTION_TYPES.SCRIPT]: { label: "Script", category: "Embed" },
  [SECTION_TYPES.SHORTCODE]: { label: "Shortcode", category: "Embed" },
  [SECTION_TYPES.BLOG]: { label: "Blog", category: "Content" },
  [SECTION_TYPES.COUNTDOWN]: { label: "Countdown", category: "Content" },
  [SECTION_TYPES.ENHANCED_GALLERY]: { label: "Enhanced Gallery", category: "Media" },
};
