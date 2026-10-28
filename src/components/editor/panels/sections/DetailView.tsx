/**
 * @file DetailView.tsx
 * @description Edit section content, translations, layout, appearance and page
 * assignment through grouped controls.
 *
 * The PanelGroup bodies are built by `./content-group.tsx`, `./type-layout-group.tsx`,
 * `./title-subtitle-group.tsx`, `./navigation-group.tsx`, `./card-background-group.tsx`
 * and `./background-group.tsx`; translation-aware field derivation lives in
 * `./use-section-detail-fields.ts` and card-vs-line background wiring in
 * `./use-line-background.ts`. This file owns the header + PanelList assembly.
 */
import { useState } from "react";
import { PanelList } from "@/components/editor/shared/PanelList";
import { EditorLanguageChip } from "@/components/editor/shared/EditorLanguageChip";
import { getSectionTypeIcon, getSectionTypeLabel } from "@/components/editor/panels/sectionTypeIcon";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { hslToHex } from "@/lib/colors";
import { getAllowedLayouts } from "@/lib/section-layout-matrix";
import type { EditorStoreApi } from "@/store";
import type { Page, Section, SectionType } from "@/types";
import { DetailHeader } from "./DetailHeader";
import { TypeChangeDialog } from "./TypeChangeDialog";
import { buildContentGroup } from "./content-group";
import { buildTypeLayoutGroup } from "./type-layout-group";
import { buildTitleSubtitleGroup } from "./title-subtitle-group";
import { buildNavigationGroup } from "./navigation-group";
import { buildCardBackgroundGroup } from "./card-background-group";
import { buildBackgroundGroup } from "./background-group";
import { useSectionDetailFields } from "./use-section-detail-fields";
import { useLineBackground } from "./use-line-background";
import { enabledPlugins } from "@/lib/public/app-plugins";

interface DetailViewProps {
  section: Section;
  page: Page;
  storeApi: EditorStoreApi;
  pageId: string;
  onBack: () => void;
  /** Duplicate this section and navigate to the copy. */
  onDuplicate: () => void;
}

export function DetailView({ section, page, storeApi, pageId, onBack, onDuplicate }: DetailViewProps) {
  const effectiveColors = useEffectiveColors(page);
  const toHexDefault = (c: string) => (c.startsWith("#") ? c : hslToHex(c));

  const [pendingType, setPendingType] = useState<SectionType | null>(null);

  const upSection = (updates: Partial<Omit<Section, "type" | "id">>) => {
    storeApi.getState().updateSection(section.id, updates);
  };

  const {
    currentLang,
    isDefaultLanguage,
    handleMetaChange,
    handleContentChange,
    displayLabel,
    displayDescription,
    content,
    handleTypeSelect,
  } = useSectionDetailFields(section, page, storeApi, setPendingType);

  const { layoutHasCard, isGridLine, lineFirst, onLineBackgroundChange, lineBgSummary } =
    useLineBackground(section, page, storeApi);

  const isEmpty = section.type === "empty";
  const typeLabel = getSectionTypeLabel(section.type);
  const HeaderIcon = getSectionTypeIcon(section.type);
  const allowedLayouts = getAllowedLayouts(section.type);

  return (
    <div className="flex flex-col">
      <DetailHeader
        section={section}
        page={page}
        storeApi={storeApi}
        isEmpty={isEmpty}
        typeLabel={typeLabel}
        HeaderIcon={HeaderIcon}
        displayLabel={displayLabel}
        onMetaLabelChange={(value) => { handleMetaChange("label", value); }}
        onBack={onBack}
        onDuplicate={onDuplicate}
      />

      {/* Groups */}
      <div className="mt-3 px-1 pb-6">
        <PanelList
          scope="sections-detail"
          language={<EditorLanguageChip page={page} storeApi={storeApi} />}
        >
          {!isEmpty &&
            buildTitleSubtitleGroup({
              section,
              displayLabel,
              handleMetaChange,
              effectiveColors,
              toHexDefault,
              displayDescription,
              pageId,
              upSection,
            })}

          {!isEmpty &&
            buildContentGroup({
              section,
              page,
              pageId,
              currentLang,
              isDefaultLanguage,
              content,
              onContentChange: handleContentChange,
            })}

          {buildTypeLayoutGroup({
            section,
            isEmpty,
            HeaderIcon,
            typeLabel,
            allowedLayouts,
            handleTypeSelect,
            upSection,
            appMode: page.app_mode === true,
            plugins: enabledPlugins(page),
          })}

          {!isEmpty && buildNavigationGroup(section, page, storeApi)}

          {!isEmpty &&
            layoutHasCard &&
            buildCardBackgroundGroup({ section, effectiveColors, toHexDefault, pageId, upSection })}

          {!isEmpty &&
            buildBackgroundGroup({
              section,
              isGridLine,
              lineBgSummary,
              lineFirst,
              effectiveColors,
              toHexDefault,
              pageId,
              onLineBackgroundChange,
            })}
        </PanelList>
      </div>

      <TypeChangeDialog
        pendingType={pendingType}
        setPendingType={setPendingType}
        onConfirm={() => {
          if (pendingType) storeApi.getState().changeSectionType(section.id, pendingType);
          setPendingType(null);
        }}
      />
    </div>
  );
}
