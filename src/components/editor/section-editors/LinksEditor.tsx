import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, Trash2 } from "lucide-react";
import { LinkTargetField, type LinkTargetOption } from "@/components/editor/shared/LinkTargetField";

interface LinkItem {
  label: string;
  type: string;
  target: string;
}

interface LinksEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  sections?: LinkTargetOption[];
}

export default function LinksEditor({ content, onContentChange, sections }: LinksEditorProps) {
  const links: LinkItem[] = Array.isArray(content.links) ? (content.links as LinkItem[]) : [];

  const save = (updated: LinkItem[]) => { onContentChange({ links: updated }); };

  const addLink = () => { save([...links, { label: "", type: "url", target: "" }]); };

  const updateLink = (index: number, patch: Partial<LinkItem>) => {
    const updated = links.map((l, i) => (i === index ? { ...l, ...patch } : l));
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
                  onChange={(e) => { updateLink(index, { label: e.target.value }); }}
                  placeholder="Button label"
                  className="flex-1"
                />
                <Button variant="ghost" size="icon" onClick={() => { removeLink(index); }} className="text-destructive flex-shrink-0">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <LinkTargetField
                type={link.type || "url"}
                target={link.target}
                sections={sections ?? []}
                scrollType="scroll"
                idPrefix={`link-${String(index)}`}
                onChange={({ type, target }) => { updateLink(index, { type, target }); }}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
