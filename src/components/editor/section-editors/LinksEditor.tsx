import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Plus, Trash2 } from "lucide-react";
import { ButtonConfigEditor } from "@/components/editor/shared/ButtonConfigEditor";
import { buttonConfigFromLinkItem, linkItemFromButtonConfig } from "@/schemas/button";

interface LinkItem {
  label: string;
  type: string;
  target: string;
  style?: string;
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

  // Merge a partial patch (from the shared button config adapter) into one link.
  // Key-presence semantics: an explicit `undefined` clears that field.
  const updateLinkPatch = (index: number, patch: Record<string, unknown>) => {
    save(links.map((l, i) => (i === index ? { ...l, ...patch } : l)));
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
        <p className="text-sm text-chrome-ink-3">No links yet. Click "Add Link" to create one.</p>
      ) : (
        <div className="space-y-4">
          {links.map((link, index) => (
            <div key={index} className="p-3 border border-chrome-line rounded-lg space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Link {index + 1}</span>
                <Button variant="ghost" size="icon" onClick={() => { removeLink(index); }} className="text-chrome-danger hover:bg-chrome-danger-bg flex-shrink-0">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <ButtonConfigEditor
                value={buttonConfigFromLinkItem(link as unknown as Record<string, unknown>)}
                onChange={(patch) => { updateLinkPatch(index, linkItemFromButtonConfig(patch)); }}
                sections={sections}
                showSubtitle={false}
                showAnimate
                idPrefix={`link-${String(index)}`}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
