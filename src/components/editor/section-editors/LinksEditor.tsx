import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2 } from "lucide-react";

interface LinkItem {
  label: string;
  type: "url" | "whatsapp" | "scroll";
  target: string;
}

interface LinksEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  sections?: { id: string; label: string }[];
}

export default function LinksEditor({ content, onContentChange, sections }: LinksEditorProps) {
  const links: LinkItem[] = Array.isArray(content.links) ? (content.links as LinkItem[]) : [];

  const save = (updated: LinkItem[]) => { onContentChange({ links: updated }); };

  const addLink = () => { save([...links, { label: "", type: "url", target: "" }]); };

  const updateLink = (index: number, field: keyof LinkItem, value: string) => {
    const updated = links.map((l, i) => (i === index ? { ...l, [field]: value } : l));
    save(updated);
  };

  const removeLink = (index: number) => { save(links.filter((_, i) => i !== index)); };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Label>Links</Label>
        <Button onClick={addLink} size="sm" variant="outline">
          <Plus className="h-4 w-4 mr-2" />Add Link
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
                  onChange={(e) => { updateLink(index, "label", e.target.value); }}
                  placeholder="Button label"
                  className="flex-1"
                />
                <Button variant="ghost" size="icon" onClick={() => { removeLink(index); }} className="text-destructive flex-shrink-0">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <Select value={link.type} onValueChange={(v) => { updateLink(index, "type", v ?? ""); }}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="url">Website URL</SelectItem>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="scroll">Scroll to Section</SelectItem>
                </SelectContent>
              </Select>

              {link.type === "scroll" && sections && sections.length > 0 ? (
                <Select
                  value={link.target}
                  onValueChange={(v) => { updateLink(index, "target", v ?? ""); }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select a section">
                      {(v) => {
                        // base-ui renders the raw value (the section UUID) by
                        // default; resolve it to the section's label instead.
                        const target = sections.find((s) => s.id === v);
                        return target ? target.label : "Select a section";
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {sections.map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  value={link.target}
                  onChange={(e) => { updateLink(index, "target", e.target.value); }}
                  placeholder={
                    link.type === "url"
                      ? "https://example.com"
                      : link.type === "whatsapp"
                      ? "+1234567890"
                      : "Section ID to scroll to"
                  }
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
