/**
 * @file SectionBackgroundEditor.tsx
 * @description Background type, color, gradient, image, video editor for sections.
 * Restored: VideoUpload component, Slider for overlay, image live-preview with
 * overlay + "Preview Text", gradient h-16, "Overlay Darkness" label with helper
 * text, and DividerSelector visual radio-grid.
 */

import { useTranslation } from "react-i18next";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { ColorField } from "./ColorField";
import { EDITOR_GRADIENT_DEFAULTS } from "@/lib/editor/color-presets";
import { ImageUpload } from "./ImageUpload";
import { VideoUpload } from "./VideoUpload";
import { DividerSelector } from "./DividerSelector";
import { FieldRow } from "./FieldRow";
import { ChromeSlider } from "./ChromeSlider";
import { PanelEyebrow } from "./PanelGroup";
import { FocalPointPicker } from "./FocalPointPicker";
import { ChromeSwitchRow } from "./ChromeSwitchRow";
import { DEFAULT_FOCAL, focalToObjectPosition, type FocalPoint } from "@/lib/public/focal-point";

type BackgroundType = "default" | "solid" | "gradient" | "image" | "video";
type DividerType =
  | "none"
  | "wave"
  | "slant"
  | "curve"
  | "triangle"
  | "glow"
  | "shadow";
type DividerIntensity = "subtle" | "normal" | "strong";

interface SectionBackgroundEditorProps {
  backgroundType?: BackgroundType;
  backgroundColor?: string;
  gradientStart?: string;
  gradientEnd?: string;
  /** Preselected gradient colors when none are saved (defaults to the theme). */
  gradientStartDefault?: string;
  gradientEndDefault?: string;
  backgroundImage?: string;
  /** Crop focus for the background image (0–1). Unset → center. */
  backgroundImageFocal?: FocalPoint;
  /** Optional mobile background image — shown below 768px, falls back to the main image. */
  backgroundImageMobile?: string;
  /** Crop focus for the mobile background image (0–1). Unset → center. */
  backgroundImageMobileFocal?: FocalPoint;
  /** Show the whole image (band ≥ image height) instead of cover-cropping it. */
  backgroundImageWhole?: boolean;
  backgroundVideo?: string;
  overlayOpacity?: number;
  pageId?: string;
  dividerType?: DividerType;
  dividerColor?: string;
  dividerIntensity?: DividerIntensity;
  pageBackgroundColor?: string;
  /** Used for unique DividerSelector radio ids. Defaults to "section" if omitted. */
  sectionId?: string | number;
  /**
   * Render flat (no bordered card wrapper, no "Background" heading) for hosts that
   * already provide their own titled container — e.g. the editor sidebar's
   * <PanelGroup>. Default false preserves the standalone card + heading.
   */
  hideHeading?: boolean;
  onChange: (updates: Record<string, unknown>) => void;
}

