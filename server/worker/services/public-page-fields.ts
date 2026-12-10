/**
 * The page fields the PUBLISHED site's client bundle may carry (src/data/pageData.ts).
 *
 * An ALLOWLIST, not a denylist: a field added to the Page schema later is NOT
 * baked into every customer site until someone decides it is public and adds it here.
 * Every Page schema field must be classified exactly once, in {@link PUBLIC_PAGE_FIELDS}
 * or in {@link NON_PUBLIC_PAGE_FIELDS}; `public-page-fields.parity.test.ts` fails on an
 * unclassified field and on any field that exported code reads but this list leaves out
 * (it scans the export source set: the collector's directories, the manifest's root
 * files and shared registries, and the scaffold templates).
 *
 * Colour tokens and app-plugin switches are read through their registries
 * (`COLOR_TOKENS`, `APP_PLUGIN_FIELDS`), so they are public by registry: a new token or
 * plugin ships with the registry entry that makes the site read it.
 *
 * Only `src/data/pageData.ts` is shaped here. The server-side generators (index.html,
 * manifest, robots, server.js config) still see the full page.
 *
 * The allowlist is TOP-LEVEL only: `translations[locale]` carries every key of
 * `page_translations.hero_content` (filtered only by `translationSchema` on write) and
 * `sections` ship whole (forms stripped by `stripFormSubmitOnlyFields`, points-pool answer
 * keys by `stripPollAnswerKeys`). Both hold only
 * rendered content today; if a private value ever lands in either, extend this allowlist
 * into them (e.g. `translations[locale]` by `TRANSLATABLE_PAGE_FIELD_KEYS`).
 */
import { COLOR_TOKENS } from "../../shared/color-tokens.js";
import { APP_PLUGIN_FIELDS } from "../../shared/app-plugins.js";

