import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Plus, Trash2 } from "lucide-react";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";

interface InfoItem {
  title: string;
  content: string;
  openByDefault?: boolean;
}

interface InfoEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function InfoEditor({ content, onContentChange }: InfoEditorProps) {
  const items: InfoItem[] = Array.isArray(content.items) ? (content.items as InfoItem[]) : [];

  const update = (updated: InfoItem[]) => { onContentChange({ items: updated }); };

  const addItem = () => { update([...items, { title: "", content: "" }]); };

  const updateItem = (index: number, field: keyof InfoItem, value: string) => {
    const updated = items.map((item, i) => (i === index ? { ...item, [field]: value } : item));
    update(updated);
  };

  const removeItem = (index: number) => { update(items.filter((_, i) => i !== index)); };

  const setDefaultOpen = (index: number, value: boolean) => {
    update(items.map((item, i) => ({ ...item, openByDefault: value && i === index })));
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <Label>Information Items (Accordion)</Label>
        <Button type="button" onClick={addItem} size="sm" variant="outline">
          <Plus className="h-4 w-4 mr-2" />Add Item
        </Button>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No items yet. Click "Add Item" to create one.</p>
      ) : (
        <div className="space-y-4">
          {items.map((item, index) => (
            <div key={index} className="border rounded-lg p-4 space-y-3">
              <div className="flex justify-between items-start">
                <Label>Item {index + 1}</Label>
                <Button type="button" onClick={() => { removeItem(index); }} size="sm" variant="ghost" className="text-destructive">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <div className="space-y-2">
                <Label htmlFor={`item-title-${String(index)}`}>Title</Label>
                <Input
                  id={`item-title-${String(index)}`}
                  value={item.title}
                  onChange={(e) => { updateItem(index, "title", e.target.value); }}
                  placeholder="e.g., What should I bring?"
                />
              </div>

              <div className="space-y-2">
                <Label>Content</Label>
                <RichTextEditor
                  content={item.content}
                  onChange={(v) => { updateItem(index, "content", v); }}
                  minHeight="120px"
                />
              </div>

              <div className="flex items-center justify-between">
                <Label htmlFor={`item-default-open-${String(index)}`} className="cursor-pointer">
                  Open by default
                </Label>
                <Switch
                  id={`item-default-open-${String(index)}`}
                  checked={item.openByDefault ?? false}
                  onCheckedChange={(v) => { setDefaultOpen(index, v); }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
