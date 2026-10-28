/**
 * @file HeroSectionEditor.tsx
 * @description Editor for the "hero" section — an in-page band that reuses the
 * page hero's visuals but with its own independent content and a non-h1 title
 * (SEO-safe). Writes to `section.content` using the same field names as the
 * page-level hero (see heroContentSchema). The title's heading level (H1/H2/H3)
 * is controlled by the generic per-section heading-level toggle in the section
 * header, like every other section.
 */

import { useTranslation } from "react-i18next";
import { PanelDivision } from "@/components/editor/shared/PanelDivision";
import { Input } from "@/components/ui/input";
import { toStr } from "@/lib/public/coerce";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Plus, Trash2 } from "lucide-react";
import { HERO_SCROLL_ICONS } from "@/components/public/hero/hero-scroll-icons";
import { ColorPickerPopover } from "@/components/editor/shared/ColorPickerPopover";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { ButtonConfigEditor } from "@/components/editor/shared/ButtonConfigEditor";
import { heroButtonConfigFromPage, heroButtonToPageFields } from "@/schemas/button";
import { FieldRow, fieldLabelClass } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { ToggleChip } from "@/components/editor/shared/ToggleChip";
import { DatePair, toDateInputValue } from "@/components/editor/shared/DatePair";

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