/** Page fields the exported site reads (schema order; colour tokens and plugins are added below). */
const READ_BY_EXPORTED_SITE = [
  "id", "slug", "title", "tagline", "location_text", "start_date", "end_date", "attributes", "logo",
  "hero_logo", "favicon", "banner", "hero_image", "hero_image_focal", "hero_image_mobile",
  "hero_image_mobile_focal", "hero_video", "hero_video_poster", "hero_video_poster_focal", "hero_video_description",
  "hero_image_alt", "hero_background_type", "hero_background_fixed", "hero_slides", "hero_layout",
  "hero_height", "show_hero_section", "show_hero_scroll_indicator", "hero_scroll_icon", "show_media_card",
  "show_hero_logo", "show_hero_title", "show_hero_tagline", "show_hero_location", "show_hero_dates",
  "hero_blur", "hero_overlay_opacity", "hero_shadow_enabled", "hero_shadow_intensity", "hero_text_shadow", "hero_title_color",
  "hero_tagline_color", "hero_info_color", "font_heading", "font_body", "animation_style",
  "animation_speed", "cta_animation_type", "floating_cta_animation_type", "bottom_cta_animation_type",
  "section_animation_type", "page_transition", "card_border_radius", "card_shadow_intensity",
  "card_effect_style", "gradient_direction", "button_style", "button_animation_type",
  "button_animation_default", "button_gradient_start", "button_gradient_end", "main_cta_label",
  "main_cta_target", "main_cta_type", "main_cta_style", "secondary_cta_label", "secondary_cta_target",
  "secondary_cta_type", "secondary_cta_style", "cta3_label", "cta3_target", "cta3_type", "cta3_style",
  "cta4_label", "cta4_target", "cta4_type", "cta4_style", "show_hero_buttons", "show_bottom_cta",
  "bottom_cta_label", "bottom_cta_target", "bottom_cta_type", "bottom_cta_style", "bottom_cta_heading",
  "bottom_cta_description", "bottom_cta_bg_type", "bottom_cta_bg_color", "bottom_cta_bg_gradient_start",
  "bottom_cta_bg_gradient_end", "bottom_cta_bg_image", "bottom_cta_bg_focal", "bottom_cta_all_pages",
  "show_floating_cta", "floating_cta_label", "floating_cta_target", "floating_cta_type",
  "floating_cta_style", "floating_cta_all_pages", "floating_cta_social_icon", "business_name", "business_tagline",
  "business_description", "business_email", "business_phone", "business_address", "business_website",
  "business_type", "business_locality", "business_region", "business_postal_code", "business_country",
  "business_latitude", "business_longitude", "business_opening_hours", "show_footer_branding",
  "color_footer_text", "footer_bg_type", "footer_gradient_start", "footer_gradient_end", "footer_bg_image",
  "footer_bg_image_mobile", "footer_bg_focal", "footer_overlay_opacity", "footer_padding_y",
  "footer_max_width", "footer_block_gap", "footer_columns", "footer_business_align", "footer_links_align",
  "footer_social_align", "footer_bottom_align", "footer_heading_size", "footer_body_size",
  "footer_link_style", "footer_social_icon_shape", "footer_show_top_border", "footer_show_bottom_divider",
  "seo_title", "seo_description", "seo_image", "logo_alt", "robots_index", "canonical_url",
  "robots_follow", "og_title", "og_description", "og_image_alt", "twitter_card_type", "home_seo_title",
  "cookie_consent_enabled", "privacy_policy_url", "cookie_banner_text", "posthog_enabled",
  "posthog_api_key", "posthog_api_host", "posthog_consent_mode", "meta_pixel_enabled", "meta_pixel_id",
  "google_tags_enabled", "ga4_measurement_id", "google_ads_id", "google_ads_conversion_label",
  "google_ads_phone_conversion_label", "ga4_lead_event", "ga4_lead_whatsapp_event", "ga4_lead_phone_event",
  "sections", "social_links", "footer_links", "created_at", "updated_at", "translations",
  "default_language", "enabled_languages", "enable_language_picker", "language_switcher_position",
  "language_switcher_style", "language_switcher_text_color", "language_switcher_bg_color",
  "show_home_nav_link", "home_nav_label", "app_mode", "app_home_layout", "app_menu_style",
  "app_menu_depth", "app_header_style", "app_footer_style", "app_footer_links", "app_title_glow",
  "app_install_banner", "app_scores_hidden", "app_scores_hidden_image", "app_scores_hidden_order", "app_backend_url", "app_backend_anon_key", "app_push_public_key", "app_timezone",
  "app_name", "app_short_name", "app_manage_name",
  // The staff app's address: /manage keeps organizers signed in only there (no author pages on
  // that origin). Not a secret: /manage on the site's address already redirects to it.
  "app_manage_url", "app_icon", "app_theme_color", "app_splash_color", "app_podium_background",
  // The Ticket store section opens Stripe.js with the publishable key and, with Stripe
  // Connect, the connected account (both public by Stripe's design; the secret key never
  // leaves the site's Railway service).
  "ticket_stripe_mode", "ticket_stripe_publishable_key", "ticket_stripe_account",
  "nav_dropdown_parent_link", "nav_layout", "nav_sticky", "nav_background_opacity", "nav_height",
  "nav_logo_height", "nav_show_border", "nav_width", "nav_show_cta", "nav_cta_label", "nav_cta_target",
  "nav_cta_type", "nav_cta_style", "nav_font", "nav_link_weight", "nav_link_size", "nav_link_uppercase",
  "nav_link_letter_spacing", "nav_show_progress",
  // Added by the generator (not a schema field), shrunk to what the routes and 404 gate read.
  "child_pages",
] as const;

export const PUBLIC_PAGE_FIELDS: ReadonlySet<string> = new Set<string>([
  ...READ_BY_EXPORTED_SITE,
  ...COLOR_TOKENS.map((token) => token.db),
  ...APP_PLUGIN_FIELDS,
]);

/**
 * Page fields that never ship in the client bundle, each with why. Listed (not just
 * left out) so the classification test can tell "decided private" from "forgotten".
 * @internal read by public-page-fields.parity.test.ts; the generator only needs the allowlist.
 */
export const NON_PUBLIC_PAGE_FIELDS = [
  // Editor/database bookkeeping: the owner's auth UUID, the GitHub repository the site
  // deploys to, the row's optimistic-lock version and status.
  "owner_id",
  "github_repo_name",
  "version",
  "status",
  // Editor-only: a view counter, the legacy glow switch (the editor maps it onto
  // card_effect_style) and SEO helper inputs the site never renders.
  "page_views",
  "card_glow_enabled",
  "seo_keywords",
  "focus_keyword",
  // Organizer tooling: the address printed in wristband QR codes (the editor's print
  // sheet) and the published app's origin the announcement composer sends to.
  "app_wristband_url",
  "app_published_url",
  // The Ticket store's Turso database: the export bakes it into server.js (TICKET_DB_URL);
  // the browser never talks to the database.
  "ticket_db_url",
  // The Ticket store's platform fee (Stripe Connect): only server.js charges it.
  "ticket_fee_percent", "ticket_fee_fixed",
  // Visitor statistics switch: the export bakes the beacon into index.html (or leaves it
  // out); the site's bundle never reads it.
  "visit_stats_enabled",
] as const;
