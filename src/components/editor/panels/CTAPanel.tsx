/**
 * @file CTAPanel.tsx
 * @description Main CTA, Bottom CTA and Floating CTA editors in Accordion sections.
 */

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { ColorField } from "@/components/editor/shared/ColorField";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import type { Page, Section, Translation } from "@/types";
import type { EditorStoreApi } from "@/store";

interface CTAPanelProps {
  page: Page;
  storeApi: EditorStoreApi;
}

/** The optional hero CTA slots beyond the always-present main button. The hero
 *  supports up to 4 buttons total (main + these three). `label`/`target` are
 *  translatable (Translation keys); `type` is page-only. */
type ExtraCtaSlot = {
  ordinal: string;
  label: keyof Translation;
  type: keyof Page;
  target: keyof Translation;
};

const EXTRA_CTA_SLOTS: ExtraCtaSlot[] = [
  { ordinal: "Second", label: "secondary_cta_label", type: "secondary_cta_type", target: "secondary_cta_target" },
  { ordinal: "Third", label: "cta3_label", type: "cta3_type", target: "cta3_target" },
  { ordinal: "Fourth", label: "cta4_label", type: "cta4_type", target: "cta4_target" },
];

function TargetInput({
  id,
  ctaType,
  value,
  sections,
  onChange,
}: {
  id: string;
  ctaType: string;
  value: string;
  sections: Section[];
  onChange: (v: string) => void;
}) {
  if (ctaType === "scroll-to-section") {
    return (
      <Select value={value} onValueChange={(v) => { onChange(v ?? ""); }}>
        <SelectTrigger id={id}>
          <SelectValue placeholder="Select a section...">
            {(v) => {
              // base-ui renders the raw value (the section UUID) by default;
              // resolve it to the section's label instead.
              const target = sections.find((s) => s.id === v);
              if (!target) return "Select a section...";
              return target.label || target.type;
            }}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {sections.length === 0 ? (
            <SelectItem value="__none__" disabled>No visible sections</SelectItem>
          ) : (
            sections.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.label || s.type}
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
    );
  }

  return (
    <Input
      id={id}
      value={value}
      onChange={(e) => { onChange(e.target.value); }}
      placeholder={ctaType === "whatsapp" ? "+1234567890" : "https://..."}
    />
  );
}

export function CTAPanel({ page, storeApi }: CTAPanelProps) {
  const { isDefaultLanguage, getTranslatedValue, updateTranslation } = useEditorLanguage();

  const up = (updates: Partial<Page>) => {
    storeApi.getState().updatePage(updates);
  };

  // Translatable text fields (labels, headings, descriptions, targets).
  const tv = (field: keyof Translation) =>
    (getTranslatedValue(page, field) as string | undefined) ?? "";

  const setT = (field: keyof Translation, value: string) => {
    if (isDefaultLanguage) {
      up({ [field]: value });
    } else {
      up({ translations: updateTranslation(page, field, value).translations });
    }
  };

  const visibleSections = (page.sections ?? []).filter((s: Section) => s.show);

  const mainCtaType = page.main_cta_type ?? "url";
  const isSlotPresent = (s: ExtraCtaSlot) =>
    page[s.label] !== undefined || page[s.type] !== undefined || page[s.target] !== undefined;
  const presentSlots = EXTRA_CTA_SLOTS.filter(isSlotPresent);
  const nextSlot = EXTRA_CTA_SLOTS.find((s) => !isSlotPresent(s));
  const addSlot = (s: ExtraCtaSlot) => { up({ [s.type]: "url", [s.label]: "" } as Partial<Page>); };
  const removeSlot = (s: ExtraCtaSlot) => {
    up({ [s.label]: undefined, [s.target]: undefined, [s.type]: undefined } as Partial<Page>);
  };
  const bottomCtaType = page.bottom_cta_type ?? page.main_cta_type ?? "url";
  const floatingCtaType = page.floating_cta_type ?? page.main_cta_type ?? "url";

  return (
    <Accordion multiple defaultValue={["main-cta"]} className="w-full">
      {/* Main CTA */}
      <AccordionItem value="main-cta">
        <AccordionTrigger className="text-sm font-medium">Main CTA Button</AccordionTrigger>
        <AccordionContent className="space-y-3">
          <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-muted/40">
            <div>
              <Label htmlFor="show_hero_buttons" className="cursor-pointer">Show hero buttons</Label>
              <p className="text-xs text-muted-foreground">Hide both hero buttons at once</p>
            </div>
            <Switch
              id="show_hero_buttons"
              checked={page.show_hero_buttons ?? true}
              onCheckedChange={(v) => { up({ show_hero_buttons: v }); }}
            />
          </div>

          {page.show_hero_buttons !== false && (
            <div className="space-y-3 pt-2 border-t">
              <div className="space-y-2">
                <Label htmlFor="main_cta_label">Button Label</Label>
                <Input
                  id="main_cta_label"
                  value={tv("main_cta_label")}
                  onChange={(e) => { setT("main_cta_label", e.target.value); }}
                  placeholder="Get Tickets"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="main_cta_type">Action Type</Label>
                <Select
                  value={mainCtaType}
                  onValueChange={(v) => { up({ main_cta_type: v ?? undefined }); }}
                >
                  <SelectTrigger id="main_cta_type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="url">Website URL</SelectItem>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="scroll-to-section">Scroll to Section</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="main_cta_target">{mainCtaType === "whatsapp" ? "Phone Number" : mainCtaType === "scroll-to-section" ? "Select Section" : "Target URL"}</Label>
                <TargetInput
                  id="main_cta_target"
                  ctaType={mainCtaType}
                  value={tv("main_cta_target")}
                  sections={visibleSections}
                  onChange={(v) => { setT("main_cta_target", v); }}
                />
              </div>

              {presentSlots.map((slot) => {
                const slotType = (page[slot.type] as string | undefined) ?? "url";
                return (
                  <div key={slot.label} className="space-y-3 pt-3 border-t">
                    <div className="flex items-center justify-between">
                      <Label className="text-sm font-medium">{slot.ordinal} Button</Label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => { removeSlot(slot); }}
                        aria-label={`Remove ${slot.ordinal.toLowerCase()} button`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor={slot.label}>Button Label</Label>
                      <Input
                        id={slot.label}
                        value={tv(slot.label)}
                        onChange={(e) => { setT(slot.label, e.target.value); }}
                        placeholder="Learn More"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor={slot.type}>Action Type</Label>
                      <Select
                        value={slotType}
                        onValueChange={(v) => { up({ [slot.type]: v ?? undefined } as Partial<Page>); }}
                      >
                        <SelectTrigger id={slot.type}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="url">Website URL</SelectItem>
                          <SelectItem value="whatsapp">WhatsApp</SelectItem>
                          <SelectItem value="scroll-to-section">Scroll to Section</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor={slot.target}>{slotType === "whatsapp" ? "Phone Number" : slotType === "scroll-to-section" ? "Select Section" : "Target URL"}</Label>
                      <TargetInput
                        id={slot.target}
                        ctaType={slotType}
                        value={tv(slot.target)}
                        sections={visibleSections}
                        onChange={(v) => { setT(slot.target, v); }}
                      />
                    </div>
                  </div>
                );
              })}

              {nextSlot && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => { addSlot(nextSlot); }}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add button
                </Button>
              )}
            </div>
          )}
        </AccordionContent>
      </AccordionItem>

      {/* Bottom CTA */}
      <AccordionItem value="bottom-cta">
        <AccordionTrigger className="text-sm font-medium">Bottom CTA Section</AccordionTrigger>
        <AccordionContent className="space-y-3">
          <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-muted/40">
            <Label htmlFor="show_bottom_cta" className="cursor-pointer">Show Bottom CTA</Label>
            <Switch
              id="show_bottom_cta"
              checked={page.show_bottom_cta ?? true}
              onCheckedChange={(v) => { up({ show_bottom_cta: v }); }}
            />
          </div>

          <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-muted/40">
            <Label htmlFor="bottom_cta_all_pages" className="cursor-pointer">Show on all pages</Label>
            <Switch
              id="bottom_cta_all_pages"
              checked={page.bottom_cta_all_pages ?? false}
              onCheckedChange={(v) => { up({ bottom_cta_all_pages: v }); }}
              disabled={page.show_bottom_cta === false}
            />
          </div>

          {page.show_bottom_cta !== false && (
            <div className="space-y-3 pt-2 border-t">
              <div className="space-y-2">
                <Label htmlFor="bottom_cta_heading">Heading</Label>
                <Input
                  id="bottom_cta_heading"
                  value={tv("bottom_cta_heading")}
                  onChange={(e) => { setT("bottom_cta_heading", e.target.value); }}
                  placeholder="Ready to Join?"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="bottom_cta_description">Description</Label>
                <Textarea
                  id="bottom_cta_description"
                  value={tv("bottom_cta_description")}
                  onChange={(e) => { setT("bottom_cta_description", e.target.value); }}
                  placeholder="Don't miss out on this amazing experience."
                  rows={2}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="bottom_cta_label">Button Label</Label>
                <Input
                  id="bottom_cta_label"
                  value={tv("bottom_cta_label")}
                  onChange={(e) => { setT("bottom_cta_label", e.target.value); }}
                  placeholder={page.main_cta_label ?? "Get Started"}
                />
                <p className="text-xs text-muted-foreground">Leave empty to use main CTA label</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="bottom_cta_type">Action Type</Label>
                <Select
                  value={bottomCtaType}
                  onValueChange={(v) => { up({ bottom_cta_type: v ?? undefined }); }}
                >
                  <SelectTrigger id="bottom_cta_type">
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
                <Label htmlFor="bottom_cta_target">Target</Label>
                <TargetInput
                  id="bottom_cta_target"
                  ctaType={bottomCtaType}
                  value={tv("bottom_cta_target")}
                  sections={visibleSections}
                  onChange={(v) => { setT("bottom_cta_target", v); }}
                />
              </div>

              <div className="space-y-2 pt-2 border-t">
                <Label htmlFor="bottom_cta_bg_type">Background Style</Label>
                <Select
                  value={page.bottom_cta_bg_type ?? "default"}
                  onValueChange={(v) => { up({ bottom_cta_bg_type: v ?? undefined }); }}
                >
                  <SelectTrigger id="bottom_cta_bg_type">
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
                  <ColorField
                    value={page.bottom_cta_bg_color}
                    defaultValue="#1f2937"
                    onChange={(v) => { up({ bottom_cta_bg_color: v }); }}
                    size="md"
                    className="mt-2"
                  />
                )}

                {page.bottom_cta_bg_type === "gradient" && (
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <ColorField
                      label="Start"
                      value={page.bottom_cta_bg_gradient_start}
                      defaultValue={page.color_primary ?? "#3b82f6"}
                      onChange={(v) => { up({ bottom_cta_bg_gradient_start: v }); }}
                    />
                    <ColorField
                      label="End"
                      value={page.bottom_cta_bg_gradient_end}
                      defaultValue={page.color_gradient_end ?? "#8b5cf6"}
                      onChange={(v) => { up({ bottom_cta_bg_gradient_end: v }); }}
                    />
                  </div>
                )}

                {page.bottom_cta_bg_type === "image" && (
                  <div className="mt-2">
                    <ImageUpload
                      label="Background Image"
                      value={page.bottom_cta_bg_image ?? ""}
                      onChange={(url) => { up({ bottom_cta_bg_image: url }); }}
                      pageId={page.id}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </AccordionContent>
      </AccordionItem>

      {/* Floating CTA */}
      <AccordionItem value="floating-cta">
        <AccordionTrigger className="text-sm font-medium">Floating CTA Button</AccordionTrigger>
        <AccordionContent className="space-y-3">
          <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-muted/40">
            <div>
              <Label htmlFor="show_floating_cta" className="cursor-pointer">Show Floating CTA</Label>
              <p className="text-xs text-muted-foreground">Fixed button in bottom-right corner</p>
            </div>
            <Switch
              id="show_floating_cta"
              checked={page.show_floating_cta ?? false}
              onCheckedChange={(v) => { up({ show_floating_cta: v }); }}
            />
          </div>

          <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-muted/40">
            <Label htmlFor="floating_cta_all_pages" className="cursor-pointer">Show on all pages</Label>
            <Switch
              id="floating_cta_all_pages"
              checked={page.floating_cta_all_pages ?? false}
              onCheckedChange={(v) => { up({ floating_cta_all_pages: v }); }}
              disabled={!page.show_floating_cta}
            />
          </div>

          {page.show_floating_cta && (
            <div className="space-y-3 pt-2 border-t">
              <div className="space-y-2">
                <Label htmlFor="floating_cta_label">Button Label</Label>
                <Input
                  id="floating_cta_label"
                  value={tv("floating_cta_label")}
                  onChange={(e) => { setT("floating_cta_label", e.target.value); }}
                  placeholder={page.main_cta_label ?? "Get Started"}
                />
                <p className="text-xs text-muted-foreground">Leave empty to use main CTA label</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="floating_cta_type">Action Type</Label>
                <Select
                  value={floatingCtaType}
                  onValueChange={(v) => { up({ floating_cta_type: v ?? undefined }); }}
                >
                  <SelectTrigger id="floating_cta_type">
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
                <Label htmlFor="floating_cta_target">Target</Label>
                <TargetInput
                  id="floating_cta_target"
                  ctaType={floatingCtaType}
                  value={tv("floating_cta_target")}
                  sections={visibleSections}
                  onChange={(v) => { setT("floating_cta_target", v); }}
                />
              </div>
            </div>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
