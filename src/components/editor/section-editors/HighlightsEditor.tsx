import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { getIconComponent } from "@/components/editor/shared/iconUtils";
import { IconPicker } from "@/components/editor/shared/IconPicker";

interface Highlight {
  id?: string;
  text: string;
  icon?: string;
}

interface HighlightsEditorProps {
  sectionId: string;
  pageId?: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function HighlightsEditor({ content, onContentChange, pageId }: HighlightsEditorProps) {
  const { t } = useTranslation("editor");
  const [editingIconIndex, setEditingIconIndex] = useState<number | null>(null);

  const highlights: Highlight[] = Array.isArray(content.highlights)
    ? (content.highlights as Highlight[])
    : [];
  const displayMode = typeof content.highlightsDisplayMode === "string" ? content.highlightsDisplayMode : "grid";
  const alignment = typeof content.highlightsAlignment === "string" ? content.highlightsAlignment : "left";

  const updateHighlights = (updated: Highlight[]) => { onContentChange({ highlights: updated }); };

  const addHighlight = () => { updateHighlights([...highlights, { id: crypto.randomUUID(), text: "", icon: "sparkles" }]); };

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
      <FieldRow label={t("Display Style")}>
        <ChromeSegmented
          ariaLabel={t("Display style")}
          value={displayMode}
          onChange={(v) => { onContentChange({ highlightsDisplayMode: v }); }}
          options={[
            { value: "grid", label: t("Grid") },
            { value: "lines", label: t("Lines") },
          ]}
        />
      </FieldRow>

      <FieldRow label={t("Alignment")}>
        <ChromeSegmented
          ariaLabel={t("Alignment")}
          value={alignment}
          onChange={(v) => { onContentChange({ highlightsAlignment: v }); }}
          options={[
            { value: "left", label: t("Left") },
            { value: "center", label: t("Center") },
            { value: "right", label: t("Right") },
          ]}
        />
      </FieldRow>

      <div className="space-y-2">
        <PanelFieldLabel>{t("Highlights")}</PanelFieldLabel>
        <ChromeItemList
          items={highlights}
          getKey={(highlight, i) => highlight.id ?? String(i)}
          reorderable={false}
          onAdd={addHighlight}
          addLabel={t("Add highlight")}
          emptyLabel={t("No highlights yet.")}
          renderItem={(highlight, index) => {
            const IconComponent = getIconComponent(highlight.icon ?? "sparkles");
            return {
              icon: (
                <Popover open={editingIconIndex === index} onOpenChange={(open) => { setEditingIconIndex(open ? index : null); }}>
                  <PopoverTrigger
                    render={
                      <button
                        type="button"
                        aria-label={t("Highlight {{n}} icon", { n: index + 1 })}
                        className="flex size-full items-center justify-center"
                      />
                    }
                  >
                    <IconComponent className="h-3.5 w-3.5" />
                  </PopoverTrigger>
                  <PopoverContent className="w-64 p-2" align="start">
                    <IconPicker
                      value={highlight.icon ?? "sparkles"}
                      onSelect={(name) => { updateIcon(index, name); }}
                      gridClass="grid grid-cols-7 gap-1"
                      buttonClass="h-7 w-7 p-0"
                      iconClass="h-3.5 w-3.5"
                      scrollClass="h-48"
                    />
                  </PopoverContent>
                </Popover>
              ),
              label: t("Highlight {{n}}", { n: index + 1 }),
              onDelete: () => { removeHighlight(index); },
              name: (
                <span className="text-[13px] font-semibold text-chrome-ink">
                  {t("Highlight {{n}}", { n: index + 1 })}
                </span>
              ),
              control: (
                <RichTextEditor
                  content={highlight.text}
                  onChange={(v) => { updateText(index, v); }}
                  placeholder={t("e.g., Live DJ Performance")}
                  minHeight="80px"
                  pageId={pageId}
                />
              ),
            };
          }}
        />
      </div>
    </div>
  );
}
