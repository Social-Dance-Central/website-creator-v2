/**
 * @file ContentPanel.tsx
 * @description Page-level hero content, split into the four flat body components
 * consumed by the Personalise tab's <PanelList> (EditorSidebar):
 *   • HeroMainFields   — title, tagline, location, dates, alt + display chip set
 *       (+ the optional home-page-only hero logo while the Logo chip is on)
 *   • HeroLayoutFields — layout style + hero height
 *   • HeroMediaFields  — background type, image/video upload, blur, overlay,
 *       bottom shadow (Hero effects merged in — control-set decision)
 * Each renders a FLAT body (no Accordion/bordered box) so it drops straight into a
 * PanelGroup, whose header supplies the title + summary. Chrome-only tokens.
 */

import { useState } from "react";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldRow, fieldLabelClass } from "@/components/editor/shared/FieldRow";
import { DatePair, toDateInputValue } from "@/components/editor/shared/DatePair";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import { ToggleChip } from "@/components/editor/shared/ToggleChip";
import { ChromeSlider } from "@/components/editor/shared/ChromeSlider";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { ChromeUpload } from "@/components/editor/shared/ChromeUpload";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { FocalPointPicker } from "@/components/editor/shared/FocalPointPicker";
import { ColorPickerPopover } from "@/components/editor/shared/ColorPickerPopover";
import { VideoUpload } from "@/components/editor/shared/VideoUpload";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { HeroSlidesEditor } from "@/components/editor/panels/HeroSlidesEditor";
import { HERO_SCROLL_ICONS } from "@/components/public/hero/hero-scroll-icons";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { hslToHex } from "@/lib/colors";
import { useTranslation } from "react-i18next";
import { DEFAULT_FOCAL } from "@/lib/public/focal-point";
import type { Page, Translation } from "@/types";
import type { EditorStoreApi, UpdatePage } from "@/store";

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
  { value: "carousel", label: "Image carousel" },
] as const;
const HERO_SHADOW_OPTIONS = [
  { value: "subtle", label: "Subtle" },
  { value: "normal", label: "Normal" },
  { value: "strong", label: "Strong" },
] as const;

/** Shared hero read/write helpers (translatable text + page-level fields + colors). */
function useHeroFields(page: Page, storeApi: EditorStoreApi) {
  const { isDefaultLanguage, getTranslatedValue, updateTranslation } = useEditorLanguage();
  const up: UpdatePage = (updates) => {
    storeApi.getState().updatePage(updates);
  };
  const tv = (field: keyof Translation) =>
    (getTranslatedValue(page, field) as string | undefined) ?? "";
  const setT = (field: keyof Translation, value: string) => {
    if (isDefaultLanguage) {
      up({ [field]: value });
    } else {
      // Derive the whole `translations` object from the LIVE page, not this
      // render's snapshot — otherwise a concurrent edit to another language (or
      // another field) is reverted by this write (C8).
      up((live) => ({
        translations: updateTranslation(live, field, value).translations,
      }));
    }
  };
  const effectiveColors = useEffectiveColors(page);
  const toHexDefault = (c: string) => (c.startsWith("#") ? c : hslToHex(c));
  return { up, tv, setT, effectiveColors, toHexDefault };
}

/** The six hero display toggles (plus an optional media-card chip) as a wrapping
 *  chip set: on = accent chip, off = surface-3 chip. */
