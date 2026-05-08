import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Plus, Trash2, Link, FileText } from "lucide-react";
import type { Section } from "@/types/page";

export interface FooterLink {
  label: string;
  type: "url" | "internal";
  target: string;
}

interface FooterLinksEditorProps {
  footerLinks: FooterLink[];
  sections: Section[];
  onChange: (links: FooterLink[]) => void;
}

export const FooterLinksEditor = ({ footerLinks, sections, onChange }: FooterLinksEditorProps) => {
  // Get sections that can be linked to (pages with slugs)
  const pageSections = sections.filter(
    (s) =>
      (s.navigation_mode === "page" && s.page_slug) ||
      (s.navigation_mode === "hidden" && s.hidden_location === "page" && s.page_slug)
  );

  const addLink = () => {
    onChange([...footerLinks, { label: "", type: "url", target: "" }]);
  };

  const updateLink = (index: number, field: keyof FooterLink, value: string) => {
    const updated = [...footerLinks];
    updated[index] = { ...updated[index], [field]: value };
    // Reset target when switching type
    if (field === "type") {
      updated[index].target = "";
    }
    onChange(updated);
  };

  const removeLink = (index: number) => {
    onChange(footerLinks.filter((_, i) => i !== index));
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
        Add links like Terms & Conditions, Privacy Policy, or FAQ to your footer
      </p>

      {footerLinks.length === 0 ? (
        <p className="text-sm text-muted-foreground italic">No footer links added yet</p>
      ) : (
        <div className="space-y-3">
          {footerLinks.map((link, index) => (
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
                  onClick={() => removeLink(index)}
                  className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <div className="space-y-2">
                <Label className="text-xs">Label</Label>
                <Input
                  value={link.label}
                  onChange={(e) => updateLink(index, "label", e.target.value)}
                  placeholder="e.g., Terms & Conditions"
                  className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs">Link Type</Label>
                <Select
                  value={link.type}
                  onValueChange={(value) => updateLink(index, "type", value)}
                >
                  <SelectTrigger className="bg-white text-gray-900 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="url">External URL</SelectItem>
                    <SelectItem value="internal">Internal Page</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs">
                  {link.type === "url" ? "URL" : "Page"}
                </Label>
                {link.type === "url" ? (
                  <Input
                    value={link.target}
                    onChange={(e) => updateLink(index, "target", e.target.value)}
                    placeholder="https://example.com/terms"
                    className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors"
                  />
                ) : (
                  <Select
                    value={link.target}
                    onValueChange={(value) => updateLink(index, "target", value)}
                  >
                    <SelectTrigger className="bg-white text-gray-900 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors">
                      <SelectValue placeholder="Select a page" />
                    </SelectTrigger>
                    <SelectContent>
                      {pageSections.length === 0 ? (
                        <SelectItem value="__no_pages__" disabled>
                          No pages available
                        </SelectItem>
                      ) : (
                        pageSections.map((section) => (
                          <SelectItem key={section.id} value={section.page_slug || `section-${section.id}`}>
                            {section.label}
                          </SelectItem>
                        ))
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
};