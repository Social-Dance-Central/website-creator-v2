import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { ImageUpload } from "./ImageUpload";

type BackgroundType = "default" | "solid" | "gradient" | "image" | "video";
type DividerType = "none" | "wave" | "slant" | "curve" | "triangle" | "glow" | "shadow";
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
  onChange,
}: SectionBackgroundEditorProps) {
  const showDividerColor = dividerType !== "none" && dividerType !== "shadow";
  const showDividerIntensity = dividerType === "glow" || dividerType === "shadow";

  return (
    <Card className="p-4 space-y-4 bg-muted/50">
      <h4 className="font-semibold text-sm">Background</h4>

      <div className="space-y-2">
        <Label htmlFor="bg-type">Background Type</Label>
        <Select value={backgroundType} onValueChange={(v) => { onChange({ background_type: v }); }}>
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
          <div
            className="w-full h-12 rounded-md border"
            style={{ background: `linear-gradient(135deg, ${gradientStart ?? "#3B82F6"}, ${gradientEnd ?? "#EC4899"})` }}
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
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Overlay Opacity</Label>
              <span className="text-sm text-muted-foreground">{overlayOpacity}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={overlayOpacity}
              onChange={(e) => { onChange({ overlay_opacity: Number(e.target.value) }); }}
              className="w-full"
            />
          </div>
        </div>
      )}

      {backgroundType === "video" && (
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="bg-video">Video URL</Label>
            <Input
              id="bg-video"
              value={backgroundVideo ?? ""}
              onChange={(e) => { onChange({ background_video: e.target.value }); }}
              placeholder="https://example.com/video.mp4"
            />
            <p className="text-xs text-muted-foreground">MP4 or WebM URL. Video will autoplay, loop, and be muted.</p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Overlay Opacity</Label>
              <span className="text-sm text-muted-foreground">{overlayOpacity}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={overlayOpacity}
              onChange={(e) => { onChange({ overlay_opacity: Number(e.target.value) }); }}
              className="w-full"
            />
          </div>
        </div>
      )}

      {/* Divider */}
      <div className="space-y-3 pt-2 border-t">
        <h4 className="font-semibold text-sm">Bottom Divider</h4>

        <div className="space-y-2">
          <Label htmlFor="divider-type">Divider Type</Label>
          <Select
            value={dividerType}
            onValueChange={(v) => { onChange({ divider_type: v }); }}
          >
            <SelectTrigger id="divider-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              <SelectItem value="wave">Wave</SelectItem>
              <SelectItem value="slant">Slant</SelectItem>
              <SelectItem value="curve">Curve</SelectItem>
              <SelectItem value="triangle">Triangle</SelectItem>
              <SelectItem value="glow">Glow</SelectItem>
              <SelectItem value="shadow">Shadow</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {dividerType !== "none" && (
          <>
            {showDividerColor && (
              <div className="space-y-2">
                <Label>Divider Color</Label>
                <div className="flex gap-2">
                  <Input
                    type="color"
                    value={dividerColor ?? "#000000"}
                    onChange={(e) => { onChange({ divider_color: e.target.value }); }}
                    className="w-16 h-10 p-1"
                  />
                  <Input
                    type="text"
                    value={dividerColor ?? ""}
                    onChange={(e) => { onChange({ divider_color: e.target.value || undefined }); }}
                    placeholder="Auto (page background)"
                    className="flex-1"
                  />
                </div>
              </div>
            )}

            {showDividerIntensity && (
              <div className="space-y-2">
                <Label htmlFor="divider-intensity">Intensity</Label>
                <Select
                  value={dividerIntensity}
                  onValueChange={(v) => { onChange({ divider_intensity: v as DividerIntensity }); }}
                >
                  <SelectTrigger id="divider-intensity">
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
          </>
        )}
      </div>
    </Card>
  );
}
