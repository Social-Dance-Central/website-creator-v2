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

/** Stable discriminator for the Admin tab's whole-page import/export format. */
export const FULL_PAGE_EXPORT_KIND = "full-page-v2" as const;

/** Serialize the canonical Admin-import envelope in browser and worker builds. */
export function serializeFullPageExport(
  page: unknown,
  blogPosts: readonly unknown[],
): string {
  return JSON.stringify({
    version: 1,
    kind: FULL_PAGE_EXPORT_KIND,
    page,
    blogPosts,
  }, null, 2);
}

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

/**
 * DEAD ON READ — persisted by save_full_page, never mapped to Page or pageSchema;
 * wire via pageSchema + write side + round-trip test before use.
 *
 * These ten columns exist in the database and come back in the `get_full_page`
 * payload, but `rpcResponseToAppPage` below never copies them onto the app
 * `Page`, and `pageSchema` (src/schemas/page.ts) does not declare them — so
 * nothing in the editor, the renderers, or the export worker can observe them:
 *
 *   pages_v2:      custom_css, custom_head_html, nav_mode, nav_links,
 *                  theme_id, published_at
 *   page_settings: favicon_url, google_analytics_id, custom_domain
 *
 * Some are actively written (`appPageToDbWrites` in src/lib/supabase/adapters.ts
 * explicitly writes `undefined` for nav_mode / nav_links / custom_css /
 * custom_head_html), so a value can be stored and then be invisible forever.
 * Reading one of them "because the column is right there" is how silent
 * read/write asymmetry gets introduced: the field must be added to
 * `pageSchema`, unpacked here, packed by the write side, and covered by the
 * round-trip guard (src/lib/supabase/__tests__/adapters.roundtrip.test.ts) —
 * all four, or not at all. (A related column, `page_settings.password_hash`, is
 * deliberately NOT declared here: both RPCs strip it with
 * `to_jsonb(ps.*) - 'password_hash'`, and it must stay off the client payload.)
 *
 * `favicon_url` is no longer written either: `favicon` is the canonical copy,
 * packed into `hero_content` via `HERO_CONTENT_FIELDS` below — the
 * `page_settings.favicon_url` column was a legacy mirror that nothing read, so
 * the write side stopped populating it and `RpcSettingsRow` below no longer
 * declares it.
 */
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
  /** Admin-guarded dedicated column (`pages_v2.github_repo_name`). Canonical home
   *  for the export target repo — read directly below, no longer via the settings
   *  jsonb (that legacy copy is being retired). */
  github_repo_name?: string | null;
}

/** See the DEAD ON READ block above {@link RpcPageRow}: `google_analytics_id`
 *  and `custom_domain` are persisted but never mapped onto `Page`. Only
 *  `meta_title`, `meta_description`, `og_image_url` and the `settings` jsonb
 *  are read. (`favicon_url` isn't declared here at all — see the note above
 *  {@link RpcPageRow} on why it was dropped as a dead mirror field.) */
export interface RpcSettingsRow {
  meta_title?: string | null;
  meta_description?: string | null;
  og_image_url?: string | null;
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
  "logo", "favicon", "banner", "hero_image", "hero_image_focal",
  "hero_image_mobile", "hero_image_mobile_focal", "hero_video",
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
  "bottom_cta_bg_image", "bottom_cta_bg_focal", "bottom_cta_all_pages",
  "show_floating_cta", "floating_cta_label", "floating_cta_target",
  "floating_cta_type", "floating_cta_style", "floating_cta_all_pages",
  "business_name", "business_tagline", "business_description", "business_email",
  "business_phone", "business_address", "business_website", "show_footer_branding",
  "color_footer_text",
  // Footbar — deep footer personalization (background, spacing, layout, text/borders).
  "footer_bg_type", "footer_gradient_start", "footer_gradient_end",
  "footer_bg_image", "footer_bg_image_mobile", "footer_bg_focal", "footer_overlay_opacity",
  "footer_padding_y", "footer_max_width", "footer_block_gap",
  "footer_columns", "footer_business_align", "footer_links_align", "footer_social_align",
  "footer_bottom_align", "footer_heading_size", "footer_body_size", "footer_link_style",
  "footer_social_icon_shape", "footer_show_top_border", "footer_show_bottom_divider",
  // Local-SEO structured data (JSON-LD LocalBusiness).
  "business_type", "business_locality", "business_region", "business_postal_code",
  "business_country",
  "enabled_languages", "enable_language_picker",
  "language_switcher_position", "language_switcher_style",
  "language_switcher_text_color", "language_switcher_bg_color",
  "show_home_nav_link", "home_nav_label",
  // NOTE: github_repo_name intentionally NOT here — it lives on the dedicated
  // admin-guarded pages_v2.github_repo_name column (read/written directly). Keeping
  // it out of this registry stops the projection from re-mirroring it into the
  // settings jsonb (the legacy duplicate being retired).
  "footer_links", "seo_keywords", "logo_alt", "page_views",
  "robots_index", "cookie_consent_enabled", "cookie_banner_text", "privacy_policy_url",
  "posthog_enabled", "posthog_api_key", "posthog_api_host", "posthog_consent_mode",
  "meta_pixel_enabled", "meta_pixel_id",
  "google_tags_enabled", "ga4_measurement_id", "google_ads_id", "google_ads_conversion_label",
  "focus_keyword", "canonical_url", "robots_follow",
  "og_title", "og_description", "og_image_alt", "twitter_card_type",
] as const;

