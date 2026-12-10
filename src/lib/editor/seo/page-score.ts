/**
 * @file page-score.ts
 * @description The SEO score of the page being edited (server/shared/seo-score.ts), in the language
 * being edited: which fields of the page it reads. One place for the score's panel and for the
 * group's summary line, and the same rules the Claude connector grades the draft with.
 */
import { scoreSeo, type SeoScore } from "@shared/seo-score";
import { toPlainText } from "@/lib/public/rich-text";
import type { Page, Translation } from "@/types";

export interface PageScore extends SeoScore {
  /** The title and description the result in Google is made of, as plain text. */
  title: string;
  description: string;
}

/**
 * @param read the page's value of a translatable field in the language being edited
 * @param mainLanguage true while that is the website's main language, the one the title in Google
 *   (`home_seo_title`) is written in
 */
export function scorePage(page: Page, read: (field: keyof Translation) => unknown, mainLanguage: boolean): PageScore {
  const text = (field: keyof Translation) => {
    const value = read(field);
    return typeof value === "string" ? toPlainText(value).trim() : "";
  };
  const [headline, description, tagline] = [text("title"), text("seo_description"), text("tagline")];
  const title = (mainLanguage ? (page.home_seo_title ?? "").trim() : "") || headline;
  return {
    title,
    description,
    ...scoreSeo({
      title,
      headline,
      description,
      tagline,
      focusKeyword: page.focus_keyword ?? "",
      hasHeroImage: Boolean(page.hero_image),
      heroImageAlt: page.hero_image_alt ?? "",
      hasLogo: Boolean(page.logo),
      logoAlt: page.logo_alt ?? "",
      hasShareImage: Boolean(page.seo_image),
      hasFavicon: Boolean(page.favicon),
      hasSiteAddress: Boolean(page.canonical_url),
      indexable: page.robots_index !== false,
      hasShareText: Boolean(page.og_title || page.og_description),
    }),
  };
}
