/**
 * @file SEOScorePanel.tsx
 * @description Body of Analytics → "SEO score & preview": a picture of the website's result in
 * Google, the 0–100 score with its parts, where the focus keyword appears, the checklist behind the
 * score, and one button to have Claude improve all of it. The rules are shared with the Claude
 * connector (`scorePage`, server/shared/seo-score.ts), so Claude works on exactly what is shown
 * here, and its edits change this panel as they arrive. It shows the language being edited; Claude
 * writes the website's main language, so the button is there only while that one is open.
 */

import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Separator } from "@/components/ui/separator";
import { SERPPreview } from "./SERPPreview";
import { SEOScore } from "./SEOScore";
import { KeywordAnalysis } from "./KeywordAnalysis";
import { SEOChecklist, type ChecklistItem } from "./SEOChecklist";
import { AskClaude } from "./AskClaude";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { scorePage } from "@/lib/editor/seo/page-score";
import { normalizeSiteBaseUrl } from "@/lib/public/normalize-site-base-url";
import { TITLE_MIN, DESCRIPTION_MIN, type SeoCheck } from "@shared/seo-score";
import { siteKeyOf } from "@shared/visibility-report";
import type { Page } from "@/types";

/** What one check is called, and what to do while it is open. */
function wording(t: TFunction<"editor">, check: SeoCheck, hasKeyword: boolean): { label: string; hint: string } {
  const keywordHint = (hint: string) => (hasKeyword ? hint : t("Set a focus keyword"));
  switch (check.id) {
    case "title-length":
      return { label: t("Title is 50–60 characters"), hint: (check.length ?? 0) < TITLE_MIN ? t("Title is too short") : t("Title is too long") };
    case "title-keyword":
      return { label: t("Focus keyword in title"), hint: keywordHint(t("Add its words to the title in Google, under Search engine optimization")) };
    case "description-length":
      return { label: t("Description is 120–160 characters"), hint: (check.length ?? 0) < DESCRIPTION_MIN ? t("Description is too short") : t("Description is too long") };
    case "description-keyword":
      return { label: t("Focus keyword in description"), hint: keywordHint(t("Add keyword to meta description")) };
    case "visible-keyword":
      return { label: t("Focus keyword in the headline or the line under it"), hint: keywordHint(t("Visitors see this text, so Claude leaves it alone. Change it yourself only if it still reads naturally")) };
    case "hero-alt":
      return { label: t("Hero image has alt text"), hint: t("Add alt text for accessibility and SEO") };
    case "logo-alt":
      return { label: t("Logo has alt text"), hint: t("Add alt text for accessibility and SEO") };
    case "share-image":
      return { label: t("Social media image uploaded"), hint: t("Upload an image for social sharing") };
    case "favicon":
      return { label: t("Favicon uploaded"), hint: t("Add a favicon for brand recognition") };
    case "site-address":
      return { label: t("The site address is set"), hint: t("Set the Canonical URL: without it the site publishes no sitemap") };
    case "indexable":
      return { label: t("Search engines may index the site"), hint: t("Indexing is switched off under Search engine crawling") };
    case "share-text":
      return { label: t("Title or description for sharing"), hint: t("Write one under Social media sharing") };
  }
}

export function SEOScorePanel({ page }: { page: Page }) {
  const { t } = useTranslation("editor");
  const { isDefaultLanguage, getTranslatedValue } = useEditorLanguage();
  const score = useMemo(() => scorePage(page, (field) => getTranslatedValue(page, field), isDefaultLanguage), [page, getTranslatedValue, isDefaultLanguage]);
  const keyword = (page.focus_keyword ?? "").trim();
  const passed = (id: SeoCheck["id"]) => score.checks.some((check) => check.id === id && check.status === "pass");
  const items = score.checks.map((check): ChecklistItem => ({ status: check.status, ...wording(t, check, keyword !== "") }));
  const site = siteKeyOf(normalizeSiteBaseUrl(page.canonical_url));

  return (
    <div className="space-y-4">
      <SERPPreview
        title={score.title}
        description={score.description}
        url={page.canonical_url}
        favicon={page.favicon}
      />
      {site && isDefaultLanguage ? (
        <div className="space-y-3">
          <AskClaude
            sentence={t("Improve the SEO score and the Google preview of {{site}}", { site })}
            note={t("Free. Claude writes only what Google, AI assistants and screen readers read: the page looks and reads the same. Nothing goes online until you publish.")}
            next={t("The sentence is already typed in. The preview and the score change here as Claude writes; look over the changes, undo any and publish under Search & AI visibility.")}
            quiet
          />
        </div>
      ) : null}
      <Separator />
      <SEOScore
        score={score.total}
        categories={[
          { label: t("Title"), score: score.breakdown.title, max: 25 },
          { label: t("Description"), score: score.breakdown.description, max: 25 },
          { label: t("Content"), score: score.breakdown.content, max: 25 },
          { label: t("Technical"), score: score.breakdown.technical, max: 25 },
        ]}
      />
      <Separator />
      <KeywordAnalysis
        keyword={keyword}
        places={[
          { label: t("Keyword in Title"), found: passed("title-keyword") },
          { label: t("Keyword in Description"), found: passed("description-keyword") },
          { label: t("Keyword on the page"), found: passed("visible-keyword") },
        ]}
      />
      <Separator />
      <SEOChecklist items={items} />
    </div>
  );
}
