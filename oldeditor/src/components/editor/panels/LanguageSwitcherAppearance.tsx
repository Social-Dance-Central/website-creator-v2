import { Globe, Navigation, Maximize, Anchor, EyeOff } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ChevronDown } from "lucide-react";
import { LanguageSwitcher } from "@/components/public/LanguageSwitcher";
import type { Page } from "@/types/page";
import { useState } from "react";

interface LanguageSwitcherAppearanceProps {
  page: Page;
  setPage: (page: Page) => void;
}

type SwitcherPosition = "navbar" | "hero" | "floating" | "footer" | "hidden";
type SwitcherStyle = "dropdown" | "flags-only" | "full-names" | "compact";

const POSITION_OPTIONS: { value: SwitcherPosition; label: string; icon: React.ReactNode; description: string }[] = [
  { value: "navbar", label: "Navbar", icon: <Navigation className="h-4 w-4" />, description: "In the navigation bar" },
  { value: "hero", label: "Hero", icon: <Maximize className="h-4 w-4" />, description: "Below hero content" },
  { value: "floating", label: "Floating", icon: <Anchor className="h-4 w-4" />, description: "Fixed button (bottom-left)" },
  { value: "footer", label: "Footer", icon: <Globe className="h-4 w-4" />, description: "In the footer section" },
  { value: "hidden", label: "Hidden", icon: <EyeOff className="h-4 w-4" />, description: "Don't show switcher" },
];

const STYLE_OPTIONS: { value: SwitcherStyle; label: string; description: string }[] = [
  { value: "dropdown", label: "Dropdown (Flag + Code)", description: "🇬🇧 EN ▼ - Opens dropdown" },
  { value: "flags-only", label: "Flags Only", description: "🇬🇧 🇪🇸 🇧🇷 - Row of flags" },
  { value: "full-names", label: "Full Names", description: "🇬🇧 English ▼ - With native names" },
  { value: "compact", label: "Compact", description: "🇬🇧EN - Click to cycle" },
];

export const LanguageSwitcherAppearance = ({ page, setPage }: LanguageSwitcherAppearanceProps) => {
  const [isOpen, setIsOpen] = useState(false);
  
  const enabledLanguages = page?.enabled_languages || ["en"];
  const hasMultipleLanguages = enabledLanguages.length > 1;

  const currentPosition = (page?.language_switcher_position || "navbar") as SwitcherPosition;
  const currentStyle = (page?.language_switcher_style || "dropdown") as SwitcherStyle;

  const handlePositionChange = (position: SwitcherPosition) => {
    setPage({
      ...page,
      language_switcher_position: position,
    });
  };

  const handleStyleChange = (style: SwitcherStyle) => {
    setPage({
      ...page,
      language_switcher_style: style,
    });
  };

  // Don't show if only one language
  if (!hasMultipleLanguages) {
    return null;
  }

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className="pt-4 border-t">
      <CollapsibleTrigger asChild>
        <Button variant="ghost" className="w-full justify-between">
          <span className="flex items-center gap-2">
            <Globe className="h-4 w-4" />
            Language Switcher Appearance
          </span>
          <ChevronDown className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </Button>
      </CollapsibleTrigger>

      <CollapsibleContent className="space-y-5 pt-4">
        {/* Position Selector */}
        <div className="space-y-3">
          <Label className="text-sm font-medium">Position</Label>
          <div className="grid grid-cols-5 gap-1">
            {POSITION_OPTIONS.map((option) => (
              <button
                key={option.value}
                onClick={() => handlePositionChange(option.value)}
                className={`
                  flex flex-col items-center gap-1 p-2 rounded-lg border transition-all text-center
                  ${currentPosition === option.value 
                    ? "bg-primary text-primary-foreground border-primary" 
                    : "bg-card hover:bg-accent border-border"
                  }
                `}
                title={option.description}
              >
                {option.icon}
                <span className="text-[10px] font-medium">{option.label}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {POSITION_OPTIONS.find(o => o.value === currentPosition)?.description}
          </p>
        </div>

        {/* Style Selector (only show if not hidden) */}
        {currentPosition !== "hidden" && (
          <div className="space-y-3">
            <Label className="text-sm font-medium">Display Style</Label>
            <Select value={currentStyle} onValueChange={(v) => handleStyleChange(v as SwitcherStyle)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STYLE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    <div className="flex flex-col items-start">
                      <span>{option.label}</span>
                      <span className="text-xs text-muted-foreground">{option.description}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {/* Live Preview */}
        {currentPosition !== "hidden" && (
          <div className="space-y-3">
            <Label className="text-sm font-medium">Preview</Label>
            <div 
              className="p-4 rounded-lg border flex items-center justify-center"
              style={{ 
                backgroundColor: page.color_background || "#0F172A",
                minHeight: "60px"
              }}
            >
              <LanguageSwitcher
                currentLanguage={page?.default_language || "en"}
                enabledLanguages={enabledLanguages}
                onLanguageChange={() => {}}
                textColor={page.color_text || "#FFFFFF"}
                backgroundColor={page.color_background || "#0F172A"}
                displayStyle={currentStyle}
              />
            </div>
          </div>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
};