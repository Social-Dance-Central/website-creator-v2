/**
 * @file CTAPanel.tsx
 * @description The Call-to-action body for the Personalise tab's <PanelGroup>.
 * A single FLAT body sub-divided by <PanelEyebrow> into Main / Bottom / Floating
 * CTA blocks, each carrying an on/off indicator. Chrome-only tokens.
 */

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
import { cn } from "@/lib/utils";
import { PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import { ButtonConfigEditor, ButtonStyleField } from "@/components/editor/shared/ButtonConfigEditor";
import { normalizeActionType, normalizeButtonStyle } from "@/schemas/button";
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
  /** Per-button style (page-only, not translatable). */
  style: keyof Page;
};

const EXTRA_CTA_SLOTS: ExtraCtaSlot[] = [
  { ordinal: "Second", label: "secondary_cta_label", type: "secondary_cta_type", target: "secondary_cta_target", style: "secondary_cta_style" },
  { ordinal: "Third", label: "cta3_label", type: "cta3_type", target: "cta3_target", style: "cta3_style" },
  { ordinal: "Fourth", label: "cta4_label", type: "cta4_type", target: "cta4_target", style: "cta4_style" },
];

/** Small on/off pill shown beside each CTA sub-section eyebrow. */
function OnOffPill({ on }: { on: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide",
        on ? "bg-chrome-accent-bg text-chrome-accent-ink" : "bg-chrome-surface-3 text-chrome-ink-3",
      )}
    >
      {on ? "On" : "Off"}
    </span>
  );
}