/**
 * Flat `Section` fields packed into the `sections.design` jsonb. Single source
 * of truth for BOTH the write side (`appSectionToDb` in
 * src/lib/supabase/adapters.ts) and the read side (`dbSectionToApp`, below) so
 * the two lists can never silently diverge — adding a field here makes it
 * round-trip on both sides automatically. A round-trip guard test
 * (src/lib/supabase/__tests__/adapters.roundtrip.test.ts) enforces the
 * invariant. (Background fields that participate in the legacy card-grid
 * migration below — gradient_start/end, overlay_opacity, and the card_* pair —
 * are still listed here since they DO live in the design jsonb; the read side
 * just overrides their raw values with the post-migration ones afterward.)
 */
export const SECTION_DESIGN_FIELDS = [
  "card_style",
  "card_span",
  "title_alignment",
  "title_heading_level",
  "title_color",
  "subtitle_color",
  "show_title",
  "show_subtitle",
  "gradient_start",
  "gradient_end",
  "overlay_opacity",
  // Crop focus for the line background image (bg_value); rides in design jsonb.
  "background_image_focal",
  // Mobile line-background image — bg_value holds only one URL, so this rides in design jsonb.
  "background_image_mobile",
  "background_image_mobile_focal",
  // Card background (paints the card box; the line background stays in bg_type/bg_value).
  "card_background_type",
  "card_background_color",
  "card_gradient_start",
  "card_gradient_end",
  "card_background_image",
  "card_background_image_focal",
  "card_background_video",
  "card_overlay_opacity",
  "card_hide_border",
  "navigation_mode",
  "parent_section_id",
  "page_slug",
  "hidden_location",
  "hidden_parent_id",
  "divider_type",
  "divider_color",
  "divider_intensity",
  "spacing_to_next",
  "full_width_inset",
] as const;

// ---------------------------------------------------------------------------
// Section DB → App
// ---------------------------------------------------------------------------

/**
 * The two background slots a section carries: the LINE background (`background_*`
 * — the strip/band behind the section) and the CARD background (`card_*` — the
 * card box itself). Grouped so the card-grid migration below has one explicit,
 * testable input/output shape.
 */
export interface SectionBackgroundSlots {
  background_type: string | undefined;
  background_color: unknown;
  background_image: unknown;
  background_image_focal: unknown;
  background_video: unknown;
  gradient_start: unknown;
  gradient_end: unknown;
  overlay_opacity: unknown;
  card_background_type: unknown;
  card_background_color: unknown;
  card_gradient_start: unknown;
  card_gradient_end: unknown;
  card_background_image: unknown;
  card_background_image_focal: unknown;
  card_background_video: unknown;
  card_overlay_opacity: unknown;
}

/**
 * Legacy card-grid background migration.
 *
 * Historically a card-grid section (`card-half` / `card-third` / `card-quarter`)
 * had no separate card background, so its `background_*` fields were painted
 * onto the CARD box. The current model splits the two, so a legacy row read
 * as-is would paint its background on the line BEHIND the cards instead — a
 * visible restyle. This moves such a background into the card slot and resets
 * the line background to default, preserving the exact legacy look.
 *
 * Contract:
 * - PURE. Takes and returns a plain {@link SectionBackgroundSlots}; never
 *   mutates its argument and never touches the DB.
 * - IDEMPOTENT. The guard requires `card_background_type` to be unset, so a
 *   second pass over already-migrated slots is a no-op. Migrating clears the
 *   line background, so re-running on this function's own output is also a no-op.
 * - READ-TIME ONLY — NOT PERSISTED. Nothing writes the migrated shape back to
 *   `sections.design`; it is recomputed on EVERY read, in BOTH the editor
 *   (src/lib/supabase/adapters.ts) and the export worker. The stored row keeps
 *   its legacy shape until a user edits and saves the section.
 * - Because it is not persisted, REMOVING IT RESTYLES EVERY LEGACY CARD-GRID
 *   SECTION still in the database (their background jumps from the card box to
 *   the band behind the cards). It cannot be deleted as dead code; retiring it
 *   requires a real data migration first.
 *
 * @param layout the section's `layout` column (only card-grid layouts migrate)
 * @param slots  background slots resolved straight from the DB row
 */
