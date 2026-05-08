import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ImageUpload } from "../ImageUpload";
import { MousePointerClick, Sparkles } from "lucide-react";
import type { Page, Section } from "@/types/page";

interface CTAEditorProps {
  page: Page;
  setPage: (page: Page) => void;
}

export const CTAEditor = ({ page, setPage }: CTAEditorProps) => {
  const updatePage = (field: string, value: unknown) => {
    setPage({ ...page, [field]: value } as Page);
  };

  const sections = (page.sections || []).filter((s: Section) => s.show);

  return (
    <div className="space-y-6">
      {/* Bottom CTA Section */}
      <Card className="p-4 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <MousePointerClick className="h-5 w-5 text-primary" />
          <h4 className="font-semibold">Bottom CTA Section</h4>
        </div>

        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <Label>Show Bottom CTA</Label>
            <p className="text-xs text-muted-foreground">
              Display CTA section before footer
            </p>
          </div>
          <Switch
            checked={page.show_bottom_cta ?? true}
            onCheckedChange={(checked) => updatePage("show_bottom_cta", checked)}
          />
        </div>

        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <Label className={page.show_bottom_cta === false ? "text-muted-foreground" : ""}>
              Show on all pages
            </Label>
            <p className="text-xs text-muted-foreground">
              Also display on section pages and blog posts
            </p>
          </div>
          <Switch
            checked={page.bottom_cta_all_pages ?? false}
            onCheckedChange={(checked) => updatePage("bottom_cta_all_pages", checked)}
            disabled={page.show_bottom_cta === false}
          />
        </div>

        {page.show_bottom_cta !== false && (
          <div className="space-y-4 pt-2 border-t">
            {/* Content */}
            <div className="space-y-2">
              <Label>Heading</Label>
              <Input
                value={page.bottom_cta_heading || ""}
                onChange={(e) => updatePage("bottom_cta_heading", e.target.value)}
                placeholder="Ready to Join?"
              />
            </div>

            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea
                value={page.bottom_cta_description || ""}
                onChange={(e) => updatePage("bottom_cta_description", e.target.value)}
                placeholder="Don't miss out on this amazing experience."
                rows={2}
              />
            </div>

            <div className="space-y-2">
              <Label>Button Label</Label>
              <Input
                value={page.bottom_cta_label || ""}
                onChange={(e) => updatePage("bottom_cta_label", e.target.value)}
                placeholder={page.main_cta_label || "Get Started"}
              />
              <p className="text-xs text-muted-foreground">
                Leave empty to use main CTA label
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-2">
                <Label>Action Type</Label>
                <Select
                  value={page.bottom_cta_type || page.main_cta_type || "url"}
                  onValueChange={(value) => updatePage("bottom_cta_type", value)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="url">Open URL</SelectItem>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="scroll-to-section">Scroll to Section</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Target</Label>
                {(page.bottom_cta_type || page.main_cta_type) === "scroll-to-section" ? (
                  <Select
                    value={page.bottom_cta_target || page.main_cta_target || ""}
                    onValueChange={(value) => updatePage("bottom_cta_target", value)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select section" />
                    </SelectTrigger>
                    <SelectContent>
                      {sections.length === 0 ? (
                        <SelectItem value="__no_sections__" disabled>
                          No visible sections
                        </SelectItem>
                      ) : (
                        sections.map((section: Section) => (
                          <SelectItem key={section.id} value={String(section.id)}>
                            {section.label}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={page.bottom_cta_target || ""}
                    onChange={(e) => updatePage("bottom_cta_target", e.target.value)}
                    placeholder={
                      (page.bottom_cta_type || page.main_cta_type) === "whatsapp"
                        ? "+1234567890"
                        : "https://..."
                    }
                  />
                )}
              </div>
            </div>

            {/* Background Options */}
            <div className="space-y-3 pt-3 border-t">
              <Label className="text-sm font-medium">Background Style</Label>
              <Select
                value={page.bottom_cta_bg_type || "default"}
                onValueChange={(value) => updatePage("bottom_cta_bg_type", value)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">Default (Inherit)</SelectItem>
                  <SelectItem value="solid">Solid Color</SelectItem>
                  <SelectItem value="gradient">Gradient</SelectItem>
                  <SelectItem value="image">Image</SelectItem>
                </SelectContent>
              </Select>

              {page.bottom_cta_bg_type === "solid" && (
                <div className="space-y-2">
                  <Label>Background Color</Label>
                  <div className="flex gap-2">
                    <Input
                      type="color"
                      value={page.bottom_cta_bg_color || "#1F2937"}
                      onChange={(e) => updatePage("bottom_cta_bg_color", e.target.value)}
                      className="w-12 h-10 p-1 cursor-pointer"
                    />
                    <Input
                      value={page.bottom_cta_bg_color || "#1F2937"}
                      onChange={(e) => updatePage("bottom_cta_bg_color", e.target.value)}
                      placeholder="#1F2937"
                    />
                  </div>
                </div>
              )}

              {page.bottom_cta_bg_type === "gradient" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label>Start Color</Label>
                    <div className="flex gap-2">
                      <Input
                        type="color"
                        value={page.bottom_cta_bg_gradient_start || "#3B82F6"}
                        onChange={(e) => updatePage("bottom_cta_bg_gradient_start", e.target.value)}
                        className="w-10 h-10 p-1 cursor-pointer"
                      />
                      <Input
                        value={page.bottom_cta_bg_gradient_start || "#3B82F6"}
                        onChange={(e) => updatePage("bottom_cta_bg_gradient_start", e.target.value)}
                        className="flex-1"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>End Color</Label>
                    <div className="flex gap-2">
                      <Input
                        type="color"
                        value={page.bottom_cta_bg_gradient_end || "#8B5CF6"}
                        onChange={(e) => updatePage("bottom_cta_bg_gradient_end", e.target.value)}
                        className="w-10 h-10 p-1 cursor-pointer"
                      />
                      <Input
                        value={page.bottom_cta_bg_gradient_end || "#8B5CF6"}
                        onChange={(e) => updatePage("bottom_cta_bg_gradient_end", e.target.value)}
                        className="flex-1"
                      />
                    </div>
                  </div>
                </div>
              )}

              {page.bottom_cta_bg_type === "image" && (
                <ImageUpload
                  value={page.bottom_cta_bg_image || ""}
                  onChange={(url) => updatePage("bottom_cta_bg_image", url)}
                  label="Background Image"
                  pageId={page.id}
                />
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Floating CTA Section */}
      <Card className="p-4 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <Sparkles className="h-5 w-5 text-primary" />
          <h4 className="font-semibold">Floating CTA Button</h4>
        </div>

        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <Label>Show Floating CTA</Label>
            <p className="text-xs text-muted-foreground">
              Fixed button in bottom-right corner
            </p>
          </div>
          <Switch
            checked={page.show_floating_cta ?? false}
            onCheckedChange={(checked) => updatePage("show_floating_cta", checked)}
          />
        </div>

        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <Label className={!page.show_floating_cta ? "text-muted-foreground" : ""}>
              Show on all pages
            </Label>
            <p className="text-xs text-muted-foreground">
              Also display on section pages and blog posts
            </p>
          </div>
          <Switch
            checked={page.floating_cta_all_pages ?? false}
            onCheckedChange={(checked) => updatePage("floating_cta_all_pages", checked)}
            disabled={!page.show_floating_cta}
          />
        </div>

        {page.show_floating_cta && (
          <div className="space-y-4 pt-2 border-t">
            <div className="space-y-2">
              <Label>Button Label</Label>
              <Input
                value={page.floating_cta_label || ""}
                onChange={(e) => updatePage("floating_cta_label", e.target.value)}
                placeholder={page.main_cta_label || "Get Started"}
              />
              <p className="text-xs text-muted-foreground">
                Leave empty to use main CTA label
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-2">
                <Label>Action Type</Label>
                <Select
                  value={page.floating_cta_type || page.main_cta_type || "url"}
                  onValueChange={(value) => updatePage("floating_cta_type", value)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="url">Open URL</SelectItem>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="scroll-to-section">Scroll to Section</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Target</Label>
                {(page.floating_cta_type || page.main_cta_type) === "scroll-to-section" ? (
                  <Select
                    value={page.floating_cta_target || page.main_cta_target || ""}
                    onValueChange={(value) => updatePage("floating_cta_target", value)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select section" />
                    </SelectTrigger>
                    <SelectContent>
                      {sections.length === 0 ? (
                        <SelectItem value="__no_sections__" disabled>
                          No visible sections
                        </SelectItem>
                      ) : (
                        sections.map((section: Section) => (
                          <SelectItem key={section.id} value={String(section.id)}>
                            {section.label}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={page.floating_cta_target || ""}
                    onChange={(e) => updatePage("floating_cta_target", e.target.value)}
                    placeholder={
                      (page.floating_cta_type || page.main_cta_type) === "whatsapp"
                        ? "+1234567890"
                        : "https://..."
                    }
                  />
                )}
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};
