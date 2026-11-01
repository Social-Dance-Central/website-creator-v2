/**
 * @file SEOPanel.tsx
 * @description Analytics/SEO tab — a <PanelList> of four flat <PanelGroup>s:
 * SEO score & preview (default open), Search engine optimization, Search engine
 * crawling, Social media sharing. seo_title / seo_description are translation-aware
 * (per active editing language). All group summaries are computed inline.
 */

import { useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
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
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { FaviconDimensionHint } from "./FaviconDimensionHint";
import { Search, Share2, Bot, TrendingUp, AlertTriangle } from "lucide-react";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { SEOScorePanel } from "./seo/SEOScorePanel";
import { isValidCanonicalUrl } from "@/lib/public/url-utils";
import { normalizeSiteBaseUrl } from "@/lib/public/normalize-site-base-url";
import { useTranslation } from "react-i18next";
import type { Page, Translation } from "@/types";
import type { UpdatePage } from "@/store";
import { PanelNote } from "@/components/editor/shared/PanelNote";

interface SEOPanelProps {
  page: Page;
  updatePage: UpdatePage;
}

export function SEOPanel({ page, updatePage }: SEOPanelProps) {
  const { t } = useTranslation("editor");
  const { isDefaultLanguage, getTranslatedValue, updateTranslation } = useEditorLanguage();

  // seo_title / seo_description are translatable — read/write through the
  // active editing language (default language writes the base field).
  const tv = (field: keyof Translation) =>
    (getTranslatedValue(page, field) as string | undefined) ?? "";
  const setT = (field: keyof Translation, value: string) => {
    if (isDefaultLanguage) {
      updatePage({ [field]: value });
    } else {
      // Derive the whole `translations` object from the LIVE page, not this
      // render's snapshot — otherwise a concurrent edit to another language (or
      // another field) is reverted by this write (C8).
      updatePage((live) => ({
        translations: updateTranslation(live, field, value).translations,
      }));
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
    <PanelList scope="analytics" toolbar>
      <PanelGroup
        title={t("SEO score & preview")}
        summary={t("{{score}} / 100", { score: seoScore })}
        icon={TrendingUp}
      >
        <SEOScorePanel page={page} />
      </PanelGroup>

      <PanelGroup
        title={t("Search engine optimization")}
        summary={t("{{count}} chars · {{status}}", {
          count: seoTitle.length,
          status: seoDesc.trim() ? t("description set") : t("no description"),
        })}
        icon={Search}
        badge={
          seoGaps > 0
            ? { label: seoGaps === 1 ? t("{{count}} GAP", { count: seoGaps }) : t("{{count}} GAPS", { count: seoGaps }), tone: "warning" }
            : undefined
        }
      >
        <FieldRow
          label={t("Page title")}
          htmlFor="seo-title"
          help={t("{{count}}/60 chars • Recommended: 50–60", { count: seoTitle.length })}
        >
          <Input
            id="seo-title"
            value={seoTitle}
            onChange={(e) => { setT("seo_title", e.target.value); }}
            placeholder={page.title ?? t("Your Page Title")}
            maxLength={60}
          />
        </FieldRow>

        <FieldRow
          label={t("Meta description")}
          htmlFor="seo-desc"
          help={t("{{count}}/160 chars • Recommended: 150–160", { count: seoDesc.length })}
        >
          <Textarea
            id="seo-desc"
            value={seoDesc}
            onChange={(e) => { setT("seo_description", e.target.value); }}
            placeholder={t("Describe your page in 1–2 sentences")}
            maxLength={160}
            rows={3}
          />
        </FieldRow>

        <FieldRow
          label={t("Focus keyword")}
          htmlFor="focus-keyword"
          help={t("Primary keyword to rank for — use it in the title, description and content.")}
        >
          <Input
            id="focus-keyword"
            value={page.focus_keyword ?? ""}
            onChange={(e) => { updatePage({ focus_keyword: e.target.value }); }}
            placeholder={t("e.g. salsa dancing lessons")}
          />
        </FieldRow>

        <FieldRow label={t("Keywords")} htmlFor="seo-kw" help={t("Comma-separated keywords")}>
          <Input
            id="seo-kw"
            value={page.seo_keywords ?? ""}
            onChange={(e) => { updatePage({ seo_keywords: e.target.value }); }}
            placeholder={t("salsa dancing, latin dance, dance school")}
          />
        </FieldRow>

        {!canonicalValid && (
          <div className="flex items-start gap-2 rounded-chrome-sm border border-chrome-warn bg-chrome-warn-bg p-3 text-[length:var(--chrome-help-size)] text-chrome-warn">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-chrome-warn" />
            <div>
              {t("Canonical URL is recommended for sitemap and search-engine discovery.")}
              <span className="block text-[10.5px] mt-1 opacity-80">{t("Example: https://yourdomain.com")}</span>
            </div>
          </div>
        )}

        <FieldRow
          label={t("Canonical URL")}
          htmlFor="canonical-url"
          help={t("Your site's full URL — used for sitemap and the canonical tag.")}
        >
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
        </FieldRow>
      </PanelGroup>

      <PanelGroup
        title={t("Search engine crawling")}
        summary={`${page.robots_index !== false ? t("Index") : t("No-index")} · ${page.robots_follow !== false ? t("follow") : t("nofollow")}`}
        icon={Bot}
      >
        <ChromeSwitchRow
          label={t("Allow indexing")}
          checked={page.robots_index !== false}
          onChange={(checked) => { updatePage({ robots_index: checked }); }}
          help={t("Let search engines show this page in results.")}
        />

        <ChromeSwitchRow
          label={t("Follow links")}
          checked={page.robots_follow !== false}
          onChange={(checked) => { updatePage({ robots_follow: checked }); }}
          help={t("Let crawlers follow links on this page to discover others.")}
        />
      </PanelGroup>

      <PanelGroup
        title={t("Social media sharing")}
        summary={t("OG + Twitter")}
        icon={Share2}
      >
        <FieldRow
          label={t("Social title")}
          htmlFor="og-title"
          help={t("Shown when shared on Facebook, LinkedIn, etc.")}
        >
          <Input
            id="og-title"
            value={page.og_title ?? ""}
            onChange={(e) => { updatePage({ og_title: e.target.value }); }}
            placeholder={page.title ?? t("Your Page Title")}
          />
        </FieldRow>

        <FieldRow
          label={t("Social description")}
          htmlFor="og-desc"
          help={t("{{count}}/200 chars", { count: (page.og_description ?? "").length })}
        >
          <Textarea
            id="og-desc"
            value={page.og_description ?? ""}
            onChange={(e) => { updatePage({ og_description: e.target.value }); }}
            placeholder={t("A compelling description for social shares")}
            maxLength={200}
            rows={2}
          />
        </FieldRow>

        <FieldRow label={t("Twitter card type")} htmlFor="twitter-card">
          <Select
            value={page.twitter_card_type ?? "summary_large_image"}
            onValueChange={(value) => { updatePage({ twitter_card_type: value ?? undefined }); }}
          >
            <SelectTrigger id="twitter-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="summary">{t("Summary (small image)")}</SelectItem>
              <SelectItem value="summary_large_image">{t("Summary with large image")}</SelectItem>
            </SelectContent>
          </Select>
        </FieldRow>

        <FieldRow label={t("Logo alt text")} htmlFor="logo-alt">
          <Input
            id="logo-alt"
            value={page.logo_alt ?? ""}
            onChange={(e) => { updatePage({ logo_alt: e.target.value }); }}
            placeholder={t("Your logo description")}
          />
        </FieldRow>

        <ImageUpload
          label={t("Favicon")}
          value={page.favicon ?? ""}
          onChange={(url) => { updatePage({ favicon: url }); }}
          pageId={page.id}
        />
        <FaviconDimensionHint url={page.favicon ?? ""} />

        <ImageUpload
          label={t("Social / OG image")}
          value={page.seo_image ?? ""}
          onChange={(url) => { updatePage({ seo_image: url }); }}
          pageId={page.id}
        />
        <PanelNote className="-mt-1">{t("Recommended: 1200×630px")}</PanelNote>

        <FieldRow label={t("Social image alt text")} htmlFor="og-image-alt">
          <Input
            id="og-image-alt"
            value={page.og_image_alt ?? ""}
            onChange={(e) => { updatePage({ og_image_alt: e.target.value }); }}
            placeholder={t("Describe the social image for accessibility")}
          />
        </FieldRow>
      </PanelGroup>
    </PanelList>
  );
}
