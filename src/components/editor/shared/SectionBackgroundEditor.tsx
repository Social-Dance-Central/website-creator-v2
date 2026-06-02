/**
 * @file SectionBackgroundEditor.tsx
 * @description Background type, color, gradient, image, video editor for sections.
 * Restored: VideoUpload component, Slider for overlay, image live-preview with
 * overlay + "Preview Text", gradient h-16, "Overlay Darkness" label with helper
 * text, and DividerSelector visual radio-grid.
 */

import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { ImageUpload } from "./ImageUpload";
import { VideoUpload } from "./VideoUpload";
import { DividerSelector } from "./DividerSelector";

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
  backgroundImage?: string;
  backgroundVideo?: string;
  overlayOpacity?: number;
  pageId?: string;
  dividerType?: DividerType;
  dividerColor?: string;
  dividerIntensity?: DividerIntensity;
  pageBackgroundColor?: string;
  /** Used for unique DividerSelector radio ids. Defaults to "section" if omitted. */
  sectionId?: string | number;
  onChange: (updates: Record<string, unknown>) => void;
}

export function SectionBackgroundEditor({
  backgroundType = "default",
  backgroundColor,
  gradientStart,
  gradientEnd,
  backgroundImage,
  backgroundVideo,
  overlayOpacity = 50,
  pageId,
  dividerType = "none",
  dividerColor,
  dividerIntensity = "normal",
  pageBackgroundColor,
  sectionId = "section",
  onChange,
}: SectionBackgroundEditorProps) {
  return (
    <Card className="p-4 space-y-4 bg-muted/50">
      <h4 className="font-semibold text-sm">Background</h4>

      <div className="space-y-2">
        <Label htmlFor="bg-type">Background Type</Label>
        <Select
          value={backgroundType}
          onValueChange={(v) => { onChange({ background_type: v }); }}
        >
          <SelectTrigger id="bg-type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="default">Default (Transparent)</SelectItem>
            <SelectItem value="solid">Solid Color</SelectItem>
            <SelectItem value="gradient">Gradient</SelectItem>
            <SelectItem value="image">Image</SelectItem>
            <SelectItem value="video">Video</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {backgroundType === "solid" && (
        <div className="space-y-2">
          <Label htmlFor="bg-color">Color</Label>
          <div className="flex gap-2">
            <Input
              id="bg-color"
              type="color"
              value={backgroundColor ?? "#000000"}
              onChange={(e) => { onChange({ background_color: e.target.value }); }}
              className="w-16 h-10 p-1"
            />
            <Input
              type="text"
              value={backgroundColor ?? "#000000"}
              onChange={(e) => { onChange({ background_color: e.target.value }); }}
              placeholder="#000000"
              className="flex-1"
            />
          </div>
        </div>
      )}

      {backgroundType === "gradient" && (
        <div className="space-y-3">
          <div className="space-y-2">
            <Label>Gradient Start</Label>
            <div className="flex gap-2">
              <Input
                type="color"
                value={gradientStart ?? "#3B82F6"}
                onChange={(e) => { onChange({ gradient_start: e.target.value }); }}
                className="w-16 h-10 p-1"
              />
              <Input
                type="text"
                value={gradientStart ?? "#3B82F6"}
                onChange={(e) => { onChange({ gradient_start: e.target.value }); }}
                placeholder="#3B82F6"
                className="flex-1"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Gradient End</Label>
            <div className="flex gap-2">
              <Input
                type="color"
                value={gradientEnd ?? "#EC4899"}
                onChange={(e) => { onChange({ gradient_end: e.target.value }); }}
                className="w-16 h-10 p-1"
              />
              <Input
                type="text"
                value={gradientEnd ?? "#EC4899"}
                onChange={(e) => { onChange({ gradient_end: e.target.value }); }}
                placeholder="#EC4899"
                className="flex-1"
              />
            </div>
          </div>
          {/* Gradient preview — h-16 per v1 */}
          <div
            className="w-full h-16 rounded-md border"
            style={{
              background: `linear-gradient(135deg, ${gradientStart ?? "#3B82F6"}, ${gradientEnd ?? "#EC4899"})`,
            }}
          />
        </div>
      )}

      {backgroundType === "image" && (
        <div className="space-y-3">
          <ImageUpload
            label="Background Image"
            value={backgroundImage}
            onChange={(url) => { onChange({ background_image: url }); }}
            pageId={pageId}
          />

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label htmlFor="overlay-opacity">Overlay Darkness</Label>
              <span className="text-sm text-muted-foreground">
                {overlayOpacity}%
              </span>
            </div>
            <input
              id="overlay-opacity"
              type="range"
              min={0}
              max={100}
              step={5}
              value={overlayOpacity}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => { onChange({ overlay_opacity: Number(e.target.value) }); }}
              className="w-full"
            />
            <p className="text-xs text-muted-foreground">
              Adjust the dark overlay to improve text readability
            </p>

            {/* Live preview with overlay + "Preview Text" */}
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
            label="Background Video"
            value={backgroundVideo}
            onChange={(url) => { onChange({ background_video: url }); }}
            pageId={pageId}
          />

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label htmlFor="video-overlay-opacity">Overlay Darkness</Label>
              <span className="text-sm text-muted-foreground">
                {overlayOpacity}%
              </span>
            </div>
            <input
              id="video-overlay-opacity"
              type="range"
              min={0}
              max={100}
              step={5}
              value={overlayOpacity}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => { onChange({ overlay_opacity: Number(e.target.value) }); }}
              className="w-full"
            />
            <p className="text-xs text-muted-foreground">
              Adjust the dark overlay to improve text readability over the video
            </p>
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
    </Card>
  );
}
