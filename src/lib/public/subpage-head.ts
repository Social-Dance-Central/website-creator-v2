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

export function subPageHeadFields(
  page: Page,
  mainSection: Section | undefined,
): SubPageHeadFields {
  const content = (mainSection?.content ?? {}) as Record<string, unknown>;
  const seoTitle =
    typeof content.seo_title === "string" ? content.seo_title.trim() : "";
  const seoDescription =
    typeof content.seo_description === "string"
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
