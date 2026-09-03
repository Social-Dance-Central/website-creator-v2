/**
 * @file HeroSectionEditor.tsx
 * @description Editor for the "hero" section — an in-page band that reuses the
 * page hero's visuals but with its own independent content and a non-h1 title
 * (SEO-safe). Writes to `section.content` using the same field names as the
 * page-level hero (see heroContentSchema). The title's heading level (H1/H2/H3)
 * is controlled by the generic per-section heading-level toggle in the section
 * header, like every other section.
 */

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Plus, Trash2 } from "lucide-react";
import { HERO_SCROLL_ICONS } from "@/components/public/hero/hero-scroll-icons";
import { ColorPickerPopover } from "@/components/editor/shared/ColorPickerPopover";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";

interface HeroSectionEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  pageId?: string;
  sections?: { id: string; label: string }[];
}

/** Optional hero CTA slots beyond the always-present main button (up to 4 total). */
const EXTRA_CTA_SLOTS = [
  { ordinal: "Second", label: "secondary_cta_label", type: "secondary_cta_type", target: "secondary_cta_target" },
  { ordinal: "Third", label: "cta3_label", type: "cta3_type", target: "cta3_target" },
  { ordinal: "Fourth", label: "cta4_label", type: "cta4_type", target: "cta4_target" },
] as const;
type ExtraCtaSlot = (typeof EXTRA_CTA_SLOTS)[number];

