import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sparkles, Zap, MousePointer, Layers } from "lucide-react";
import { Page } from "@/types/page";

interface AnimationEditorProps {
  page: Page;
  setPage: (page: Page) => void;
}

export const AnimationEditor = ({ page, setPage }: AnimationEditorProps) => {
  const updateField = (field: string, value: string) => {
    setPage({ ...page, [field]: value });
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Sparkles className="h-5 w-5" />
          Animation Settings
        </h3>
      </div>

      {/* Global Animation Style */}
      <div className="space-y-3">
        <Label className="flex items-center gap-2">
          <Zap className="h-4 w-4" />
          Animation Intensity
        </Label>
        <Select
          value={page.animation_style || "normal"}
          onValueChange={(value) => updateField("animation_style", value)}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select style" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">None - No animations</SelectItem>
            <SelectItem value="subtle">Subtle - Minimal movement</SelectItem>
            <SelectItem value="normal">Normal - Balanced animations</SelectItem>
            <SelectItem value="dramatic">Dramatic - Bold effects</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Controls the overall animation intensity across the page
        </p>
      </div>

      {/* Animation Speed */}
      <div className="space-y-3">
        <Label>Animation Speed</Label>
        <Select
          value={page.animation_speed || "normal"}
          onValueChange={(value) => updateField("animation_speed", value)}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select speed" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="slow">Slow - 0.5s duration</SelectItem>
            <SelectItem value="normal">Normal - 0.3s duration</SelectItem>
            <SelectItem value="fast">Fast - 0.15s duration</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* CTA Animation */}
      <div className="space-y-3">
        <Label className="flex items-center gap-2">
          <MousePointer className="h-4 w-4" />
          CTA Button Animation
        </Label>
        <Select
          value={page.cta_animation_type || "pulse-glow"}
          onValueChange={(value) => updateField("cta_animation_type", value)}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select animation" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">None</SelectItem>
            <SelectItem value="pulse-glow">Pulse Glow</SelectItem>
            <SelectItem value="pulse">Pulse</SelectItem>
            <SelectItem value="bounce">Bounce</SelectItem>
            <SelectItem value="shake">Shake</SelectItem>
            <SelectItem value="heartbeat">Heartbeat</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Animation applied to call-to-action buttons
        </p>
      </div>

      {/* Section Entrance Animation */}
      <div className="space-y-3">
        <Label className="flex items-center gap-2">
          <Layers className="h-4 w-4" />
          Section Entrance Animation
        </Label>
        <Select
          value={page.section_animation_type || "fade-up"}
          onValueChange={(value) => updateField("section_animation_type", value)}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select animation" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">None</SelectItem>
            <SelectItem value="fade-up">Fade Up</SelectItem>
            <SelectItem value="fade-in">Fade In</SelectItem>
            <SelectItem value="slide-left">Slide from Left</SelectItem>
            <SelectItem value="slide-right">Slide from Right</SelectItem>
            <SelectItem value="zoom-in">Zoom In</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          How sections appear when scrolling into view
        </p>
      </div>

      {/* Preview Box */}
      <div className="mt-6 p-4 border rounded-lg bg-muted/30">
        <p className="text-sm font-medium mb-3">Animation Preview</p>
        <div className="flex gap-3">
          <div 
            className={`
              w-16 h-16 rounded-lg bg-primary flex items-center justify-center text-primary-foreground text-xs
              ${page.cta_animation_type === 'pulse-glow' ? 'animate-pulse-glow' : ''}
              ${page.cta_animation_type === 'pulse' ? 'animate-pulse' : ''}
              ${page.cta_animation_type === 'bounce' ? 'animate-bounce' : ''}
              ${page.cta_animation_type === 'shake' ? 'animate-shake' : ''}
              ${page.cta_animation_type === 'heartbeat' ? 'animate-heartbeat' : ''}
            `}
          >
            CTA
          </div>
          <div 
            className={`
              w-16 h-16 rounded-lg bg-secondary flex items-center justify-center text-secondary-foreground text-xs
              ${page.section_animation_type === 'fade-up' ? 'animate-fade-in' : ''}
              ${page.section_animation_type === 'fade-in' ? 'animate-fade-in' : ''}
              ${page.section_animation_type === 'slide-left' ? 'animate-slide-in-left' : ''}
              ${page.section_animation_type === 'slide-right' ? 'animate-slide-in-right' : ''}
              ${page.section_animation_type === 'zoom-in' ? 'animate-zoom-in' : ''}
            `}
          >
            Section
          </div>
        </div>
      </div>
    </div>
  );
};
