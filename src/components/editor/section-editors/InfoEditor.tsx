import { Input } from "@/components/ui/input";
import { Info } from "lucide-react";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";

interface InfoItem {
  id?: string;
  title: string;
  content: string;
  openByDefault?: boolean;
}

interface InfoEditorProps {
  sectionId: string;
  pageId?: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function InfoEditor({ content, onContentChange, pageId }: InfoEditorProps) {
  const items: InfoItem[] = Array.isArray(content.items) ? (content.items as InfoItem[]) : [];

  const update = (updated: InfoItem[]) => { onContentChange({ items: updated }); };

  const addItem = () => { update([...items, { id: crypto.randomUUID(), title: "", content: "" }]); };

  const updateItem = (index: number, field: keyof InfoItem, value: string) => {
    const updated = items.map((item, i) => (i === index ? { ...item, [field]: value } : item));
    update(updated);
  };

  const removeItem = (index: number) => { update(items.filter((_, i) => i !== index)); };

  const setDefaultOpen = (index: number, value: boolean) => {
    update(items.map((item, i) => ({ ...item, openByDefault: value && i === index })));
  };

  return (
    <div className="space-y-2">
      <PanelFieldLabel>Information Items (Accordion)</PanelFieldLabel>
      <ChromeItemList
        items={items}
        getKey={(item, i) => item.id ?? String(i)}
        reorderable={false}
        onAdd={addItem}
        addLabel="Add item"
        emptyLabel="No items yet."
        renderItem={(item, index) => ({
          icon: <Info />,
          label: item.title || `Item ${String(index + 1)}`,
          onDelete: () => { removeItem(index); },
          name: (
            <span className="text-[13px] font-semibold text-chrome-ink">
              {`Item ${String(index + 1)}`}
            </span>
          ),
          control: (
            <div className="space-y-3">
              <FieldRow label="Title">
                <Input
                  value={item.title}
                  onChange={(e) => { updateItem(index, "title", e.target.value); }}
                  placeholder="e.g., What should I bring?"
                />
              </FieldRow>

              <FieldRow label="Content">
                <RichTextEditor
                  content={item.content}
                  onChange={(v) => { updateItem(index, "content", v); }}
                  minHeight="120px"
                  pageId={pageId}
                />
              </FieldRow>

              <ChromeSwitchRow
                label="Open by default"
                checked={item.openByDefault ?? false}
                onChange={(v) => { setDefaultOpen(index, v); }}
              />
            </div>
          ),
        })}
      />
    </div>
  );
}
