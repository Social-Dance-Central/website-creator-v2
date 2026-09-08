/**
 * @file server/shared/page-adapter.ts
 * @description SINGLE SOURCE OF TRUTH for page assembly — the read-side
 *   adapters that turn the raw DB rows (the `get_full_page` RPC shape) into the
 *   app `Page`/`Section` objects. Shared by BOTH the editor (src, Vite build,
 *   via the `@shared` alias) and the export worker (server, tsc build).
 *
 *   The worker uses the service-role client (no `auth.uid()`) so it cannot call
 *   the SECURITY DEFINER `get_full_page` RPC; instead it queries the tables
 *   directly and feeds the same `RpcFullPage` shape into `rpcResponseToAppPage`
 *   here. The editor wraps these in thin typed adapters (see
 *   src/lib/supabase/adapters.ts) so it keeps `Page`/`Section` return types.
 *
 * NOTE: This module is intentionally loosely typed — it returns
 * `Record<string, unknown>` instead of importing `Page`/`Section` from
 * `@/types`, so it stays usable from the worker's `server/`-rooted tsc build
 * (which has no `@/` alias). The editor re-applies the typed contract via
 * wrappers; the editor also re-validates with Zod after calling it. Keeping the
 * transform here means there is exactly ONE implementation — no drift between
 * editor and worker.
 */

import { COLOR_DB_KEYS } from "./color-tokens.js";

// Card-grid layouts (2/3/4 cards per row). Kept as a local literal set so this
// worker-safe module needs no `@/`-aliased import of section-layout-matrix.
const CARD_GRID_LAYOUTS = new Set(["card-half", "card-third", "card-quarter"]);

// ---------------------------------------------------------------------------
// DB-side types (raw rows returned by Supabase / RPCs)
// ---------------------------------------------------------------------------

