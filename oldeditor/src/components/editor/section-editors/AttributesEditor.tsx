import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Plus, X, ExternalLink, AlignLeft, AlignCenter, AlignRight } from "lucide-react";
import { useState } from "react";
import { AVAILABLE_ICONS, getIconComponent } from "./iconUtils";

interface AttributeItem {
  icon?: string;
  label: string;
  url?: string;
}

interface AttributesEditorProps {
  attributes?: (string | AttributeItem)[];
  alignment?: 'left' | 'center' | 'right';
  onChange: (attributes: AttributeItem[]) => void;
  onAlignmentChange?: (alignment: string) => void;
}

export const AttributesEditor = ({ attributes = [], alignment = 'left', onChange, onAlignmentChange }: AttributesEditorProps) => {
  const [inputValue, setInputValue] = useState("");
  const [urlValue, setUrlValue] = useState("");
  const [selectedIcon, setSelectedIcon] = useState("check");
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingUrlIndex, setEditingUrlIndex] = useState<number | null>(null);

  // Normalize attributes to object format
  const normalizedAttributes: AttributeItem[] = attributes.map(attr => 
    typeof attr === 'string' ? { label: attr, icon: 'check' } : { ...attr, icon: attr.icon || 'check' }
  );

  const getLabel = (attr: AttributeItem): string => attr.label || '';

  const addAttribute = () => {
    const label = inputValue.trim();
    if (label && !normalizedAttributes.some(a => a.label === label)) {
      const url = urlValue.trim();
      const normalizedUrl = url && !url.match(/^https?:\/\//) ? `https://${url}` : url;
      onChange([...normalizedAttributes, { label, icon: selectedIcon, url: normalizedUrl || undefined }]);
      setInputValue("");
      setUrlValue("");
      setSelectedIcon("check");
    }
  };

  const updateAttributeUrl = (index: number, url: string) => {
    const updated = [...normalizedAttributes];
    const normalizedUrl = url.trim() && !url.trim().match(/^https?:\/\//) ? `https://${url.trim()}` : url.trim();
    updated[index] = { ...updated[index], url: normalizedUrl || undefined };
    onChange(updated);
  };

  const removeAttribute = (index: number) => {
    onChange(normalizedAttributes.filter((_, i) => i !== index));
  };

  const updateAttributeIcon = (index: number, icon: string) => {
    const updated = [...normalizedAttributes];
    updated[index] = { ...updated[index], icon };
    onChange(updated);
    setEditingIndex(null);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addAttribute();
    }
  };

  const SelectedIconComponent = getIconComponent(selectedIcon);

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Alignment</Label>
        <ToggleGroup
          type="single"
          value={alignment}
          onValueChange={(value) => value && onAlignmentChange?.(value)}
          className="justify-start"
        >
          <ToggleGroupItem value="left" aria-label="Align left" className="px-3">
            <AlignLeft className="h-4 w-4" />
          </ToggleGroupItem>
          <ToggleGroupItem value="center" aria-label="Align center" className="px-3">
            <AlignCenter className="h-4 w-4" />
          </ToggleGroupItem>
          <ToggleGroupItem value="right" aria-label="Align right" className="px-3">
            <AlignRight className="h-4 w-4" />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <Label>Feature Attributes</Label>
      
      <div className="space-y-2">
        <div className="flex gap-2">
          <Popover open={iconPickerOpen} onOpenChange={setIconPickerOpen}>
            <PopoverTrigger asChild>
              <Button type="button" size="sm" variant="outline" className="px-2">
                <SelectedIconComponent className="h-4 w-4" />
              </Button>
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
                      onClick={() => {
                        setSelectedIcon(name);
                        setIconPickerOpen(false);
                      }}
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
            onChange={(e) => setInputValue(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder="e.g., Wheelchair Accessible"
            className="flex-1"
          />
          <Button type="button" onClick={addAttribute} size="sm" variant="outline">
            <Plus className="h-4 w-4" />
          </Button>
        </div>
        <Input
          value={urlValue}
          onChange={(e) => setUrlValue(e.target.value)}
          onKeyPress={handleKeyPress}
          placeholder="Link URL (optional)"
          className="flex-1 text-sm"
        />
      </div>

      {normalizedAttributes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {normalizedAttributes.map((attribute, index) => {
            const IconComponent = getIconComponent(attribute.icon);
            return (
              <Badge key={index} variant="secondary" className="gap-2 pr-1">
                <Popover 
                  open={editingIndex === index} 
                  onOpenChange={(open) => setEditingIndex(open ? index : null)}
                >
                  <PopoverTrigger asChild>
                    <button type="button" className="hover:text-primary transition-colors">
                      <IconComponent className="h-3 w-3" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-64 p-2" align="start">
                    <div className="grid grid-cols-6 gap-1">
                      {AVAILABLE_ICONS.map(({ name, icon: Icon }) => (
                        <Button
                          key={name}
                          type="button"
                          size="sm"
                          variant={attribute.icon === name ? "default" : "ghost"}
                          className="h-8 w-8 p-0"
                          onClick={() => updateAttributeIcon(index, name)}
                        >
                          <Icon className="h-4 w-4" />
                        </Button>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
                {getLabel(attribute)}
                <Popover 
                  open={editingUrlIndex === index} 
                  onOpenChange={(open) => setEditingUrlIndex(open ? index : null)}
                >
                  <PopoverTrigger asChild>
                    <button 
                      type="button" 
                      className={`transition-colors ${attribute.url ? 'text-accent' : 'text-muted-foreground hover:text-primary'}`}
                      title={attribute.url || "Add link"}
                    >
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-64 p-3" align="start">
                    <div className="space-y-2">
                      <Label className="text-xs">Link URL (optional)</Label>
                      <div className="flex gap-2">
                        <Input
                          defaultValue={attribute.url || ""}
                          placeholder="https://example.com"
                          className="h-8 text-sm"
                          onBlur={(e) => updateAttributeUrl(index, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              updateAttributeUrl(index, e.currentTarget.value);
                              setEditingUrlIndex(null);
                            }
                          }}
                        />
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
                <button
                  type="button"
                  onClick={() => removeAttribute(index)}
                  className="hover:text-destructive transition-colors"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            );
          })}
        </div>
      )}
    </div>
  );
};
