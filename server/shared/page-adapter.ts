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
  version?: number;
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
// Page-field registries — the SINGLE SOURCE OF TRUTH for which flat `Page`
// fields live in the `hero_content` jsonb vs the `page_settings.settings` jsonb.
// BOTH the read side (rpcResponseToAppPage, below) and the write side
// (appPageToDbWrites in src/lib/supabase/adapters.ts) drive their pack/unpack
// loops from these arrays, so the two halves can never drift — adding a field in
// one place makes it round-trip automatically. A round-trip guard test
// (src/lib/supabase/__tests__/adapters.roundtrip.test.ts) enforces the invariant.
// (Colors are their own registry, COLOR_DB_KEYS, and are spread in below.)
// ---------------------------------------------------------------------------

/** Flat `Page` fields packed into the `pages_v2.hero_content` jsonb. */
export const HERO_CONTENT_FIELDS = [
  "title", "tagline", "location_text", "start_date", "end_date", "attributes",
  "logo", "favicon", "banner", "hero_image", "hero_image_mobile", "hero_video",
  "hero_image_alt", "hero_background_type", "hero_height",
  "show_hero_scroll_indicator", "hero_scroll_icon",
  "show_media_card", "show_hero_logo", "show_hero_title", "show_hero_tagline",
  "show_hero_location", "show_hero_dates", "hero_blur", "hero_overlay_opacity",
  "hero_shadow_enabled", "hero_shadow_intensity",
  "hero_title_color", "hero_tagline_color", "hero_info_color",
] as const;

/** Flat `Page` fields packed into the `page_settings.settings` jsonb. */
export const SETTINGS_JSONB_FIELDS = [
  // Color keys come from the shared color-token registry (single source of truth).
  ...COLOR_DB_KEYS,
  "font_heading", "font_body",
  "animation_style", "animation_speed", "cta_animation_type",
  "floating_cta_animation_type", "bottom_cta_animation_type", "section_animation_type",
  "page_transition",
  "card_border_radius", "card_shadow_intensity", "card_glow_enabled", "card_effect_style",
  "gradient_direction", "button_style", "button_animation_type", "button_animation_default",
  "button_gradient_start", "button_gradient_end",
  "main_cta_label", "main_cta_target", "main_cta_type", "main_cta_style",
  "secondary_cta_label", "secondary_cta_target", "secondary_cta_type", "secondary_cta_style",
  "cta3_label", "cta3_target", "cta3_type", "cta3_style",
  "cta4_label", "cta4_target", "cta4_type", "cta4_style", "show_hero_buttons",
  "show_bottom_cta", "bottom_cta_label", "bottom_cta_target", "bottom_cta_type",
  "bottom_cta_style", "bottom_cta_heading", "bottom_cta_description", "bottom_cta_bg_type",
  "bottom_cta_bg_color", "bottom_cta_bg_gradient_start", "bottom_cta_bg_gradient_end",
  "bottom_cta_bg_image", "bottom_cta_all_pages",
  "show_floating_cta", "floating_cta_label", "floating_cta_target",
  "floating_cta_type", "floating_cta_style", "floating_cta_all_pages",
  "business_name", "business_tagline", "business_description", "business_email",
  "business_phone", "business_address", "business_website", "show_footer_branding",
  "color_footer_text",
  "enabled_languages", "enable_language_picker",
  "language_switcher_position", "language_switcher_style",
  "language_switcher_text_color", "language_switcher_bg_color",
  "github_repo_name", "footer_links", "seo_keywords", "logo_alt", "page_views",
  "robots_index", "cookie_consent_enabled", "cookie_banner_text", "privacy_policy_url",
  "posthog_enabled", "posthog_api_key", "posthog_api_host", "posthog_consent_mode",
  "meta_pixel_enabled", "meta_pixel_id",
  "google_tags_enabled", "ga4_measurement_id", "google_ads_id", "google_ads_conversion_label",
  "focus_keyword", "canonical_url", "robots_follow",
  "og_title", "og_description", "og_image_alt", "twitter_card_type",
] as const;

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
    version: page.version,

    // Hero layout (dedicated column)
    hero_layout: page.hero_layout,

    // Hero / branding — every field in the hero_content jsonb, driven by the shared
    // HERO_CONTENT_FIELDS registry so this stays symmetric with the write side
    // (appPageToDbWrites) and no field can silently drop. (This block previously
    // lost show_hero_scroll_indicator / hero_scroll_icon — written but never read.)
    ...Object.fromEntries(HERO_CONTENT_FIELDS.map((k) => [k, heroContent[k]])),

    // Social links
    social_links: page.social_links,

    // SEO (from page_settings)
    seo_title: settings?.meta_title ?? undefined,
    seo_description: settings?.meta_description ?? undefined,
    seo_image: settings?.og_image_url ?? undefined,

    // Settings jsonb — every flat field stored in page_settings.settings (colors,
    // typography, effects, CTAs, business, language switcher, GitHub, footer, SEO
    // extras, analytics), driven by the shared SETTINGS_JSONB_FIELDS registry so it
    // stays symmetric with the write side (appPageToDbWrites) and none can drop.
    ...Object.fromEntries(SETTINGS_JSONB_FIELDS.map((k) => [k, settingsJsonb[k]])),

    // Language default (dedicated pages_v2 column, not the settings jsonb)
    default_language: page.default_locale,

    // Sections
    sections: sections.map((entry) => dbSectionToApp(entry.section)),

    // Translations
    translations: Object.keys(translationsRecord).length > 0 ? translationsRecord : undefined,
  };

  return appPage;
}
