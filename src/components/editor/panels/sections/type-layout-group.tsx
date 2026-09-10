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
import { SECTION_TYPES_BY_CATEGORY } from "@/constants/section-types";
import { sectionTypeSummary } from "@/lib/editor/panel-summaries";
import type { LucideIcon } from "lucide-react";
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
}: {
  section: Section;
  isEmpty: boolean;
  HeaderIcon: LucideIcon;
  typeLabel: string;
  allowedLayouts: readonly SectionLayout[];
  handleTypeSelect: (next: SectionType) => void;
  upSection: (updates: Partial<Omit<Section, "type" | "id">>) => void;
}) {
  return (
    <PanelGroup key="type-layout" title="Type & layout" summary={sectionTypeSummary(section)}>
      <div>
        <PanelFieldLabel>Section type</PanelFieldLabel>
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
            {Object.entries(SECTION_TYPES_BY_CATEGORY).map(([category, types]) => (
              <SelectGroup key={category}>
                <SelectLabel className="text-[10px] uppercase tracking-wide">{category}</SelectLabel>
                {types.map((st) => {
                  const ItemIcon = getSectionTypeIcon(st.value);
                  return (
                    <SelectItem key={st.value} value={st.value} label={st.label}>
                      <div className="flex items-center gap-2">
                        <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-[5px]", getSectionTileClass(st.value))}>
                          <ItemIcon className="size-3.5" />
                        </span>
                        <span>{st.label}</span>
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
      {section.layout === "full-width" && (
        <InsetPicker section={section} upSection={upSection} />
      )}
    </PanelGroup>
  );
}
