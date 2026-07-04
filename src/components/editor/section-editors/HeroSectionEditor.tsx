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
import { ColorPickerPopover } from "@/components/editor/shared/ColorPickerPopover";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { VideoUpload } from "@/components/editor/shared/VideoUpload";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";

interface HeroSectionEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  pageId?: string;
  sections?: { id: string; label: string }[];
}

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
  const str = (k: string): string => (typeof content[k] === "string" ? (content[k] as string) : "");
  const numV = (k: string, d: number): number => (typeof content[k] === "number" ? (content[k] as number) : d);
  const boolV = (k: string, d: boolean): boolean => (typeof content[k] === "boolean" ? (content[k] as boolean) : d);

  const set = (updates: Record<string, unknown>) => { onContentChange(updates); };

  const heroLayout = str("hero_layout") || "centered";
  const supportsMediaCard = ["split", "right", "stacked"].includes(heroLayout);
  const bgType = str("hero_background_type") || "image";
  const mainCtaType = str("main_cta_type") || "url";
  const secondaryCtaType = str("secondary_cta_type") || "url";
  const hasSecondaryCta =
    content.secondary_cta_label !== undefined ||
    content.secondary_cta_type !== undefined ||
    content.secondary_cta_target !== undefined;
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
          {supportsMediaCard && (
            <ToggleRow id="show_media_card" label="Show Media Card" description="Show image/video in a separate card"
              checked={boolV("show_media_card", false)} onCheckedChange={(v) => { set({ show_media_card: v }); }} />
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

          <div className="space-y-2 pt-2 border-t">
            <Label htmlFor="hero_image_alt">Image Alt Text</Label>
            <Input id="hero_image_alt" value={str("hero_image_alt")}
              onChange={(e) => { set({ hero_image_alt: e.target.value }); }}
              placeholder="Describe the hero image for SEO and accessibility" />
          </div>
        </AccordionContent>
      </AccordionItem>

      {/* Hero Media */}
      <AccordionItem value="hero-media">
        <AccordionTrigger className="text-sm font-medium">Media</AccordionTrigger>
        <AccordionContent className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="hero_background_type">Background Type</Label>
            <Select value={bgType} onValueChange={(v) => { set({ hero_background_type: v }); }}>
              <SelectTrigger id="hero_background_type"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="image">Image</SelectItem>
                <SelectItem value="video">Video</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {bgType === "video" ? (
            <VideoUpload label="Hero Video" value={str("hero_video")}
              onChange={(url) => { set({ hero_video: url }); }} pageId={uploadPageId} />
          ) : (
            <ImageUpload label="Hero Image" value={str("hero_image")}
              onChange={(url) => { set({ hero_image: url }); }} pageId={uploadPageId} />
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Background Blur</Label>
              <span className="text-xs text-muted-foreground">{numV("hero_blur", 0)}px</span>
            </div>
            <input type="range" min={0} max={20} step={1} value={numV("hero_blur", 0)}
              onChange={(e) => { set({ hero_blur: Number(e.target.value) }); }} className="w-full" />
          </div>
        </AccordionContent>
      </AccordionItem>

      {/* Hero Effects */}
      <AccordionItem value="hero-effects">
        <AccordionTrigger className="text-sm font-medium">Effects</AccordionTrigger>
        <AccordionContent className="space-y-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Overlay Opacity</Label>
              <span className="text-xs text-muted-foreground">{numV("hero_overlay_opacity", 50)}%</span>
            </div>
            <input type="range" min={0} max={100} step={5} value={numV("hero_overlay_opacity", 50)}
              onChange={(e) => { set({ hero_overlay_opacity: Number(e.target.value) }); }} className="w-full" />
          </div>

          <ToggleRow id="hero_shadow_enabled" label="Bottom Shadow" description="Gradient fade at the bottom"
            checked={boolV("hero_shadow_enabled", false)} onCheckedChange={(v) => { set({ hero_shadow_enabled: v }); }} />

          {boolV("hero_shadow_enabled", false) && (
            <div className="space-y-2">
              <Label htmlFor="hero_shadow_intensity">Shadow Intensity</Label>
              <Select value={str("hero_shadow_intensity") || "normal"} onValueChange={(v) => { set({ hero_shadow_intensity: v }); }}>
                <SelectTrigger id="hero_shadow_intensity"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="subtle">Subtle</SelectItem>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="strong">Strong</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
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

              {hasSecondaryCta ? (
                <div className="space-y-3 pt-3 border-t">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-medium">Second Button</Label>
                    <Button type="button" variant="ghost" size="icon" aria-label="Remove second button"
                      onClick={() => { set({ secondary_cta_label: undefined, secondary_cta_type: undefined, secondary_cta_target: undefined }); }}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="secondary_cta_label">Button Label</Label>
                    <Input id="secondary_cta_label" value={str("secondary_cta_label")}
                      onChange={(e) => { set({ secondary_cta_label: e.target.value }); }} placeholder="Learn More" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="secondary_cta_type">Action Type</Label>
                    <Select value={secondaryCtaType} onValueChange={(v) => { set({ secondary_cta_type: v }); }}>
                      <SelectTrigger id="secondary_cta_type"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="url">Website URL</SelectItem>
                        <SelectItem value="whatsapp">WhatsApp</SelectItem>
                        <SelectItem value="scroll-to-section">Scroll to Section</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="secondary_cta_target">
                      {secondaryCtaType === "whatsapp" ? "Phone Number" : secondaryCtaType === "scroll-to-section" ? "Select Section" : "Target URL"}
                    </Label>
                    <CtaTargetInput id="secondary_cta_target" ctaType={secondaryCtaType} value={str("secondary_cta_target")}
                      sections={sections} onChange={(v) => { set({ secondary_cta_target: v }); }} />
                  </div>
                </div>
              ) : (
                <Button type="button" variant="outline" className="w-full"
                  onClick={() => { set({ secondary_cta_type: "url", secondary_cta_label: "" }); }}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add second button
                </Button>
              )}
            </div>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
