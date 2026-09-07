/**
 * @file ContentPanel.tsx
 * @description Page-level hero content, split into the four flat body components
 * consumed by the Personalise tab's <PanelList> (EditorSidebar):
 *   • HeroMainFields   — title, tagline, location, dates, alt + display chip set
 *   • HeroLayoutFields — layout style + hero height
 *   • HeroMediaFields  — background type, image/video upload, blur
 *   • HeroEffectsFields — overlay opacity + bottom shadow
 * Each renders a FLAT body (no Accordion/bordered box) so it drops straight into a
 * PanelGroup, whose header supplies the title + summary. Chrome-only tokens.
 */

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
import { PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import { ToggleChip } from "@/components/editor/shared/ToggleChip";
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

interface HeroFieldsProps {
  page: Page;
  storeApi: EditorStoreApi;
}

// Select options. Passed as `items` to each <Select> so its trigger shows the
// LABEL of the current value (base-ui Select.Value resolves the label from
// `items`; without it the closed trigger falls back to the raw value string),
// and mapped into the <SelectItem> list so the two can never drift.
const HERO_LAYOUT_OPTIONS = [
  { value: "centered", label: "Centered (Classic)" },
  { value: "split", label: "Split (Text Left)" },
  { value: "left", label: "Left Aligned" },
  { value: "right", label: "Right Aligned" },
  { value: "stacked", label: "Stacked" },
  { value: "minimal", label: "Minimal (No Media)" },
] as const;
const HERO_HEIGHT_OPTIONS = [
  { value: "full", label: "Full Screen" },
  { value: "large", label: "Large (85%)" },
  { value: "medium", label: "Medium (70%)" },
  { value: "small", label: "Compact (50%)" },
] as const;
const HERO_BG_TYPE_OPTIONS = [
  { value: "image", label: "Image" },
  { value: "video", label: "Video" },
] as const;
const HERO_SHADOW_OPTIONS = [
  { value: "subtle", label: "Subtle" },
  { value: "normal", label: "Normal" },
  { value: "strong", label: "Strong" },
] as const;

/** Shared hero read/write helpers (translatable text + page-level fields + colors). */
function useHeroFields(page: Page, storeApi: EditorStoreApi) {
  const { isDefaultLanguage, getTranslatedValue, updateTranslation } = useEditorLanguage();
  const up = (updates: Partial<Page>) => {
    storeApi.getState().updatePage(updates);
  };
  const tv = (field: keyof Translation) =>
    (getTranslatedValue(page, field) as string | undefined) ?? "";
  const setT = (field: keyof Translation, value: string) => {
    if (isDefaultLanguage) {
      up({ [field]: value });
    } else {
      up({ translations: updateTranslation(page, field, value).translations });
    }
  };
  const effectiveColors = useEffectiveColors(page);
  const toHexDefault = (c: string) => (c.startsWith("#") ? c : hslToHex(c));
  return { up, tv, setT, effectiveColors, toHexDefault };
}

/** The six hero display toggles (plus an optional media-card chip) as a wrapping
 *  chip set: on = accent chip, off = surface-3 chip. */
function DisplayChips({ page, up }: { page: Page; up: (u: Partial<Page>) => void }) {
  const heroLayout = page.hero_layout ?? "centered";
  const supportsMediaCard = ["split", "right", "stacked"].includes(heroLayout);

  const chips: { label: string; checked: boolean; toggle: () => void }[] = [
    { label: "Logo", checked: page.show_hero_logo ?? false, toggle: () => { up({ show_hero_logo: !(page.show_hero_logo ?? false) }); } },
    { label: "Title", checked: page.show_hero_title ?? true, toggle: () => { up({ show_hero_title: !(page.show_hero_title ?? true) }); } },
    { label: "Tagline", checked: page.show_hero_tagline ?? true, toggle: () => { up({ show_hero_tagline: !(page.show_hero_tagline ?? true) }); } },
    { label: "Location", checked: page.show_hero_location ?? true, toggle: () => { up({ show_hero_location: !(page.show_hero_location ?? true) }); } },
    { label: "Dates", checked: page.show_hero_dates ?? true, toggle: () => { up({ show_hero_dates: !(page.show_hero_dates ?? true) }); } },
    { label: "Scroll arrow", checked: page.show_hero_scroll_indicator ?? true, toggle: () => { up({ show_hero_scroll_indicator: !(page.show_hero_scroll_indicator ?? true) }); } },
  ];
  if (supportsMediaCard) {
    chips.push({ label: "Media card", checked: page.show_media_card ?? false, toggle: () => { up({ show_media_card: !(page.show_media_card ?? false) }); } });
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <ToggleChip key={c.label} label={c.label} checked={c.checked} onChange={c.toggle} />
      ))}
    </div>
  );
}

