/**
 * @file SectionContentEditor.tsx
 * @description Collapsible content and background editor section with translation support
 */

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/public/utils";
import { SectionBackgroundEditor } from "../SectionBackgroundEditor";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { SUPPORTED_LANGUAGES } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import { useEffectiveColors } from "@/hooks/public/useEffectiveColors";
import type { Section, Page } from "@/types/page";

interface SectionContentEditorProps {
  section: Section;
  index: number;
  isExpanded: boolean;
  onToggleExpanded: () => void;
  updateSection: (index: number, field: string, value: unknown) => void;
  renderSectionEditor: (section: Section, index: number) => React.ReactNode;
  page?: Page;
}

export const SectionContentEditor = ({
  section,
  index,
  isExpanded,
  onToggleExpanded,
  updateSection,
  renderSectionEditor,
  page,
}: SectionContentEditorProps) => {
  const { currentLanguage, isDefaultLanguage } = useEditorLanguage();
  const currentLang = SUPPORTED_LANGUAGES.find(l => l.code === currentLanguage);
  
  // Compute effective page background color for divider preview
  const effectiveColors = useEffectiveColors(page || {});
  
  // Check if section has translation for current language
  const translations = page?.translations as Record<string, Record<string, unknown>> | undefined;
  const langTranslation = translations?.[currentLanguage];
  const sectionsTranslation = langTranslation?.sections as Record<string, Record<string, unknown>> | undefined;
  const hasTranslation = sectionsTranslation?.[String(section.id)] !== undefined;

  return (
    <Collapsible open={isExpanded} onOpenChange={onToggleExpanded}>
      <CollapsibleTrigger asChild>
        <Button variant="outline" size="sm" className="w-full">
          <ChevronDown className={cn(
            "h-4 w-4 mr-2 transition-transform",
            isExpanded && "rotate-180"
          )} />
          Edit Content
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-4 space-y-4 overflow-hidden">
        {/* Language mode indicator */}
        <div className={cn(
          "flex items-center gap-2 p-2 rounded-lg",
          isDefaultLanguage 
            ? "bg-muted/30 border border-border" 
            : "bg-primary/10 border border-primary/20"
        )}>
          <LanguageFlag language={currentLang} className="text-lg" />
          <span className="text-xs font-medium">
            Editing in {currentLang?.nativeName}
          </span>
          {!isDefaultLanguage && (
            <Badge 
              variant={hasTranslation ? "default" : "secondary"} 
              className="ml-auto text-xs"
            >
              {hasTranslation ? "Translated" : "Not translated"}
            </Badge>
          )}
        </div>

        <div className="border rounded-lg p-3 sm:p-4 bg-muted/30 min-w-0 overflow-hidden">
          <h4 className="font-semibold mb-4 text-sm">Content</h4>
          {renderSectionEditor(section, index)}
        </div>

        <Separator />

        <div className="border rounded-lg p-3 sm:p-4 bg-muted/30">
          <h4 className="font-semibold mb-4 text-sm">Background</h4>
          <SectionBackgroundEditor
            backgroundType={section.background_type || "default"}
            backgroundColor={section.background_color}
            gradientStart={section.gradient_start}
            gradientEnd={section.gradient_end}
            backgroundImage={section.background_image}
            backgroundVideo={section.background_video}
            overlayOpacity={section.overlay_opacity ?? 50}
            dividerType={section.divider_type}
            dividerColor={section.divider_color}
            dividerIntensity={section.divider_intensity}
            pageBackgroundColor={effectiveColors.background}
            layout={section.layout}
            sectionId={section.id}
            pageId={page?.id}
            onChange={(field, value) => updateSection(index, field, value)}
          />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
};
