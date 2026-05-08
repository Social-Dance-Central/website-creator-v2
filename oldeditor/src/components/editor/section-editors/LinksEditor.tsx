import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2 } from "lucide-react";
import type { Section } from "@/types/page";

interface Link {
  label: string;
  type: "url" | "whatsapp" | "scroll";
  target: string;
  showInHero?: boolean;
}

interface LinksEditorProps {
  links?: Link[];
  sections?: Section[];
  onChange: (links: Link[]) => void;
}

export const LinksEditor = ({ links = [], sections = [], onChange }: LinksEditorProps) => {
  const addLink = () => {
    onChange([...links, { label: "", type: "url", target: "", showInHero: false }]);
  };

  const updateLink = (index: number, field: keyof Link, value: string | boolean) => {
    const updated = [...links];
    updated[index] = { ...updated[index], [field]: value };
    onChange(updated);
  };

  const removeLink = (index: number) => {
    onChange(links.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Label>Links</Label>
        <Button onClick={addLink} size="sm" variant="outline">
          <Plus className="h-4 w-4 mr-2" />
          Add Link
        </Button>
      </div>

      {links.length === 0 ? (
        <p className="text-sm text-muted-foreground">No links yet. Click "Add Link" to create one.</p>
      ) : (
        <div className="space-y-4">
          {links.map((link, index) => (
            <div key={index} className="p-3 border rounded-lg space-y-3">
              <div className="flex gap-2">
                <Input
                  value={link.label}
                  onChange={(e) => updateLink(index, "label", e.target.value)}
                  placeholder="Button label"
                  className="flex-1"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => removeLink(index)}
                  className="text-destructive flex-shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <Select value={link.type} onValueChange={(value) => updateLink(index, "type", value)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="url">Website URL</SelectItem>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="scroll">Scroll to Section</SelectItem>
                </SelectContent>
              </Select>

              {link.type === "scroll" ? (
                <Select
                  value={link.target || ""}
                  onValueChange={(value) => updateLink(index, "target", value)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select a section..." />
                  </SelectTrigger>
                  <SelectContent>
                    {sections
                      .filter((s: Section) => s.show)
                      .map((section: Section) => (
                        <SelectItem key={section.id} value={section.id.toString()}>
                          {section.label || section.type}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  value={link.target}
                  onChange={(e) => updateLink(index, "target", e.target.value)}
                  placeholder={
                    link.type === "url"
                      ? "https://example.com"
                      : "+1234567890"
                  }
                />
              )}

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id={`show-hero-${index}`}
                  checked={link.showInHero || false}
                  onChange={(e) => updateLink(index, "showInHero", e.target.checked)}
                  className="rounded"
                />
                <Label htmlFor={`show-hero-${index}`} className="text-sm font-normal cursor-pointer">
                  Show as secondary button in hero
                </Label>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
