/**
 * @file CardBackgroundEditor.tsx
 * @description Editor for a section's CARD background — the fill of the card box
 * itself, independent of the section/line background behind it. Mirrors
 * SectionBackgroundEditor but writes the `card_*` field set, adds a
 * "Transparent" type (see-through card), relabels the default as the theme card
 * color, and omits the divider (dividers are a line-level concern). Other boxes reuse it with their
 * own content `keys` and `types` (the ticket email's logo band: no video, no border switch).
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
import { FieldRow } from "./FieldRow";
import { ChromeSwitchRow } from "./ChromeSwitchRow";
import { ChromeSlider } from "./ChromeSlider";
import { PanelEyebrow } from "./PanelGroup";
import { FocalPointPicker } from "./FocalPointPicker";
import { DEFAULT_FOCAL, focalToObjectPosition, type FocalPoint } from "@/lib/public/focal-point";

export type CardBackgroundType = "default" | "transparent" | "solid" | "gradient" | "image" | "video";

/** The content keys a background writes. The section's card uses `card_*`; other boxes (the ticket
 *  email's logo band) reuse this editor with their own keys. */
export interface CardBackgroundKeys {
  type: string;
  color: string;
  gradientStart: string;
  gradientEnd: string;
  image: string;
  imageFocal: string;
  video: string;
  overlay: string;
  hideBorder: string;
}

const CARD_KEYS: CardBackgroundKeys = {
  type: "card_background_type",
  color: "card_background_color",
  gradientStart: "card_gradient_start",
  gradientEnd: "card_gradient_end",
  image: "card_background_image",
  imageFocal: "card_background_image_focal",
  video: "card_background_video",
  overlay: "card_overlay_opacity",
  hideBorder: "card_hide_border",
};

const ALL_TYPES: readonly CardBackgroundType[] = ["default", "transparent", "solid", "gradient", "image", "video"];

interface CardBackgroundEditorProps {
  backgroundType?: CardBackgroundType;
  backgroundColor?: string;
  gradientStart?: string;
  gradientEnd?: string;
  gradientStartDefault?: string;
  gradientEndDefault?: string;
  backgroundImage?: string;
  /** Crop focus for the card image (0–1). Unset → center. */
  backgroundImageFocal?: FocalPoint;
  backgroundVideo?: string;
  overlayOpacity?: number;
  /** Transparent card: hide the border + shadow/glow effect. */
  hideBorder?: boolean;
  pageId?: string;
  /**
   * Render flat (no bordered card wrapper, no "Card background" heading) for hosts
   * that already provide their own titled container — e.g. the editor sidebar's
   * <PanelGroup>. Default false preserves the standalone card + heading.
   */
  hideHeading?: boolean;
  /** Where each value is written (default: the section card's `card_*` keys). */
  keys?: CardBackgroundKeys;
  /** The choices offered (default: all). */
  types?: readonly CardBackgroundType[];
  /** The type field's label and help, and the default choice's name (default: the card's). */
  label?: string;
  help?: string;
  defaultLabel?: string;
  /** The "Transparent card border" switch (default: shown). */
  showBorderToggle?: boolean;
  /** Prefix of the type field's id (default "card-bg"). */
  idPrefix?: string;
  onChange: (updates: Record<string, unknown>) => void;
}

export function CardBackgroundEditor({
  backgroundType = "default",
  backgroundColor,
  gradientStart,
  gradientEnd,
  gradientStartDefault = EDITOR_GRADIENT_DEFAULTS.start,
  gradientEndDefault = EDITOR_GRADIENT_DEFAULTS.end,
  backgroundImage,
  backgroundImageFocal,
  backgroundVideo,
  overlayOpacity = 50,
  hideBorder = false,
  pageId,
  hideHeading = false,
  keys = CARD_KEYS,
  types = ALL_TYPES,
  label,
  help,
  defaultLabel,
  showBorderToggle = true,
  idPrefix = "card-bg",
  onChange,
}: CardBackgroundEditorProps) {
  const { t } = useTranslation("editor");
  const typeLabels: Record<CardBackgroundType, string> = {
    default: defaultLabel ?? t("Theme card color"),
    transparent: t("Transparent"),
    solid: t("Solid Color"),
    gradient: t("Gradient"),
    image: t("Image"),
    video: t("Video"),
  };
  const Wrapper = hideHeading ? "div" : Card;
  return (
    <Wrapper className={hideHeading ? "space-y-4" : "p-4 space-y-4 bg-chrome-surface-2"}>
      {!hideHeading && <PanelEyebrow>{t("Card background")}</PanelEyebrow>}

      <FieldRow
        label={label ?? t("Card background")}
        htmlFor={`${idPrefix}-type`}
        help={help ?? t("Paints the card only. “Transparent” lets the background behind the card show through.")}
      >
        <Select
          value={backgroundType}
          onValueChange={(v) => { onChange({ [keys.type]: v }); }}
        >
          <SelectTrigger id={`${idPrefix}-type`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {types.map((type) => <SelectItem key={type} value={type}>{typeLabels[type]}</SelectItem>)}
          </SelectContent>
        </Select>
      </FieldRow>

      {backgroundType === "solid" && (
        <ColorField
          id={`${idPrefix}-color`}
          label={t("Color")}
          value={backgroundColor}
          defaultValue="#ffffff"
          onChange={(v) => { onChange({ [keys.color]: v }); }}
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
            onChange={(v) => { onChange({ [keys.gradientStart]: v }); }}
            size="md"
            className="space-y-2"
          />
          <ColorField
            label={t("Gradient end")}
            value={gradientEnd}
            defaultValue={gradientEndDefault}
            onChange={(v) => { onChange({ [keys.gradientEnd]: v }); }}
            size="md"
            className="space-y-2"
          />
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
            label={t("Card image")}
            value={backgroundImage}
            onChange={(url) => {
              onChange(
                url
                  ? { [keys.image]: url, [keys.imageFocal]: backgroundImageFocal ?? DEFAULT_FOCAL }
                  : { [keys.image]: url },
              );
            }}
            pageId={pageId}
          />
          {backgroundImage && (
            <FocalPointPicker
              image={backgroundImage}
              value={backgroundImageFocal}
              onChange={(f) => { onChange({ [keys.imageFocal]: f }); }}
            />
          )}
          <div className="space-y-3">
            <ChromeSlider
              label={t("Overlay darkness")}
              help={t("Adjust the dark overlay to improve text readability")}
              value={overlayOpacity}
              onChange={(v) => { onChange({ [keys.overlay]: v }); }}
              min={0}
              max={100}
              step={5}
              unit="%"
            />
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
            label={t("Card video")}
            value={backgroundVideo}
            onChange={(url) => { onChange({ [keys.video]: url }); }}
            pageId={pageId}
          />
          <div className="space-y-3">
            <ChromeSlider
              label={t("Overlay darkness")}
              help={t("Adjust the dark overlay to improve text readability over the video")}
              value={overlayOpacity}
              onChange={(v) => { onChange({ [keys.overlay]: v }); }}
              min={0}
              max={100}
              step={5}
              unit="%"
            />
          </div>
        </div>
      )}

      {/* Transparent card toggle — removes the border and the shadow/glow effect
          (keeps the fill + padding). */}
      {showBorderToggle && <div className="border-t pt-3">
        <ChromeSwitchRow
          label={t("Transparent card border")}
          checked={hideBorder}
          onChange={(v) => { onChange({ [keys.hideBorder]: v }); }}
          help={t("Removes the border and shadow/glow effect.")}
        />
      </div>}
    </Wrapper>
  );
}