export interface DbSection {
  id: string;
  page_id: string;
  type: string;
  layout: string;
  sort_order: number;
  visible: boolean;
  label: string;
  description?: string | null;
  bg_type: "default" | "solid" | "gradient" | "image" | "video";
  bg_value?: string | null;
  content: Record<string, unknown>;
  design: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface RpcPageRow {
  id: string;
  owner_id: string;
  slug: string;
  status: string;
  default_locale: string;
  hero_layout: string;
  hero_content: Record<string, unknown>;
  nav_mode: string;
  nav_links: unknown[];
  social_links: unknown[];
  custom_css?: string | null;
  custom_head_html?: string | null;
  published_at?: string | null;
  created_at: string;
  updated_at: string;
  theme_id?: string | null;
}

export interface RpcSettingsRow {
  meta_title?: string | null;
  meta_description?: string | null;
  og_image_url?: string | null;
  favicon_url?: string | null;
  google_analytics_id?: string | null;
  custom_domain?: string | null;
  settings: Record<string, unknown>;
}

export interface RpcSectionEntry {
  section: DbSection;
  translations: Array<{
    locale: string;
    content: Record<string, unknown>;
    label?: string | null;
    description?: string | null;
  }>;
}

export interface RpcTranslationRow {
  locale: string;
  hero_content?: Record<string, unknown>;
  meta_title?: string | null;
  meta_description?: string | null;
}

export interface RpcBlogPost {
  [key: string]: unknown;
}

export interface RpcFullPage {
  page: RpcPageRow;
  settings: RpcSettingsRow | null;
  sections: RpcSectionEntry[];
  translations: RpcTranslationRow[];
  blog_posts: RpcBlogPost[];
}

// ---------------------------------------------------------------------------
// Section DB → App
// ---------------------------------------------------------------------------

export function dbSectionToApp(db: DbSection): Record<string, unknown> {
  const design: Record<string, unknown> = db.design;

  // Resolve section (line) background fields from bg_type + bg_value
  let background_type: string | undefined = db.bg_type === "default" ? undefined : db.bg_type;
  let background_color: string | undefined;
  let background_image: string | undefined;
  let background_video: string | undefined;

  if (db.bg_type === "solid") {
    background_color = db.bg_value ?? undefined;
  } else if (db.bg_type === "gradient") {
    background_color = db.bg_value ?? undefined;
  } else if (db.bg_type === "image") {
    background_image = db.bg_value ?? undefined;
  } else if (db.bg_type === "video") {
    background_video = db.bg_value ?? undefined;
  }

  // Line-background gradient/overlay live in the design jsonb.
  let gradient_start = design["gradient_start"];
  let gradient_end = design["gradient_end"];
  let overlay_opacity = design["overlay_opacity"];

  // Card background (paints the card box). Stored entirely in the design jsonb.
  let card_background_type = design["card_background_type"];
  let card_background_color = design["card_background_color"];
  let card_gradient_start = design["card_gradient_start"];
  let card_gradient_end = design["card_gradient_end"];
  let card_background_image = design["card_background_image"];
  let card_background_video = design["card_background_video"];
  let card_overlay_opacity = design["card_overlay_opacity"];

  // MIGRATION (idempotent, read-time): historically a card-grid section's
  // `background_*` was painted onto the CARD box. The new model splits card vs.
  // line background, so move any existing in-line background into the card slot
  // and reset the line background to default — preserving the exact look with no
  // manual editing. Only fires for card-grid layouts that have a real background
  // and haven't been migrated yet (`card_background_type` still unset).
  if (
    CARD_GRID_LAYOUTS.has(db.layout) &&
    card_background_type == null &&
    background_type != null &&
    background_type !== "default"
  ) {
    card_background_type = background_type;
    card_background_color = background_color;
    card_background_image = background_image;
    card_background_video = background_video;
    card_gradient_start = gradient_start;
    card_gradient_end = gradient_end;
    card_overlay_opacity = overlay_opacity;
    // Line background becomes default (nothing behind the card, as before).
    background_type = undefined;
    background_color = undefined;
    background_image = undefined;
    background_video = undefined;
    gradient_start = undefined;
    gradient_end = undefined;
    overlay_opacity = undefined;
  }

  const candidate: Record<string, unknown> = {
    id: db.id,
    type: db.type,
    layout: db.layout,
    sort_order: db.sort_order,
    show: db.visible,
    label: db.label,
    description: db.description ?? undefined,
    background_type,
    background_color,
    background_image,
    background_image_mobile: design["background_image_mobile"],
    background_video,
    content: db.content,
    // Extract from design jsonb
    card_style: design["card_style"],
    card_span: design["card_span"],
    title_alignment: design["title_alignment"],
    title_heading_level: design["title_heading_level"],
    title_color: design["title_color"],
    subtitle_color: design["subtitle_color"],
    show_title: design["show_title"],
    show_subtitle: design["show_subtitle"],
    gradient_start,
    gradient_end,
    overlay_opacity,
    // Card background (post-migration values)
    card_background_type,
    card_background_color,
    card_gradient_start,
    card_gradient_end,
    card_background_image,
    card_background_video,
    card_overlay_opacity,
    card_hide_border: design["card_hide_border"],
    navigation_mode: design["navigation_mode"],
    parent_section_id: design["parent_section_id"],
    page_slug: design["page_slug"],
    hidden_location: design["hidden_location"],
    hidden_parent_id: design["hidden_parent_id"],
    divider_type: design["divider_type"],
    divider_color: design["divider_color"],
    divider_intensity: design["divider_intensity"],
    spacing_to_next: design["spacing_to_next"],
    full_width_inset: design["full_width_inset"],
  };

  // Remove undefined keys to keep the object clean (no dynamic delete — use filter)
  const app = Object.fromEntries(
    Object.entries(candidate).filter(([, v]) => v !== undefined),
  );

  return app;
}

// ---------------------------------------------------------------------------
// RPC response → App Page
// ---------------------------------------------------------------------------

interface TranslationSectionEntry {
  label?: string;
  description?: string;
  content?: Record<string, unknown>;
}

interface Translation {
  title?: string;
  tagline?: string;
  location_text?: string;
  seo_title?: string;
  seo_description?: string;
  sections?: Record<string, TranslationSectionEntry>;
  [key: string]: unknown;
}

export function rpcResponseToAppPage(rpc: RpcFullPage): Record<string, unknown> {
  const { page, settings, sections, translations } = rpc;

  const heroContent: Record<string, unknown> = page.hero_content;
  const settingsJsonb: Record<string, unknown> = settings?.settings ?? {};

  // Build translation record keyed by locale.
  // Page-level: every field packed into hero_content on save comes back (spread),
  // with SEO restored from the dedicated meta columns. Symmetric with the save
  // side (appPageToDbWrites) so all translatable page fields round-trip.
  const translationsRecord: Record<string, Translation> = {};
  for (const t of translations) {
    const heroFields = t.hero_content ?? {};
    translationsRecord[t.locale] = {
      ...heroFields,
      seo_title: t.meta_title ?? undefined,
      seo_description: t.meta_description ?? undefined,
    };
  }
  // Section-level: fold each section's per-locale override into
  // translations[locale].sections[sectionId] — the shape the editor writes and
  // the public renderer merges. A locale with only section overrides (no
  // page_translations row) still gets a bucket here.
  for (const entry of sections) {
    for (const st of entry.translations) {
      const bucket = (translationsRecord[st.locale] ??= {});
      const sectionsMap = (bucket.sections ??= {});
      sectionsMap[entry.section.id] = {
        content: st.content,
        label: st.label ?? undefined,
        description: st.description ?? undefined,
      };
    }
  }

  const appPage: Record<string, unknown> = {
    // Identity
    id: page.id,
    owner_id: page.owner_id,
    slug: page.slug,
    status: page.status,
    created_at: page.created_at,
    updated_at: page.updated_at,

    // Hero / branding (from hero_content jsonb)
    hero_layout: page.hero_layout,
    title: heroContent["title"] as string | undefined,
    tagline: heroContent["tagline"] as string | undefined,
    location_text: heroContent["location_text"] as string | undefined,
    start_date: heroContent["start_date"] as string | undefined,
    end_date: heroContent["end_date"] as string | undefined,
    attributes: heroContent["attributes"] as string[] | undefined,
    logo: heroContent["logo"] as string | undefined,
    favicon: heroContent["favicon"] as string | undefined,
    banner: heroContent["banner"] as string | undefined,
    hero_image: heroContent["hero_image"] as string | undefined,
    hero_image_mobile: heroContent["hero_image_mobile"] as string | undefined,
    hero_video: heroContent["hero_video"] as string | undefined,
    hero_image_alt: heroContent["hero_image_alt"] as string | undefined,
    hero_background_type: heroContent["hero_background_type"] as string | undefined,
    hero_height: heroContent["hero_height"] as string | undefined,
    show_media_card: heroContent["show_media_card"] as boolean | undefined,
    show_hero_logo: heroContent["show_hero_logo"] as boolean | undefined,
    show_hero_title: heroContent["show_hero_title"] as boolean | undefined,
    show_hero_tagline: heroContent["show_hero_tagline"] as boolean | undefined,
    show_hero_location: heroContent["show_hero_location"] as boolean | undefined,
    show_hero_dates: heroContent["show_hero_dates"] as boolean | undefined,
    hero_blur: heroContent["hero_blur"] as number | undefined,
    hero_overlay_opacity: heroContent["hero_overlay_opacity"] as number | undefined,
    hero_shadow_enabled: heroContent["hero_shadow_enabled"] as boolean | undefined,
    hero_shadow_intensity: heroContent["hero_shadow_intensity"] as string | undefined,
    hero_title_color: heroContent["hero_title_color"] as string | undefined,
    hero_tagline_color: heroContent["hero_tagline_color"] as string | undefined,
    hero_info_color: heroContent["hero_info_color"] as string | undefined,

    // Social links
    social_links: page.social_links,

    // SEO (from page_settings)
    seo_title: settings?.meta_title ?? undefined,
    seo_description: settings?.meta_description ?? undefined,
    seo_image: settings?.og_image_url ?? undefined,

    // Settings jsonb — colors (keys from the shared color-token registry)
    ...Object.fromEntries(
      COLOR_DB_KEYS.map((k) => [k, settingsJsonb[k] as string | undefined]),
    ),

    // Typography
    font_heading: settingsJsonb["font_heading"] as string | undefined,
    font_body: settingsJsonb["font_body"] as string | undefined,

    // Animation / effects
    animation_style: settingsJsonb["animation_style"] as string | undefined,
    animation_speed: settingsJsonb["animation_speed"] as string | undefined,
    cta_animation_type: settingsJsonb["cta_animation_type"] as string | undefined,
    floating_cta_animation_type: settingsJsonb["floating_cta_animation_type"] as string | undefined,
    bottom_cta_animation_type: settingsJsonb["bottom_cta_animation_type"] as string | undefined,
    section_animation_type: settingsJsonb["section_animation_type"] as string | undefined,
    page_transition: settingsJsonb["page_transition"] as
      | "relaxing"
      | "sharp"
      | "none"
      | undefined,
    card_border_radius: settingsJsonb["card_border_radius"] as string | undefined,
    card_shadow_intensity: settingsJsonb["card_shadow_intensity"] as string | undefined,
    card_glow_enabled: settingsJsonb["card_glow_enabled"] as boolean | undefined,
    card_effect_style: settingsJsonb["card_effect_style"] as string | undefined,
    gradient_direction: settingsJsonb["gradient_direction"] as string | undefined,
    button_style: settingsJsonb["button_style"] as string | undefined,
    button_animation_type: settingsJsonb["button_animation_type"] as string | undefined,
    button_animation_default: settingsJsonb["button_animation_default"] as string | undefined,
    button_gradient_start: settingsJsonb["button_gradient_start"] as string | undefined,
    button_gradient_end: settingsJsonb["button_gradient_end"] as string | undefined,

    // Main CTA
    main_cta_label: settingsJsonb["main_cta_label"] as string | undefined,
    main_cta_target: settingsJsonb["main_cta_target"] as string | undefined,
    main_cta_type: settingsJsonb["main_cta_type"] as string | undefined,
    main_cta_style: settingsJsonb["main_cta_style"] as string | undefined,

    // Secondary hero CTA
    secondary_cta_label: settingsJsonb["secondary_cta_label"] as string | undefined,
    secondary_cta_target: settingsJsonb["secondary_cta_target"] as string | undefined,
    secondary_cta_type: settingsJsonb["secondary_cta_type"] as string | undefined,
    secondary_cta_style: settingsJsonb["secondary_cta_style"] as string | undefined,
    // Optional 3rd + 4th hero CTAs (label/target/type + per-button style).
    cta3_label: settingsJsonb["cta3_label"] as string | undefined,
    cta3_target: settingsJsonb["cta3_target"] as string | undefined,
    cta3_type: settingsJsonb["cta3_type"] as string | undefined,
    cta3_style: settingsJsonb["cta3_style"] as string | undefined,
    cta4_label: settingsJsonb["cta4_label"] as string | undefined,
    cta4_target: settingsJsonb["cta4_target"] as string | undefined,
    cta4_type: settingsJsonb["cta4_type"] as string | undefined,
    cta4_style: settingsJsonb["cta4_style"] as string | undefined,
    show_hero_buttons: settingsJsonb["show_hero_buttons"] as boolean | undefined,

    // Bottom CTA
    show_bottom_cta: settingsJsonb["show_bottom_cta"] as boolean | undefined,
    bottom_cta_label: settingsJsonb["bottom_cta_label"] as string | undefined,
    bottom_cta_target: settingsJsonb["bottom_cta_target"] as string | undefined,
    bottom_cta_type: settingsJsonb["bottom_cta_type"] as string | undefined,
    bottom_cta_style: settingsJsonb["bottom_cta_style"] as string | undefined,
    bottom_cta_heading: settingsJsonb["bottom_cta_heading"] as string | undefined,
    bottom_cta_description: settingsJsonb["bottom_cta_description"] as string | undefined,
    bottom_cta_bg_type: settingsJsonb["bottom_cta_bg_type"] as string | undefined,
    bottom_cta_bg_color: settingsJsonb["bottom_cta_bg_color"] as string | undefined,
    bottom_cta_bg_gradient_start: settingsJsonb["bottom_cta_bg_gradient_start"] as string | undefined,
    bottom_cta_bg_gradient_end: settingsJsonb["bottom_cta_bg_gradient_end"] as string | undefined,
    bottom_cta_bg_image: settingsJsonb["bottom_cta_bg_image"] as string | undefined,
    bottom_cta_all_pages: settingsJsonb["bottom_cta_all_pages"] as boolean | undefined,

    // Floating CTA
    show_floating_cta: settingsJsonb["show_floating_cta"] as boolean | undefined,
    floating_cta_label: settingsJsonb["floating_cta_label"] as string | undefined,
    floating_cta_target: settingsJsonb["floating_cta_target"] as string | undefined,
    floating_cta_type: settingsJsonb["floating_cta_type"] as string | undefined,
    floating_cta_style: settingsJsonb["floating_cta_style"] as string | undefined,
    floating_cta_all_pages: settingsJsonb["floating_cta_all_pages"] as boolean | undefined,

    // Business
    business_name: settingsJsonb["business_name"] as string | undefined,
    business_tagline: settingsJsonb["business_tagline"] as string | undefined,
    business_description: settingsJsonb["business_description"] as string | undefined,
    business_email: settingsJsonb["business_email"] as string | undefined,
    business_phone: settingsJsonb["business_phone"] as string | undefined,
    business_address: settingsJsonb["business_address"] as string | undefined,
    business_website: settingsJsonb["business_website"] as string | undefined,
    show_footer_branding: settingsJsonb["show_footer_branding"] as boolean | undefined,
    // Optional explicit footer text color; when unset the footer auto-contrasts.
    color_footer_text: settingsJsonb["color_footer_text"] as string | undefined,

    // Language
    default_language: page.default_locale,
    enabled_languages: settingsJsonb["enabled_languages"] as string[] | undefined,
    enable_language_picker: settingsJsonb["enable_language_picker"] as boolean | undefined,
    language_switcher_position: settingsJsonb["language_switcher_position"] as string | undefined,
    language_switcher_style: settingsJsonb["language_switcher_style"] as string | undefined,
    language_switcher_text_color: settingsJsonb["language_switcher_text_color"] as string | undefined,
    language_switcher_bg_color: settingsJsonb["language_switcher_bg_color"] as string | undefined,

    // GitHub
    github_repo_name: settingsJsonb["github_repo_name"] as string | undefined,

    // Footer / SEO extras
    footer_links: settingsJsonb["footer_links"],
    seo_keywords: settingsJsonb["seo_keywords"] as string | undefined,
    logo_alt: settingsJsonb["logo_alt"] as string | undefined,
    page_views: settingsJsonb["page_views"] as number | undefined,
    robots_index: settingsJsonb["robots_index"] as boolean | undefined,
    focus_keyword: settingsJsonb["focus_keyword"] as string | undefined,
    canonical_url: settingsJsonb["canonical_url"] as string | undefined,
    robots_follow: settingsJsonb["robots_follow"] as boolean | undefined,
    og_title: settingsJsonb["og_title"] as string | undefined,
    og_description: settingsJsonb["og_description"] as string | undefined,
    og_image_alt: settingsJsonb["og_image_alt"] as string | undefined,
    twitter_card_type: settingsJsonb["twitter_card_type"] as string | undefined,
    cookie_consent_enabled: settingsJsonb["cookie_consent_enabled"] as boolean | undefined,
    privacy_policy_url: settingsJsonb["privacy_policy_url"] as string | undefined,
    cookie_banner_text: settingsJsonb["cookie_banner_text"] as string | undefined,

    // Analytics (PostHog)
    posthog_enabled: settingsJsonb["posthog_enabled"] as boolean | undefined,
    posthog_api_key: settingsJsonb["posthog_api_key"] as string | undefined,
    posthog_api_host: settingsJsonb["posthog_api_host"] as string | undefined,
    posthog_consent_mode: settingsJsonb["posthog_consent_mode"] as
      | "cookieless-default"
      | "consent-first"
      | undefined,

    // Marketing (Meta Pixel)
    meta_pixel_enabled: settingsJsonb["meta_pixel_enabled"] as boolean | undefined,
    meta_pixel_id: settingsJsonb["meta_pixel_id"] as string | undefined,

    // Google tags (GA4 + Google Ads)
    google_tags_enabled: settingsJsonb["google_tags_enabled"] as boolean | undefined,
    ga4_measurement_id: settingsJsonb["ga4_measurement_id"] as string | undefined,
    google_ads_id: settingsJsonb["google_ads_id"] as string | undefined,
    google_ads_conversion_label: settingsJsonb["google_ads_conversion_label"] as string | undefined,

    // Sections
    sections: sections.map((entry) => dbSectionToApp(entry.section)),

    // Translations
    translations: Object.keys(translationsRecord).length > 0 ? translationsRecord : undefined,
  };

  return appPage;
}