export function migrateCardGridBackground(
  layout: string,
  slots: SectionBackgroundSlots,
): SectionBackgroundSlots {
  const needsMigration =
    CARD_GRID_LAYOUTS.has(layout) &&
    slots.card_background_type == null &&
    slots.background_type != null &&
    slots.background_type !== "default";

  if (!needsMigration) return { ...slots };

  return {
    ...slots,
    // Line background moves onto the card box...
    card_background_type: slots.background_type,
    card_background_color: slots.background_color,
    card_background_image: slots.background_image,
    card_background_image_focal: slots.background_image_focal,
    card_background_video: slots.background_video,
    card_gradient_start: slots.gradient_start,
    card_gradient_end: slots.gradient_end,
    card_overlay_opacity: slots.overlay_opacity,
    // ...and the line background becomes default (nothing behind the card, as before).
    background_type: undefined,
    background_color: undefined,
    background_image: undefined,
    background_image_focal: undefined,
    background_video: undefined,
    gradient_start: undefined,
    gradient_end: undefined,
    overlay_opacity: undefined,
  };
}

export function dbSectionToApp(db: DbSection): Record<string, unknown> {
  const design: Record<string, unknown> = db.design;
  const bgValue = db.bg_value ?? undefined;

  const {
    background_type,
    background_color,
    background_image,
    background_image_focal,
    background_video,
    gradient_start,
    gradient_end,
    overlay_opacity,
    card_background_type,
    card_background_color,
    card_gradient_start,
    card_gradient_end,
    card_background_image,
    card_background_image_focal,
    card_background_video,
    card_overlay_opacity,
  } = migrateCardGridBackground(db.layout, {
    // Section (line) background resolved from bg_type + bg_value.
    background_type: db.bg_type === "default" ? undefined : db.bg_type,
    background_color: db.bg_type === "solid" || db.bg_type === "gradient" ? bgValue : undefined,
    background_image: db.bg_type === "image" ? bgValue : undefined,
    // Line-background focal + gradient/overlay live in the design jsonb.
    background_image_focal: design["background_image_focal"],
    background_video: db.bg_type === "video" ? bgValue : undefined,
    gradient_start: design["gradient_start"],
    gradient_end: design["gradient_end"],
    overlay_opacity: design["overlay_opacity"],
    // Card background (paints the card box). Stored entirely in the design jsonb.
    card_background_type: design["card_background_type"],
    card_background_color: design["card_background_color"],
    card_gradient_start: design["card_gradient_start"],
    card_gradient_end: design["card_gradient_end"],
    card_background_image: design["card_background_image"],
    card_background_image_focal: design["card_background_image_focal"],
    card_background_video: design["card_background_video"],
    card_overlay_opacity: design["card_overlay_opacity"],
  });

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
    background_video,
    content: db.content,
    // Every `sections.design` jsonb field, driven by the shared
    // SECTION_DESIGN_FIELDS registry above so read and write can't silently
    // diverge (see the registry's doc comment). The card-grid-migration
    // overrides below take precedence for the subset they touch, since a raw
    // `design[key]` read here would be the pre-migration value.
    ...Object.fromEntries(SECTION_DESIGN_FIELDS.map((key) => [key, design[key]])),
    background_image_focal,
    gradient_start,
    gradient_end,
    overlay_opacity,
    // Card background (post-migration values)
    card_background_type,
    card_background_color,
    card_gradient_start,
    card_gradient_end,
    card_background_image,
    card_background_image_focal,
    card_background_video,
    card_overlay_opacity,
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
    // typography, effects, CTAs, business, language switcher, footer, SEO extras,
    // analytics), driven by the shared SETTINGS_JSONB_FIELDS registry so it stays
    // symmetric with the write side (appPageToDbWrites) and none can drop.
    // (github_repo_name is NOT here — it's the dedicated column read just below.)
    ...Object.fromEntries(SETTINGS_JSONB_FIELDS.map((k) => [k, settingsJsonb[k]])),

    // GitHub export target — dedicated admin-guarded pages_v2 column (no longer read
    // from the settings jsonb; see SETTINGS_JSONB_FIELDS note). Legacy pages may still
    // carry a stale settings copy, but the column is authoritative and always set on save.
    github_repo_name: page.github_repo_name ?? undefined,

    // Language default (dedicated pages_v2 column, not the settings jsonb)
    default_language: page.default_locale,

    // Sections
    sections: sections.map((entry) => dbSectionToApp(entry.section)),

    // Translations
    translations: Object.keys(translationsRecord).length > 0 ? translationsRecord : undefined,
  };

  return appPage;
}
