import type { Section } from "@/types";
import type { Page } from "@/types";
import type { z } from "zod";
import type { translationSchema } from "@/schemas/translation";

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

interface RpcPageRow {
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

interface RpcSettingsRow {
  meta_title?: string | null;
  meta_description?: string | null;
  og_image_url?: string | null;
  favicon_url?: string | null;
  google_analytics_id?: string | null;
  custom_domain?: string | null;
  settings: Record<string, unknown>;
}

interface RpcSectionEntry {
  section: DbSection;
  translations: Array<{ locale: string; content: Record<string, unknown> }>;
}

interface RpcTranslationRow {
  locale: string;
  hero_content?: Record<string, unknown>;
  meta_title?: string | null;
  meta_description?: string | null;
}

interface RpcBlogPost {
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

export function dbSectionToApp(db: DbSection): Section {
  const design: Record<string, unknown> = db.design;

  // Resolve background fields from bg_type + bg_value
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

  const candidate: Record<string, unknown> = {
    id: db.id,
    type: db.type,
    layout: db.layout,
    sort_order: db.sort_order,
    show: db.visible,
    label: db.label,
    description: db.description ?? undefined,
    background_type: db.bg_type === "default" ? undefined : db.bg_type,
    background_color,
    background_image,
    background_video,
    content: db.content,
    // Extract from design jsonb
    card_style: design["card_style"],
    title_alignment: design["title_alignment"],
    gradient_start: design["gradient_start"],
    gradient_end: design["gradient_end"],
    overlay_opacity: design["overlay_opacity"],
    navigation_mode: design["navigation_mode"],
    parent_section_id: design["parent_section_id"],
    page_slug: design["page_slug"],
    hidden_location: design["hidden_location"],
    hidden_parent_id: design["hidden_parent_id"],
    divider_type: design["divider_type"],
    divider_color: design["divider_color"],
    divider_intensity: design["divider_intensity"],
  };

  // Remove undefined keys to keep the object clean (no dynamic delete — use filter)
  const app = Object.fromEntries(
    Object.entries(candidate).filter(([, v]) => v !== undefined),
  );

  return app as unknown as Section;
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
    "title_alignment",
    "gradient_start",
    "gradient_end",
    "overlay_opacity",
    "navigation_mode",
    "parent_section_id",
    "page_slug",
    "hidden_location",
    "hidden_parent_id",
    "divider_type",
    "divider_color",
    "divider_intensity",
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
// RPC response → App Page
// ---------------------------------------------------------------------------

type Translation = z.infer<typeof translationSchema>;

export function rpcResponseToAppPage(rpc: RpcFullPage): Omit<Page, never> {
  const { page, settings, sections, translations } = rpc;

  const heroContent: Record<string, unknown> = page.hero_content;
  const settingsJsonb: Record<string, unknown> = settings?.settings ?? {};

  // Build translation record keyed by locale
  const translationsRecord: Record<string, Translation> = {};
  for (const t of translations) {
    const heroFields = t.hero_content ?? {};
    translationsRecord[t.locale] = {
      title: (heroFields["title"] as string | undefined) ?? undefined,
      tagline: (heroFields["tagline"] as string | undefined) ?? undefined,
      location_text: (heroFields["location_text"] as string | undefined) ?? undefined,
      seo_title: t.meta_title ?? undefined,
      seo_description: t.meta_description ?? undefined,
    };
  }

  const appPage: Page = {
    // Identity
    id: page.id,
    owner_id: page.owner_id,
    slug: page.slug,
    status: page.status,
    created_at: page.created_at,
    updated_at: page.updated_at,

    // Hero / branding (from hero_content jsonb)
    hero_layout: page.hero_layout as Page["hero_layout"],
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
    hero_blur: heroContent["hero_blur"] as boolean | undefined,
    hero_overlay_opacity: heroContent["hero_overlay_opacity"] as number | undefined,
    hero_shadow_enabled: heroContent["hero_shadow_enabled"] as boolean | undefined,
    hero_shadow_intensity: heroContent["hero_shadow_intensity"] as string | undefined,

    // Social links
    social_links: page.social_links as Page["social_links"],

    // SEO (from page_settings)
    seo_title: settings?.meta_title ?? undefined,
    seo_description: settings?.meta_description ?? undefined,
    seo_image: settings?.og_image_url ?? undefined,

    // Settings jsonb — colors
    color_primary: settingsJsonb["color_primary"] as string | undefined,
    color_secondary: settingsJsonb["color_secondary"] as string | undefined,
    color_accent: settingsJsonb["color_accent"] as string | undefined,
    color_background: settingsJsonb["color_background"] as string | undefined,
    color_surface: settingsJsonb["color_surface"] as string | undefined,
    color_text: settingsJsonb["color_text"] as string | undefined,
    color_text_secondary: settingsJsonb["color_text_secondary"] as string | undefined,
    color_heading: settingsJsonb["color_heading"] as string | undefined,
    color_card: settingsJsonb["color_card"] as string | undefined,
    color_card_text: settingsJsonb["color_card_text"] as string | undefined,
    color_nav: settingsJsonb["color_nav"] as string | undefined,
    color_nav_text: settingsJsonb["color_nav_text"] as string | undefined,
    color_footer: settingsJsonb["color_footer"] as string | undefined,
    color_border: settingsJsonb["color_border"] as string | undefined,
    color_gradient_end: settingsJsonb["color_gradient_end"] as string | undefined,
    color_glow: settingsJsonb["color_glow"] as string | undefined,
    color_hero_overlay: settingsJsonb["color_hero_overlay"] as string | undefined,
    color_button_text: settingsJsonb["color_button_text"] as string | undefined,
    color_link: settingsJsonb["color_link"] as string | undefined,

    // Typography
    font_heading: settingsJsonb["font_heading"] as string | undefined,
    font_body: settingsJsonb["font_body"] as string | undefined,

    // Animation / effects
    animation_style: settingsJsonb["animation_style"] as string | undefined,
    animation_speed: settingsJsonb["animation_speed"] as string | undefined,
    cta_animation_type: settingsJsonb["cta_animation_type"] as string | undefined,
    section_animation_type: settingsJsonb["section_animation_type"] as string | undefined,
    card_border_radius: settingsJsonb["card_border_radius"] as string | undefined,
    card_shadow_intensity: settingsJsonb["card_shadow_intensity"] as string | undefined,
    card_glow_enabled: settingsJsonb["card_glow_enabled"] as boolean | undefined,
    card_effect_style: settingsJsonb["card_effect_style"] as string | undefined,
    gradient_direction: settingsJsonb["gradient_direction"] as string | undefined,
    button_style: settingsJsonb["button_style"] as string | undefined,

    // Main CTA
    main_cta_label: settingsJsonb["main_cta_label"] as string | undefined,
    main_cta_target: settingsJsonb["main_cta_target"] as string | undefined,
    main_cta_type: settingsJsonb["main_cta_type"] as string | undefined,

    // Bottom CTA
    show_bottom_cta: settingsJsonb["show_bottom_cta"] as boolean | undefined,
    bottom_cta_label: settingsJsonb["bottom_cta_label"] as string | undefined,
    bottom_cta_target: settingsJsonb["bottom_cta_target"] as string | undefined,
    bottom_cta_type: settingsJsonb["bottom_cta_type"] as string | undefined,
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
    floating_cta_all_pages: settingsJsonb["floating_cta_all_pages"] as boolean | undefined,

    // Business
    business_name: settingsJsonb["business_name"] as string | undefined,
    business_tagline: settingsJsonb["business_tagline"] as string | undefined,
    business_description: settingsJsonb["business_description"] as string | undefined,
    business_email: settingsJsonb["business_email"] as string | undefined,
    business_phone: settingsJsonb["business_phone"] as string | undefined,
    business_address: settingsJsonb["business_address"] as string | undefined,
    business_website: settingsJsonb["business_website"] as string | undefined,

    // Language
    default_language: page.default_locale,
    enabled_languages: settingsJsonb["enabled_languages"] as string[] | undefined,
    language_switcher_position: settingsJsonb["language_switcher_position"] as string | undefined,
    language_switcher_style: settingsJsonb["language_switcher_style"] as string | undefined,
    language_switcher_text_color: settingsJsonb["language_switcher_text_color"] as string | undefined,
    language_switcher_bg_color: settingsJsonb["language_switcher_bg_color"] as string | undefined,

    // GitHub
    github_repo_name: settingsJsonb["github_repo_name"] as string | undefined,

    // Footer / SEO extras
    footer_links: settingsJsonb["footer_links"] as Page["footer_links"],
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

    // Sections
    sections: sections.map((entry) => dbSectionToApp(entry.section)),

    // Translations
    translations: Object.keys(translationsRecord).length > 0 ? translationsRecord : undefined,
  };

  return appPage;
}

// ---------------------------------------------------------------------------
// App Page → DB writes (decomposed for save_full_page RPC)
// ---------------------------------------------------------------------------

interface PageDbWrites {
  page: Record<string, unknown>;
  settings: Record<string, unknown>;
  sections: DbSectionForSave[];
}

export function appPageToDbWrites(appPage: Page): PageDbWrites {
  // Pack hero fields back into hero_content jsonb
  const heroContent: Record<string, unknown> = {};
  const heroFields = [
    "title", "tagline", "location_text", "start_date", "end_date", "attributes",
    "logo", "favicon", "banner", "hero_image", "hero_video", "hero_image_alt", "hero_background_type",
    "hero_height", "show_media_card", "show_hero_logo", "show_hero_title",
    "show_hero_tagline", "show_hero_location", "show_hero_dates", "hero_blur",
    "hero_overlay_opacity", "hero_shadow_enabled", "hero_shadow_intensity",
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
    "color_primary", "color_secondary", "color_accent", "color_background",
    "color_surface", "color_text", "color_text_secondary", "color_heading",
    "color_card", "color_card_text", "color_nav", "color_nav_text",
    "color_footer", "color_border",
    "color_gradient_end", "color_glow", "color_hero_overlay", "color_button_text", "color_link",
    "font_heading", "font_body",
    "animation_style", "animation_speed", "cta_animation_type", "section_animation_type",
    "card_border_radius", "card_shadow_intensity", "card_glow_enabled", "card_effect_style",
    "gradient_direction", "button_style",
    "main_cta_label", "main_cta_target", "main_cta_type",
    "show_bottom_cta", "bottom_cta_label", "bottom_cta_target", "bottom_cta_type",
    "bottom_cta_heading", "bottom_cta_description", "bottom_cta_bg_type",
    "bottom_cta_bg_color", "bottom_cta_bg_gradient_start", "bottom_cta_bg_gradient_end",
    "bottom_cta_bg_image", "bottom_cta_all_pages",
    "show_floating_cta", "floating_cta_label", "floating_cta_target",
    "floating_cta_type", "floating_cta_all_pages",
    "business_name", "business_tagline", "business_description", "business_email",
    "business_phone", "business_address", "business_website",
    "enabled_languages", "language_switcher_position", "language_switcher_style",
    "language_switcher_text_color", "language_switcher_bg_color",
    "github_repo_name", "footer_links", "seo_keywords", "logo_alt", "page_views",
    "robots_index", "cookie_consent_enabled",
    "focus_keyword", "canonical_url", "robots_follow",
    "og_title", "og_description", "og_image_alt", "twitter_card_type",
  ] as const;
  for (const field of settingsFields) {
    const val = (appPage as Record<string, unknown>)[field];
    if (val !== undefined) {
      settingsJsonb[field] = val;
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
      custom_css: undefined,
      custom_head_html: undefined,
      default_locale: appPage.default_language,
    },
    settings: {
      meta_title: appPage.seo_title,
      meta_description: appPage.seo_description,
      og_image_url: appPage.seo_image,
      favicon_url: appPage.favicon,
      settings: settingsJsonb,
    },
    sections: (appPage.sections ?? []).map((s) => appSectionToDb(s)),
  };
}
