import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { LanguageSelectorInline } from "./LanguageSelectorInline";
import { LanguageEditor } from "./LanguageEditor";
import type { Page, Section, TranslatablePageContent } from "@/types/page";

interface ContentEditorProps {
  page: Page;
  setPage: (page: Page) => void;
}

/**
 * Helper component that shows a translation indicator badge
 */
const TranslationIndicator = ({ 
  hasTranslation, 
  isDefaultLanguage 
}: { 
  hasTranslation: boolean; 
  isDefaultLanguage: boolean;
}) => {
  if (isDefaultLanguage) return null;
  
  return (
    <Badge 
      variant={hasTranslation ? "default" : "outline"} 
      className="ml-2 text-[10px] px-1.5 py-0"
    >
      {hasTranslation ? "Translated" : "Not translated"}
    </Badge>
  );
};

export const ContentEditor = ({ page, setPage }: ContentEditorProps) => {
  const {
    currentLanguage: _currentLanguage,
    isDefaultLanguage,
    getTranslatedValue,
    updateTranslation,
    hasTranslation
  } = useEditorLanguage();

  // Update non-translatable page fields (layout, dates, etc.)
  const updatePage = (field: string, value: unknown) => {
    setPage({ ...page, [field]: value });
  };

  // Update translatable fields using the context
  const updateTranslatableField = <K extends keyof TranslatablePageContent>(
    field: K, 
    value: TranslatablePageContent[K]
  ) => {
    const updatedPage = updateTranslation(page, field, value);
    setPage(updatedPage);
  };

  // Get value for translatable field
  const getFieldValue = <K extends keyof TranslatablePageContent>(field: K): string => {
    if (!page) return "";
    const value = getTranslatedValue(page, field);
    return (value as string) || "";
  };

  const heroLayout = page?.hero_layout || "centered";
  const supportsMediaCard = ["split", "right", "stacked"].includes(heroLayout);

  return (
    <div className="space-y-6">
      {/* Language selector - allows switching between languages */}
      <LanguageSelectorInline page={page} setPage={setPage} />

      <div>
        <h3 className="font-heading font-semibold text-lg mb-4">Hero Section</h3>
        <Card className="p-4 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="hero_layout">Layout Style</Label>
              <Select
                value={heroLayout}
                onValueChange={(value) => updatePage("hero_layout", value)}
              >
                <SelectTrigger id="hero_layout">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="centered">Centered (Classic)</SelectItem>
                  <SelectItem value="split">Split (Text Left)</SelectItem>
                  <SelectItem value="left">Left Aligned</SelectItem>
                  <SelectItem value="right">Right Aligned</SelectItem>
                  <SelectItem value="stacked">Stacked</SelectItem>
                  <SelectItem value="minimal">Minimal (No Media)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="hero_height">Height</Label>
              <Select
                value={page?.hero_height || "full"}
                onValueChange={(value) => updatePage("hero_height", value)}
              >
                <SelectTrigger id="hero_height">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="full">Full Screen</SelectItem>
                  <SelectItem value="large">Large (85%)</SelectItem>
                  <SelectItem value="medium">Medium (70%)</SelectItem>
                  <SelectItem value="small">Compact (50%)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Media Card Toggle - only for layouts that support it */}
          {supportsMediaCard && (
            <div className="flex items-center justify-between py-2 px-1 rounded-lg bg-muted/50">
              <div className="space-y-0.5">
                <Label htmlFor="show_media_card" className="text-sm font-medium">Show Media Card</Label>
                <p className="text-xs text-muted-foreground">
                  Display hero image/video in a separate card alongside text
                </p>
              </div>
              <Switch
                id="show_media_card"
                checked={page?.show_media_card ?? false}
                onCheckedChange={(checked) => updatePage("show_media_card", checked)}
              />
            </div>
          )}

          {/* Hero Logo Toggle */}
          <div className="flex items-center justify-between py-2 px-1 rounded-lg bg-muted/50">
            <div className="space-y-0.5">
              <Label htmlFor="show_hero_logo" className="text-sm font-medium">Show Logo in Hero</Label>
              <p className="text-xs text-muted-foreground">
                Display the logo in the hero section (in addition to navbar)
              </p>
            </div>
            <Switch
              id="show_hero_logo"
              checked={page?.show_hero_logo ?? false}
              onCheckedChange={(checked) => updatePage("show_hero_logo", checked)}
            />
          </div>

          {/* Show Title Toggle */}
          <div className="flex items-center justify-between py-2 px-1 rounded-lg bg-muted/50">
            <div className="space-y-0.5">
              <Label htmlFor="show_hero_title" className="text-sm font-medium">Show Title</Label>
              <p className="text-xs text-muted-foreground">
                Display title in hero (hidden keeps SEO value)
              </p>
            </div>
            <Switch
              id="show_hero_title"
              checked={page?.show_hero_title ?? true}
              onCheckedChange={(checked) => updatePage("show_hero_title", checked)}
            />
          </div>

          {/* Show Tagline Toggle */}
          <div className="flex items-center justify-between py-2 px-1 rounded-lg bg-muted/50">
            <div className="space-y-0.5">
              <Label htmlFor="show_hero_tagline" className="text-sm font-medium">Show Tagline</Label>
              <p className="text-xs text-muted-foreground">
                Display tagline below title (hidden keeps SEO value)
              </p>
            </div>
            <Switch
              id="show_hero_tagline"
              checked={page?.show_hero_tagline ?? true}
              onCheckedChange={(checked) => updatePage("show_hero_tagline", checked)}
            />
          </div>

          {/* Show Location Toggle */}
          <div className="flex items-center justify-between py-2 px-1 rounded-lg bg-muted/50">
            <div className="space-y-0.5">
              <Label htmlFor="show_hero_location" className="text-sm font-medium">Show Location</Label>
              <p className="text-xs text-muted-foreground">
                Display location with map icon
              </p>
            </div>
            <Switch
              id="show_hero_location"
              checked={page?.show_hero_location ?? true}
              onCheckedChange={(checked) => updatePage("show_hero_location", checked)}
            />
          </div>

          {/* Show Dates Toggle */}
          <div className="flex items-center justify-between py-2 px-1 rounded-lg bg-muted/50">
            <div className="space-y-0.5">
              <Label htmlFor="show_hero_dates" className="text-sm font-medium">Show Dates</Label>
              <p className="text-xs text-muted-foreground">
                Display event dates with calendar icon
              </p>
            </div>
            <Switch
              id="show_hero_dates"
              checked={page?.show_hero_dates ?? true}
              onCheckedChange={(checked) => updatePage("show_hero_dates", checked)}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center">
              <Label htmlFor="title">Title</Label>
              <TranslationIndicator 
                hasTranslation={hasTranslation(page, "title")} 
                isDefaultLanguage={isDefaultLanguage} 
              />
            </div>
            <Input
              id="title"
              value={getFieldValue("title")}
              onChange={(e) => updateTranslatableField("title", e.target.value)}
              placeholder="My Amazing Dance Event"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center">
              <Label htmlFor="tagline">Tagline</Label>
              <TranslationIndicator 
                hasTranslation={hasTranslation(page, "tagline")} 
                isDefaultLanguage={isDefaultLanguage} 
              />
            </div>
            <Input
              id="tagline"
              value={getFieldValue("tagline")}
              onChange={(e) => updateTranslatableField("tagline", e.target.value)}
              placeholder="An unforgettable experience"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center">
              <Label htmlFor="location">Location</Label>
              <TranslationIndicator 
                hasTranslation={hasTranslation(page, "location_text")} 
                isDefaultLanguage={isDefaultLanguage} 
              />
            </div>
            <Input
              id="location"
              value={getFieldValue("location_text")}
              onChange={(e) => updateTranslatableField("location_text", e.target.value)}
              placeholder="Barcelona, Spain"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="start_date">Start Date</Label>
              <Input
                id="start_date"
                type="date"
                value={page?.start_date?.split("T")[0] || ""}
                onChange={(e) => updatePage("start_date", e.target.value ? new Date(e.target.value).toISOString() : null)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="end_date">End Date</Label>
              <Input
                id="end_date"
                type="date"
                value={page?.end_date?.split("T")[0] || ""}
                onChange={(e) => updatePage("end_date", e.target.value ? new Date(e.target.value).toISOString() : null)}
              />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t">
            <Label htmlFor="hero_image_alt">Hero Image Alt Text</Label>
            <Input
              id="hero_image_alt"
              value={page?.hero_image_alt || ""}
              onChange={(e) => updatePage("hero_image_alt", e.target.value)}
              placeholder="Describe the hero image for SEO and accessibility"
            />
            <p className="text-xs text-muted-foreground">
              Helps search engines understand your image • Improves accessibility
            </p>
          </div>
        </Card>
      </div>

      <div>
        <h3 className="font-heading font-semibold text-lg mb-4">Call to Action</h3>
        <Card className="p-4 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center">
              <Label htmlFor="cta_label">Button Label</Label>
              <TranslationIndicator 
                hasTranslation={hasTranslation(page, "main_cta_label")} 
                isDefaultLanguage={isDefaultLanguage} 
              />
            </div>
            <Input
              id="cta_label"
              value={getFieldValue("main_cta_label")}
              onChange={(e) => updateTranslatableField("main_cta_label", e.target.value)}
              placeholder="Get Tickets"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="cta_type">Action Type</Label>
            <Select
              value={page?.main_cta_type || "url"}
              onValueChange={(value) => updatePage("main_cta_type", value)}
            >
              <SelectTrigger id="cta_type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="url">Website URL</SelectItem>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
                <SelectItem value="scroll-to-section">Scroll to Section</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="cta_target">
              {page?.main_cta_type === "whatsapp" 
                ? "Phone Number" 
                : page?.main_cta_type === "scroll-to-section"
                ? "Select Section"
                : "Target URL"}
            </Label>
            {page?.main_cta_type === "scroll-to-section" ? (
              <Select
                value={page?.main_cta_target || ""}
                onValueChange={(value) => updatePage("main_cta_target", value)}
              >
                <SelectTrigger id="cta_target">
                  <SelectValue placeholder="Select a section..." />
                </SelectTrigger>
                <SelectContent>
                  {(page?.sections || [])
                    .filter((s: Section) => s.show)
                    .map((section: Section) => (
                      <SelectItem key={section.id} value={String(section.id)}>
                        {section.label || section.type}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id="cta_target"
                value={page?.main_cta_target || ""}
                onChange={(e) => updatePage("main_cta_target", e.target.value)}
                placeholder={page?.main_cta_type === "whatsapp" ? "+1234567890" : "https://example.com"}
              />
            )}
          </div>
        </Card>
      </div>

      {/* Languages section - full management */}
      <div>
        <h3 className="font-heading font-semibold text-lg mb-4">Languages</h3>
        <LanguageEditor page={page} setPage={setPage} />
      </div>

    </div>
  );
};
