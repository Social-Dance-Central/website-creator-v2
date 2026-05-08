/**
 * @file sectionLayoutMatrix.ts
 * @description Defines allowed layout combinations for each section type.
 * This is the single source of truth for section type × layout validation.
 * Used by both the editor (to filter dropdown options) and export (to auto-correct).
 */

/**
 * Allowed layouts per section type.
 * - "card": Standard card with padding and background
 * - "card-half": Half-width card (two per row) - NOT suitable for complex/wide content
 * - "full-width": Edge-to-edge layout without card styling
 */
export const ALLOWED_LAYOUTS: Record<string, readonly string[]> = {
  // Content sections - most support all layouts
  about: ["card", "card-half", "full-width"],
  highlights: ["card", "card-half", "full-width"],
  info: ["card", "card-half", "full-width"],
  countdown: ["card", "card-half", "full-width"],
  attributes: ["card", "card-half", "full-width"],
  
  // Media sections
  gallery: ["card", "card-half", "full-width"],   // Grid adapts columns for half
  image: ["card", "card-half", "full-width"],     // Single image works at half
  video: ["card", "full-width"],                  // Video needs width
  downloads: ["card", "card-half", "full-width"], // File list stacks vertically
  
  // Interactive sections - need full width for usability
  links: ["card", "card-half", "full-width"],     // Link lists work at half
  button: ["card", "card-half", "full-width"],    // Single button works at half
  
  // Complex sections - require more space
  testimonials: ["card", "full-width"],           // Carousel/grid needs space
  pricing: ["card", "full-width"],                // Pricing tiers need space
  form: ["card", "full-width"],                   // Form inputs need width
  
  // Venue sections
  location: ["card", "card-half", "full-width"],  // Compact venue info works at half
  details: ["card", "full-width"],                // Details list needs space
  
  // Embed sections - flexible based on content
  html_block: ["card", "card-half", "full-width"],
  script: ["card", "card-half", "full-width"],
  shortcode: ["card", "card-half", "full-width"],
  ticket_tailor: ["card", "full-width"],          // Widget needs space
  
  // Blog section
  blog: ["card", "full-width"],                   // Post grid needs space
} as const;

/**
 * All possible layout values.
 */
export const ALL_LAYOUTS = ["card", "card-half", "full-width"] as const;
export type LayoutType = (typeof ALL_LAYOUTS)[number];

/**
 * Check if a layout is allowed for a given section type.
 * Returns true if the section type is unknown (permissive for future types).
 */
export function isLayoutAllowed(sectionType: string, layout: string): boolean {
  const allowedLayouts = ALLOWED_LAYOUTS[sectionType];
  
  // If section type is unknown, allow all layouts (future-proof)
  if (!allowedLayouts) {
    return true;
  }
  
  return allowedLayouts.includes(layout);
}

/**
 * Get allowed layouts for a section type.
 * Returns all layouts if section type is unknown.
 */
export function getAllowedLayouts(sectionType: string): readonly string[] {
  return ALLOWED_LAYOUTS[sectionType] ?? ALL_LAYOUTS;
}

/**
 * Get the default (fallback) layout for a section type.
 * Returns "card" as the safest default.
 */
export function getDefaultLayout(sectionType: string): string {
  const allowed = getAllowedLayouts(sectionType);
  return allowed.includes("card") ? "card" : /* v8 ignore next */ (allowed[0] ?? "card");
}

/**
 * Get all section types that support a specific layout.
 */
export function getSectionTypesForLayout(layout: string): string[] {
  return Object.entries(ALLOWED_LAYOUTS)
    .filter(([_, layouts]) => layouts.includes(layout))
    .map(([type]) => type);
}
