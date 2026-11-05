/**
 * @file sections-on-page-group.tsx
 * @description Builds PageDetail's "Sections on this page" PanelGroup (read-only
 * list of assigned content sections + a link to the Sections tab). Returned as a
 * plain `<PanelGroup>` element for the same reason as `page-settings-group.tsx`
 * (see its header comment).
 */
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { i18nextEditor } from "@/i18n/i18n";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { getSectionTypeIcon } from "@/components/editor/panels/sectionTypeIcon";
import { getSectionTileClass } from "@/components/editor/panels/sectionVisual";
import { assignedSectionsSummary } from "@/lib/editor/panel-summaries";
import { useUIStore } from "@/store";
import type { Section } from "@/types";
import { PanelNote } from "@/components/editor/shared/PanelNote";

export function buildSectionsOnPageGroup(attachedContent: Section[]) {
  const t = i18nextEditor.t.bind(i18nextEditor);
  return (
    <PanelGroup id="sections-on-page-group"
      key="sections-on-page"
      title={t("Sections on this page")}
      summary={assignedSectionsSummary(attachedContent.length)}
    >
      {attachedContent.length === 0 ? (
        <PanelNote>
          {t("No sections assigned yet. Add or assign sections to this page from the Sections tab.")}
        </PanelNote>
      ) : (
        <div className="flex flex-col gap-1">
          {attachedContent.map((s) => {
            const SectionIcon = getSectionTypeIcon(s.type);
            return (
              <div
                key={s.id}
                className="flex items-center gap-2 rounded-chrome-sm border border-chrome-line px-2 py-1.5"
              >
                <span className={cn("flex size-[22px] shrink-0 items-center justify-center rounded-[6px] [&_svg]:size-3.5", getSectionTileClass(s.type))}>
                  <SectionIcon />
                </span>
                <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-chrome-ink">
                  {s.label || s.type}
                </span>
              </div>
            );
          })}
        </div>
      )}
      <Button
        variant="secondary"
        size="sm"
        className="gap-1.5"
        onClick={() => { useUIStore.getState().setActiveTab("sections"); }}
      >
        {t("Go to the Sections tab")}
        <ArrowRight className="h-3.5 w-3.5" />
      </Button>
    </PanelGroup>
  );
}
