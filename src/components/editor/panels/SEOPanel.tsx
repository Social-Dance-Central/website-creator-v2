/**
 * @file SEOPanel.tsx
 * @description Analytics/SEO tab — a <PanelList> of six flat <PanelGroup>s:
 * Visitors (the published site's visitor statistics, VisitorStatsPanel; its header
 * switch is `visit_stats_enabled`), SEO score & preview (SEOScorePanel: Google's preview and the
 * score, which Claude can improve), Search & AI visibility (ImproveSeoPanel: one button to have
 * Claude improve the site's SEO, one list of its changes to review and publish), Search engine
 * optimization, Search engine crawling, Social media sharing. seo_title / seo_description are
 * translation-aware (per active editing language). All group summaries are computed inline.
 */

import { Suspense, useCallback, useMemo, useState } from "react";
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
import { Search, Share2, Bot, TrendingUp, Users, ScanSearch } from "lucide-react";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { VisitorStatsPanel } from "./seo/VisitorStatsPanel";
import { toPlainText } from "@/lib/public/rich-text";
import type { RestoreDraftFields } from "./seo/ClaudeChanges";
import { scorePage } from "@/lib/editor/seo/page-score";
import { storedCheckDate } from "@/lib/editor/seo/visibility-summary";
import { lazyWithReload } from "@/lib/lazy-with-reload";
import { isValidCanonicalUrl } from "@/lib/public/url-utils";
import { normalizeSiteBaseUrl } from "@/lib/public/normalize-site-base-url";
import { useTranslation } from "react-i18next";
import type { Page, Translation } from "@/types";
import type { UpdatePage } from "@/store";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { PanelCallout } from "@/components/editor/shared/PanelCallout";

// Opened now and then, so their bodies are their own chunks, requested when the group is opened:
// that keeps them (and the page analysis) out of the editor's startup bundle.
const SEOScorePanel = lazyWithReload(() =>
  import("./seo/SEOScorePanel").then((m) => ({ default: m.SEOScorePanel })),
);
const ImproveSeoPanel = lazyWithReload(() =>
  import("./seo/ImproveSeoPanel").then((m) => ({ default: m.ImproveSeoPanel })),
);

interface SEOPanelProps {
  page: Page;
  updatePage: UpdatePage;
  /** Writes a section's heading or subtitle when a proposed visibility change is applied. */
  /** Undo for the "Review the changes" list (editor store `restoreDraftFields`). */
  restoreDraftFields: RestoreDraftFields;
  /** The toolbar's Publish, offered again under the list of Claude's changes. */
  onPublish: () => void;
  isPublishing: boolean;
}

export function SEOPanel({ page, updatePage, restoreDraftFields, onPublish, isPublishing }: SEOPanelProps) {
  const { t } = useTranslation("editor");
  // The date of the page's last visibility answer, for the group's summary: read from this
  // browser's storage until the (lazy) panel is open and reports it itself.
  const storedDate = useMemo(() => storedCheckDate(page.id), [page.id]);
  const [reported, setReported] = useState<{ pageId: string; date: string | null } | null>(null);
  const visibilityCheckedAt = reported?.pageId === page.id ? reported.date : storedDate;
  const pageId = page.id;
  const onVisibilityChecked = useCallback((date: string | null) => { setReported({ pageId, date }); }, [pageId]);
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

  // The same score as the ring inside, for the collapsed group's summary.
  const score = useMemo(() => scorePage(page, (field) => getTranslatedValue(page, field), isDefaultLanguage), [page, getTranslatedValue, isDefaultLanguage]);

  // "N GAPS" badge — missing required optimization fields (title, description,
  // canonical URL).
  const seoGaps = [!seoTitle.trim(), !seoDesc.trim(), !canonicalValid].filter(Boolean).length;

  // Visitor statistics are on unless switched off (applies from the next Publish).
  const statsOn = page.visit_stats_enabled !== false;

  return (
    <PanelList scope="analytics" toolbar>
      <PanelGroup id="visitors"
        title={t("Visitors")}
        summary={statsOn ? t("Countries, pages, sources and devices") : t("Not counting")}
        icon={Users}
        toggle={{
          checked: statsOn,
          onChange: (on) => { updatePage({ visit_stats_enabled: on }); },
          label: t("Count visitors on the published site"),
        }}
      >
        <VisitorStatsPanel page={page} />
      </PanelGroup>

      <PanelGroup id="seo-score-and-preview"
        title={t("SEO score & preview")}
        summary={t("{{score}} / 100", { score: score.total })}
        icon={TrendingUp}
      >
        <Suspense fallback={<PanelNote>{t("Loading…")}</PanelNote>}>
          <SEOScorePanel page={page} />
        </Suspense>
      </PanelGroup>

      <PanelGroup id="search-and-ai-visibility"
        title={t("Search & AI visibility")}
        summary={
          visibilityCheckedAt
            ? t("Checked {{date}}", { date: visibilityCheckedAt })
            : t("Not checked yet")
        }
        icon={ScanSearch}
      >
        <Suspense fallback={<PanelNote>{t("Loading…")}</PanelNote>}>
          {/* Keyed by page, so one page's run and its changes never show under another. */}
          <ImproveSeoPanel
            key={page.id}
            page={page}
            updatePage={updatePage}
            restoreDraftFields={restoreDraftFields}
            onPublish={onPublish}
            isPublishing={isPublishing}
            onChecked={onVisibilityChecked}
          />
        </Suspense>
      </PanelGroup>

      <PanelGroup id="search-engine-optimization"
        title={t("Search engine optimization")}
        summary={t("{{count}} chars · {{status}}", {
          count: score.title.length,
          status: seoDesc.trim() ? t("description set") : t("no description"),
        })}
        icon={Search}
        badge={
          seoGaps > 0
            ? { label: seoGaps === 1 ? t("{{count}} GAP", { count: seoGaps }) : t("{{count}} GAPS", { count: seoGaps }), tone: "warning" }
            : undefined
        }
      >
        {/* The website publishes one title, in its main language. */}
        {isDefaultLanguage && (
          <FieldRow
            label={t("Title in Google")}
            htmlFor="home-seo-title"
            help={t("{{count}}/60 characters. The home page's title in Google and in the browser tab; it is not shown on the page. Empty: the headline is used.", { count: (page.home_seo_title ?? "").length })}
          >
            <Input
              id="home-seo-title"
              value={page.home_seo_title ?? ""}
              onChange={(e) => { updatePage({ home_seo_title: e.target.value }); }}
              placeholder={toPlainText(page.title)}
              maxLength={70}
            />
          </FieldRow>
        )}

        <FieldRow
          label={t("Site name")}
          htmlFor="seo-title"
          help={t("Shown after the title of every sub-page in Google, so the business name is best.")}
        >
          <Input
            id="seo-title"
            value={seoTitle}
            onChange={(e) => { setT("seo_title", e.target.value); }}
            placeholder={page.business_name || page.title}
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
          <PanelCallout>
            {t("Canonical URL is recommended for sitemap and search-engine discovery.")}
            <span className="mt-1 block opacity-80">{t("Example: https://yourdomain.com")}</span>
          </PanelCallout>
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

      <PanelGroup id="search-engine-crawling"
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

      <PanelGroup id="social-media-sharing"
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