function ToggleRow({
  id,
  label,
  description,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between p-3 rounded-xl bg-muted/50 hover:bg-muted transition-colors">
      <div className="space-y-0.5">
        <Label htmlFor={id} className="text-sm font-medium cursor-pointer">{label}</Label>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

function CtaTargetInput({
  id,
  ctaType,
  value,
  sections,
  onChange,
}: {
  id: string;
  ctaType: string;
  value: string;
  sections: { id: string; label: string }[];
  onChange: (v: string) => void;
}) {
  if (ctaType === "scroll-to-section") {
    return (
      <Select value={value} onValueChange={(v) => { onChange(v ?? ""); }}>
        <SelectTrigger id={id}>
          <SelectValue placeholder="Select a section...">
            {(v) => sections.find((s) => s.id === v)?.label ?? "Select a section..."}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {sections.length === 0 ? (
            <SelectItem value="__none__" disabled>No sections</SelectItem>
          ) : (
            sections.map((s) => (
              <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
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

export default function HeroSectionEditor({
  sectionId,
  content,
  onContentChange,
  pageId,
  sections = [],
}: HeroSectionEditorProps) {
  const uploadPageId = pageId ?? sectionId;
  const str = (k: string): string => (typeof content[k] === "string" ? content[k] : "");
  const boolV = (k: string, d: boolean): boolean => (typeof content[k] === "boolean" ? content[k] : d);

  const set = (updates: Record<string, unknown>) => { onContentChange(updates); };

  const heroLayout = str("hero_layout") || "centered";
  const mainCtaType = str("main_cta_type") || "url";
  const isSlotPresent = (s: ExtraCtaSlot) =>
    content[s.label] !== undefined || content[s.type] !== undefined || content[s.target] !== undefined;
  const presentSlots = EXTRA_CTA_SLOTS.filter(isSlotPresent);
  const nextSlot = EXTRA_CTA_SLOTS.find((s) => !isSlotPresent(s));
  const showButtons = boolV("show_hero_buttons", true);

  return (
    <Accordion multiple defaultValue={["hero-layout", "hero-text"]} className="w-full">
      {/* Layout & Height */}
      <AccordionItem value="hero-layout">
        <AccordionTrigger className="text-sm font-medium">Layout & Height</AccordionTrigger>
        <AccordionContent>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="hero_layout">Layout Style</Label>
              <Select value={heroLayout} onValueChange={(v) => { set({ hero_layout: v }); }}>
                <SelectTrigger id="hero_layout"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="centered">Centered (Classic)</SelectItem>
                  <SelectItem value="split">Split (Text Left)</SelectItem>
                  <SelectItem value="left">Left Aligned</SelectItem>
                  <SelectItem value="right">Right Aligned</SelectItem>
                  <SelectItem value="stacked">Stacked</SelectItem>
                  <SelectItem value="minimal">Minimal (No Media)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="hero_height">Height</Label>
              <Select value={str("hero_height") || "large"} onValueChange={(v) => { set({ hero_height: v }); }}>
                <SelectTrigger id="hero_height"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="full">Full Screen</SelectItem>
                  <SelectItem value="large">Large (85%)</SelectItem>
                  <SelectItem value="medium">Medium (70%)</SelectItem>
                  <SelectItem value="small">Compact (50%)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </AccordionContent>
      </AccordionItem>

      {/* Display Toggles */}
      <AccordionItem value="hero-display">
        <AccordionTrigger className="text-sm font-medium">Display Toggles</AccordionTrigger>
        <AccordionContent className="space-y-2">
          <ToggleRow id="show_hero_logo" label="Show Logo" description="Display the site logo in the hero"
            checked={boolV("show_hero_logo", false)} onCheckedChange={(v) => { set({ show_hero_logo: v }); }} />
          <ToggleRow id="show_hero_title" label="Show Title"
            checked={boolV("show_hero_title", true)} onCheckedChange={(v) => { set({ show_hero_title: v }); }} />
          <ToggleRow id="show_hero_tagline" label="Show Tagline"
            checked={boolV("show_hero_tagline", true)} onCheckedChange={(v) => { set({ show_hero_tagline: v }); }} />
          <ToggleRow id="show_hero_location" label="Show Location"
            checked={boolV("show_hero_location", true)} onCheckedChange={(v) => { set({ show_hero_location: v }); }} />
          <ToggleRow id="show_hero_dates" label="Show Dates"
            checked={boolV("show_hero_dates", true)} onCheckedChange={(v) => { set({ show_hero_dates: v }); }} />
          <ToggleRow id="show_hero_scroll_indicator" label="Show Scroll Arrow"
            description="Animated arrow prompting visitors to scroll down"
            checked={boolV("show_hero_scroll_indicator", false)}
            onCheckedChange={(v) => { set({ show_hero_scroll_indicator: v }); }} />
          {boolV("show_hero_scroll_indicator", false) && (
            <div className="space-y-2 p-3 rounded-xl bg-muted/50">
              <Label htmlFor="hero_scroll_icon">Scroll Arrow Icon</Label>
              <Select value={str("hero_scroll_icon") || "chevron"} onValueChange={(v) => { set({ hero_scroll_icon: v }); }}>
                <SelectTrigger id="hero_scroll_icon"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {HERO_SCROLL_ICONS.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </AccordionContent>
      </AccordionItem>

      {/* Text Content */}
      <AccordionItem value="hero-text">
        <AccordionTrigger className="text-sm font-medium">Text Content</AccordionTrigger>
        <AccordionContent className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="hero_title">Title</Label>
            <div className="flex items-center gap-2">
              <Input id="hero_title" value={str("title")} className="flex-1"
                onChange={(e) => { set({ title: e.target.value }); }}
                placeholder="Section hero title" />
              <ColorPickerPopover
                value={str("hero_title_color") || undefined}
                defaultColor="#FFFFFF"
                onChange={(color) => { set({ hero_title_color: color }); }}
                onReset={() => { set({ hero_title_color: undefined }); }}
                label="Title color"
                size="md"
              />
            </div>
            <p className="text-xs text-muted-foreground">**bold**, *italic*, [link](url)</p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Tagline</Label>
              <ColorPickerPopover
                value={str("hero_tagline_color") || undefined}
                defaultColor="#FFFFFF"
                onChange={(color) => { set({ hero_tagline_color: color }); }}
                onReset={() => { set({ hero_tagline_color: undefined }); }}
                label="Tagline color"
                size="md"
              />
            </div>
            <RichTextEditor
              content={str("tagline")}
              onChange={(html) => { set({ tagline: html }); }}
              minHeight="90px"
              pageId={uploadPageId}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="hero_location">Location</Label>
            <div className="flex items-center gap-2">
              <Input id="hero_location" value={str("location_text")} className="flex-1"
                onChange={(e) => { set({ location_text: e.target.value }); }}
                placeholder="Barcelona, Spain" />
              <ColorPickerPopover
                value={str("hero_info_color") || undefined}
                defaultColor="#FFFFFF"
                onChange={(color) => { set({ hero_info_color: color }); }}
                onReset={() => { set({ hero_info_color: undefined }); }}
                label="Location & dates color"
                size="md"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="hero_start_date">Start Date</Label>
              <Input id="hero_start_date" type="date" value={str("start_date").split("T")[0]}
                onChange={(e) => { set({ start_date: e.target.value ? new Date(e.target.value).toISOString() : undefined }); }} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="hero_end_date">End Date</Label>
              <Input id="hero_end_date" type="date" value={str("end_date").split("T")[0]}
                onChange={(e) => { set({ end_date: e.target.value ? new Date(e.target.value).toISOString() : undefined }); }} />
            </div>
          </div>
        </AccordionContent>
      </AccordionItem>

      {/* CTA Buttons */}
      <AccordionItem value="hero-cta">
        <AccordionTrigger className="text-sm font-medium">Buttons</AccordionTrigger>
        <AccordionContent className="space-y-3">
          <ToggleRow id="show_hero_buttons" label="Show buttons" description="Hide both hero buttons at once"
            checked={showButtons} onCheckedChange={(v) => { set({ show_hero_buttons: v }); }} />

          {showButtons && (
            <div className="space-y-3 pt-2 border-t">
              <div className="space-y-2">
                <Label htmlFor="main_cta_label">Button Label</Label>
                <Input id="main_cta_label" value={str("main_cta_label")}
                  onChange={(e) => { set({ main_cta_label: e.target.value }); }} placeholder="Get Tickets" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="main_cta_type">Action Type</Label>
                <Select value={mainCtaType} onValueChange={(v) => { set({ main_cta_type: v }); }}>
                  <SelectTrigger id="main_cta_type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="url">Website URL</SelectItem>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="scroll-to-section">Scroll to Section</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="main_cta_target">
                  {mainCtaType === "whatsapp" ? "Phone Number" : mainCtaType === "scroll-to-section" ? "Select Section" : "Target URL"}
                </Label>
                <CtaTargetInput id="main_cta_target" ctaType={mainCtaType} value={str("main_cta_target")}
                  sections={sections} onChange={(v) => { set({ main_cta_target: v }); }} />
              </div>

              {presentSlots.map((slot) => {
                const slotType = str(slot.type) || "url";
                return (
                  <div key={slot.label} className="space-y-3 pt-3 border-t">
                    <div className="flex items-center justify-between">
                      <Label className="text-sm font-medium">{slot.ordinal} Button</Label>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${slot.ordinal.toLowerCase()} button`}
                        onClick={() => { set({ [slot.label]: undefined, [slot.type]: undefined, [slot.target]: undefined }); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={slot.label}>Button Label</Label>
                      <Input id={slot.label} value={str(slot.label)}
                        onChange={(e) => { set({ [slot.label]: e.target.value }); }} placeholder="Learn More" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={slot.type}>Action Type</Label>
                      <Select value={slotType} onValueChange={(v) => { set({ [slot.type]: v }); }}>
                        <SelectTrigger id={slot.type}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="url">Website URL</SelectItem>
                          <SelectItem value="whatsapp">WhatsApp</SelectItem>
                          <SelectItem value="scroll-to-section">Scroll to Section</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={slot.target}>
                        {slotType === "whatsapp" ? "Phone Number" : slotType === "scroll-to-section" ? "Select Section" : "Target URL"}
                      </Label>
                      <CtaTargetInput id={slot.target} ctaType={slotType} value={str(slot.target)}
                        sections={sections} onChange={(v) => { set({ [slot.target]: v }); }} />
                    </div>
                  </div>
                );
              })}

              {nextSlot && (
                <Button type="button" variant="outline" className="w-full"
                  onClick={() => { set({ [nextSlot.type]: "url", [nextSlot.label]: "" }); }}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add button
                </Button>
              )}
            </div>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
