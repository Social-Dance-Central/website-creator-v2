import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Plus, Trash2, Grid, List, AlignLeft, AlignCenter, AlignRight } from "lucide-react";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { AVAILABLE_ICONS, getIconComponent } from "./iconUtils";

interface Highlight {
  text: string;
  icon?: string;
}

interface HighlightsEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function HighlightsEditor({ content, onContentChange }: HighlightsEditorProps) {
  const [editingIconIndex, setEditingIconIndex] = useState<number | null>(null);

  const highlights: Highlight[] = Array.isArray(content.highlights)
    ? (content.highlights as Highlight[])
    : [];
  const displayMode = typeof content.highlightsDisplayMode === "string" ? content.highlightsDisplayMode : "grid";
  const alignment = typeof content.highlightsAlignment === "string" ? content.highlightsAlignment : "left";

  const updateHighlights = (updated: Highlight[]) => { onContentChange({ highlights: updated }); };

  const addHighlight = () => { updateHighlights([...highlights, { text: "", icon: "sparkles" }]); };

  const updateText = (index: number, text: string) => {
    const updated = highlights.map((h, i) => (i === index ? { ...h, text } : h));
    updateHighlights(updated);
  };

  const updateIcon = (index: number, icon: string) => {
    const updated = highlights.map((h, i) => (i === index ? { ...h, icon } : h));
    updateHighlights(updated);
    setEditingIconIndex(null);
  };

  const removeHighlight = (index: number) => { updateHighlights(highlights.filter((_, i) => i !== index)); };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Display Style</Label>
        <ToggleGroup
          type="single"
          value={displayMode}
          onValueChange={(v) => { onContentChange({ highlightsDisplayMode: v }); }}
          className="justify-start"
        >
          <ToggleGroupItem value="grid" className="gap-2"><Grid className="h-4 w-4" />Grid</ToggleGroupItem>
          <ToggleGroupItem value="lines" className="gap-2"><List className="h-4 w-4" />Lines</ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className="space-y-2">
        <Label>Alignment</Label>
        <ToggleGroup
          type="single"
          value={alignment}
          onValueChange={(v) => { onContentChange({ highlightsAlignment: v }); }}
          className="justify-start"
        >
          <ToggleGroupItem value="left"><AlignLeft className="h-4 w-4" /></ToggleGroupItem>
          <ToggleGroupItem value="center"><AlignCenter className="h-4 w-4" /></ToggleGroupItem>
          <ToggleGroupItem value="right"><AlignRight className="h-4 w-4" /></ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className="flex items-center justify-between">
        <Label>Highlights</Label>
        <Button onClick={addHighlight} size="sm" variant="outline">
          <Plus className="h-4 w-4 mr-2" />Add Highlight
        </Button>
      </div>

      {highlights.length === 0 ? (
        <p className="text-sm text-muted-foreground">No highlights yet. Click "Add Highlight" to create one.</p>
      ) : (
        <div className="space-y-3">
          {highlights.map((highlight, index) => {
            const IconComponent = getIconComponent(highlight.icon ?? "sparkles");
            return (
              <div key={index} className="space-y-2 p-2 border rounded-lg">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Popover open={editingIconIndex === index} onOpenChange={(open) => { setEditingIconIndex(open ? index : null); }}>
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
                                variant={(highlight.icon ?? "sparkles") === name ? "default" : "ghost"}
                                className="h-7 w-7 p-0"
                                onClick={() => { updateIcon(index, name); }}
                              >
                                <Icon className="h-3.5 w-3.5" />
                              </Button>
                            ))}
                          </div>
                        </ScrollArea>
                      </PopoverContent>
                    </Popover>
                    <Label className="text-xs text-muted-foreground">Highlight {index + 1}</Label>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => { removeHighlight(index); }} className="text-destructive h-6 w-6">
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
                <RichTextEditor
                  content={highlight.text}
                  onChange={(v) => { updateText(index, v); }}
                  placeholder="e.g., Live DJ Performance"
                  minHeight="80px"
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
