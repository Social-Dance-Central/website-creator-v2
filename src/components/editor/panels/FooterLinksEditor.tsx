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
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Link, FileText, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { sectionOwnsPageUrl } from "@/lib/page-nodes";
import type { Page, FooterLink, Section } from "@/types";
import type { EditorStoreApi } from "@/store";

interface FooterLinksEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
  /** Hide the internal "Footer Links" heading (used when embedded in a
   * PanelGroup, which supplies its own title). Default false keeps standalone use. */
  hideHeading?: boolean;
}

export function FooterLinksEditor({ page, storeApi, hideHeading = false }: FooterLinksEditorProps) {
  const uid = useId();
  const links: FooterLink[] = page.footer_links ?? [];

  // Sections available as internal link targets: any section that owns its own
  // URL — a normal page, or a hidden page pinned to its own slug.
  const pageSections: Section[] = (page.sections ?? []).filter(sectionOwnsPageUrl);
  const visiblePages = pageSections.filter((s) => s.navigation_mode === "page");
  const hiddenPages = pageSections.filter((s) => s.navigation_mode === "hidden");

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
      <div className={cn("flex items-center", hideHeading ? "justify-end" : "justify-between")}>
        {!hideHeading && <Label className="text-sm font-medium">Footer Links</Label>}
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
                <Label htmlFor={`${uid}-${String(index)}-target`} className="text-xs">
                  {link.type === "url" ? "URL" : "Page"}
                </Label>
                {link.type === "url" ? (
                  <Input
                    id={`${uid}-${String(index)}-target`}
                    value={link.target}
                    onChange={(e) => { updateLink(index, "target", e.target.value); }}
                    placeholder="https://example.com/terms"
                  />
                ) : (
                  <Select
                    value={link.target}
                    onValueChange={(v) => { updateLink(index, "target", v ?? ""); }}
                    disabled={pageSections.length === 0}
                  >
                    <SelectTrigger id={`${uid}-${String(index)}-target`}>
                      <SelectValue placeholder="Select a page">
                        {(v) => {
                          // base-ui renders the raw stored value (slug or
                          // section-<uuid>); resolve it to the page's label.
                          const target = pageSections.find(
                            (s) => (s.page_slug ?? `section-${s.id}`) === v,
                          );
                          return target ? target.label : "Select a page";
                        }}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {pageSections.length === 0 && (
                        <SelectItem value="__none__" disabled>
                          No pages available
                        </SelectItem>
                      )}
                      {visiblePages.length > 0 && (
                        <SelectGroup>
                          <SelectLabel>Pages</SelectLabel>
                          {visiblePages.map((s) => (
                            <SelectItem key={s.id} value={s.page_slug ?? `section-${s.id}`}>
                              {s.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      )}
                      {hiddenPages.length > 0 && (
                        <SelectGroup>
                          <SelectLabel>Hidden pages</SelectLabel>
                          {hiddenPages.map((s) => (
                            <SelectItem key={s.id} value={s.page_slug ?? `section-${s.id}`}>
                              {s.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      )}
                    </SelectContent>
                  </Select>
                )}
                {link.type === "internal" && pageSections.length === 0 && (
                  <p className="text-xs text-amber-600">
                    Create a section with "Separate Page" navigation mode to link to it
                  </p>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
