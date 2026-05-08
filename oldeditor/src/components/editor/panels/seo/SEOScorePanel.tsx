import { useMemo } from "react";
import { SERPPreview } from "./SERPPreview";
import { SEOScore } from "./SEOScore";
import { KeywordAnalysis } from "./KeywordAnalysis";
import { SEOChecklist } from "./SEOChecklist";
import { Separator } from "@/components/ui/separator";

interface SEOScorePanelProps {
  page: {
    seo_title?: string;
    seo_description?: string;
    focus_keyword?: string;
    canonical_url?: string;
    favicon?: string;
    og_image?: string;
    og_title?: string;
    og_description?: string;
    hero_image_alt?: string;
    logo_alt?: string;
    title?: string;
    tagline?: string;
    robots_index?: boolean;
    logo?: string;
    hero_image?: string;
  };
}

export const SEOScorePanel = ({ page }: SEOScorePanelProps) => {
  const analysis = useMemo(() => {
    const keyword = (page.focus_keyword || "").toLowerCase();
    const title = page.seo_title || page.title || "";
    const description = page.seo_description || "";
    const heroTitle = page.title || "";
    const tagline = page.tagline || "";
    
    // Calculate keyword occurrences
    const occurrences = {
      title: keyword ? title.toLowerCase().includes(keyword) : false,
      description: keyword ? description.toLowerCase().includes(keyword) : false,
      heroTitle: keyword ? heroTitle.toLowerCase().includes(keyword) : false,
      tagline: keyword ? tagline.toLowerCase().includes(keyword) : false,
    };
    
    // Calculate keyword density
    const allText = `${title} ${description} ${heroTitle} ${tagline}`.toLowerCase();
    const wordCount = allText.split(/\s+/).filter(w => w.length > 0).length;
    const keywordCount = keyword ? (allText.match(new RegExp(keyword, "gi")) || []).length : 0;
    const density = wordCount > 0 && keyword ? (keywordCount / wordCount) * 100 : 0;
    
    // Calculate scores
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
    if (page.og_image) technicalScore += 8;
    if (page.favicon) technicalScore += 5;
    if (page.canonical_url) technicalScore += 4;
    if (page.robots_index !== false) technicalScore += 4;
    if (page.og_title || page.og_description) technicalScore += 4;
    
    const totalScore = Math.min(100, titleScore + descriptionScore + contentScore + technicalScore);
    
    // Build checklist
    const checklist: { label: string; status: "pass" | "fail" | "warning"; hint?: string }[] = [
      {
        label: "Title is 50-60 characters",
        status: title.length >= 50 && title.length <= 60 ? "pass" : title.length > 0 ? "warning" : "fail",
        hint: title.length < 50 ? "Title is too short" : title.length > 60 ? "Title is too long" : undefined,
      },
      {
        label: "Description is 120-160 characters",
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
        status: page.og_image ? "pass" : "fail",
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
      breakdown: {
        title: titleScore,
        description: descriptionScore,
        content: contentScore,
        technical: technicalScore,
      },
      totalScore,
      checklist,
    };
  }, [page]);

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
      
      <KeywordAnalysis
        keyword={analysis.keyword}
        occurrences={analysis.occurrences}
        density={analysis.density}
      />
      
      <Separator />
      
      <SEOChecklist items={analysis.checklist} />
    </div>
  );
};
