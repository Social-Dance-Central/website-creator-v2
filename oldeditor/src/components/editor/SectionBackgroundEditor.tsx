import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { ImageUpload } from "./ImageUpload";
import { VideoUpload } from "./VideoUpload";
import { DividerSelector } from "./section-editors/DividerSelector";

interface SectionBackgroundEditorProps {
  backgroundType: "default" | "solid" | "gradient" | "image" | "video";
  backgroundColor?: string;
  gradientStart?: string;
  gradientEnd?: string;
  backgroundImage?: string;
  backgroundVideo?: string;
  overlayOpacity?: number;
  dividerType?: string;
  dividerColor?: string;
  dividerIntensity?: "subtle" | "normal" | "strong";
  pageBackgroundColor?: string;
  layout?: string;
  sectionId: string | number; // Required: unique identifier per section
  /** Page ID for storage path organization */
  pageId?: string;
  onChange: (field: string, value: unknown) => void;
}

export const SectionBackgroundEditor = ({
  backgroundType,
  backgroundColor,
  gradientStart,
  gradientEnd,
  backgroundImage,
  backgroundVideo,
  overlayOpacity = 50,
  dividerType,
  dividerColor,
  dividerIntensity,
  pageBackgroundColor,
  layout,
  sectionId,
  pageId,
  onChange,
}: SectionBackgroundEditorProps) => {
  return (
    <Card className="p-4 space-y-4 bg-muted/50">
      <h4 className="font-semibold text-sm">Background</h4>
      
      <div className="space-y-2">
        <Label htmlFor="bg-type">Background Type</Label>
        <Select
          value={backgroundType}
          onValueChange={(value) => onChange("background_type", value)}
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
              value={backgroundColor || "#000000"}
              onChange={(e) => onChange("background_color", e.target.value)}
              className="w-16 h-10 p-1"
            />
            <Input
              type="text"
              value={backgroundColor || "#000000"}
              onChange={(e) => onChange("background_color", e.target.value)}
              placeholder="#000000"
              className="flex-1"
            />
          </div>
        </div>
      )}

      {backgroundType === "gradient" && (
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="gradient-start">Gradient Start</Label>
            <div className="flex gap-2">
              <Input
                id="gradient-start"
                type="color"
                value={gradientStart || "#3B82F6"}
                onChange={(e) => onChange("gradient_start", e.target.value)}
                className="w-16 h-10 p-1"
              />
              <Input
                type="text"
                value={gradientStart || "#3B82F6"}
                onChange={(e) => onChange("gradient_start", e.target.value)}
                placeholder="#3B82F6"
                className="flex-1"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="gradient-end">Gradient End</Label>
            <div className="flex gap-2">
              <Input
                id="gradient-end"
                type="color"
                value={gradientEnd || "#EC4899"}
                onChange={(e) => onChange("gradient_end", e.target.value)}
                className="w-16 h-10 p-1"
              />
              <Input
                type="text"
                value={gradientEnd || "#EC4899"}
                onChange={(e) => onChange("gradient_end", e.target.value)}
                placeholder="#EC4899"
                className="flex-1"
              />
            </div>
          </div>

          {/* Gradient Preview */}
          <div
            className="w-full h-16 rounded-md border"
            style={{
              background: `linear-gradient(135deg, ${gradientStart || "#3B82F6"}, ${gradientEnd || "#EC4899"})`,
            }}
          />
        </div>
      )}

      {backgroundType === "image" && (
        <>
          <ImageUpload
            label="Background Image"
            value={backgroundImage}
            onChange={(url) => onChange("background_image", url)}
            helperText="Image will cover the entire section background"
            previewHeight="h-32"
            pageId={pageId}
          />
          
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label htmlFor="overlay-opacity">Overlay Darkness</Label>
              <span className="text-sm text-muted-foreground">{overlayOpacity}%</span>
            </div>
            <Slider
              id="overlay-opacity"
              min={0}
              max={100}
              step={5}
              value={[overlayOpacity]}
              onValueChange={(value) => onChange("overlay_opacity", value[0])}
              className="w-full"
            />
            <p className="text-xs text-muted-foreground">
              Adjust the dark overlay to improve text readability
            </p>
            
            {/* Preview with overlay */}
            {backgroundImage && (
              <div 
                className="w-full h-24 rounded-md border relative overflow-hidden"
                style={{
                  backgroundImage: `url(${backgroundImage})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center"
                }}
              >
                <div 
                  className="absolute inset-0 bg-black transition-opacity"
                  style={{ opacity: overlayOpacity / 100 }}
                />
                <div className="absolute inset-0 flex items-center justify-center text-white font-semibold">
                  Preview Text
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {backgroundType === "video" && (
        <>
          <VideoUpload
            label="Background Video"
            value={backgroundVideo}
            onChange={(url) => onChange("background_video", url)}
            helperText="Video will autoplay, loop, and be muted. MP4, WebM, MOV up to 50MB."
            pageId={pageId}
          />
          
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label htmlFor="video-overlay-opacity">Overlay Darkness</Label>
              <span className="text-sm text-muted-foreground">{overlayOpacity}%</span>
            </div>
            <Slider
              id="video-overlay-opacity"
              min={0}
              max={100}
              step={5}
              value={[overlayOpacity]}
              onValueChange={(value) => onChange("overlay_opacity", value[0])}
              className="w-full"
            />
            <p className="text-xs text-muted-foreground">
              Adjust the dark overlay to improve text readability over the video
            </p>
          </div>
        </>
      )}

      {/* Divider Selector with debug logging */}
      {layout === "card-half" && (
        <p className="text-xs text-muted-foreground mb-2">
          For half-width cards, dividers appear after the row (second card's settings apply).
        </p>
      )}
      <DividerSelector
        value={dividerType || "none"}
        onChange={(value) => {
          onChange("divider_type", value);
        }}
        dividerColor={dividerColor}
        onColorChange={(color) => {
          onChange("divider_color", color);
        }}
        dividerIntensity={dividerIntensity}
        onIntensityChange={(intensity) => {
          onChange("divider_intensity", intensity);
        }}
        pageBackgroundColor={pageBackgroundColor}
        sectionId={sectionId}
      />
    </Card>
  );
};