// ── Main hero section ────────────────────────────────────────────────────────
export function HeroMainFields({ page, storeApi }: HeroFieldsProps) {
  const { up, tv, setT, effectiveColors, toHexDefault } = useHeroFields(page, storeApi);

  return (
    <>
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
        <p className="text-xs text-chrome-ink-3">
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

      <div className="space-y-2">
        <Label htmlFor="hero_image_alt">Hero Image Alt Text</Label>
        <Input
          id="hero_image_alt"
          value={page.hero_image_alt ?? ""}
          onChange={(e) => { up({ hero_image_alt: e.target.value }); }}
          placeholder="Describe the hero image for SEO and accessibility"
        />
        <p className="text-xs text-chrome-ink-3">
          Helps search engines understand your image • Improves accessibility
        </p>
      </div>

      <PanelEyebrow>Display</PanelEyebrow>
      <DisplayChips page={page} up={up} />

      {(page.show_hero_scroll_indicator ?? true) && (
        <div className="space-y-2">
          <Label htmlFor="hero_scroll_icon">Scroll Arrow Icon</Label>
          <Select
            items={HERO_SCROLL_ICONS}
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
    </>
  );
}

// ── Layout & height ──────────────────────────────────────────────────────────
export function HeroLayoutFields({ page, storeApi }: HeroFieldsProps) {
  const { up } = useHeroFields(page, storeApi);
  const heroLayout = page.hero_layout ?? "centered";

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-2">
        <Label htmlFor="hero_layout">Layout Style</Label>
        <Select
          items={HERO_LAYOUT_OPTIONS}
          value={heroLayout}
          onValueChange={(v) => { up({ hero_layout: v as Page["hero_layout"] }); }}
        >
          <SelectTrigger id="hero_layout">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {HERO_LAYOUT_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="hero_height">Hero Height</Label>
        <Select
          items={HERO_HEIGHT_OPTIONS}
          value={page.hero_height ?? "full"}
          onValueChange={(v) => { up({ hero_height: v ?? undefined }); }}
        >
          <SelectTrigger id="hero_height">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {HERO_HEIGHT_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

// ── Hero media ───────────────────────────────────────────────────────────────
export function HeroMediaFields({ page, storeApi }: HeroFieldsProps) {
  const { up } = useHeroFields(page, storeApi);
  const bgType = page.hero_background_type ?? "image";

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="hero_background_type">Background Type</Label>
        <Select
          items={HERO_BG_TYPE_OPTIONS}
          value={page.hero_background_type ?? "image"}
          onValueChange={(v) => { up({ hero_background_type: v ?? undefined }); }}
        >
          <SelectTrigger id="hero_background_type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {HERO_BG_TYPE_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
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
          <p className="text-xs text-chrome-ink-3">
            Optional. Shown below 768px; falls back to the main image.
          </p>
        </>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Background Blur</Label>
          <span className="text-xs text-chrome-ink-3">{page.hero_blur ?? 0}px</span>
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
        <p className="text-xs text-chrome-ink-3">Soften the hero background (0 = no blur)</p>
      </div>
    </>
  );
}

// ── Hero effects ─────────────────────────────────────────────────────────────
export function HeroEffectsFields({ page, storeApi }: HeroFieldsProps) {
  const { up } = useHeroFields(page, storeApi);

  return (
    <>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Overlay Opacity</Label>
          <span className="text-xs text-chrome-ink-3">{page.hero_overlay_opacity ?? 50}%</span>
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

      <div className="flex items-center justify-between gap-3">
        <div className="space-y-0.5 pr-2">
          <Label htmlFor="hero_shadow_enabled" className="cursor-pointer">Bottom Shadow</Label>
          <p className="text-xs text-chrome-ink-3">Gradient fade at the bottom of the hero</p>
        </div>
        <Switch
          id="hero_shadow_enabled"
          checked={page.hero_shadow_enabled ?? true}
          onCheckedChange={(v) => { up({ hero_shadow_enabled: v }); }}
        />
      </div>

      {(page.hero_shadow_enabled ?? true) && (
        <div className="space-y-2">
          <Label htmlFor="hero_shadow_intensity">Shadow Intensity</Label>
          <Select
            items={HERO_SHADOW_OPTIONS}
            value={page.hero_shadow_intensity ?? "normal"}
            onValueChange={(v) => { up({ hero_shadow_intensity: v ?? undefined }); }}
          >
            <SelectTrigger id="hero_shadow_intensity">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HERO_SHADOW_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </>
  );
}
