import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Globe, Search, Share2, Bot, TrendingUp, ChevronDown, AlertTriangle } from "lucide-react";
import { ImageUpload } from "../../ImageUpload";
import { SEOScorePanel } from "./SEOScorePanel";
import type { Page } from "@/types/page";

interface SEOSettingsPanelProps {
  page: Page;
  setPage: (page: Page) => void;
}

/**
 * Validates canonical URL - mirrors export logic in vite-generator.ts
 * Only http:// and https:// URLs are valid for sitemap/canonical generation
 */
const isValidCanonicalUrl = (url: string | null | undefined): boolean => {
  if (!url || !url.trim()) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export const SEOSettingsPanel = ({ page, setPage }: SEOSettingsPanelProps) => {
  const updatePage = (field: string, value: unknown) => {
    setPage({ ...page, [field]: value } as Page);
  };

  return (
    <div className="space-y-4">
      <h3 className="font-heading font-semibold text-lg flex items-center gap-2">
        <Globe className="h-5 w-5" />
        SEO Settings
      </h3>

      {/* SEO Score & Preview Panel */}
      <Collapsible defaultOpen>
        <Card className="p-3 sm:p-4">
          <CollapsibleTrigger className="flex items-center justify-between w-full">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-primary" />
              <span className="text-sm font-medium">SEO Score & Preview</span>
            </div>
            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-4">
            <SEOScorePanel page={page} />
          </CollapsibleContent>
        </Card>
      </Collapsible>

      {/* Search Engine Optimization */}
      <Card className="p-3 sm:p-4 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <h4 className="text-sm font-medium">Search Engine Optimization</h4>
        </div>
        
        <div className="space-y-2">
          <Label htmlFor="seo_title">Page Title</Label>
          <Input
            id="seo_title"
            value={page?.seo_title || ""}
            onChange={(e) => updatePage("seo_title", e.target.value)}
            placeholder={page?.title || "Your Website Name"}
            maxLength={60}
          />
          <p className="text-xs text-muted-foreground">
            {(page?.seo_title || "").length}/60 characters • Appears in browser tabs and search results
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="seo_description">Meta Description</Label>
          <Textarea
            id="seo_description"
            value={page?.seo_description || ""}
            onChange={(e) => updatePage("seo_description", e.target.value)}
            placeholder="Describe what your website offers in 1-2 sentences"
            maxLength={160}
            rows={3}
          />
          <p className="text-xs text-muted-foreground">
            {(page?.seo_description || "").length}/160 characters • Shown in Google search results
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="focus_keyword">Focus Keyword</Label>
          <Input
            id="focus_keyword"
            value={page?.focus_keyword || ""}
            onChange={(e) => updatePage("focus_keyword", e.target.value)}
            placeholder="e.g., salsa dancing lessons"
          />
          <p className="text-xs text-muted-foreground">
            Primary keyword you want to rank for • Use in title, description, and content
          </p>
        </div>

        {/* Canonical URL Warning Banner */}
        {!isValidCanonicalUrl(page?.canonical_url) && (
          <Alert variant="default" className="border-amber-500/50 bg-amber-500/10">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <AlertDescription className="text-amber-700 dark:text-amber-400 text-sm">
              Canonical URL is required for sitemap and search engine discovery.
              <span className="block text-xs mt-1 opacity-80">
                Example: https://yourdomain.com
              </span>
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-2">
          <Label htmlFor="canonical_url">Canonical URL</Label>
          <Input
            id="canonical_url"
            value={page?.canonical_url || ""}
            onChange={(e) => updatePage("canonical_url", e.target.value)}
            placeholder="https://yourdomain.com"
          />
          <p className="text-xs text-muted-foreground">
            Required for sitemap generation • Enter your site's full URL (e.g., https://yourdomain.com)
          </p>
        </div>
      </Card>

      {/* Robots/Indexing */}
      <Card className="p-3 sm:p-4 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <Bot className="h-4 w-4 text-muted-foreground" />
          <h4 className="text-sm font-medium">Search Engine Crawling</h4>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5 min-w-0 flex-1">
            <Label className="text-sm">Allow Search Engines to Index</Label>
            <p className="text-xs text-muted-foreground">
              Let Google and other search engines show this page in results
            </p>
          </div>
          <Switch
            checked={page?.robots_index !== false}
            onCheckedChange={(checked) => updatePage("robots_index", checked)}
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5 min-w-0 flex-1">
            <Label className="text-sm">Allow Search Engines to Follow Links</Label>
            <p className="text-xs text-muted-foreground">
              Let crawlers follow links on this page to discover other pages
            </p>
          </div>
          <Switch
            checked={page?.robots_follow !== false}
            onCheckedChange={(checked) => updatePage("robots_follow", checked)}
          />
        </div>
      </Card>

      {/* Social Media / Open Graph */}
      <Card className="p-3 sm:p-4 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <Share2 className="h-4 w-4 text-muted-foreground" />
          <h4 className="text-sm font-medium">Social Media Sharing</h4>
        </div>

        <div className="space-y-2">
          <Label htmlFor="og_title">Social Media Title</Label>
          <Input
            id="og_title"
            value={page?.og_title || ""}
            onChange={(e) => updatePage("og_title", e.target.value)}
            placeholder={page?.title || "Your Website Name"}
          />
          <p className="text-xs text-muted-foreground">
            Displayed when your website is shared on Facebook, Twitter, or LinkedIn
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="og_description">Social Media Description</Label>
          <Textarea
            id="og_description"
            value={page?.og_description || ""}
            onChange={(e) => updatePage("og_description", e.target.value)}
            placeholder="A compelling description for social media shares"
            maxLength={200}
            rows={2}
          />
          <p className="text-xs text-muted-foreground">
            {(page?.og_description || "").length}/200 characters • Shown when shared on social platforms
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="twitter_card_type">Twitter Card Type</Label>
          <Select
            value={page?.twitter_card_type || "summary_large_image"}
            onValueChange={(value) => updatePage("twitter_card_type", value)}
          >
            <SelectTrigger id="twitter_card_type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="summary">Summary (Small image)</SelectItem>
              <SelectItem value="summary_large_image">Summary with Large Image</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            How your page appears when shared on Twitter/X
          </p>
        </div>

        <div className="space-y-2">
          <ImageUpload
            label="Favicon"
            value={page?.favicon || ""}
            onChange={(url) => updatePage("favicon", url)}
            previewHeight="h-16"
            pageId={page?.id}
          />
          <p className="text-xs text-muted-foreground">
            Recommended: 32×32px or 64×64px square image • Shown in browser tabs
          </p>
        </div>

        <div className="space-y-2">
          <ImageUpload
            label="Social Media Image"
            value={page?.og_image || ""}
            onChange={(url) => updatePage("og_image", url)}
            previewHeight="h-40"
            pageId={page?.id}
          />
          <p className="text-xs text-muted-foreground">
            Recommended size: 1200×630px • Shown when shared on social media
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="og_image_alt">Social Media Image Alt Text</Label>
          <Input
            id="og_image_alt"
            value={page?.og_image_alt || ""}
            onChange={(e) => updatePage("og_image_alt", e.target.value)}
            placeholder="Describe the social media image for accessibility"
          />
          <p className="text-xs text-muted-foreground">
            Helps screen readers and improves accessibility
          </p>
        </div>
      </Card>
    </div>
  );
};
