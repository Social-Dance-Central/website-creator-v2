/**
 * @file ContentPanel.tsx
 * @description Edits page-level hero content: title, tagline, location, dates,
 * layout, height, display toggles, media and effects. Field order mirrors the
 * v1 editor: Layout → Display Toggles → Text Content → Hero Media → Hero Effects.
 */

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ColorPickerPopover } from "@/components/editor/shared/ColorPickerPopover";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { VideoUpload } from "@/components/editor/shared/VideoUpload";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { HERO_SCROLL_ICONS } from "@/components/public/hero/hero-scroll-icons";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { hslToHex } from "@/lib/colors";
import type { Page, Translation } from "@/types";
import type { EditorStoreApi } from "@/store";

interface ContentPanelProps {
  page: Page;
  storeApi: EditorStoreApi;
}

function ToggleRow({
  id,
  label,
  description,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between p-3 rounded-xl bg-muted/50 hover:bg-muted transition-colors">
      <div className="space-y-0.5">
        <Label htmlFor={id} className="text-sm font-medium cursor-pointer">{label}</Label>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

export function ContentPanel({ page, storeApi }: ContentPanelProps) {
  const { isDefaultLanguage, getTranslatedValue, updateTranslation } = useEditorLanguage();

  const up = (updates: Partial<Page>) => {
    storeApi.getState().updatePage(updates);
  };

  const bgType = page.hero_background_type ?? "image";

  // Translatable text fields: read the active language's value, write to the
  // page field on default or the `translations` slice on a non-default language.
  const tv = (field: keyof Translation) =>
    (getTranslatedValue(page, field) as string | undefined) ?? "";

  const setT = (field: keyof Translation, value: string) => {
    if (isDefaultLanguage) {
      up({ [field]: value });
    } else {
      up({ translations: updateTranslation(page, field, value).translations });
    }
  };

  const heroLayout = page.hero_layout ?? "centered";
  const supportsMediaCard = ["split", "right", "stacked"].includes(heroLayout);

  // Per-hero text color pickers (title falls back to the heading token; tagline
  // and location/dates default to white in the renderers).
  const effectiveColors = useEffectiveColors(page);
  const toHexDefault = (c: string) => (c.startsWith("#") ? c : hslToHex(c));

  return (
    <Accordion multiple defaultValue={["hero-layout", "hero-display", "hero-text"]} className="w-full">
      {/* Layout & Height */}
      <AccordionItem value="hero-layout">
        <AccordionTrigger className="text-sm font-medium">Layout & Height</AccordionTrigger>
        <AccordionContent>
          <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="hero_layout">Layout Style</Label>
            <Select
              value={heroLayout}
              onValueChange={(v) => { up({ hero_layout: v as Page["hero_layout"] }); }}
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
            <Label htmlFor="hero_height">Hero Height</Label>
            <Select
              value={page.hero_height ?? "full"}
              onValueChange={(v) => { up({ hero_height: v ?? undefined }); }}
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
        </AccordionContent>
      </AccordionItem>

      {/* Display Toggles */}
      <AccordionItem value="hero-display">
        <AccordionTrigger className="text-sm font-medium">Display Toggles</AccordionTrigger>
        <AccordionContent className="space-y-2">
          <ToggleRow
            id="show_hero_logo"
            label="Show Logo in Hero"
            description="Display logo in hero (in addition to navbar)"
            checked={page.show_hero_logo ?? false}
            onCheckedChange={(v) => { up({ show_hero_logo: v }); }}
          />
          <ToggleRow
            id="show_hero_title"
            label="Show Title"
            description="Display title in hero (hidden keeps SEO value)"
            checked={page.show_hero_title ?? true}
            onCheckedChange={(v) => { up({ show_hero_title: v }); }}
          />
          <ToggleRow
            id="show_hero_tagline"
            label="Show Tagline"
            description="Display tagline below title (hidden keeps SEO value)"
            checked={page.show_hero_tagline ?? true}
            onCheckedChange={(v) => { up({ show_hero_tagline: v }); }}
          />
          <ToggleRow
            id="show_hero_location"
            label="Show Location"
            description="Display location with map icon"
            checked={page.show_hero_location ?? true}
            onCheckedChange={(v) => { up({ show_hero_location: v }); }}
          />
          <ToggleRow
            id="show_hero_dates"
            label="Show Dates"
            description="Display event dates with calendar icon"
            checked={page.show_hero_dates ?? true}
            onCheckedChange={(v) => { up({ show_hero_dates: v }); }}
          />
          <ToggleRow
            id="show_hero_scroll_indicator"
            label="Show Scroll Arrow"
            description="Animated arrow prompting visitors to scroll down"
            checked={page.show_hero_scroll_indicator ?? true}
            onCheckedChange={(v) => { up({ show_hero_scroll_indicator: v }); }}
          />
          {(page.show_hero_scroll_indicator ?? true) && (
            <div className="space-y-2 p-3 rounded-xl bg-muted/50">
              <Label htmlFor="hero_scroll_icon">Scroll Arrow Icon</Label>
              <Select
                value={page.hero_scroll_icon ?? "chevron"}
                onValueChange={(v) => { up({ hero_scroll_icon: v as Page["hero_scroll_icon"] }); }}
              >
                <SelectTrigger id="hero_scroll_icon">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HERO_SCROLL_ICONS.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {supportsMediaCard && (
            <ToggleRow
              id="show_media_card"
              label="Show Media Card"
              description="Display hero image/video in a separate card"
              checked={page.show_media_card ?? false}
              onCheckedChange={(v) => { up({ show_media_card: v }); }}
            />
          )}
        </AccordionContent>
      </AccordionItem>

      {/* Text Content */}
      <AccordionItem value="hero-text">
        <AccordionTrigger className="text-sm font-medium">Text Content</AccordionTrigger>
        <AccordionContent className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="title">Title</Label>
            <div className="flex items-center gap-2">
              <Input
                id="title"
                value={tv("title")}
                onChange={(e) => { setT("title", e.target.value); }}
                placeholder="My Amazing Dance Event"
                className="flex-1"
              />
              <ColorPickerPopover
                value={page.hero_title_color || undefined}
                defaultColor={toHexDefault(effectiveColors.heading)}
                onChange={(color) => { up({ hero_title_color: color }); }}
                onReset={() => { up({ hero_title_color: "" }); }}
                label="Title color"
                size="md"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              **bold**, *italic*, [link](url)
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Tagline</Label>
              <ColorPickerPopover
                value={page.hero_tagline_color || undefined}
                defaultColor="#FFFFFF"
                onChange={(color) => { up({ hero_tagline_color: color }); }}
                onReset={() => { up({ hero_tagline_color: "" }); }}
                label="Tagline color"
                size="md"
              />
            </div>
            <RichTextEditor
              content={tv("tagline")}
              onChange={(html) => { setT("tagline", html); }}
              minHeight="90px"
              pageId={page.id}
              themeTextColor={toHexDefault(effectiveColors.text)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="location_text">Location</Label>
            <div className="flex items-center gap-2">
              <Input
                id="location_text"
                value={tv("location_text")}
                onChange={(e) => { setT("location_text", e.target.value); }}
                placeholder="Barcelona, Spain"
                className="flex-1"
              />
              <ColorPickerPopover
                value={page.hero_info_color || undefined}
                defaultColor="#FFFFFF"
                onChange={(color) => { up({ hero_info_color: color }); }}
                onReset={() => { up({ hero_info_color: "" }); }}
                label="Location & dates color"
                size="md"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="start_date">Start Date</Label>
              <Input
                id="start_date"
                type="date"
                value={page.start_date?.split("T")[0] ?? ""}
                onChange={(e) => {
                  up({ start_date: e.target.value ? new Date(e.target.value).toISOString() : undefined });
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="end_date">End Date</Label>
              <Input
                id="end_date"
                type="date"
                value={page.end_date?.split("T")[0] ?? ""}
                onChange={(e) => {
                  up({ end_date: e.target.value ? new Date(e.target.value).toISOString() : undefined });
                }}
              />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t">
            <Label htmlFor="hero_image_alt">Hero Image Alt Text</Label>
            <Input
              id="hero_image_alt"
              value={page.hero_image_alt ?? ""}
              onChange={(e) => { up({ hero_image_alt: e.target.value }); }}
              placeholder="Describe the hero image for SEO and accessibility"
            />
            <p className="text-xs text-muted-foreground">
              Helps search engines understand your image • Improves accessibility
            </p>
          </div>
        </AccordionContent>
      </AccordionItem>

      {/* Hero Media */}
      <AccordionItem value="hero-media">
        <AccordionTrigger className="text-sm font-medium">Hero Media</AccordionTrigger>
        <AccordionContent className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="hero_background_type">Background Type</Label>
            <Select
              value={page.hero_background_type ?? "image"}
              onValueChange={(v) => { up({ hero_background_type: v ?? undefined }); }}
            >
              <SelectTrigger id="hero_background_type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="image">Image</SelectItem>
                <SelectItem value="video">Video</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {bgType === "video" ? (
            <VideoUpload
              label="Hero Video"
              value={page.hero_video ?? ""}
              onChange={(url) => { up({ hero_video: url }); }}
              pageId={page.id}
            />
          ) : (
            <>
              <ImageUpload
                label="Hero Image"
                value={page.hero_image ?? ""}
                onChange={(url) => { up({ hero_image: url }); }}
                pageId={page.id}
              />
              <ImageUpload
                label="Hero Image (Mobile)"
                value={page.hero_image_mobile ?? ""}
                onChange={(url) => { up({ hero_image_mobile: url }); }}
                pageId={page.id}
              />
              <p className="text-xs text-muted-foreground">
                Optional. Shown below 768px; falls back to the main image.
              </p>
            </>
          )}

          {/* Background blur — numeric 0–20px slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Background Blur</Label>
              <span className="text-xs text-muted-foreground">
                {page.hero_blur ?? 0}px
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={20}
              step={1}
              value={page.hero_blur ?? 0}
              onChange={(e) => { up({ hero_blur: Number(e.target.value) }); }}
              className="w-full"
            />
            <p className="text-xs text-muted-foreground">Soften the hero background (0 = no blur)</p>
          </div>
        </AccordionContent>
      </AccordionItem>

      {/* Hero Effects */}
      <AccordionItem value="hero-effects">
        <AccordionTrigger className="text-sm font-medium">Hero Effects</AccordionTrigger>
        <AccordionContent className="space-y-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Overlay Opacity</Label>
              <span className="text-xs text-muted-foreground">{page.hero_overlay_opacity ?? 50}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={page.hero_overlay_opacity ?? 50}
              onChange={(e) => { up({ hero_overlay_opacity: Number(e.target.value) }); }}
              className="w-full"
            />
          </div>

          <ToggleRow
            id="hero_shadow_enabled"
            label="Bottom Shadow"
            description="Gradient fade at the bottom of the hero"
            checked={page.hero_shadow_enabled ?? true}
            onCheckedChange={(v) => { up({ hero_shadow_enabled: v }); }}
          />

          {(page.hero_shadow_enabled ?? true) && (
            <div className="space-y-2">
              <Label htmlFor="hero_shadow_intensity">Shadow Intensity</Label>
              <Select
                value={page.hero_shadow_intensity ?? "normal"}
                onValueChange={(v) => { up({ hero_shadow_intensity: v ?? undefined }); }}
              >
                <SelectTrigger id="hero_shadow_intensity">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="subtle">Subtle</SelectItem>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="strong">Strong</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
