import type { Section } from "@/types";
import type { Page } from "@/types";
import { isQuarantinedSection } from "@/schemas/section";
import {
  dbSectionToApp as sharedDbSectionToApp,
  rpcResponseToAppPage as sharedRpcResponseToAppPage,
  HERO_CONTENT_FIELDS,
  SETTINGS_JSONB_FIELDS,
  SECTION_DESIGN_FIELDS,
} from "@shared/page-adapter";
import type { DbSection, RpcFullPage } from "@shared/page-adapter";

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

  // Driven by the shared SECTION_DESIGN_FIELDS registry (server/shared/page-adapter.ts)
  // so this stays symmetric with the read side (dbSectionToApp) — see that
  // registry's doc comment for why a single shared list matters here.
  const design: Record<string, unknown> = {};
  for (const field of SECTION_DESIGN_FIELDS) {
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
  // Pack hero fields into hero_content jsonb. Field list = the shared
  // HERO_CONTENT_FIELDS registry; the read side (rpcResponseToAppPage) unpacks from
  // the same list, so the two halves cannot drift.
  const heroContent: Record<string, unknown> = {};
  for (const field of HERO_CONTENT_FIELDS) {
    const val = (appPage as Record<string, unknown>)[field];
    if (val !== undefined) {
      heroContent[field] = val;
    }
  }

  // Pack settings jsonb. Field list = the shared SETTINGS_JSONB_FIELDS registry
  // (which itself spreads the COLOR_DB_KEYS color registry); the read side unpacks
  // from the same list, so the two halves cannot drift.
  const settingsJsonb: Record<string, unknown> = {};
  for (const field of SETTINGS_JSONB_FIELDS) {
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
  // Typed as `unknown` values because the tolerant load path (lenientPageSchema)
  // accepts any translation blob so a malformed one never nulls the page (D3); each
  // entry is narrowed below before use.
  const translations = (appPage.translations ?? {}) as Record<string, unknown>;
  type LocaleTranslation = {
    sections?: Record<
      string,
      { label?: string; description?: string; content?: Record<string, unknown> }
    >;
    seo_title?: string;
    seo_description?: string;
    [key: string]: unknown;
  };
  for (const [locale, rawTranslation] of Object.entries(translations)) {
    // Guard the destructure: a null or primitive locale value would throw a raw
    // TypeError and fail the whole save, undercutting D4's "a degraded load is still
    // saveable". Skip such entries — they are preserved in-memory; the tombstone-only
    // RPC leaves the stored row untouched.
    if (rawTranslation === null || typeof rawTranslation !== "object") continue;
    const translation = rawTranslation as LocaleTranslation;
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
      // favicon_url intentionally NOT written here: `favicon` is already packed into
      // hero_content via HERO_CONTENT_FIELDS above, and hero_content is the sole
      // source the app/export pipeline reads from (page-adapter.ts's DEAD ON READ
      // block; server/worker/templates/scaffold.ts resolves the exported <link
      // rel="icon"> from hero_content.favicon, never from this column). Writing a
      // second, never-read copy here was a dead write.
      settings: settingsJsonb,
    },
    // Quarantined sections (opaque blobs that failed load-time parse) are held out
    // of the write payload: save_full_page_v2 is tombstone-only, so an absent
    // section keeps its untouched server row rather than being deleted. Excluding
    // them here — symmetrically for the page and its save baseline — also keeps them
    // out of the baseline-vs-payload deletion diff computed in `savePage`.
    sections: (appPage.sections ?? [])
      .filter((s) => !isQuarantinedSection(s))
      .map((s) => appSectionToDb(s)),
    translations: { page: pageTranslations, sections: sectionTranslations },
  };
}
