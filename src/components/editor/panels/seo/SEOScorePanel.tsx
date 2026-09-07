/**
 * @file SEOScorePanel.tsx
 * @description Composes the SEO analysis subsystem (SERP preview, 0–100 score
 * with category breakdown, keyword analysis, checklist) from a page's fields.
 * Ported from v1; uses v2 field names (seo_image is the OG image).
 */

import { useMemo } from "react";
import { Separator } from "@/components/ui/separator";
import { SERPPreview } from "./SERPPreview";
import { SEOScore } from "./SEOScore";
import { KeywordAnalysis } from "./KeywordAnalysis";
import { SEOChecklist } from "./SEOChecklist";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";

type ChecklistItem = { label: string; status: "pass" | "fail" | "warning"; hint?: string };

export function SEOScorePanel({ page }: { page: Page }) {
  // Score/preview the text for the language currently being edited (not just the
  // default) so the SERP preview and keyword analysis reflect what the visitor
  // will actually see in that language.
  const { currentLanguage, getTranslatedValue } = useEditorLanguage();

  const analysis = useMemo(() => {
    const tv = (field: Parameters<typeof getTranslatedValue>[1]) =>
      getTranslatedValue(page, field) as string | undefined;
    const keyword = (page.focus_keyword ?? "").toLowerCase();
    const title = tv("seo_title") ?? tv("title") ?? "";
    const description = tv("seo_description") ?? "";
    const heroTitle = tv("title") ?? "";
    const tagline = tv("tagline") ?? "";

    const occurrences = {
      title: keyword ? title.toLowerCase().includes(keyword) : false,
      description: keyword ? description.toLowerCase().includes(keyword) : false,
      heroTitle: keyword ? heroTitle.toLowerCase().includes(keyword) : false,
      tagline: keyword ? tagline.toLowerCase().includes(keyword) : false,
    };

    const allText = `${title} ${description} ${heroTitle} ${tagline}`.toLowerCase();
    const wordCount = allText.split(/\s+/).filter((w) => w.length > 0).length;
    // Literal substring count (both strings are lowercased) — avoids RegExp
    // injection/ReDoS from arbitrary keyword characters.
    const keywordCount = keyword ? allText.split(keyword).length - 1 : 0;
    const density = wordCount > 0 && keyword ? (keywordCount / wordCount) * 100 : 0;

    let titleScore = 0;
    if (title.length >= 50 && title.length <= 60) titleScore += 10;
    else if (title.length > 30) titleScore += 5;
    if (keyword && occurrences.title) titleScore += 10;
    if (title.length > 0) titleScore += 5;

    let descriptionScore = 0;
    if (description.length >= 120 && description.length <= 160) descriptionScore += 10;
    else if (description.length >= 80) descriptionScore += 5;
    if (keyword && occurrences.description) descriptionScore += 10;
    if (description.length > 0) descriptionScore += 5;

    let contentScore = 0;
    if (keyword && occurrences.heroTitle) contentScore += 10;
    if (keyword && occurrences.tagline) contentScore += 5;
    if (page.hero_image_alt) contentScore += 5;
    if (page.logo_alt) contentScore += 5;

    let technicalScore = 0;
    if (page.seo_image) technicalScore += 8;
    if (page.favicon) technicalScore += 5;
    if (page.canonical_url) technicalScore += 4;
    if (page.robots_index !== false) technicalScore += 4;
    if (page.og_title || page.og_description) technicalScore += 4;

    const totalScore = Math.min(100, titleScore + descriptionScore + contentScore + technicalScore);

    const checklist: ChecklistItem[] = [
      {
        label: "Title is 50–60 characters",
        status: title.length >= 50 && title.length <= 60 ? "pass" : title.length > 0 ? "warning" : "fail",
        hint: title.length < 50 ? "Title is too short" : title.length > 60 ? "Title is too long" : undefined,
      },
      {
        label: "Description is 120–160 characters",
        status: description.length >= 120 && description.length <= 160 ? "pass" : description.length >= 80 ? "warning" : "fail",
        hint: description.length < 120 ? "Description is too short" : description.length > 160 ? "Description is too long" : undefined,
      },
      {
        label: "Focus keyword in title",
        status: !keyword ? "warning" : occurrences.title ? "pass" : "fail",
        hint: !keyword ? "Set a focus keyword" : "Add keyword to page title",
      },
      {
        label: "Focus keyword in description",
        status: !keyword ? "warning" : occurrences.description ? "pass" : "fail",
        hint: !keyword ? "Set a focus keyword" : "Add keyword to meta description",
      },
      {
        label: "Social media image uploaded",
        status: page.seo_image ? "pass" : "fail",
        hint: "Upload an image for social sharing",
      },
      {
        label: "Favicon uploaded",
        status: page.favicon ? "pass" : "warning",
        hint: "Add a favicon for brand recognition",
      },
      {
        label: "Hero image has alt text",
        status: !page.hero_image ? "pass" : page.hero_image_alt ? "pass" : "warning",
        hint: "Add alt text for accessibility and SEO",
      },
      {
        label: "Logo has alt text",
        status: !page.logo ? "pass" : page.logo_alt ? "pass" : "warning",
        hint: "Add alt text for accessibility and SEO",
      },
    ];

    return {
      title,
      description,
      keyword,
      occurrences,
      density,
      breakdown: { title: titleScore, description: descriptionScore, content: contentScore, technical: technicalScore },
      totalScore,
      checklist,
    };
    // currentLanguage is a dep so the analysis recomputes when the editing
    // language changes even though getTranslatedValue's identity also tracks it.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional extra dep (see above)
  }, [page, currentLanguage, getTranslatedValue]);

  return (
    <div className="space-y-4">
      <SERPPreview
        title={analysis.title}
        description={analysis.description}
        url={page.canonical_url}
        favicon={page.favicon}
      />
      <Separator />
      <SEOScore score={analysis.totalScore} breakdown={analysis.breakdown} />
      <Separator />
      <KeywordAnalysis keyword={analysis.keyword} occurrences={analysis.occurrences} density={analysis.density} />
      <Separator />
      <SEOChecklist items={analysis.checklist} />
    </div>
  );
}
