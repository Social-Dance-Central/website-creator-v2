import type { Section } from "@/types";
import type { Page } from "@/types";
import {
  dbSectionToApp as sharedDbSectionToApp,
  rpcResponseToAppPage as sharedRpcResponseToAppPage,
} from "@shared/page-adapter";
import type { DbSection, RpcFullPage } from "@shared/page-adapter";
import { COLOR_DB_KEYS } from "@shared/color-tokens";

// Re-export the DB-side interfaces so existing editor importers keep working.
// The implementation + types are single-sourced in server/shared/page-adapter.ts.
export type {
  DbSection,
  RpcPageRow,
  RpcSettingsRow,
  RpcSectionEntry,
  RpcTranslationRow,
  RpcBlogPost,
  RpcFullPage,
} from "@shared/page-adapter";

// ---------------------------------------------------------------------------
// Save-side DB type (editor-only — never lived in the shared module)
// ---------------------------------------------------------------------------

export interface DbSectionForSave {
  id: string;
  page_id?: string;
  type: string;
  layout: string;
  sort_order: number;
  visible: boolean;
  label: string;
  description?: string | null;
  bg_type: string;
  bg_value?: string | null;
  content: Record<string, unknown>;
  design: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Section DB → App (typed wrapper around the single-sourced shared adapter)
// ---------------------------------------------------------------------------

export function dbSectionToApp(db: DbSection): Section {
  return sharedDbSectionToApp(db) as unknown as Section;
}

// ---------------------------------------------------------------------------
// Section App → DB
// ---------------------------------------------------------------------------

export function appSectionToDb(section: Section): DbSectionForSave {
  const bgType: DbSection["bg_type"] = section.background_type ?? "default";

  let bgValue: string | null = null;
  if (bgType === "solid") {
    bgValue = section.background_color ?? null;
  } else if (bgType === "gradient") {
    bgValue = section.background_color ?? null;
  } else if (bgType === "image") {
    bgValue = section.background_image ?? null;
  } else if (bgType === "video") {
    bgValue = section.background_video ?? null;
  }

  const design: Record<string, unknown> = {};
  const designFields = [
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
    // Mobile line-background image — bg_value holds only one URL, so this rides in design jsonb.
    "background_image_mobile",
    // Card background (paints the card box; the line background stays in bg_type/bg_value).
    "card_background_type",
    "card_background_color",
    "card_gradient_start",
    "card_gradient_end",
    "card_background_image",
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

  for (const field of designFields) {
    const val = (section as Record<string, unknown>)[field];
    if (val !== undefined) {
      design[field] = val;
    }
  }

  return {
    id: section.id,
    type: section.type,
    layout: section.layout,
    sort_order: section.sort_order,
    visible: section.show,
    label: section.label,
    description: section.description ?? null,
    bg_type: bgType,
    bg_value: bgValue,
    content: section.content as Record<string, unknown>,
    design,
  };
}

// ---------------------------------------------------------------------------
// RPC response → App Page (typed wrapper around the single-sourced shared adapter)
// ---------------------------------------------------------------------------

export function rpcResponseToAppPage(rpc: RpcFullPage): Page {
  const page = sharedRpcResponseToAppPage(rpc) as unknown as Page;
  // github_repo_name now lives on the pages_v2 column (admin-guarded). Prefer it
  // when present; the shared adapter otherwise falls back to the settings jsonb
  // value (legacy data written before the column existed).
  const columnRepoName = (rpc.page as unknown as { github_repo_name?: string | null })
    .github_repo_name;
  if (columnRepoName != null) {
    page.github_repo_name = columnRepoName;
  }
  return page;
}

// ---------------------------------------------------------------------------
// App Page → DB writes (decomposed for save_full_page RPC)
// ---------------------------------------------------------------------------

interface PageDbWrites {
  page: Record<string, unknown>;
  settings: Record<string, unknown>;
  sections: DbSectionForSave[];
  // Per-language content for save_full_page's p_translations arg (full-replace).
  // `page` rows target page_translations, `sections` rows target section_translations.
  translations: {
    page: Array<Record<string, unknown>>;
    sections: Array<Record<string, unknown>>;
  };
}

export function appPageToDbWrites(appPage: Page): PageDbWrites {
  // Pack hero fields back into hero_content jsonb
  const heroContent: Record<string, unknown> = {};
  const heroFields = [
    "title", "tagline", "location_text", "start_date", "end_date", "attributes",
    "logo", "favicon", "banner", "hero_image", "hero_image_mobile", "hero_video", "hero_image_alt", "hero_background_type",
    "hero_height", "show_hero_scroll_indicator", "hero_scroll_icon",
    "show_media_card", "show_hero_logo", "show_hero_title",
    "show_hero_tagline", "show_hero_location", "show_hero_dates", "hero_blur",
    "hero_overlay_opacity", "hero_shadow_enabled", "hero_shadow_intensity",
    "hero_title_color", "hero_tagline_color", "hero_info_color",
  ] as const;
  for (const field of heroFields) {
    const val = (appPage as Record<string, unknown>)[field];
    if (val !== undefined) {
      heroContent[field] = val;
    }
  }

  // Pack settings jsonb
  const settingsJsonb: Record<string, unknown> = {};
  const settingsFields = [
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
  for (const field of settingsFields) {
    const val = (appPage as Record<string, unknown>)[field];
    if (val !== undefined) {
      settingsJsonb[field] = val;
    }
  }

  // Pack per-language translations for save_full_page's p_translations arg.
  // Symmetric with the read side (rpcResponseToAppPage): every page-level field
  // is stored in hero_content jsonb (SEO routed to the dedicated meta columns),
  // and each section override becomes one row per (section, locale). We serialize
  // whatever the editor stored — no fixed field list — so new translatable fields
  // round-trip automatically. Mirrors import_full_page's INSERT column shapes.
  const pageTranslations: Array<Record<string, unknown>> = [];
  const sectionTranslations: Array<Record<string, unknown>> = [];
  const translations = (appPage.translations ?? {}) as Record<
    string,
    {
      sections?: Record<
        string,
        { label?: string; description?: string; content?: Record<string, unknown> }
      >;
      seo_title?: string;
      seo_description?: string;
      [key: string]: unknown;
    }
  >;
  for (const [locale, translation] of Object.entries(translations)) {
    const { sections: sectionOverrides, seo_title, seo_description, ...heroContentFields } =
      translation;
    pageTranslations.push({
      locale,
      hero_content: heroContentFields,
      meta_title: seo_title ?? null,
      meta_description: seo_description ?? null,
    });
    for (const [sectionId, entry] of Object.entries(sectionOverrides ?? {})) {
      sectionTranslations.push({
        section_id: sectionId,
        locale,
        content: entry.content ?? {},
        label: entry.label ?? null,
        description: entry.description ?? null,
      });
    }
  }

  return {
    page: {
      slug: appPage.slug,
      status: appPage.status,
      hero_layout: appPage.hero_layout,
      hero_content: heroContent,
      nav_mode: undefined, // nav_mode lives in page but not exposed as a flat field in Page schema
      nav_links: undefined,
      social_links: appPage.social_links,
      // custom_css / custom_head_html are not part of the Page schema and are not
      // edited here. Sent as undefined (omitted from the RPC payload) so the
      // COALESCE-guarded save_full_page leaves the stored columns unchanged
      // rather than NULLing them on every save.
      custom_css: undefined,
      custom_head_html: undefined,
      default_locale: appPage.default_language,
      // Persisted to the admin-guarded pages_v2.github_repo_name column via
      // save_full_page (COALESCE-safe: undefined leaves the column unchanged).
      github_repo_name: appPage.github_repo_name,
    },
    settings: {
      meta_title: appPage.seo_title,
      meta_description: appPage.seo_description,
      og_image_url: appPage.seo_image,
      favicon_url: appPage.favicon,
      settings: settingsJsonb,
    },
    sections: (appPage.sections ?? []).map((s) => appSectionToDb(s)),
    translations: { page: pageTranslations, sections: sectionTranslations },
  };
}
