import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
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
      <FieldRow label="Display Style">
        <ChromeSegmented
          ariaLabel="Display style"
          value={displayMode}
          onChange={(v) => { onContentChange({ highlightsDisplayMode: v }); }}
          options={[
            { value: "grid", label: "Grid" },
            { value: "lines", label: "Lines" },
          ]}
        />
      </FieldRow>

      <FieldRow label="Alignment">
        <ChromeSegmented
          ariaLabel="Alignment"
          value={alignment}
          onChange={(v) => { onContentChange({ highlightsAlignment: v }); }}
          options={[
            { value: "left", label: "Left" },
            { value: "center", label: "Center" },
            { value: "right", label: "Right" },
          ]}
        />
      </FieldRow>

      <div className="space-y-2">
        <PanelFieldLabel>Highlights</PanelFieldLabel>
        <ChromeItemList
          items={highlights}
          getKey={(_, i) => String(i)}
          reorderable={false}
          onAdd={addHighlight}
          addLabel="Add highlight"
          emptyLabel="No highlights yet."
          renderItem={(highlight, index) => {
            const IconComponent = getIconComponent(highlight.icon ?? "sparkles");
            return {
              icon: (
                <Popover open={editingIconIndex === index} onOpenChange={(open) => { setEditingIconIndex(open ? index : null); }}>
                  <PopoverTrigger
                    render={
                      <button
                        type="button"
                        aria-label={`Highlight ${String(index + 1)} icon`}
                        className="flex size-full items-center justify-center"
                      />
                    }
                  >
                    <IconComponent className="h-3.5 w-3.5" />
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
              ),
              label: `Highlight ${String(index + 1)}`,
              onDelete: () => { removeHighlight(index); },
              name: (
                <span className="text-[13px] font-semibold text-chrome-ink">
                  {`Highlight ${String(index + 1)}`}
                </span>
              ),
              control: (
                <RichTextEditor
                  content={highlight.text}
                  onChange={(v) => { updateText(index, v); }}
                  placeholder="e.g., Live DJ Performance"
                  minHeight="80px"
                />
              ),
            };
          }}
        />
      </div>
    </div>
  );
}
