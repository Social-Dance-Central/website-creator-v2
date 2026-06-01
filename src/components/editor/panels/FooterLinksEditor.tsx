/**
 * @file FooterLinksEditor.tsx
 * @description Add/remove footer links (label, type: url/internal, target).
 */

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Link, FileText, Plus, Trash2 } from "lucide-react";
import type { Page, FooterLink } from "@/types";
import type { EditorStoreApi } from "@/store";

interface FooterLinksEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
}

export function FooterLinksEditor({ page, storeApi }: FooterLinksEditorProps) {
  const uid = useId();
  const links: FooterLink[] = page.footer_links ?? [];

  const save = (updated: FooterLink[]) => {
    storeApi.getState().updatePage({ footer_links: updated });
  };

  const addLink = () => {
    save([...links, { label: "", type: "url", target: "" }]);
  };

  const updateLink = (index: number, field: keyof FooterLink, value: string) => {
    const updated = links.map((l, i) => {
      if (i !== index) return l;
      const next = { ...l, [field]: value };
      if (field === "type") next.target = "";
      return next;
    });
    save(updated);
  };

  const removeLink = (index: number) => {
    save(links.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Label className="text-sm font-medium">Footer Links</Label>
        <Button variant="outline" size="sm" onClick={addLink}>
          <Plus className="h-4 w-4 mr-1" />
          Add Link
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        Add links like Terms & Conditions or Privacy Policy to your footer.
      </p>

      {links.length === 0 ? (
        <p className="text-sm text-muted-foreground italic">No footer links added yet.</p>
      ) : (
        <div className="space-y-3">
          {links.map((link, index) => (
            <Card key={index} className="p-3 space-y-3">
              <div className="flex items-center gap-2">
                {link.type === "url" ? (
                  <Link className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <FileText className="h-4 w-4 text-muted-foreground" />
                )}
                <span className="text-sm font-medium flex-1">Link {index + 1}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => { removeLink(index); }}
                  className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <div className="space-y-2">
                <Label htmlFor={`${uid}-${String(index)}-label`} className="text-xs">Label</Label>
                <Input
                  id={`${uid}-${String(index)}-label`}
                  value={link.label}
                  onChange={(e) => { updateLink(index, "label", e.target.value); }}
                  placeholder="e.g., Terms & Conditions"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor={`${uid}-${String(index)}-type`} className="text-xs">Link Type</Label>
                <Select
                  value={link.type}
                  onValueChange={(v) => { updateLink(index, "type", v ?? ""); }}
                >
                  <SelectTrigger id={`${uid}-${String(index)}-type`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="url">External URL</SelectItem>
                    <SelectItem value="internal">Internal Page</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor={`${uid}-${String(index)}-target`} className="text-xs">{link.type === "url" ? "URL" : "Target"}</Label>
                <Input
                  id={`${uid}-${String(index)}-target`}
                  value={link.target}
                  onChange={(e) => { updateLink(index, "target", e.target.value); }}
                  placeholder={link.type === "url" ? "https://example.com/terms" : "/page-slug"}
                />
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
