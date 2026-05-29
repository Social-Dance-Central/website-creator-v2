/**
 * @file SEOPanel.tsx
 * @description SEO settings: title, description, keywords, OG image, SERP preview, score.
 */

import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { Globe, Search } from "lucide-react";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import type { Page, Translation } from "@/types";

interface SEOPanelProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
}

function getSeoScore(page: Page): { score: number; label: string; color: string } {
  let points = 0;
  const title = page.seo_title ?? "";
  const desc = page.seo_description ?? "";
  const kw = page.seo_keywords ?? "";

  if (title.length >= 50 && title.length <= 60) points += 2;
  else if (title.length > 0) points += 1;

  if (desc.length >= 150 && desc.length <= 160) points += 2;
  else if (desc.length > 0) points += 1;

  if (kw.trim().length > 0) points += 1;
  if (page.seo_image) points += 1;

  if (points >= 5) return { score: points, label: "Good", color: "text-green-600" };
  if (points >= 3) return { score: points, label: "OK", color: "text-yellow-600" };
  return { score: points, label: "Needs work", color: "text-red-600" };
}

function SERPPreview({ page }: { page: Page }) {
  const displayTitle = page.seo_title || page.title || "Your Page Title";
  const displayDesc = page.seo_description || page.tagline || "Add a meta description to improve search visibility.";
  const displayUrl = `yourdomain.com`;

  return (
    <div className="rounded-lg border bg-white p-3 space-y-0.5 font-sans">
      <p className="text-xs text-muted-foreground">{displayUrl}</p>
      <p className="text-blue-700 text-sm font-medium leading-snug line-clamp-1">{displayTitle}</p>
      <p className="text-gray-600 text-xs line-clamp-2">{displayDesc}</p>
    </div>
  );
}

export function SEOPanel({ page, updatePage }: SEOPanelProps) {
  const { isDefaultLanguage, getTranslatedValue, updateTranslation } = useEditorLanguage();

  const tv = (field: keyof Translation) =>
    (getTranslatedValue(page, field) as string | undefined) ?? "";

  const setT = (field: keyof Translation, value: string) => {
    if (isDefaultLanguage) {
      updatePage({ [field]: value });
    } else {
      updatePage({ translations: updateTranslation(page, field, value).translations });
    }
  };

  const seoTitle = tv("seo_title");
  const seoDesc = tv("seo_description");
  const { label: scoreLabel, color: scoreColor } = getSeoScore(page);

  return (
    <div className="space-y-5">
      <h4 className="font-medium text-sm flex items-center gap-2">
        <Globe className="h-4 w-4 text-muted-foreground" />
        SEO Settings
      </h4>

      {/* Score */}
      <div className="flex items-center justify-between rounded-lg border bg-card p-3">
        <span className="text-sm text-muted-foreground">SEO Score</span>
        <span className={`font-semibold text-sm ${scoreColor}`}>{scoreLabel}</span>
      </div>

      {/* SERP Preview */}
      <div className="space-y-1.5">
        <Label className="text-xs text-muted-foreground flex items-center gap-1">
          <Search className="h-3 w-3" /> Search Preview
        </Label>
        <SERPPreview page={page} />
      </div>

      {/* SEO Title */}
      <div className="space-y-1.5">
        <Label htmlFor="seo-title">Page Title</Label>
        <Input
          id="seo-title"
          value={seoTitle}
          onChange={(e) => { setT("seo_title", e.target.value); }}
          placeholder={page.title ?? "Your Page Title"}
          maxLength={60}
        />
        <p className="text-xs text-muted-foreground">
          {seoTitle.length}/60 chars • Recommended: 50–60
        </p>
      </div>

      {/* SEO Description */}
      <div className="space-y-1.5">
        <Label htmlFor="seo-desc">Meta Description</Label>
        <Textarea
          id="seo-desc"
          value={seoDesc}
          onChange={(e) => { setT("seo_description", e.target.value); }}
          placeholder="Describe your page in 1–2 sentences"
          maxLength={160}
          rows={3}
        />
        <p className="text-xs text-muted-foreground">
          {seoDesc.length}/160 chars • Recommended: 150–160
        </p>
      </div>

      {/* Keywords */}
      <div className="space-y-1.5">
        <Label htmlFor="seo-kw">Keywords</Label>
        <Input
          id="seo-kw"
          value={page.seo_keywords ?? ""}
          onChange={(e) => { updatePage({ seo_keywords: e.target.value }); }}
          placeholder="salsa dancing, latin dance, dance school"
        />
        <p className="text-xs text-muted-foreground">Comma-separated keywords</p>
      </div>

      {/* Logo alt */}
      <div className="space-y-1.5">
        <Label htmlFor="logo-alt">Logo Alt Text</Label>
        <Input
          id="logo-alt"
          value={page.logo_alt ?? ""}
          onChange={(e) => { updatePage({ logo_alt: e.target.value }); }}
          placeholder="Your logo description"
        />
      </div>

      {/* OG Image */}
      <ImageUpload
        label="Social / OG Image"
        value={page.seo_image ?? ""}
        onChange={(url) => { updatePage({ seo_image: url }); }}
        pageId={page.id}
      />
      <p className="text-xs text-muted-foreground -mt-3">Recommended: 1200×630px</p>

      {/* Robots */}
      <div className="space-y-3 border-t pt-4">
        <h5 className="text-sm font-medium">Search Engine Crawling</h5>
        <div className="flex items-center justify-between gap-4">
          <div>
            <Label className="text-sm">Allow indexing</Label>
            <p className="text-xs text-muted-foreground">Let search engines show this page</p>
          </div>
          <Switch
            checked={page.robots_index !== false}
            onCheckedChange={(checked) => { updatePage({ robots_index: checked }); }}
          />
        </div>
      </div>
    </div>
  );
}