function DisplayChips({ page, up }: { page: Page; up: UpdatePage }) {
  const { t } = useTranslation("editor");
  const heroLayout = page.hero_layout ?? "centered";
  const supportsMediaCard = ["split", "right", "stacked"].includes(heroLayout);

  const chips: { label: string; checked: boolean; toggle: () => void }[] = [
    { label: t("Logo"), checked: page.show_hero_logo ?? false, toggle: () => { up({ show_hero_logo: !(page.show_hero_logo ?? false) }); } },
    { label: t("Title"), checked: page.show_hero_title ?? true, toggle: () => { up({ show_hero_title: !(page.show_hero_title ?? true) }); } },
    { label: t("Tagline"), checked: page.show_hero_tagline ?? true, toggle: () => { up({ show_hero_tagline: !(page.show_hero_tagline ?? true) }); } },
    { label: t("Location"), checked: page.show_hero_location ?? true, toggle: () => { up({ show_hero_location: !(page.show_hero_location ?? true) }); } },
    { label: t("Dates"), checked: page.show_hero_dates ?? true, toggle: () => { up({ show_hero_dates: !(page.show_hero_dates ?? true) }); } },
    { label: t("Scroll arrow"), checked: page.show_hero_scroll_indicator ?? true, toggle: () => { up({ show_hero_scroll_indicator: !(page.show_hero_scroll_indicator ?? true) }); } },
  ];
  if (supportsMediaCard) {
    chips.push({ label: t("Media card"), checked: page.show_media_card ?? false, toggle: () => { up({ show_media_card: !(page.show_media_card ?? false) }); } });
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
  const { t } = useTranslation("editor");
  const { up, tv, setT, effectiveColors, toHexDefault } = useHeroFields(page, storeApi);

  return (
    <>
      <ChromeSwitchRow
        label={t("Show main hero")}
        help={t("Turn off to hide the built-in hero when you build a custom one. The SEO heading, structured data and meta tags are kept.")}
        checked={page.show_hero_section ?? true}
        onChange={(v) => { up({ show_hero_section: v }); }}
      />

      <FieldRow label={t("Title")} htmlFor="title" help={t("Markdown supported")}>
        {/* Colour control lives INSIDE the field at its right edge (turn 18d rule
            2), not floating in the gutter. Inline padding-right beats the scoped
            field-model padding-inline. */}
        <div className="relative">
          <Input
            id="title"
            value={tv("title")}
            onChange={(e) => { setT("title", e.target.value); }}
            placeholder={t("My Amazing Dance Event")}
            className="w-full"
            style={{ paddingRight: 34 }}
          />
          <span className="absolute top-1/2 right-1 -translate-y-1/2">
            <ColorPickerPopover
              value={page.hero_title_color || undefined}
              defaultColor={toHexDefault(effectiveColors.heading)}
              onChange={(color) => { up({ hero_title_color: color }); }}
              onReset={() => { up({ hero_title_color: "" }); }}
              label={t("Title color")}
              size="sm"
            />
          </span>
        </div>
      </FieldRow>

      {/* RichText has no single labelable input, so this can't route through
          FieldRow — but the label matches FieldRow's canonical treatment
          (11.5px/semibold/ink-2 + label gap) so it stays consistent with every
          other field title. */}
      <div className="flex flex-col gap-[var(--chrome-label-gap)]">
        <Label className={fieldLabelClass}>
          {t("Tagline")}
        </Label>
        <RichTextEditor
          content={tv("tagline")}
          onChange={(html) => { setT("tagline", html); }}
          minHeight="72px"
          pageId={page.id}
          themeTextColor={toHexDefault(effectiveColors.text)}
        />
      </div>

      <FieldRow label={t("Location")} htmlFor="location_text">
        <div className="relative">
          <Input
            id="location_text"
            value={tv("location_text")}
            onChange={(e) => { setT("location_text", e.target.value); }}
            placeholder={t("Barcelona, Spain")}
            className="w-full"
            style={{ paddingRight: 34 }}
          />
          <span className="absolute top-1/2 right-1 -translate-y-1/2">
            <ColorPickerPopover
              value={page.hero_info_color || undefined}
              defaultColor="#FFFFFF"
              onChange={(color) => { up({ hero_info_color: color }); }}
              onReset={() => { up({ hero_info_color: "" }); }}
              label={t("Location & dates color")}
              size="sm"
            />
          </span>
        </div>
      </FieldRow>

      <FieldRow label={t("Event dates")}>
        <DatePair
          start={{
            value: toDateInputValue(page.start_date),
            onChange: (v) => { up({ start_date: v ? new Date(v).toISOString() : undefined }); },
          }}
          end={{
            value: toDateInputValue(page.end_date),
            onChange: (v) => { up({ end_date: v ? new Date(v).toISOString() : undefined }); },
          }}
        />
      </FieldRow>

      <FieldRow
        label={t("Hero image alt text")}
        htmlFor="hero_image_alt"
        help={t("Used by search engines and screen readers")}
      >
        <Input
          id="hero_image_alt"
          value={page.hero_image_alt ?? ""}
          onChange={(e) => { up({ hero_image_alt: e.target.value }); }}
          placeholder={t("Describe the hero image for SEO and accessibility")}
        />
      </FieldRow>

      <PanelEyebrow>{t("Display")}</PanelEyebrow>
      <DisplayChips page={page} up={up} />

      {(page.show_hero_logo ?? false) && (
        <>
          <ImageUpload
            label={t("Home page logo")}
            value={page.hero_logo ?? ""}
            onChange={(url) => { up({ hero_logo: url }); }}
            pageId={page.id}
          />
          <PanelNote className="-mt-1">
            {t("Optional: shown only here, in the home page hero. Leave it empty to use your main logo, which is shown everywhere else. Screen readers announce it with your main logo's alt text.")}
          </PanelNote>
        </>
      )}

      {(page.show_hero_scroll_indicator ?? true) && (
        <FieldRow label={t("Scroll arrow icon")} htmlFor="hero_scroll_icon">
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
                <SelectItem key={value} value={value}>{t(label)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldRow>
      )}
    </>
  );
}

// ── Layout & height ──────────────────────────────────────────────────────────
export function HeroLayoutFields({ page, storeApi }: HeroFieldsProps) {
  const { t } = useTranslation("editor");
  const { up } = useHeroFields(page, storeApi);
  const heroLayout = page.hero_layout ?? "centered";

  return (
    <div className="grid grid-cols-2 gap-3">
      <FieldRow label={t("Layout style")} htmlFor="hero_layout">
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
              <SelectItem key={o.value} value={o.value}>{t(o.label)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label={t("Hero height")} htmlFor="hero_height">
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
              <SelectItem key={o.value} value={o.value}>{t(o.label)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FieldRow>
    </div>
  );
}

// ── Hero media ───────────────────────────────────────────────────────────────
// ── Hero media (Hero effects merged in — control-set decision: they are one
// object; the group summary reads e.g. "Image · 0px blur"). ──────────────────
export function HeroMediaFields({ page, storeApi }: HeroFieldsProps) {
  const { t } = useTranslation("editor");
  const { up } = useHeroFields(page, storeApi);
  const bgType = page.hero_background_type ?? "image";
  const [uploading, setUploading] = useState<"main" | "mobile" | "poster" | null>(null);

  const FOCAL_FIELD = {
    hero_image: "hero_image_focal",
    hero_image_mobile: "hero_image_mobile_focal",
    hero_video_poster: "hero_video_poster_focal",
  } as const;

  const uploadHero = async (
    file: File,
    field: "hero_image" | "hero_image_mobile" | "hero_video_poster",
    which: "main" | "mobile" | "poster",
  ) => {
    setUploading(which);
    try {
      const { uploadImage, enqueueImageVariants } = await import("@/lib/media-upload");
      const result = await uploadImage(file, page.id);
      const focalField = FOCAL_FIELD[field];
      const existingFocal = page[focalField];
      up({ [field]: result.url, [focalField]: existingFocal ?? DEFAULT_FOCAL });
      void enqueueImageVariants([result.url]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Failed to upload image"));
    } finally {
      setUploading(null);
    }
  };

  return (
    <>
      <FieldRow label={t("Background type")} htmlFor="hero_background_type">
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
              <SelectItem key={o.value} value={o.value}>{t(o.label)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FieldRow>

      {bgType === "carousel" ? (
        <HeroSlidesEditor page={page} storeApi={storeApi} />
      ) : bgType === "video" ? (
        <>
          <VideoUpload
            label={t("Hero video")}
            value={page.hero_video ?? ""}
            onChange={(url) => { up({ hero_video: url }); }}
            pageId={page.id}
          />
          <ChromeUpload
            label={t("Fallback image (mobile & slow connections)")}
            value={page.hero_video_poster ?? ""}
            onFile={(f) => { void uploadHero(f, "hero_video_poster", "poster"); }}
            onUrlChange={(url) => {
              up(url ? { hero_video_poster: url, hero_video_poster_focal: page.hero_video_poster_focal ?? DEFAULT_FOCAL } : { hero_video_poster: url });
            }}
            help={t("Shown instead of the video on phones, while it loads on a slow connection, and if it can't play")}
            uploading={uploading === "poster"}
          />
          {page.hero_video_poster && (
            <FocalPointPicker
              image={page.hero_video_poster}
              value={page.hero_video_poster_focal}
              onChange={(f) => { up({ hero_video_poster_focal: f }); }}
            />
          )}
          {page.hero_video && (
            <FieldRow label={t("Video description")} htmlFor="hero-video-description" help={t("What the video shows, for screen readers and AI assistants. It is not shown on the page.")}>
              <Input id="hero-video-description" maxLength={300} value={page.hero_video_description ?? ""}
                onChange={(e) => { up({ hero_video_description: e.target.value }); }} />
            </FieldRow>
          )}
        </>
      ) : (
        <>
          <ChromeUpload
            label={t("Hero image")}
            value={page.hero_image ?? ""}
            onFile={(f) => { void uploadHero(f, "hero_image", "main"); }}
            onUrlChange={(url) => {
              up(url ? { hero_image: url, hero_image_focal: page.hero_image_focal ?? DEFAULT_FOCAL } : { hero_image: url });
            }}
            help={t("JPEG, PNG, WebP, GIF or SVG · up to 5 MB")}
            uploading={uploading === "main"}
          />
          {page.hero_image && (
            <FocalPointPicker
              image={page.hero_image}
              value={page.hero_image_focal}
              onChange={(f) => { up({ hero_image_focal: f }); }}
            />
          )}
          {page.hero_image && (
            <FieldRow label={t("Image description (alt text)")} htmlFor="hero-image-alt" help={t("What the image shows, for screen readers and AI assistants. It is not shown on the page.")}>
              <Input id="hero-image-alt" maxLength={200} value={page.hero_image_alt ?? ""}
                onChange={(e) => { up({ hero_image_alt: e.target.value }); }} />
            </FieldRow>
          )}
          <ChromeUpload
            label={t("Hero image (mobile)")}
            value={page.hero_image_mobile ?? ""}
            onFile={(f) => { void uploadHero(f, "hero_image_mobile", "mobile"); }}
            onUrlChange={(url) => {
              up(url ? { hero_image_mobile: url, hero_image_mobile_focal: page.hero_image_mobile_focal ?? DEFAULT_FOCAL } : { hero_image_mobile: url });
            }}
            help={t("Optional · used below 768px, falls back to the main image")}
            uploading={uploading === "mobile"}
          />
          {page.hero_image_mobile && (
            <FocalPointPicker
              label="Focus point (mobile)"
              image={page.hero_image_mobile}
              value={page.hero_image_mobile_focal}
              onChange={(f) => { up({ hero_image_mobile_focal: f }); }}
            />
          )}
        </>
      )}

      <ChromeSlider
        label={t("Background blur")}
        value={page.hero_blur ?? 0}
        onChange={(v) => { up({ hero_blur: v }); }}
        min={0}
        max={20}
        step={1}
        unit="px"
        help={t("Soften the hero background (0 = no blur)")}
      />

      <ChromeSlider
        label={t("Overlay opacity")}
        value={page.hero_overlay_opacity ?? 50}
        onChange={(v) => { up({ hero_overlay_opacity: v }); }}
        min={0}
        max={100}
        step={5}
        unit="%"
      />

      {/* The carousel's images are sized by the hero box, so they don't pin. */}
      {bgType !== "carousel" && (
        <ChromeSwitchRow
          label={t("Fixed background on scroll")}
          checked={page.hero_background_fixed ?? false}
          onChange={(v) => { up({ hero_background_fixed: v }); }}
          help={t("Pin the hero background in place so the page scrolls over it")}
        />
      )}

      <ChromeSwitchRow
        label={t("Bottom shadow")}
        checked={page.hero_shadow_enabled ?? true}
        onChange={(v) => { up({ hero_shadow_enabled: v }); }}
        help={t("Gradient fade at the bottom of the hero")}
      />

      {(page.hero_shadow_enabled ?? true) && (
        <FieldRow label={t("Shadow intensity")} htmlFor="hero_shadow_intensity">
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
                <SelectItem key={o.value} value={o.value}>{t(o.label)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldRow>
      )}

      <ChromeSwitchRow
        label={t("Text shadow")}
        checked={page.hero_text_shadow ?? true}
        onChange={(v) => { up({ hero_text_shadow: v }); }}
        help={t("Soft shadow behind the hero title and tagline")}
      />
    </>
  );
}