function SubHeader({ title, on }: { title: string; on: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <PanelEyebrow>{title}</PanelEyebrow>
      <OnOffPill on={on} />
    </div>
  );
}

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

  const isSlotPresent = (s: ExtraCtaSlot) =>
    page[s.label] !== undefined || page[s.type] !== undefined || page[s.target] !== undefined;
  const presentSlots = EXTRA_CTA_SLOTS.filter(isSlotPresent);
  const nextSlot = EXTRA_CTA_SLOTS.find((s) => !isSlotPresent(s));
  const addSlot = (s: ExtraCtaSlot) => { up({ [s.type]: "url", [s.label]: "" } as Partial<Page>); };
  const removeSlot = (s: ExtraCtaSlot) => {
    up({ [s.label]: undefined, [s.target]: undefined, [s.type]: undefined, [s.style]: undefined } as Partial<Page>);
  };
  const bottomCtaType = page.bottom_cta_type ?? page.main_cta_type ?? "url";
  const floatingCtaType = page.floating_cta_type ?? page.main_cta_type ?? "url";

  return (
    <>
      {/* Main CTA */}
      <div data-testid="cta-main" className="space-y-3">
        <SubHeader title="Main CTA Button" on={page.show_hero_buttons !== false} />

        <div className="flex items-center justify-between gap-2 rounded-chrome-sm bg-chrome-surface-3 px-2.5 py-2">
          <div>
            <Label htmlFor="show_hero_buttons" className="cursor-pointer">Show hero buttons</Label>
            <p className="text-xs text-chrome-ink-3">Hide both hero buttons at once</p>
          </div>
          <Switch
            id="show_hero_buttons"
            checked={page.show_hero_buttons ?? true}
            onCheckedChange={(v) => { up({ show_hero_buttons: v }); }}
          />
        </div>

        {page.show_hero_buttons !== false && (
          <div className="space-y-3">
            {/* Label + target are translatable (setT); type + style are page-only (up). */}
            <ButtonConfigEditor
              value={{
                label: tv("main_cta_label"),
                type: normalizeActionType(page.main_cta_type),
                target: tv("main_cta_target"),
                style: normalizeButtonStyle(page.main_cta_style),
              }}
              onChange={(patch) => {
                if (patch.label !== undefined) setT("main_cta_label", patch.label);
                if (patch.target !== undefined) setT("main_cta_target", patch.target);
                if (patch.type !== undefined) up({ main_cta_type: patch.type });
                // Presence check: style: undefined means "clear → page default".
                if ("style" in patch) up({ main_cta_style: patch.style });
              }}
              sections={visibleSections}
              showSubtitle={false}
              idPrefix="cta-main_cta"
            />

            {presentSlots.map((slot) => {
              const prefix = slot.label.replace(/_label$/, "");
              return (
                <div key={slot.label} className="space-y-3 border-t border-chrome-line pt-3">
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

                  <ButtonConfigEditor
                    value={{
                      label: tv(slot.label),
                      type: normalizeActionType(page[slot.type]),
                      target: tv(slot.target),
                      style: normalizeButtonStyle(page[slot.style]),
                    }}
                    onChange={(patch) => {
                      if (patch.label !== undefined) setT(slot.label, patch.label);
                      if (patch.target !== undefined) setT(slot.target, patch.target);
                      if (patch.type !== undefined) up({ [slot.type]: patch.type } as Partial<Page>);
                      // Presence check: style: undefined means "clear → page default".
                      if ("style" in patch) up({ [slot.style]: patch.style } as Partial<Page>);
                    }}
                    sections={visibleSections}
                    showSubtitle={false}
                    idPrefix={`cta-${prefix}`}
                  />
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
      </div>

      {/* Bottom CTA */}
      <div data-testid="cta-bottom" className="space-y-3">
        <SubHeader title="Bottom CTA Section" on={page.show_bottom_cta !== false} />

        <div className="flex items-center justify-between gap-2 rounded-chrome-sm bg-chrome-surface-3 px-2.5 py-2">
          <Label htmlFor="show_bottom_cta" className="cursor-pointer">Show Bottom CTA</Label>
          <Switch
            id="show_bottom_cta"
            checked={page.show_bottom_cta ?? true}
            onCheckedChange={(v) => { up({ show_bottom_cta: v }); }}
          />
        </div>

        <div className="flex items-center justify-between gap-2 rounded-chrome-sm bg-chrome-surface-3 px-2.5 py-2">
          <Label htmlFor="bottom_cta_all_pages" className="cursor-pointer">Show on all pages</Label>
          <Switch
            id="bottom_cta_all_pages"
            checked={page.bottom_cta_all_pages ?? false}
            onCheckedChange={(v) => { up({ bottom_cta_all_pages: v }); }}
            disabled={page.show_bottom_cta === false}
          />
        </div>

        {page.show_bottom_cta !== false && (
          <div className="space-y-3">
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
              <p className="text-xs text-chrome-ink-3">Leave empty to use main CTA label</p>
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

            {/* "Page default" → onChange(undefined) → up clears the field. */}
            <ButtonStyleField
              value={normalizeButtonStyle(page.bottom_cta_style)}
              onChange={(style) => { up({ bottom_cta_style: style }); }}
              idPrefix="cta-bottom_cta"
            />

            <div className="space-y-2 border-t border-chrome-line pt-2">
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
      </div>

      {/* Floating CTA */}
      <div data-testid="cta-floating" className="space-y-3">
        <SubHeader title="Floating CTA Button" on={page.show_floating_cta === true} />

        <div className="flex items-center justify-between gap-2 rounded-chrome-sm bg-chrome-surface-3 px-2.5 py-2">
          <div>
            <Label htmlFor="show_floating_cta" className="cursor-pointer">Show Floating CTA</Label>
            <p className="text-xs text-chrome-ink-3">Fixed button in bottom-right corner</p>
          </div>
          <Switch
            id="show_floating_cta"
            checked={page.show_floating_cta ?? false}
            onCheckedChange={(v) => { up({ show_floating_cta: v }); }}
          />
        </div>

        <div className="flex items-center justify-between gap-2 rounded-chrome-sm bg-chrome-surface-3 px-2.5 py-2">
          <Label htmlFor="floating_cta_all_pages" className="cursor-pointer">Show on all pages</Label>
          <Switch
            id="floating_cta_all_pages"
            checked={page.floating_cta_all_pages ?? false}
            onCheckedChange={(v) => { up({ floating_cta_all_pages: v }); }}
            disabled={!page.show_floating_cta}
          />
        </div>

        {page.show_floating_cta && (
          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="floating_cta_label">Button Label</Label>
              <Input
                id="floating_cta_label"
                value={tv("floating_cta_label")}
                onChange={(e) => { setT("floating_cta_label", e.target.value); }}
                placeholder={page.main_cta_label ?? "Get Started"}
              />
              <p className="text-xs text-chrome-ink-3">Leave empty to use main CTA label</p>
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

            {/* "Page default" → onChange(undefined) → up clears the field. */}
            <ButtonStyleField
              value={normalizeButtonStyle(page.floating_cta_style)}
              onChange={(style) => { up({ floating_cta_style: style }); }}
              idPrefix="cta-floating_cta"
            />
          </div>
        )}
      </div>
    </>
  );
}
