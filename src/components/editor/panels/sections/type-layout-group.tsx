/**
 * @file type-layout-group.tsx
 * @description Builds DetailView's "Type & layout" PanelGroup (section-type
 * select + the layout/spacing/inset visual pickers from `./layout-pickers.tsx`).
 * Returned as a plain `<PanelGroup>` element for the same reason as
 * `content-group.tsx` (see its header comment).
 */
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
} from "@/components/ui/select";
import { PanelGroup, PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { getSectionTypeIcon } from "@/components/editor/panels/sectionTypeIcon";
import { getSectionTileClass } from "@/components/editor/panels/sectionVisual";
import { sectionTypesByCategory } from "@/constants/section-types";
import { sectionTypeSummary } from "@/lib/editor/panel-summaries";
import { i18nextEditor } from "@/i18n/i18n";
import type { LucideIcon } from "lucide-react";
import type { AppPluginId } from "@shared/app-plugins";
import type { Section, SectionLayout, SectionType } from "@/types";
import { LayoutPicker, SpacingPicker, InsetPicker } from "./layout-pickers";

export function buildTypeLayoutGroup({
  section,
  isEmpty,
  HeaderIcon,
  typeLabel,
  allowedLayouts,
  handleTypeSelect,
  upSection,
  appMode,
  plugins,
}: {
  section: Section;
  isEmpty: boolean;
  HeaderIcon: LucideIcon;
  typeLabel: string;
  allowedLayouts: readonly SectionLayout[];
  handleTypeSelect: (next: SectionType) => void;
  upSection: (updates: Partial<Omit<Section, "type" | "id">>) => void;
  /** App-mode pages also offer the festival-app section types. */
  appMode: boolean;
  /** Live app-mode plugins (`enabledPlugins(page)`): also offer their section types. */
  plugins?: ReadonlySet<AppPluginId>;
}) {
  return (
    <PanelGroup id="type-layout-group" key="type-layout" title={i18nextEditor.t("Type & layout")} summary={sectionTypeSummary(section)}>
      <div>
        <PanelFieldLabel>{i18nextEditor.t("Section type")}</PanelFieldLabel>
        <Select value={section.type} onValueChange={(v) => { if (v) handleTypeSelect(v); }}>
          <SelectTrigger className="h-10">
            <div className="flex min-w-0 items-center gap-2">
              <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-[5px]", getSectionTileClass(section.type))}>
                <HeaderIcon className="size-3.5" />
              </span>
              <span className="truncate text-[12.5px] font-semibold">{typeLabel}</span>
            </div>
          </SelectTrigger>
          <SelectContent>
            {/* i18n: category + st.label are dynamic option labels sourced from
                @/constants/section-types (out of this migration's scope) — see the
                Phase 2 report for the literal strings to register centrally. */}
            {Object.entries(sectionTypesByCategory(appMode, plugins)).map(([category, types]) => (
              <SelectGroup key={category}>
                <SelectLabel className="text-[10px] uppercase tracking-wide">{i18nextEditor.t(category)}</SelectLabel>
                {types.map((st) => {
                  const ItemIcon = getSectionTypeIcon(st.value);
                  return (
                    <SelectItem key={st.value} value={st.value} label={i18nextEditor.t(st.label)}>
                      <div className="flex items-center gap-2">
                        <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-[5px]", getSectionTileClass(st.value))}>
                          <ItemIcon className="size-3.5" />
                        </span>
                        <span>{i18nextEditor.t(st.label)}</span>
                      </div>
                    </SelectItem>
                  );
                })}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>
      {!isEmpty && (
        <LayoutPicker section={section} allowedLayouts={allowedLayouts} upSection={upSection} />
      )}
      <SpacingPicker section={section} upSection={upSection} />
      {/* A full-width hero carries its own container + padding, so side margins
          don't apply to it (the renderer ignores them — see SectionBlock). */}
      {section.layout === "full-width" && section.type !== "hero" && (
        <InsetPicker section={section} upSection={upSection} />
      )}
    </PanelGroup>
  );
}
