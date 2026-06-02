/**
 * @file SectionCardHeader.tsx
 * @description Header component with icon, label input, visibility toggle, duplicate, and delete button
 */

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Trash2, AlignLeft, AlignCenter, AlignRight, Copy } from "lucide-react";
import { ColorPickerPopover } from "@/components/editor/ColorPickerPopover";
import { getSectionIcon } from "@/lib/sectionTypes";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { SUPPORTED_LANGUAGES } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import type { Section, Page } from "@/types/page";

interface SectionCardHeaderProps {
  section: Section;
  index: number;
  childCount: number;
  updateSection: (index: number, field: string, value: unknown) => void;
  removeSection: (index: number) => void;
  duplicateSection?: (index: number) => void;
  page?: Page;
}

export const SectionCardHeader = ({
  section,
  index,
  childCount,
  updateSection,
  removeSection,
  duplicateSection,
  page,
}: SectionCardHeaderProps) => {
  const SectionIcon = getSectionIcon(section.type);
  const { currentLanguage, isDefaultLanguage } = useEditorLanguage();
  const currentLang = SUPPORTED_LANGUAGES.find(l => l.code === currentLanguage);

  // Read translated label/description for non-default language
  const translations = page?.translations as Record<string, Record<string, unknown>> | undefined;
  const langTranslation = translations?.[currentLanguage];
  const sectionsTranslation = langTranslation?.sections as Record<string, Record<string, unknown>> | undefined;
  const sectionTranslation = sectionsTranslation?.[String(section.id)];

  const effectiveLabel = !isDefaultLanguage && sectionTranslation?.label != null
    ? String(sectionTranslation.label)
    : section.label;
  const effectiveDescription = !isDefaultLanguage && sectionTranslation?.description != null
    ? String(sectionTranslation.description)
    : section.description || "";

  const hasLabelTranslation = sectionTranslation?.label != null;
  const hasDescTranslation = sectionTranslation?.description != null;

  return (
    <div className="flex flex-col justify-between gap-2 max-w-full">
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <div className="relative p-1.5 rounded-md bg-primary/10 shrink-0">
          <SectionIcon className="h-4 w-4 text-primary" />
          {childCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] flex items-center justify-center text-[10px] font-semibold bg-blue-500 text-white rounded-full px-1">
              {childCount}
            </span>
          )}
        </div>
        <div className="flex-1 space-y-1 min-w-0">
          {/* Translation indicator for title/subtitle */}
          {!isDefaultLanguage && (
            <div className="flex items-center gap-1.5 mb-1">
              <LanguageFlag language={currentLang} className="text-sm" />
              <Badge
                variant={hasLabelTranslation || hasDescTranslation ? "default" : "secondary"}
                className="text-[10px] px-1.5 py-0"
              >
                {hasLabelTranslation || hasDescTranslation ? "Translated" : "Not translated"}
              </Badge>
            </div>
          )}
          <div className="flex items-center gap-2">
            <Input
              value={effectiveLabel}
              onChange={(e) => updateSection(index, "label", e.target.value)}
              placeholder="Section title"
              className="font-medium h-8 flex-1"
            />
            <ColorPickerPopover
              value={section.title_color || undefined}
              defaultColor={page?.color_text || "#1F2937"}
              onChange={(color) => updateSection(index, "title_color", color)}
              onReset={() => updateSection(index, "title_color", "")}
              label="Title color"
              size="md"
            />
            <ToggleGroup
              type="single"
              value={section.title_alignment || "left"}
              onValueChange={(value) => {
                if (value) updateSection(index, "title_alignment", value);
              }}
              className="shrink-0"
            >
              <ToggleGroupItem value="left" aria-label="Align left" className="h-8 w-8 p-0">
                <AlignLeft className="h-3.5 w-3.5" />
              </ToggleGroupItem>
              <ToggleGroupItem value="center" aria-label="Align center" className="h-8 w-8 p-0">
                <AlignCenter className="h-3.5 w-3.5" />
              </ToggleGroupItem>
              <ToggleGroupItem value="right" aria-label="Align right" className="h-8 w-8 p-0">
                <AlignRight className="h-3.5 w-3.5" />
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Input
                value={effectiveDescription}
                onChange={(e) => updateSection(index, "description", e.target.value)}
                placeholder="Optional subtitle..."
                className="text-sm h-7 text-muted-foreground flex-1"
              />
              <ColorPickerPopover
                value={section.subtitle_color || undefined}
                defaultColor={page?.color_text || "#1F2937"}
                onChange={(color) => updateSection(index, "subtitle_color", color)}
                onReset={() => updateSection(index, "subtitle_color", "")}
                label="Subtitle color"
              />
            </div>
            <p className="text-[10px] text-muted-foreground/60">
              **bold**, *italic*, [link](url)
            </p>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 shrink-0 max-w-full">
        <Switch
          checked={section.show}
          onCheckedChange={(checked) => updateSection(index, "show", checked)}
        />
        <Button
          variant="ghost"
          size="icon"
          onClick={() => duplicateSection?.(index)}
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          title="Duplicate section"
        >
          <Copy className="h-4 w-4" />
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="text-destructive hover:text-destructive h-8 w-8"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete "{section.label}"?</AlertDialogTitle>
              <AlertDialogDescription>
                This will remove the section and all its content. You can undo this action.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => removeSection(index)}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
};
