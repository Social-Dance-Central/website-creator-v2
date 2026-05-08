import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, Trash2 } from "lucide-react";
import { RichTextEditor } from "../RichTextEditor";

interface InfoItem {
  title: string;
  content: string;
}

interface InfoEditorProps {
  items?: InfoItem[];
  onChange: (items: InfoItem[]) => void;
  /** Page ID for storage path organization */
  pageId?: string;
  themeTextColor?: string;
  themeBackground?: string;
  themeCardBackground?: string;
}

export const InfoEditor = ({ items = [], onChange, pageId, themeTextColor, themeBackground, themeCardBackground }: InfoEditorProps) => {
  const addItem = () => {
    onChange([...items, { title: "", content: "" }]);
  };

  const updateItem = (index: number, field: keyof InfoItem, value: string) => {
    const updated = items.map((item, i) =>
      i === index ? { ...item, [field]: value } : item
    );
    onChange(updated);
  };

  const removeItem = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <Label>Information Items (Accordion)</Label>
        <Button type="button" onClick={addItem} size="sm" variant="outline">
          <Plus className="h-4 w-4 mr-2" />
          Add Item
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
                <Button
                  type="button"
                  onClick={() => removeItem(index)}
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <div className="space-y-2">
                <Label htmlFor={`item-title-${index}`}>Title</Label>
                <Input
                  id={`item-title-${index}`}
                  value={item.title}
                  onChange={(e) => updateItem(index, "title", e.target.value)}
                  placeholder="e.g., What should I bring?"
                />
              </div>

              <div className="space-y-2">
                <Label>Content</Label>
                <RichTextEditor
                  content={item.content}
                  onChange={(value) => updateItem(index, "content", value)}
                  minHeight="120px"
                  pageId={pageId}
                  themeTextColor={themeTextColor}
                  themeBackground={themeBackground}
                  themeCardBackground={themeCardBackground}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
