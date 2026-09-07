/**
 * @file SEOPanel.tsx
 * @description Analytics/SEO tab — a <PanelList> of four flat <PanelGroup>s:
 * SEO score & preview (default open), Search engine optimization, Search engine
 * crawling, Social media sharing. seo_title / seo_description are translation-aware
 * (per active editing language). All group summaries are computed inline.
 */

import { useMemo } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { PanelList } from "@/components/editor/shared/PanelList";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { FaviconDimensionHint } from "./FaviconDimensionHint";
import { Search, Share2, Bot, TrendingUp, AlertTriangle } from "lucide-react";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { SEOScorePanel } from "./seo/SEOScorePanel";
import { isValidCanonicalUrl } from "@/lib/public/url-utils";
import { normalizeSiteBaseUrl } from "@/lib/public/normalize-site-base-url";
import type { Page, Translation } from "@/types";

interface SEOPanelProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
}

export function SEOPanel({ page, updatePage }: SEOPanelProps) {
  const { isDefaultLanguage, getTranslatedValue, updateTranslation } = useEditorLanguage();

  // seo_title / seo_description are translatable — read/write through the
  // active editing language (default language writes the base field).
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
  const canonicalValid = isValidCanonicalUrl(page.canonical_url);

  // Inline 0–100 score for the group summary — mirrors SEOScorePanel's own
  // scoring so the collapsed summary matches the ring inside.
  const seoScore = useMemo(() => {
    const rawTv = (field: keyof Translation) =>
      getTranslatedValue(page, field) as string | undefined;
    const keyword = (page.focus_keyword ?? "").toLowerCase();
    const title = rawTv("seo_title") ?? rawTv("title") ?? "";
    const description = rawTv("seo_description") ?? "";
    const heroTitle = rawTv("title") ?? "";
    const tagline = rawTv("tagline") ?? "";

    let titleScore = 0;
    if (title.length >= 50 && title.length <= 60) titleScore += 10;
    else if (title.length > 30) titleScore += 5;
    if (keyword && title.toLowerCase().includes(keyword)) titleScore += 10;
    if (title.length > 0) titleScore += 5;

    let descriptionScore = 0;
    if (description.length >= 120 && description.length <= 160) descriptionScore += 10;
    else if (description.length >= 80) descriptionScore += 5;
    if (keyword && description.toLowerCase().includes(keyword)) descriptionScore += 10;
    if (description.length > 0) descriptionScore += 5;

    let contentScore = 0;
    if (keyword && heroTitle.toLowerCase().includes(keyword)) contentScore += 10;
    if (keyword && tagline.toLowerCase().includes(keyword)) contentScore += 5;
    if (page.hero_image_alt) contentScore += 5;
    if (page.logo_alt) contentScore += 5;

    let technicalScore = 0;
    if (page.seo_image) technicalScore += 8;
    if (page.favicon) technicalScore += 5;
    if (page.canonical_url) technicalScore += 4;
    if (page.robots_index !== false) technicalScore += 4;
    if (page.og_title || page.og_description) technicalScore += 4;

    return Math.min(100, titleScore + descriptionScore + contentScore + technicalScore);
  }, [page, getTranslatedValue]);

  // "N GAPS" badge — missing required optimization fields (title, description,
  // canonical URL).
  const seoGaps = [!seoTitle.trim(), !seoDesc.trim(), !canonicalValid].filter(Boolean).length;

  return (
    <PanelList scope="analytics">
      <PanelGroup
        title="SEO score & preview"
        summary={`${String(seoScore)} / 100`}
        icon={TrendingUp}
      >
        <SEOScorePanel page={page} />
      </PanelGroup>

      <PanelGroup
        title="Search engine optimization"
        summary={`${String(seoTitle.length)} chars · ${seoDesc.trim() ? "description set" : "no description"}`}
        icon={Search}
        badge={seoGaps > 0 ? { label: `${String(seoGaps)} GAP${seoGaps === 1 ? "" : "S"}`, tone: "warning" } : undefined}
      >
        <div className="space-y-1.5">
          <Label htmlFor="seo-title">Page Title</Label>
          <Input
            id="seo-title"
            value={seoTitle}
            onChange={(e) => { setT("seo_title", e.target.value); }}
            placeholder={page.title ?? "Your Page Title"}
            maxLength={60}
          />
          <p className="text-[11px] text-chrome-ink-3">
            {seoTitle.length}/60 chars • Recommended: 50–60
          </p>
        </div>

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
          <p className="text-[11px] text-chrome-ink-3">
            {seoDesc.length}/160 chars • Recommended: 150–160
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="focus-keyword">Focus Keyword</Label>
          <Input
            id="focus-keyword"
            value={page.focus_keyword ?? ""}
            onChange={(e) => { updatePage({ focus_keyword: e.target.value }); }}
            placeholder="e.g. salsa dancing lessons"
          />
          <p className="text-[11px] text-chrome-ink-3">Primary keyword to rank for — use it in the title, description and content.</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="seo-kw">Keywords</Label>
          <Input
            id="seo-kw"
            value={page.seo_keywords ?? ""}
            onChange={(e) => { updatePage({ seo_keywords: e.target.value }); }}
            placeholder="salsa dancing, latin dance, dance school"
          />
          <p className="text-[11px] text-chrome-ink-3">Comma-separated keywords</p>
        </div>

        {!canonicalValid && (
          <div className="flex items-start gap-2 rounded-chrome-sm border border-chrome-warn bg-chrome-warn-bg p-3 text-[11px] text-chrome-warn">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-chrome-warn" />
            <div>
              Canonical URL is recommended for sitemap and search-engine discovery.
              <span className="block text-[10.5px] mt-1 opacity-80">Example: https://yourdomain.com</span>
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="canonical-url">Canonical URL</Label>
          <Input
            id="canonical-url"
            value={page.canonical_url ?? ""}
            onChange={(e) => { updatePage({ canonical_url: e.target.value }); }}
            onBlur={(e) => {
              // Normalize on save so sitemap/canonical never ship a malformed
              // `https:/host` or a bare host. Leave unusable input untouched so
              // the user can fix it (the invalid-URL hint stays visible).
              const normalized = normalizeSiteBaseUrl(e.target.value);
              if (normalized && normalized !== e.target.value) {
                updatePage({ canonical_url: normalized });
              }
            }}
            placeholder="https://yourdomain.com"
          />
          <p className="text-[11px] text-chrome-ink-3">Your site&apos;s full URL — used for sitemap and the canonical tag.</p>
        </div>
      </PanelGroup>

      <PanelGroup
        title="Search engine crawling"
        summary={`${page.robots_index !== false ? "Index" : "No-index"} · ${page.robots_follow !== false ? "follow" : "nofollow"}`}
        icon={Bot}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5 min-w-0 flex-1">
            <Label className="text-sm">Allow indexing</Label>
            <p className="text-[11px] text-chrome-ink-3">Let search engines show this page in results.</p>
          </div>
          <Switch
            checked={page.robots_index !== false}
            onCheckedChange={(checked) => { updatePage({ robots_index: checked }); }}
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5 min-w-0 flex-1">
            <Label className="text-sm">Follow links</Label>
            <p className="text-[11px] text-chrome-ink-3">Let crawlers follow links on this page to discover others.</p>
          </div>
          <Switch
            checked={page.robots_follow !== false}
            onCheckedChange={(checked) => { updatePage({ robots_follow: checked }); }}
          />
        </div>
      </PanelGroup>

      <PanelGroup
        title="Social media sharing"
        summary="OG + Twitter"
        icon={Share2}
      >
        <div className="space-y-1.5">
          <Label htmlFor="og-title">Social Title</Label>
          <Input
            id="og-title"
            value={page.og_title ?? ""}
            onChange={(e) => { updatePage({ og_title: e.target.value }); }}
            placeholder={page.title ?? "Your Page Title"}
          />
          <p className="text-[11px] text-chrome-ink-3">Shown when shared on Facebook, LinkedIn, etc.</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="og-desc">Social Description</Label>
          <Textarea
            id="og-desc"
            value={page.og_description ?? ""}
            onChange={(e) => { updatePage({ og_description: e.target.value }); }}
            placeholder="A compelling description for social shares"
            maxLength={200}
            rows={2}
          />
          <p className="text-[11px] text-chrome-ink-3">{(page.og_description ?? "").length}/200 chars</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="twitter-card">Twitter Card Type</Label>
          <Select
            value={page.twitter_card_type ?? "summary_large_image"}
            onValueChange={(value) => { updatePage({ twitter_card_type: value ?? undefined }); }}
          >
            <SelectTrigger id="twitter-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="summary">Summary (small image)</SelectItem>
              <SelectItem value="summary_large_image">Summary with large image</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="logo-alt">Logo Alt Text</Label>
          <Input
            id="logo-alt"
            value={page.logo_alt ?? ""}
            onChange={(e) => { updatePage({ logo_alt: e.target.value }); }}
            placeholder="Your logo description"
          />
        </div>

        <ImageUpload
          label="Favicon"
          value={page.favicon ?? ""}
          onChange={(url) => { updatePage({ favicon: url }); }}
          pageId={page.id}
        />
        <FaviconDimensionHint url={page.favicon ?? ""} />

        <ImageUpload
          label="Social / OG Image"
          value={page.seo_image ?? ""}
          onChange={(url) => { updatePage({ seo_image: url }); }}
          pageId={page.id}
        />
        <p className="text-[11px] text-chrome-ink-3 -mt-1">Recommended: 1200×630px</p>

        <div className="space-y-1.5">
          <Label htmlFor="og-image-alt">Social Image Alt Text</Label>
          <Input
            id="og-image-alt"
            value={page.og_image_alt ?? ""}
            onChange={(e) => { updatePage({ og_image_alt: e.target.value }); }}
            placeholder="Describe the social image for accessibility"
          />
        </div>
      </PanelGroup>
    </PanelList>
  );
}