export function SectionBackgroundEditor({
  backgroundType = "default",
  backgroundColor,
  gradientStart,
  gradientEnd,
  gradientStartDefault = EDITOR_GRADIENT_DEFAULTS.start,
  gradientEndDefault = EDITOR_GRADIENT_DEFAULTS.end,
  backgroundImage,
  backgroundImageFocal,
  backgroundImageMobile,
  backgroundImageMobileFocal,
  backgroundImageWhole = false,
  backgroundVideo,
  overlayOpacity = 50,
  pageId,
  dividerType = "none",
  dividerColor,
  dividerIntensity = "normal",
  pageBackgroundColor,
  sectionId = "section",
  hideHeading = false,
  onChange,
}: SectionBackgroundEditorProps) {
  const { t } = useTranslation("editor");
  const Wrapper = hideHeading ? "div" : Card;
  return (
    <Wrapper className={hideHeading ? "space-y-4" : "p-4 space-y-4 bg-chrome-surface-2"}>
      {!hideHeading && <PanelEyebrow>{t("Background")}</PanelEyebrow>}

      <FieldRow label={t("Background type")} htmlFor="bg-type">
        <Select
          value={backgroundType}
          onValueChange={(v) => { onChange({ background_type: v }); }}
        >
          <SelectTrigger id="bg-type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="default">{t("Default (Transparent)")}</SelectItem>
            <SelectItem value="solid">{t("Solid Color")}</SelectItem>
            <SelectItem value="gradient">{t("Gradient")}</SelectItem>
            <SelectItem value="image">{t("Image")}</SelectItem>
            <SelectItem value="video">{t("Video")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      {backgroundType === "solid" && (
        <ColorField
          id="bg-color"
          label={t("Color")}
          value={backgroundColor}
          defaultValue="#000000"
          onChange={(v) => { onChange({ background_color: v }); }}
          size="md"
          className="space-y-2"
        />
      )}

      {backgroundType === "gradient" && (
        <div className="space-y-3">
          <ColorField
            label={t("Gradient start")}
            value={gradientStart}
            defaultValue={gradientStartDefault}
            onChange={(v) => { onChange({ gradient_start: v }); }}
            size="md"
            className="space-y-2"
          />
          <ColorField
            label={t("Gradient end")}
            value={gradientEnd}
            defaultValue={gradientEndDefault}
            onChange={(v) => { onChange({ gradient_end: v }); }}
            size="md"
            className="space-y-2"
          />
          {/* Gradient preview — h-16 per v1 */}
          <div
            className="w-full h-16 rounded-md border"
            style={{
              background: `linear-gradient(135deg, ${gradientStart || gradientStartDefault}, ${gradientEnd || gradientEndDefault})`,
            }}
          />
        </div>
      )}

      {backgroundType === "image" && (
        <div className="space-y-3">
          <ImageUpload
            label={t("Background image")}
            value={backgroundImage}
            onChange={(url) => {
              onChange(
                url
                  ? { background_image: url, background_image_focal: backgroundImageFocal ?? DEFAULT_FOCAL }
                  : { background_image: url },
              );
            }}
            pageId={pageId}
          />

          {backgroundImage && (
            <ChromeSwitchRow
              label={t("Show the whole image")}
              help={t("The band grows to the image's height so its edges are never cropped.")}
              checked={backgroundImageWhole}
              onChange={(v) => { onChange({ background_image_whole: v }); }}
            />
          )}

          {backgroundImage && (
            <FocalPointPicker
              image={backgroundImage}
              value={backgroundImageFocal}
              onChange={(f) => { onChange({ background_image_focal: f }); }}
            />
          )}

          <ImageUpload
            label={t("Background image (mobile)")}
            value={backgroundImageMobile}
            onChange={(url) => {
              onChange(
                url
                  ? { background_image_mobile: url, background_image_mobile_focal: backgroundImageMobileFocal ?? DEFAULT_FOCAL }
                  : { background_image_mobile: url },
              );
            }}
            pageId={pageId}
          />
          <p className="text-xs text-chrome-ink-3">
            {t("Optional. Shown below 768px; falls back to the main image.")}
          </p>

          {backgroundImageMobile && (
            <FocalPointPicker
              label="Focus point (mobile)"
              image={backgroundImageMobile}
              value={backgroundImageMobileFocal}
              onChange={(f) => { onChange({ background_image_mobile_focal: f }); }}
            />
          )}

          <div className="space-y-3">
            <ChromeSlider
              label={t("Overlay darkness")}
              help={t("Adjust the dark overlay to improve text readability")}
              value={overlayOpacity}
              onChange={(v) => { onChange({ overlay_opacity: v }); }}
              min={0}
              max={100}
              step={5}
              unit="%"
            />

            {/* Live preview with overlay + "Preview Text" */}
            {backgroundImage && (
              <div
                className="w-full h-24 rounded-md border relative overflow-hidden"
                style={{
                  backgroundImage: `url(${backgroundImage})`,
                  backgroundSize: "cover",
                  backgroundPosition: focalToObjectPosition(backgroundImageFocal),
                }}
              >
                <div
                  className="absolute inset-0 bg-black transition-opacity"
                  style={{ opacity: overlayOpacity / 100 }}
                />
                <div className="absolute inset-0 flex items-center justify-center text-white font-semibold text-sm">
                  {t("Preview Text")}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {backgroundType === "video" && (
        <div className="space-y-3">
          <VideoUpload
            label={t("Background video")}
            value={backgroundVideo}
            onChange={(url) => { onChange({ background_video: url }); }}
            pageId={pageId}
          />

          <div className="space-y-3">
            <ChromeSlider
              label={t("Overlay darkness")}
              help={t("Adjust the dark overlay to improve text readability over the video")}
              value={overlayOpacity}
              onChange={(v) => { onChange({ overlay_opacity: v }); }}
              min={0}
              max={100}
              step={5}
              unit="%"
            />
          </div>
        </div>
      )}

      {/* Visual Divider Selector */}
      <div className="pt-2 border-t">
        <DividerSelector
          value={dividerType}
          onChange={(v) => { onChange({ divider_type: v }); }}
          dividerColor={dividerColor}
          onColorChange={(color) => { onChange({ divider_color: color }); }}
          dividerIntensity={dividerIntensity}
          onIntensityChange={(intensity) => {
            onChange({ divider_intensity: intensity });
          }}
          pageBackgroundColor={pageBackgroundColor}
          sectionId={sectionId}
        />
      </div>
    </Wrapper>
  );
}
