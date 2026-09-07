/**
 * @file SEOPanel.tsx
 * @description Analytics/SEO tab — grouped (v1 parity): SEO Score & Preview,
 * Search Engine Optimization, Search Engine Crawling, Social Media Sharing.
 * seo_title / seo_description are translation-aware (per active editing language).
 */

import { Card } from "@/components/ui/card";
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { panelDivisionClass } from "../shared/PanelSection";
import { Globe, Search, Share2, Bot, TrendingUp, ChevronDown, AlertTriangle } from "lucide-react";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { SEOScorePanel } from "./seo/SEOScorePanel";
import { normalizeSiteBaseUrl } from "@/lib/public/normalize-site-base-url";
import type { Page, Translation } from "@/types";

interface SEOPanelProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
}

function isValidCanonicalUrl(url?: string): boolean {
  if (!url || !url.trim()) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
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

  return (
    <div className="space-y-4">
      <h3 className={`${panelDivisionClass} flex items-center gap-2`}>
        <Globe className="h-5 w-5 text-muted-foreground" />
        SEO Settings
      </h3>

      {/* SEO Score & Preview */}
      <Collapsible>
        <Card className="p-3 sm:p-4">
          <CollapsibleTrigger className="group flex items-center justify-between w-full">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-chrome-accent" />
              <span className="text-sm font-medium">SEO Score &amp; Preview</span>
            </div>
            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-4">
            <SEOScorePanel page={page} />
          </CollapsibleContent>
        </Card>
      </Collapsible>

      {/* Search Engine Optimization */}
      <Collapsible>
        <Card className="p-3 sm:p-4">
          <CollapsibleTrigger className="group flex items-center justify-between w-full">
            <div className="flex items-center gap-2">
              <Search className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">Search Engine Optimization</span>
            </div>
            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-4 space-y-4">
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

            <div className="space-y-1.5">
              <Label htmlFor="focus-keyword">Focus Keyword</Label>
              <Input
                id="focus-keyword"
                value={page.focus_keyword ?? ""}
                onChange={(e) => { updatePage({ focus_keyword: e.target.value }); }}
                placeholder="e.g. salsa dancing lessons"
              />
              <p className="text-xs text-muted-foreground">Primary keyword to rank for — use it in the title, description and content.</p>
            </div>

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

            {!isValidCanonicalUrl(page.canonical_url) && (
              <div className="flex items-start gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" />
                <div>
                  Canonical URL is recommended for sitemap and search-engine discovery.
                  <span className="block text-xs mt-1 opacity-80">Example: https://yourdomain.com</span>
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
              <p className="text-xs text-muted-foreground">Your site&apos;s full URL — used for sitemap and the canonical tag.</p>
            </div>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      {/* Search Engine Crawling */}
      <Collapsible>
        <Card className="p-3 sm:p-4">
          <CollapsibleTrigger className="group flex items-center justify-between w-full">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">Search Engine Crawling</span>
            </div>
            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5 min-w-0 flex-1">
                <Label className="text-sm">Allow indexing</Label>
                <p className="text-xs text-muted-foreground">Let search engines show this page in results.</p>
              </div>
              <Switch
                checked={page.robots_index !== false}
                onCheckedChange={(checked) => { updatePage({ robots_index: checked }); }}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5 min-w-0 flex-1">
                <Label className="text-sm">Follow links</Label>
                <p className="text-xs text-muted-foreground">Let crawlers follow links on this page to discover others.</p>
              </div>
              <Switch
                checked={page.robots_follow !== false}
                onCheckedChange={(checked) => { updatePage({ robots_follow: checked }); }}
              />
            </div>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      {/* Social Media Sharing */}
      <Collapsible>
        <Card className="p-3 sm:p-4">
          <CollapsibleTrigger className="group flex items-center justify-between w-full">
            <div className="flex items-center gap-2">
              <Share2 className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">Social Media Sharing</span>
            </div>
            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="og-title">Social Title</Label>
              <Input
                id="og-title"
                value={page.og_title ?? ""}
                onChange={(e) => { updatePage({ og_title: e.target.value }); }}
                placeholder={page.title ?? "Your Page Title"}
              />
              <p className="text-xs text-muted-foreground">Shown when shared on Facebook, LinkedIn, etc.</p>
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
              <p className="text-xs text-muted-foreground">{(page.og_description ?? "").length}/200 chars</p>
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
            <p className="text-xs text-muted-foreground -mt-3">Recommended: 32×32px or 64×64px square</p>

            <ImageUpload
              label="Social / OG Image"
              value={page.seo_image ?? ""}
              onChange={(url) => { updatePage({ seo_image: url }); }}
              pageId={page.id}
            />
            <p className="text-xs text-muted-foreground -mt-3">Recommended: 1200×630px</p>

            <div className="space-y-1.5">
              <Label htmlFor="og-image-alt">Social Image Alt Text</Label>
              <Input
                id="og-image-alt"
                value={page.og_image_alt ?? ""}
                onChange={(e) => { updatePage({ og_image_alt: e.target.value }); }}
                placeholder="Describe the social image for accessibility"
              />
            </div>
          </CollapsibleContent>
        </Card>
      </Collapsible>
    </div>
  );
}
