import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Palette, Image, Sparkles } from "lucide-react";
import { SDC_DEFAULTS } from "@/lib/public/brandingDefaults";
import { hslToHex } from "@/lib/public/colorUtils";
import { ImageUpload } from "../ImageUpload";
import { VideoUpload } from "../VideoUpload";
import type { Page } from "@/types/page";

interface DesignEditorProps {
  page: Page;
  setPage: (page: Page) => void;
}

// Convert SDC HSL defaults to HEX for color pickers
const defaultColors = {
  primary: hslToHex(SDC_DEFAULTS.colors.primary),
  secondary: hslToHex(SDC_DEFAULTS.colors.secondary),
  accent: hslToHex(SDC_DEFAULTS.colors.accent),
  background: hslToHex(SDC_DEFAULTS.colors.background),
  text: hslToHex(SDC_DEFAULTS.colors.text),
  gradientEnd: hslToHex(SDC_DEFAULTS.colors.gradientEnd),
  cardBackground: hslToHex(SDC_DEFAULTS.colors.cardBackground),
};

// Extended defaults for new colors
const extendedDefaults = {
  secondaryText: "#6B7280",
  border: "#E5E7EB",
  heroOverlay: "#000000",
  buttonText: "#FFFFFF",
  link: "#3B82F6",
  footerBackground: "#1F2937",
  glow: "#FF6B6B",
};

interface ColorInputProps {
  id: string;
  label: string;
  value: string | undefined;
  defaultValue: string;
  onChange: (value: string) => void;
}

const ColorInput = ({ id, label, value, defaultValue, onChange }: ColorInputProps) => (
  <div className="space-y-2">
    <Label htmlFor={id}>{label}</Label>
    <div className="flex gap-2">
      <Input
        id={id}
        type="color"
        value={value || defaultValue}
        onChange={(e) => onChange(e.target.value)}
        className="w-12 h-9 p-1"
      />
      <Input
        type="text"
        value={value || defaultValue}
        onChange={(e) => onChange(e.target.value)}
        className="flex-1 text-xs"
      />
    </div>
    <p className="text-xs text-muted-foreground">
      {value ? "✓ Custom" : "Default"}
    </p>
  </div>
);

