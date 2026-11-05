/**
 * @file title-subtitle-group.tsx
 * @description Builds DetailView's "Title & subtitle" PanelGroup (title input +
 * a "Title style" popover for heading level/alignment/color/visibility, plus the
 * subtitle rich-text editor). Returned as a plain `<PanelGroup>` element for the
 * same reason as `content-group.tsx` (see its header comment). Only rendered by
 * the caller when `!isEmpty`.
 */
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AlignLeft, AlignCenter, AlignRight, Eye, EyeOff, SlidersHorizontal } from "lucide-react";
import { PanelGroup, PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { ColorPickerPopover } from "@/components/editor/shared/ColorPickerPopover";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { titleStyleSummary } from "@/lib/editor/panel-summaries";
import { i18nextEditor } from "@/i18n/i18n";
import type { EffectiveColors, Section } from "@/types";
import { Segmented } from "./Segmented";

export function buildTitleSubtitleGroup({
  section,
  displayLabel,
  handleMetaChange,
  effectiveColors,
  toHexDefault,
  displayDescription,
  pageId,
  upSection,
}: {
  section: Section;
  displayLabel: string;
  handleMetaChange: (field: "label" | "description", value: string) => void;
  effectiveColors: EffectiveColors;
  toHexDefault: (c: string) => string;
  displayDescription: string;
  pageId: string;
  upSection: (updates: Partial<Omit<Section, "type" | "id">>) => void;
}) {
  return (
    <PanelGroup id="title-subtitle-group" key="title-subtitle" title={i18nextEditor.t("Title & subtitle")} summary={titleStyleSummary(section)}>
      <div>
        <PanelFieldLabel>{i18nextEditor.t("Title")}</PanelFieldLabel>
        <div className="flex items-center gap-1.5">
          <Input
            value={displayLabel}
            onChange={(e) => { handleMetaChange("label", e.target.value); }}
            placeholder={i18nextEditor.t("Section title")}
            className="h-9 flex-1 font-semibold"
          />
          <Popover>
            <PopoverTrigger
              render={
                <button
                  type="button"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-chrome-sm border border-chrome-line px-2 text-[11px] font-semibold text-chrome-ink-2 hover:bg-chrome-surface-3"
                  title={i18nextEditor.t("Title style")}
                  aria-label={i18nextEditor.t("Title style")}
                >
                  <SlidersHorizontal className="size-3.5" />
                  <span>{titleStyleSummary(section)}</span>
                  {/* Show the title colour + show/hide state at a glance, so
                      they read off the trigger without opening the popover. */}
                  <span
                    aria-hidden
                    className="size-3 shrink-0 rounded-full border border-chrome-line-strong"
                    style={{ backgroundColor: toHexDefault(section.title_color || effectiveColors.heading) }}
                  />
                  {section.show_title === false
                    ? <EyeOff aria-hidden className="size-3.5 shrink-0 text-chrome-ink-3" />
                    : <Eye aria-hidden className="size-3.5 shrink-0 text-chrome-ink-2" />}
                </button>
              }
            />
            <PopoverContent align="end" className="w-60">
              <div className="flex flex-col gap-3">
                <div>
                  {/* i18n: H1/H2/H3 are heading-level abbreviations, not sentence copy — left untranslated. */}
                  <PanelFieldLabel>{i18nextEditor.t("Heading level")}</PanelFieldLabel>
                  <Segmented
                    options={[
                      { value: "h1", label: "H1" },
                      { value: "h2", label: "H2" },
                      { value: "h3", label: "H3" },
                    ]}
                    value={section.title_heading_level ?? "h2"}
                    onChange={(v) => { upSection({ title_heading_level: v as "h1" | "h2" | "h3" }); }}
                  />
                </div>
                <div>
                  <PanelFieldLabel>{i18nextEditor.t("Alignment")}</PanelFieldLabel>
                  <Segmented
                    options={[
                      { value: "left", icon: AlignLeft },
                      { value: "center", icon: AlignCenter },
                      { value: "right", icon: AlignRight },
                    ]}
                    value={section.title_alignment ?? "left"}
                    onChange={(v) => { upSection({ title_alignment: v as "left" | "center" | "right" }); }}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-chrome-ink-2">{i18nextEditor.t("Title colour")}</span>
                  <ColorPickerPopover
                    value={section.title_color || undefined}
                    defaultColor={toHexDefault(effectiveColors.heading)}
                    onChange={(color) => { upSection({ title_color: color }); }}
                    onReset={() => { upSection({ title_color: "" }); }}
                    label={i18nextEditor.t("Title color")}
                    size="md"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-chrome-ink-2">{i18nextEditor.t("Show title")}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => { upSection({ show_title: section.show_title === false }); }}
                    className="h-7 w-7 shrink-0 text-chrome-ink-2 hover:text-chrome-ink"
                    aria-label={section.show_title === false ? i18nextEditor.t("Show title") : i18nextEditor.t("Hide title")}
                    title={section.show_title === false ? i18nextEditor.t("Show title") : i18nextEditor.t("Hide title")}
                  >
                    {section.show_title === false ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>
      <div>
        <div className="mb-1 flex items-center justify-between">
          <PanelFieldLabel>{i18nextEditor.t("Subtitle")}</PanelFieldLabel>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => { upSection({ show_subtitle: section.show_subtitle === false }); }}
            className="h-7 w-7 shrink-0 text-chrome-ink-2 hover:text-chrome-ink"
            aria-label={section.show_subtitle === false ? i18nextEditor.t("Show subtitle") : i18nextEditor.t("Hide subtitle")}
            title={section.show_subtitle === false ? i18nextEditor.t("Show subtitle") : i18nextEditor.t("Hide subtitle")}
          >
            {section.show_subtitle === false ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </Button>
        </div>
        <RichTextEditor
          content={displayDescription}
          onChange={(html) => { handleMetaChange("description", html); }}
          minHeight="64px"
          pageId={pageId}
          themeTextColor={toHexDefault(effectiveColors.text)}
        />
      </div>
    </PanelGroup>
  );
}
