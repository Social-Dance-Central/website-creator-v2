import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Plus, Trash2, Grid, List, AlignLeft, AlignCenter, AlignRight } from "lucide-react";
import { RichTextEditor } from "../RichTextEditor";
import { AVAILABLE_ICONS, getIconComponent } from "./iconUtils";
import { useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

interface Highlight {
  text: string;
  icon?: string;
}

interface HighlightsEditorProps {
  highlights?: Highlight[];
  displayMode?: "grid" | "lines";
  alignment?: "left" | "center" | "right";
  onChange: (highlights: Highlight[]) => void;
  onDisplayModeChange?: (mode: "grid" | "lines") => void;
  onAlignmentChange?: (alignment: "left" | "center" | "right") => void;
  /** Page ID for storage path organization */
  pageId?: string;
  themeTextColor?: string;
  themeBackground?: string;
  themeCardBackground?: string;
}

export const HighlightsEditor = ({
  highlights = [],
  displayMode = "grid",
  alignment = "left",
  onChange,
  onDisplayModeChange,
  onAlignmentChange,
  pageId,
  themeTextColor,
  themeBackground,
  themeCardBackground
}: HighlightsEditorProps) => {
  const [editingIconIndex, setEditingIconIndex] = useState<number | null>(null);

  const addHighlight = () => {
    onChange([...highlights, { text: "", icon: "sparkles" }]);
  };

  const updateHighlight = (index: number, text: string) => {
    const updated = [...highlights];
    updated[index] = { ...updated[index], text };
    onChange(updated);
  };

  const updateHighlightIcon = (index: number, icon: string) => {
    const updated = [...highlights];
    updated[index] = { ...updated[index], icon };
    onChange(updated);
    setEditingIconIndex(null);
  };

  const removeHighlight = (index: number) => {
    onChange(highlights.filter((_, i) => i !== index));
  };

  return (
    <div className="w-full space-y-4 max-w-full overflow-hidden">
      {/* Display Mode Selector */}
      <div className="space-y-2">
        <Label>Display Style</Label>
        <ToggleGroup 
          type="single" 
          value={displayMode} 
          onValueChange={(value) => value && onDisplayModeChange?.(value as "grid" | "lines")}
          className="w-full justify-start flex-wrap"
        >
          <ToggleGroupItem value="grid" aria-label="Grid layout" className="gap-2">
            <Grid className="h-4 w-4" />
            Grid
          </ToggleGroupItem>
          <ToggleGroupItem value="lines" aria-label="Lines layout" className="gap-2">
            <List className="h-4 w-4" />
            Lines
          </ToggleGroupItem>
        </ToggleGroup>
        <p className="text-xs text-muted-foreground">
          {displayMode === "grid" 
            ? "Shows highlights in a multi-column grid with boxes" 
            : "Shows highlights stacked vertically with circular icons"}
        </p>
      </div>

      {/* Alignment Selector */}
      <div className="space-y-2">
        <Label>Alignment</Label>
        <ToggleGroup 
          type="single" 
          value={alignment} 
          onValueChange={(value) => value && onAlignmentChange?.(value as "left" | "center" | "right")}
          className="w-full justify-start flex-wrap"
        >
          <ToggleGroupItem value="left" aria-label="Align left" className="gap-2">
            <AlignLeft className="h-4 w-4" />
            Left
          </ToggleGroupItem>
          <ToggleGroupItem value="center" aria-label="Align center" className="gap-2">
            <AlignCenter className="h-4 w-4" />
            Center
          </ToggleGroupItem>
          <ToggleGroupItem value="right" aria-label="Align right" className="gap-2">
            <AlignRight className="h-4 w-4" />
            Right
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <Label>Highlights</Label>
        <Button onClick={addHighlight} size="sm" variant="outline" className="shrink-0">
          <Plus className="h-4 w-4 mr-2" />
          Add Highlight
        </Button>
      </div>

      {highlights.length === 0 ? (
        <p className="text-sm text-muted-foreground">No highlights yet. Click "Add Highlight" to create one.</p>
      ) : (
        <div className="space-y-3">
          {highlights.map((highlight, index) => {
            const IconComponent = getIconComponent(highlight.icon || "sparkles");
            return (
              <div key={index} className="space-y-2 p-2 border rounded-lg max-w-full overflow-hidden">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <Popover 
                      open={editingIconIndex === index} 
                      onOpenChange={(open) => setEditingIconIndex(open ? index : null)}
                    >
                      <PopoverTrigger asChild>
                        <Button type="button" size="sm" variant="outline" className="h-7 w-7 p-0">
                          <IconComponent className="h-4 w-4" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-64 p-2" align="start">
                        <ScrollArea className="h-48">
                          <div className="grid grid-cols-7 gap-1">
                            {AVAILABLE_ICONS.map(({ name, icon: Icon }) => (
                              <Button
                                key={name}
                                type="button"
                                size="sm"
                                variant={(highlight.icon || "sparkles") === name ? "default" : "ghost"}
                                className="h-7 w-7 p-0"
                                onClick={() => updateHighlightIcon(index, name)}
                              >
                                <Icon className="h-3.5 w-3.5" />
                              </Button>
                            ))}
                          </div>
                        </ScrollArea>
                      </PopoverContent>
                    </Popover>
                    <Label className="text-xs text-muted-foreground truncate">Highlight {index + 1}</Label>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => removeHighlight(index)}
                    className="text-destructive h-6 w-6"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
                <div className="min-w-0 max-w-full overflow-hidden">
                  <RichTextEditor
                    content={highlight.text}
                    onChange={(value) => updateHighlight(index, value)}
                    placeholder="e.g., Live DJ Performance"
                    minHeight="80px"
                    pageId={pageId}
                    themeTextColor={themeTextColor}
                    themeBackground={themeBackground}
                    themeCardBackground={themeCardBackground}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