export const DesignEditor = ({ page, setPage }: DesignEditorProps) => {
  const updatePage = (field: string, value: unknown) => {
    setPage({ ...page, [field]: value });
  };

  return (
    <div className="space-y-6">
      {/* Brand & Media Section */}
      <div>
        <h3 className="font-heading font-semibold text-lg mb-4 flex items-center gap-2">
          <Image className="h-5 w-5" />
          Brand & Media
        </h3>
        <Card className="p-4 space-y-4">
          <ImageUpload
            label="Logo"
            value={page?.logo}
            defaultValue={SDC_DEFAULTS.logo}
            onChange={(url) => updatePage("logo", url)}
            helperText={page?.logo 
              ? "✓ Using your custom logo" 
              : "Using default. Upload your own to replace it."}
            previewHeight="h-20"
            pageId={page?.id}
          />
          
          <div className="space-y-2">
            <Label htmlFor="logo_alt">Logo Alt Text</Label>
            <Input
              id="logo_alt"
              value={page?.logo_alt || ""}
              onChange={(e) => updatePage("logo_alt", e.target.value)}
              placeholder={page?.business_name || page?.title || "Company logo"}
            />
            <p className="text-xs text-muted-foreground">
              Describes your logo for screen readers and SEO
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="hero_bg_type">Hero Background Type</Label>
            <Select
              value={page?.hero_background_type || "image"}
              onValueChange={(value) => updatePage("hero_background_type", value)}
            >
              <SelectTrigger id="hero_bg_type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="image">Image</SelectItem>
                <SelectItem value="video">Video</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {(page?.hero_background_type || "image") === "image" && (
            <>
              <ImageUpload
                label="Hero Image"
                value={page?.hero_image}
                defaultValue={SDC_DEFAULTS.banner}
                onChange={(url) => updatePage("hero_image", url)}
                helperText={page?.hero_image 
                  ? "✓ Using your custom hero image" 
                  : "Using default. Upload your own to replace it."}
                previewHeight="h-32"
                pageId={page?.id}
              />

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Overlay Darkness</Label>
                  <span className="text-sm text-muted-foreground">
                    {page?.hero_overlay_opacity ?? 50}%
                  </span>
                </div>
                <Slider
                  min={0}
                  max={100}
                  step={5}
                  value={[page?.hero_overlay_opacity ?? 50]}
                  onValueChange={(value) => updatePage("hero_overlay_opacity", value[0])}
                />
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Background Blur</Label>
                  <span className="text-sm text-muted-foreground">
                    {page?.hero_blur ?? 0}px
                  </span>
                </div>
                <Slider
                  min={0}
                  max={20}
                  step={1}
                  value={[page?.hero_blur ?? 0]}
                  onValueChange={(value) => updatePage("hero_blur", value[0])}
                />
              </div>

              <div className="space-y-2">
                <Label>Preview</Label>
                <div className="relative w-full h-24 rounded-md overflow-hidden border">
                  <div 
                    className="absolute inset-0"
                    style={{
                      backgroundImage: `url(${page?.hero_image || SDC_DEFAULTS.banner})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                      filter: `blur(${page?.hero_blur ?? 0}px)`,
                      transform: "scale(1.1)",
                    }}
                  />
                  <div 
                    className="absolute inset-0"
                    style={{ 
                      backgroundColor: page?.color_hero_overlay || extendedDefaults.heroOverlay,
                      opacity: (page?.hero_overlay_opacity ?? 50) / 100 
                    }}
                  />
                  <div className="absolute inset-0 flex items-center justify-center text-white font-semibold text-sm">
                    Hero Preview
                  </div>
                </div>
              </div>
            </>
          )}

          {page?.hero_background_type === "video" && (
            <>
              <VideoUpload
                label="Hero Video"
                value={page?.hero_video}
                onChange={(url) => updatePage("hero_video", url)}
                helperText="Upload a video or paste a URL. Max 50MB."
                pageId={page?.id}
              />

              {page?.hero_video && (
                <div className="space-y-2">
                  <Label>Effect Preview</Label>
                  <div className="relative w-full h-32 rounded-md overflow-hidden border">
                    <div 
                      className="absolute inset-0"
                      style={{
                        filter: `blur(${page?.hero_blur ?? 0}px)`,
                        transform: "scale(1.1)",
                      }}
                    >
                      <video
                        src={page.hero_video}
                        className="w-full h-full object-cover"
                        muted
                        loop
                        autoPlay
                        playsInline
                      />
                    </div>
                    <div 
                      className="absolute inset-0"
                      style={{ 
                        backgroundColor: page?.color_hero_overlay || extendedDefaults.heroOverlay,
                        opacity: (page?.hero_overlay_opacity ?? 50) / 100 
                      }}
                    />
                    <div className="absolute inset-0 flex items-center justify-center text-white font-semibold text-sm">
                      Hero Preview
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Overlay Darkness</Label>
                  <span className="text-sm text-muted-foreground">
                    {page?.hero_overlay_opacity ?? 50}%
                  </span>
                </div>
                <Slider
                  min={0}
                  max={100}
                  step={5}
                  value={[page?.hero_overlay_opacity ?? 50]}
                  onValueChange={(value) => updatePage("hero_overlay_opacity", value[0])}
                />
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Background Blur</Label>
                  <span className="text-sm text-muted-foreground">
                    {page?.hero_blur ?? 0}px
                  </span>
                </div>
                <Slider
                  min={0}
                  max={20}
                  step={1}
                  value={[page?.hero_blur ?? 0]}
                  onValueChange={(value) => updatePage("hero_blur", value[0])}
                />
              </div>
            </>
          )}

          {/* Bottom Shadow - Always visible for both image and video */}
          <div className="space-y-3 pt-3 border-t">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="hero_shadow_enabled" className="text-sm font-medium">
                  Bottom Shadow
                </Label>
                <p className="text-xs text-muted-foreground">
                  Gradient fade at the bottom of the hero
                </p>
              </div>
              <Switch
                id="hero_shadow_enabled"
                checked={page?.hero_shadow_enabled ?? true}
                onCheckedChange={(checked) => updatePage("hero_shadow_enabled", checked)}
              />
            </div>
            
            {(page?.hero_shadow_enabled ?? true) && (
              <div className="space-y-2">
                <Label>Shadow Intensity</Label>
                <Select
                  value={page?.hero_shadow_intensity || "normal"}
                  onValueChange={(value) => updatePage("hero_shadow_intensity", value)}
                >
                  <SelectTrigger>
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
          </div>

          <ImageUpload
            label="Banner/OG Image"
            value={page?.banner}
            defaultValue={SDC_DEFAULTS.banner}
            onChange={(url) => updatePage("banner", url)}
            helperText={page?.banner 
              ? "✓ Using your custom banner for social media sharing" 
              : "Using default. Upload your own to replace it."}
            previewHeight="h-32"
            pageId={page?.id}
          />
        </Card>
      </div>

      {/* Colors Section */}
      <div>
        <h3 className="font-heading font-semibold text-lg mb-4 flex items-center gap-2">
          <Palette className="h-5 w-5" />
          Colors
        </h3>
        
        {/* Brand Colors */}
        <Card className="p-4 mb-4">
          <h4 className="text-sm font-medium mb-3 flex items-center gap-2">
            <Sparkles className="h-4 w-4" />
            Brand Colors
          </h4>
          <div className="grid grid-cols-2 gap-4">
            <ColorInput
              id="color_primary"
              label="Primary"
              value={page?.color_primary}
              defaultValue={defaultColors.primary}
              onChange={(v) => updatePage("color_primary", v)}
            />
            <ColorInput
              id="color_secondary"
              label="Secondary"
              value={page?.color_secondary}
              defaultValue={defaultColors.secondary}
              onChange={(v) => updatePage("color_secondary", v)}
            />
            <ColorInput
              id="color_accent"
              label="Accent"
              value={page?.color_accent}
              defaultValue={defaultColors.accent}
              onChange={(v) => updatePage("color_accent", v)}
            />
            <ColorInput
              id="color_glow"
              label="Glow Color"
              value={page?.color_glow}
              defaultValue={extendedDefaults.glow}
              onChange={(v) => updatePage("color_glow", v)}
            />
            <ColorInput
              id="color_gradient_end"
              label="Gradient End"
              value={page?.color_gradient_end}
              defaultValue={defaultColors.gradientEnd}
              onChange={(v) => updatePage("color_gradient_end", v)}
            />
          </div>
        </Card>

        {/* Background Colors */}
        <Card className="p-4 mb-4">
          <h4 className="text-sm font-medium mb-3">Background Colors</h4>
          <div className="grid grid-cols-2 gap-4">
            <ColorInput
              id="color_background"
              label="Page Background"
              value={page?.color_background}
              defaultValue={defaultColors.background}
              onChange={(v) => updatePage("color_background", v)}
            />
            <ColorInput
              id="color_card"
              label="Card Background"
              value={page?.color_card_background}
              defaultValue={defaultColors.cardBackground}
              onChange={(v) => updatePage("color_card_background", v)}
            />
            <ColorInput
              id="color_hero_overlay"
              label="Hero Overlay"
              value={page?.color_hero_overlay}
              defaultValue={extendedDefaults.heroOverlay}
              onChange={(v) => updatePage("color_hero_overlay", v)}
            />
            <ColorInput
              id="color_footer_background"
              label="Footer Background"
              value={page?.color_footer_background}
              defaultValue={extendedDefaults.footerBackground}
              onChange={(v) => updatePage("color_footer_background", v)}
            />
          </div>
        </Card>

        {/* Text Colors */}
        <Card className="p-4 mb-4">
          <h4 className="text-sm font-medium mb-3">Text Colors</h4>
          <div className="grid grid-cols-2 gap-4">
            <ColorInput
              id="color_text"
              label="Main Text"
              value={page?.color_text}
              defaultValue={defaultColors.text}
              onChange={(v) => updatePage("color_text", v)}
            />
            <ColorInput
              id="color_secondary_text"
              label="Secondary Text"
              value={page?.color_secondary_text}
              defaultValue={extendedDefaults.secondaryText}
              onChange={(v) => updatePage("color_secondary_text", v)}
            />
            <ColorInput
              id="color_button_text"
              label="Button Text"
              value={page?.color_button_text}
              defaultValue={extendedDefaults.buttonText}
              onChange={(v) => updatePage("color_button_text", v)}
            />
            <ColorInput
              id="color_link"
              label="Link Color"
              value={page?.color_link}
              defaultValue={extendedDefaults.link}
              onChange={(v) => updatePage("color_link", v)}
            />
          </div>
        </Card>

        {/* Effect Colors */}
        <Card className="p-4">
          <h4 className="text-sm font-medium mb-3">Effect Colors</h4>
          <div className="grid grid-cols-2 gap-4">
            <ColorInput
              id="color_border"
              label="Border Color"
              value={page?.color_border}
              defaultValue={extendedDefaults.border}
              onChange={(v) => updatePage("color_border", v)}
            />
          </div>
        </Card>
      </div>
    </div>
  );
};
