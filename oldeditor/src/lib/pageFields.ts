// Allowlist of fields the editor can write to the database
// Excludes: id, created_at, updated_at, page_views, owner_id, attributes (system-managed)
export const EDITOR_OWNED_FIELDS = [
  // Hero content
  'title', 'tagline', 'status',
  'location_text', 'start_date', 'end_date',
  'hero_layout', 'hero_height', 'show_media_card', 'show_hero_logo',
  'show_hero_title', 'show_hero_tagline', 'show_hero_location', 'show_hero_dates',
  'hero_blur', 'hero_overlay_opacity',
  'hero_shadow_enabled', 'hero_shadow_intensity',
  'hero_background_type', 'hero_image', 'hero_video', 'hero_image_alt',
  
  // Branding
  'logo', 'logo_alt', 'favicon', 'banner',
  
  // Colors
  'color_primary', 'color_secondary', 'color_accent', 'color_background', 'color_gradient_end',
  'color_text', 'color_card_background', 'color_secondary_text',
  'color_hero_overlay', 'color_button_text', 'color_link',
  'color_footer_background', 'color_glow', 'color_border',
  
  // Typography
  'font_heading', 'font_body',
  
  // Animation & Effects
  'animation_style', 'animation_speed', 'cta_animation_type', 'section_animation_type',
  'card_border_radius', 'card_shadow_intensity', 'card_glow_enabled', 'card_effect_style',
  'gradient_direction', 'button_style',
  
  // Main CTA
  'main_cta_label', 'main_cta_target', 'main_cta_type',
  
  // Bottom CTA
  'show_bottom_cta', 'bottom_cta_label', 'bottom_cta_target', 'bottom_cta_type',
  'bottom_cta_heading', 'bottom_cta_description',
  'bottom_cta_bg_type', 'bottom_cta_bg_color',
  'bottom_cta_bg_gradient_start', 'bottom_cta_bg_gradient_end', 'bottom_cta_bg_image',
  'bottom_cta_all_pages',

  // Floating CTA
  'show_floating_cta', 'floating_cta_label', 'floating_cta_target', 'floating_cta_type',
  'floating_cta_all_pages',
  
  // Footer/Business
  'business_name', 'business_description', 'business_address',
  'business_email', 'business_phone', 'business_website',
  
  // SEO
  'seo_title', 'seo_description', 'focus_keyword', 'canonical_url',
  'robots_index', 'robots_follow',
  'og_title', 'og_description', 'og_image', 'og_image_alt', 'twitter_card_type',
  
  // Content arrays (JSONB)
  'sections', 'social_links', 'footer_links', 'translations',
  
  // Language settings
  'default_language', 'enabled_languages',
  'language_switcher_position', 'language_switcher_style',
  'language_switcher_text_color', 'language_switcher_bg_color',
  
  // GitHub
  'github_repo_name',
] as const;

export type EditorOwnedField = typeof EDITOR_OWNED_FIELDS[number];

// Date fields that need normalization for comparison (ISO string vs Date noise)
export const DATE_FIELDS = ['start_date', 'end_date'] as const;

// Helper to normalize date values for comparison
export const normalizeForCompare = (key: string, value: unknown): string => {
  if (DATE_FIELDS.includes(key as typeof DATE_FIELDS[number]) && value) {
    try {
      const date = new Date(value as string);
      if (!isNaN(date.getTime())) {
        return date.toISOString().split('T')[0]; // Just the date part
      }
    } catch {
      // Fall through to JSON stringify
    }
  }
  return JSON.stringify(value);
};

// Helper to build safe update payload from allowlisted fields only
export function buildPageUpdatePayload(page: Record<string, unknown>): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const key of EDITOR_OWNED_FIELDS) {
    const value = page[key];
    if (value !== undefined) {
      payload[key] = value;
    }
  }
  return payload;
}
