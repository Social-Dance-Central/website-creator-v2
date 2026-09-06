/**
 * @file CardBackgroundEditor.tsx
 * @description Editor for a section's CARD background — the fill of the card box
 * itself, independent of the section/line background behind it. Mirrors
 * SectionBackgroundEditor but writes the `card_*` field set, adds a
 * "Transparent" type (see-through card), relabels the default as the theme card
 * color, and omits the divider (dividers are a line-level concern).
 */

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { ColorField } from "./ColorField";
import { ImageUpload } from "./ImageUpload";
import { VideoUpload } from "./VideoUpload";

type CardBackgroundType = "default" | "transparent" | "solid" | "gradient" | "image" | "video";

interface CardBackgroundEditorProps {
  backgroundType?: CardBackgroundType;
  backgroundColor?: string;
  gradientStart?: string;
  gradientEnd?: string;
  gradientStartDefault?: string;
  gradientEndDefault?: string;
  backgroundImage?: string;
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
  onChange: (updates: Record<string, unknown>) => void;
}

export function CardBackgroundEditor({
  backgroundType = "default",
  backgroundColor,
  gradientStart,
  gradientEnd,
  gradientStartDefault = "#3b82f6",
  gradientEndDefault = "#ec4899",
  backgroundImage,
  backgroundVideo,
  overlayOpacity = 50,
  hideBorder = false,
  pageId,
  hideHeading = false,
  onChange,
}: CardBackgroundEditorProps) {
  const Wrapper = hideHeading ? "div" : Card;
  return (
    <Wrapper className={hideHeading ? "space-y-4" : "p-4 space-y-4 bg-muted/50"}>
      {!hideHeading && <h4 className="font-semibold text-sm">Card background</h4>}

      <div className="space-y-2">
        <Label htmlFor="card-bg-type">Card background</Label>
        <Select
          value={backgroundType}
          onValueChange={(v) => { onChange({ card_background_type: v }); }}
        >
          <SelectTrigger id="card-bg-type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="default">Theme card color</SelectItem>
            <SelectItem value="transparent">Transparent</SelectItem>
            <SelectItem value="solid">Solid Color</SelectItem>
            <SelectItem value="gradient">Gradient</SelectItem>
            <SelectItem value="image">Image</SelectItem>
            <SelectItem value="video">Video</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Paints the card only. “Transparent” lets the background behind the card show through.
        </p>
      </div>

      {backgroundType === "solid" && (
        <ColorField
          id="card-bg-color"
          label="Color"
          value={backgroundColor}
          defaultValue="#ffffff"
          onChange={(v) => { onChange({ card_background_color: v }); }}
          size="md"
          className="space-y-2"
        />
      )}

      {backgroundType === "gradient" && (
        <div className="space-y-3">
          <ColorField
            label="Gradient Start"
            value={gradientStart}
            defaultValue={gradientStartDefault}
            onChange={(v) => { onChange({ card_gradient_start: v }); }}
            size="md"
            className="space-y-2"
          />
          <ColorField
            label="Gradient End"
            value={gradientEnd}
            defaultValue={gradientEndDefault}
            onChange={(v) => { onChange({ card_gradient_end: v }); }}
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
            label="Card Image"
            value={backgroundImage}
            onChange={(url) => { onChange({ card_background_image: url }); }}
            pageId={pageId}
          />
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label htmlFor="card-overlay-opacity">Overlay Darkness</Label>
              <span className="text-sm text-muted-foreground">{overlayOpacity}%</span>
            </div>
            <input
              id="card-overlay-opacity"
              type="range"
              min={0}
              max={100}
              step={5}
              value={overlayOpacity}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => { onChange({ card_overlay_opacity: Number(e.target.value) }); }}
              className="w-full"
            />
            <p className="text-xs text-muted-foreground">
              Adjust the dark overlay to improve text readability
            </p>
            {backgroundImage && (
              <div
                className="w-full h-24 rounded-md border relative overflow-hidden"
                style={{
                  backgroundImage: `url(${backgroundImage})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
              >
                <div
                  className="absolute inset-0 bg-black transition-opacity"
                  style={{ opacity: overlayOpacity / 100 }}
                />
                <div className="absolute inset-0 flex items-center justify-center text-white font-semibold text-sm">
                  Preview Text
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {backgroundType === "video" && (
        <div className="space-y-3">
          <VideoUpload
            label="Card Video"
            value={backgroundVideo}
            onChange={(url) => { onChange({ card_background_video: url }); }}
            pageId={pageId}
          />
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label htmlFor="card-video-overlay-opacity">Overlay Darkness</Label>
              <span className="text-sm text-muted-foreground">{overlayOpacity}%</span>
            </div>
            <input
              id="card-video-overlay-opacity"
              type="range"
              min={0}
              max={100}
              step={5}
              value={overlayOpacity}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => { onChange({ card_overlay_opacity: Number(e.target.value) }); }}
              className="w-full"
            />
            <p className="text-xs text-muted-foreground">
              Adjust the dark overlay to improve text readability over the video
            </p>
          </div>
        </div>
      )}

      {/* Transparent card toggle — removes the border and the shadow/glow effect
          (keeps the fill + padding). */}
      <div className="flex items-center justify-between border-t pt-3">
        <div className="space-y-0.5">
          <Label htmlFor="card-hide-border">Transparent Card Border</Label>
          <p className="text-xs text-muted-foreground">Removes the border and shadow/glow effect.</p>
        </div>
        <Switch
          id="card-hide-border"
          checked={hideBorder}
          onCheckedChange={(v) => { onChange({ card_hide_border: v }); }}
        />
      </div>
    </Wrapper>
  );
}
