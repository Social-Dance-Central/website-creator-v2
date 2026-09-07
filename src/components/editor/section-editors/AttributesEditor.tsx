import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Plus, X, ExternalLink, AlignLeft, AlignCenter, AlignRight } from "lucide-react";
import { AVAILABLE_ICONS, getIconComponent } from "./iconUtils";

interface AttributeItem {
  icon?: string;
  label: string;
  url?: string;
}

interface AttributesEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

function normalizeAttributes(raw: unknown): AttributeItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((attr) =>
    typeof attr === "string"
      ? { label: attr, icon: "check" }
      : { icon: "check", ...(attr as AttributeItem) }
  );
}

export default function AttributesEditor({ content, onContentChange }: AttributesEditorProps) {
  const [inputValue, setInputValue] = useState("");
  const [urlValue, setUrlValue] = useState("");
  const [selectedIcon, setSelectedIcon] = useState("check");
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingUrlIndex, setEditingUrlIndex] = useState<number | null>(null);

  const attributes = normalizeAttributes(content.attributes);
  const alignment = typeof content.alignment === "string" ? content.alignment : "left";

  const save = (updated: AttributeItem[]) => { onContentChange({ attributes: updated }); };

  const addAttribute = () => {
    const label = inputValue.trim();
    if (!label || attributes.some((a) => a.label === label)) return;
    const url = urlValue.trim();
    const normalizedUrl = url && !url.match(/^https?:\/\//) ? `https://${url}` : url;
    save([...attributes, { label, icon: selectedIcon, url: normalizedUrl || undefined }]);
    setInputValue("");
    setUrlValue("");
    setSelectedIcon("check");
  };

  const updateIcon = (index: number, icon: string) => {
    const updated = attributes.map((a, i) => (i === index ? { ...a, icon } : a));
    save(updated);
    setEditingIndex(null);
  };

  const updateUrl = (index: number, url: string) => {
    const normalized = url.trim() && !url.trim().match(/^https?:\/\//) ? `https://${url.trim()}` : url.trim();
    const updated = attributes.map((a, i) => (i === index ? { ...a, url: normalized || undefined } : a));
    save(updated);
  };

  const removeAttribute = (index: number) => { save(attributes.filter((_, i) => i !== index)); };

  const SelectedIcon = getIconComponent(selectedIcon);

  return (
    <div className="space-y-4">
      <FieldRow label="Alignment">
        <ToggleGroup
          value={[alignment]}
          onValueChange={(v) => { onContentChange({ alignment: v[0] ?? alignment }); }}
          className="justify-start"
        >
          <ToggleGroupItem value="left"><AlignLeft className="h-4 w-4" /></ToggleGroupItem>
          <ToggleGroupItem value="center"><AlignCenter className="h-4 w-4" /></ToggleGroupItem>
          <ToggleGroupItem value="right"><AlignRight className="h-4 w-4" /></ToggleGroupItem>
        </ToggleGroup>
      </FieldRow>

      <FieldRow label="Feature Attributes">
        <div className="space-y-2">
          <div className="flex gap-2">
            <Popover open={iconPickerOpen} onOpenChange={setIconPickerOpen}>
              <PopoverTrigger render={<Button type="button" size="sm" variant="outline" className="px-2" />}>
                <SelectedIcon className="h-4 w-4" />
              </PopoverTrigger>
              <PopoverContent className="w-72 p-2" align="start">
                <ScrollArea className="h-48">
                  <div className="grid grid-cols-8 gap-1">
                    {AVAILABLE_ICONS.map(({ name, icon: Icon }) => (
                      <Button
                        key={name}
                        type="button"
                        size="sm"
                        variant={selectedIcon === name ? "default" : "ghost"}
                        className="h-7 w-7 p-0"
                        onClick={() => { setSelectedIcon(name); setIconPickerOpen(false); }}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </Button>
                    ))}
                  </div>
                </ScrollArea>
              </PopoverContent>
            </Popover>
            <Input
              value={inputValue}
              onChange={(e) => { setInputValue(e.target.value); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addAttribute(); } }}
              placeholder="e.g., Wheelchair Accessible"
              className="flex-1"
            />
            <Button type="button" onClick={addAttribute} size="sm" variant="outline">
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          <Input
            value={urlValue}
            onChange={(e) => { setUrlValue(e.target.value); }}
            placeholder="Link URL (optional)"
            className="text-sm"
          />
        </div>
      </FieldRow>

      {attributes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {attributes.map((attr, index) => {
            const IconComponent = getIconComponent(attr.icon);
            return (
              <Badge key={index} variant="secondary" className="gap-2 pr-1">
                <Popover open={editingIndex === index} onOpenChange={(open) => { setEditingIndex(open ? index : null); }}>
                  <PopoverTrigger
                    render={<button type="button" className="hover:text-chrome-accent transition-colors" />}
                  >
                    <IconComponent className="h-3 w-3" />
                  </PopoverTrigger>
                  <PopoverContent className="w-64 p-2" align="start">
                    <div className="grid grid-cols-6 gap-1">
                      {AVAILABLE_ICONS.map(({ name, icon: Icon }) => (
                        <Button
                          key={name}
                          type="button"
                          size="sm"
                          variant={attr.icon === name ? "default" : "ghost"}
                          className="h-8 w-8 p-0"
                          onClick={() => { updateIcon(index, name); }}
                        >
                          <Icon className="h-4 w-4" />
                        </Button>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
                {attr.label}
                <Popover open={editingUrlIndex === index} onOpenChange={(open) => { setEditingUrlIndex(open ? index : null); }}>
                  <PopoverTrigger
                    render={
                      <button
                        type="button"
                        className={`transition-colors ${attr.url ? "text-chrome-accent" : "text-chrome-ink-3 hover:text-chrome-accent"}`}
                        title={attr.url ?? "Add link"}
                      />
                    }
                  >
                    <ExternalLink className="h-3 w-3" />
                  </PopoverTrigger>
                  <PopoverContent className="w-64 p-3" align="start">
                    <FieldRow label="Link URL (optional)">
                      <Input
                        defaultValue={attr.url ?? ""}
                        placeholder="https://example.com"
                        className="h-8 text-sm"
                        onBlur={(e) => { updateUrl(index, e.target.value); }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            updateUrl(index, e.currentTarget.value);
                            setEditingUrlIndex(null);
                          }
                        }}
                      />
                    </FieldRow>
                  </PopoverContent>
                </Popover>
                <button type="button" onClick={() => { removeAttribute(index); }} className="hover:text-chrome-danger transition-colors">
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            );
          })}
        </div>
      )}
    </div>
  );
}
