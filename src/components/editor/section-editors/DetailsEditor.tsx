import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Trash2 } from "lucide-react";

interface CustomDetail {
  title?: string;
  description?: string;
}

interface DetailsEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

function StringList({
  label,
  items,
  placeholder,
  addLabel,
  onChange,
}: {
  label: string;
  items: string[];
  placeholder: string;
  addLabel: string;
  onChange: (items: string[]) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label>{label}</Label>
        <Button size="sm" variant="outline" onClick={() => { onChange([...items, ""]); }}>
          <Plus className="h-4 w-4 mr-1" />
          {addLabel}
        </Button>
      </div>
      {items.map((item, index) => (
        <div key={index} className="flex gap-2">
          <Input
            value={item}
            onChange={(e) => {
              const updated = [...items];
              updated[index] = e.target.value;
              onChange(updated);
            }}
            placeholder={placeholder}
          />
          <Button
            variant="ghost"
            size="icon"
            onClick={() => { onChange(items.filter((_, i) => i !== index)); }}
            className="text-destructive hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
    </div>
  );
}

export default function DetailsEditor({ content, onContentChange }: DetailsEditorProps) {
  const danceStyles = Array.isArray(content.danceStyles) ? (content.danceStyles as string[]) : [];
  const instructors = Array.isArray(content.instructors) ? (content.instructors as string[]) : [];
  const djs = Array.isArray(content.djs) ? (content.djs as string[]) : [];
  const dressCode = typeof content.dressCode === "string" ? content.dressCode : "";
  const customDetails = Array.isArray(content.customDetails) ? (content.customDetails as CustomDetail[]) : [];

  return (
    <div className="space-y-6">
      <StringList
        label="Dance Styles"
        items={danceStyles}
        placeholder="e.g., Salsa"
        addLabel="Add Style"
        onChange={(items) => { onContentChange({ danceStyles: items }); }}
      />

      <StringList
        label="Instructors"
        items={instructors}
        placeholder="Instructor name"
        addLabel="Add Instructor"
        onChange={(items) => { onContentChange({ instructors: items }); }}
      />

      <StringList
        label="DJs"
        items={djs}
        placeholder="DJ name"
        addLabel="Add DJ"
        onChange={(items) => { onContentChange({ djs: items }); }}
      />

      <div className="space-y-2">
        <Label htmlFor="dress-code">Dress Code</Label>
        <Input
          id="dress-code"
          value={dressCode}
          onChange={(e) => { onContentChange({ dressCode: e.target.value }); }}
          placeholder="e.g., Smart casual"
        />
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label>Custom Details</Label>
          <Button
            size="sm"
            variant="outline"
            onClick={() => { onContentChange({ customDetails: [...customDetails, { title: "", description: "" }] }); }}
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Detail
          </Button>
        </div>
        {customDetails.map((detail, index) => (
          <div key={index} className="space-y-2 p-3 border rounded-lg">
            <div className="flex gap-2">
              <Input
                value={detail.title ?? ""}
                onChange={(e) => {
                  const updated = [...customDetails];
                  updated[index] = { ...detail, title: e.target.value };
                  onContentChange({ customDetails: updated });
                }}
                placeholder="Detail title"
              />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => { onContentChange({ customDetails: customDetails.filter((_, i) => i !== index) }); }}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <Textarea
              value={detail.description ?? ""}
              onChange={(e) => {
                const updated = [...customDetails];
                updated[index] = { ...detail, description: e.target.value };
                onContentChange({ customDetails: updated });
              }}
              placeholder="Detail description"
              rows={2}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
