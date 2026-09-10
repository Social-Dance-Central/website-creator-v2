/**
 * @file subpage-head.ts
 * @description Shared precedence logic for a sub-page's SEO <head> title and
 * description. Used by both the live `/:slug` route (`SectionPage.tsx`) and the
 * shared preview/exported renderer (`SectionPagePreview.tsx`) so the two stay in
 * lock-step.
 *
 * Precedence (highest first):
 *   1. The sub-page's own SEO override — `content.seo_title` / `content.seo_description`
 *      on its page-node (metadata) section. These are translation-merged upstream,
 *      so `page`/`mainSection` must already be resolved to the current language
 *      (i.e. via `getTranslatedPage()`).
 *   2. The synthesized value from the section's nav `label` / `description`.
 *   3. The page-level global SEO (`seo_title` / `seo_description` / `og_*`).
 */
import type { Page, Section } from "@/types";
import { toPlainText } from "@/lib/public/rich-text";

export interface SubPageHeadFields {
  title?: string;
  description?: string;
  ogTitle?: string;
  ogDescription?: string;
}

/**
 * Whether a sub-page's per-page ("Advanced") SEO is active. When off, the page's
 * own `seo_title` / `seo_description` / `noindex` are ignored and it falls back to
 * the site-wide ("main") SEO.
 *
 * Explicit `advanced_seo` boolean wins. When the flag is absent (legacy pages from
 * before the opt-in existed) we treat any already-set override as enabled so their
 * behavior does not regress.
 */
export function isAdvancedSeoEnabled(
  content: Record<string, unknown> | undefined,
): boolean {
  if (!content) return false;
  if (typeof content.advanced_seo === "boolean") return content.advanced_seo;
  return Boolean(
    content.seo_title ||
      content.seo_description ||
      content.noindex ||
      content.canonical_url,
  );
}

/**
 * Resolve a sub-page's canonical URL.
 *
 * Precedence:
 *   1. The page's own per-page override — `content.canonical_url` on its page-node
 *      (metadata) section — but only when Advanced SEO is enabled. Emitted **verbatim**
 *      (trimmed), so it may point at any absolute URL, including another domain.
 *   2. The derived site canonical: the site-wide base (`page.canonical_url`) with the
 *      page's `slug` appended.
 * Returns `undefined` when neither is available (no canonical link is emitted).
 */
export function resolveSubPageCanonical(
  page: Page | undefined,
  mainSectionContent: Record<string, unknown> | undefined,
  slug: string | undefined,
): string | undefined {
  if (
    isAdvancedSeoEnabled(mainSectionContent) &&
    typeof mainSectionContent?.canonical_url === "string" &&
    mainSectionContent.canonical_url.trim()
  ) {
    return mainSectionContent.canonical_url.trim();
  }
  const base = page?.canonical_url;
  if (!base) return undefined;
  return `${base.replace(/\/+$/, "")}/${slug ?? ""}`;
}

export function subPageHeadFields(
  page: Page,
  mainSection: Section | undefined,
): SubPageHeadFields {
  // Not narrowed to one content schema on purpose: ANY section type can be a page
  // node (`navigation_mode: "page"`), and the SEO override keys below are read the same
  // way whatever that type is. Every read is runtime-checked.
  const content: Record<string, unknown> = mainSection?.content ?? {};
  const advancedSeo = isAdvancedSeoEnabled(content);
  const seoTitle =
    advancedSeo && typeof content.seo_title === "string"
      ? content.seo_title.trim()
      : "";
  const seoDescription =
    advancedSeo && typeof content.seo_description === "string"
      ? content.seo_description.trim()
      : "";

  const label = toPlainText(mainSection?.label);
  const sectionDescription = toPlainText(mainSection?.description);
  const siteTitle = page.seo_title || page.title || "";

  const title = seoTitle
    ? seoTitle
    : label
      ? `${label} | ${siteTitle}`
      : page.seo_title || page.title;

  const description =
    seoDescription || sectionDescription || page.seo_description;

  const ogTitle = seoTitle || label || page.og_title || page.title;
  const ogDescription =
    seoDescription || sectionDescription || page.og_description || page.seo_description;

  return { title, description, ogTitle, ogDescription };
}