export default function HeroSectionEditor({
  content,
  onContentChange,
  pageId,
  sections = [],
}: HeroSectionEditorProps) {
  const { t } = useTranslation("editor");
  /** The hero-section display toggles, as a chip set matching the page hero's DISPLAY. */
  const HERO_DISPLAY_CHIPS: { key: string; label: string; def: boolean }[] = [
    { key: "show_hero_logo", label: t("Logo"), def: false },
    { key: "show_hero_title", label: t("Title"), def: true },
    { key: "show_hero_tagline", label: t("Tagline"), def: true },
    { key: "show_hero_location", label: t("Location"), def: true },
    { key: "show_hero_dates", label: t("Dates"), def: true },
    { key: "show_hero_scroll_indicator", label: t("Scroll arrow"), def: false },
  ];
  // Uploads must be scoped to the PAGE, never the section — a section id is not a
  // pages_v2 row, so it fails user_can_edit_page and 404s for non-admin owners.
  const uploadPageId = pageId;
  const str = (k: string): string => toStr(content[k]);
  const boolV = (k: string, d: boolean): boolean => (typeof content[k] === "boolean" ? content[k] : d);

  const set = (updates: Record<string, unknown>) => { onContentChange(updates); };

  const heroLayout = str("hero_layout") || "centered";
  const isSlotPresent = (s: ExtraCtaSlot) =>
    content[s.label] !== undefined || content[s.type] !== undefined || content[s.target] !== undefined;
  const presentSlots = EXTRA_CTA_SLOTS.filter(isSlotPresent);
  const nextSlot = EXTRA_CTA_SLOTS.find((s) => !isSlotPresent(s));
  const showButtons = boolV("show_hero_buttons", true);

  return (
    <div>
      {/* Layout & Height */}
      <PanelDivision title={t("Layout & Height")} defaultOpen>
          <div className="grid grid-cols-2 gap-3">
            <FieldRow label={t("Layout style")}>
              <Select value={heroLayout} onValueChange={(v) => { set({ hero_layout: v }); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="centered">{t("Centered (Classic)")}</SelectItem>
                  <SelectItem value="split">{t("Split (Text Left)")}</SelectItem>
                  <SelectItem value="left">{t("Left Aligned")}</SelectItem>
                  <SelectItem value="right">{t("Right Aligned")}</SelectItem>
                  <SelectItem value="stacked">{t("Stacked")}</SelectItem>
                  <SelectItem value="minimal">{t("Minimal (No Media)")}</SelectItem>
                </SelectContent>
              </Select>
            </FieldRow>
            <FieldRow label={t("Height")}>
              <Select value={str("hero_height") || "large"} onValueChange={(v) => { set({ hero_height: v }); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="full">{t("Full Screen")}</SelectItem>
                  <SelectItem value="large">{t("Large (85%)")}</SelectItem>
                  <SelectItem value="medium">{t("Medium (70%)")}</SelectItem>
                  <SelectItem value="small">{t("Compact (50%)")}</SelectItem>
                </SelectContent>
              </Select>
            </FieldRow>
          </div>
      </PanelDivision>

      {/* Display Toggles */}
      <PanelDivision title={t("Display")}>
          {/* Same chip set as the page hero's DISPLAY (ContentPanel) — a compact
              wrapping ToggleChip row, not stacked switches. */}
          <div className="flex flex-wrap gap-1.5">
            {HERO_DISPLAY_CHIPS.map((c) => (
              <ToggleChip
                key={c.key}
                label={c.label}
                checked={boolV(c.key, c.def)}
                onChange={() => { set({ [c.key]: !boolV(c.key, c.def) }); }}
              />
            ))}
          </div>
          {boolV("show_hero_logo", false) && (
            <FieldRow label={t("Logo caption")} help={t("Small line under the logo, e.g. \"presents\"")}>
              <Input value={str("hero_logo_caption")}
                onChange={(e) => { set({ hero_logo_caption: e.target.value }); }}
                placeholder={t("presents")} />
            </FieldRow>
          )}
          {boolV("show_hero_scroll_indicator", false) && (
            <FieldRow label={t("Scroll arrow icon")}>
              <Select value={str("hero_scroll_icon") || "chevron"} onValueChange={(v) => { set({ hero_scroll_icon: v }); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {HERO_SCROLL_ICONS.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FieldRow>
          )}
      </PanelDivision>

      {/* Text Content */}
      <PanelDivision title={t("Text Content")} defaultOpen>
          <FieldRow label={t("Title")} help={t("**bold**, *italic*, [link](url)")}>
            <div className="flex items-center gap-2">
              <Input value={str("title")} className="flex-1"
                onChange={(e) => { set({ title: e.target.value }); }}
                placeholder={t("Section hero title")} />
              <ColorPickerPopover
                value={str("hero_title_color") || undefined}
                defaultColor="#FFFFFF"
                onChange={(color) => { set({ hero_title_color: color }); }}
                onReset={() => { set({ hero_title_color: undefined }); }}
                label={t("Title color")}
                size="md"
              />
            </div>
          </FieldRow>

          <FieldRow
            label={t("Tagline")}
            action={
              <ColorPickerPopover
                value={str("hero_tagline_color") || undefined}
                defaultColor="#FFFFFF"
                onChange={(color) => { set({ hero_tagline_color: color }); }}
                onReset={() => { set({ hero_tagline_color: undefined }); }}
                label={t("Tagline color")}
                size="md"
              />
            }
          >
            <RichTextEditor
              content={str("tagline")}
              onChange={(html) => { set({ tagline: html }); }}
              minHeight="90px"
              pageId={uploadPageId}
            />
          </FieldRow>

          <FieldRow label={t("Location")}>
            <div className="flex items-center gap-2">
              <Input value={str("location_text")} className="flex-1"
                onChange={(e) => { set({ location_text: e.target.value }); }}
                placeholder={t("Barcelona, Spain")} />
              <ColorPickerPopover
                value={str("hero_info_color") || undefined}
                defaultColor="#FFFFFF"
                onChange={(color) => { set({ hero_info_color: color }); }}
                onReset={() => { set({ hero_info_color: undefined }); }}
                label={t("Location & dates color")}
                size="md"
              />
            </div>
          </FieldRow>

          <FieldRow label={t("Event dates")}>
            <DatePair
              start={{
                value: toDateInputValue(str("start_date")),
                onChange: (v) => { set({ start_date: v ? new Date(v).toISOString() : undefined }); },
              }}
              end={{
                value: toDateInputValue(str("end_date")),
                onChange: (v) => { set({ end_date: v ? new Date(v).toISOString() : undefined }); },
              }}
            />
          </FieldRow>
      </PanelDivision>

      {/* CTA Buttons */}
      <PanelDivision title={t("Buttons")}>
          <ChromeSwitchRow label={t("Show buttons")} help={t("Hide both hero buttons at once")}
            checked={showButtons} onChange={(v) => { set({ show_hero_buttons: v }); }} />

          {showButtons && (
            <div className="space-y-3 pt-2 border-t border-chrome-line">
              <ButtonConfigEditor
                value={heroButtonConfigFromPage(content, "main_cta")}
                onChange={(patch) => { set(heroButtonToPageFields("main_cta", patch)); }}
                sections={sections}
                showSubtitle={false}
                idPrefix="hero-main_cta"
              />

              {presentSlots.map((slot) => {
                const prefix = slot.label.replace(/_label$/, "");
                return (
                  <div key={slot.label} className="space-y-3 pt-3 border-t border-chrome-line">
                    <div className="flex items-center justify-between">
                      <Label className={fieldLabelClass}>{t("{{ordinal}} Button", { ordinal: t(slot.ordinal) })}</Label>
                      <Button type="button" variant="ghost" size="icon" aria-label={t("Remove {{ordinal}} button", { ordinal: t(slot.ordinal).toLowerCase() })}
                        className="text-chrome-danger hover:text-chrome-danger"
                        onClick={() => { set({ [slot.label]: undefined, [slot.type]: undefined, [slot.target]: undefined, [`${prefix}_style`]: undefined }); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    <ButtonConfigEditor
                      value={heroButtonConfigFromPage(content, prefix)}
                      onChange={(patch) => { set(heroButtonToPageFields(prefix, patch)); }}
                      sections={sections}
                      showSubtitle={false}
                      idPrefix={`hero-${prefix}`}
                    />
                  </div>
                );
              })}

              {nextSlot && (
                <Button type="button" variant="secondary" size="sm"
                  onClick={() => { set({ [nextSlot.type]: "url", [nextSlot.label]: "" }); }}>
                  <Plus className="h-4 w-4 mr-2" />
                  {t("Add button")}
                </Button>
              )}
            </div>
          )}
      </PanelDivision>
    </div>
  );
}
