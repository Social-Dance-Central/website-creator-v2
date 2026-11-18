/**
 * @file DetailHeader.tsx
 * @description DetailView's header: back button, identity (icon + title input or
 * read-only title), and the status/quick-actions strip (type badge, preview,
 * show/hide switch, duplicate, delete-with-confirm).
 */
import { ArrowLeft, ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { getSectionTileClass } from "@/components/editor/panels/sectionVisual";
import { useUIStore } from "@/store";
import type { LucideIcon } from "lucide-react";
import type { EditorStoreApi } from "@/store";
import type { Page, Section } from "@/types";
import { sectionPageSlug } from "./section-list-grouping";

export function DetailHeader({
  section,
  page,
  storeApi,
  isEmpty,
  typeLabel,
  HeaderIcon,
  displayLabel,
  onMetaLabelChange,
  onBack,
  onDuplicate,
}: {
  section: Section;
  page: Page;
  storeApi: EditorStoreApi;
  isEmpty: boolean;
  typeLabel: string;
  HeaderIcon: LucideIcon;
  displayLabel: string;
  onMetaLabelChange: (value: string) => void;
  onBack: () => void;
  onDuplicate: () => void;
}) {
  const { t } = useTranslation("editor");
  return (
    <div className="px-1 pt-1">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-chrome-sm px-2 py-1 text-[11.5px] font-bold text-chrome-ink-2 hover:bg-chrome-surface-3 hover:text-chrome-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {t("All sections")}
      </button>
      <div className="mt-2 flex items-center gap-2.5">
        <span className={cn("flex size-[34px] shrink-0 items-center justify-center rounded-[7px]", getSectionTileClass(section.type))}>
          <HeaderIcon className="size-[18px]" />
        </span>
        {isEmpty ? (
          // Empty sections have no "Title & subtitle" group, so keep the title
          // editable here; every other type edits it inside that group.
          <Input
            value={displayLabel}
            onChange={(e) => { onMetaLabelChange(e.target.value); }}
            placeholder={t("Section title")}
            className="h-8 flex-1 text-[14px] font-bold"
          />
        ) : (
          <div className="flex h-8 flex-1 items-center truncate text-[14px] font-bold text-chrome-ink">
            {displayLabel || (
              <span className="font-medium text-chrome-ink-3">{t("Untitled section")}</span>
            )}
          </div>
        )}
      </div>
      {/* Status / quick actions */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-chrome-lg border border-chrome-line bg-chrome-surface-2 px-2.5 py-2">
        <span className="inline-flex items-center rounded-full bg-chrome-accent-bg px-2 py-0.5 text-[11px] font-semibold text-chrome-accent-ink">
          {typeLabel}
        </span>
        <button
          onClick={() => {
            useUIStore.getState().setPreviewSlug(sectionPageSlug(section, page.sections ?? []));
            useUIStore.getState().setActiveSectionId(section.id);
          }}
          className="inline-flex items-center gap-1 rounded-chrome-sm px-2 py-1 text-[11.5px] font-semibold text-chrome-ink-2 hover:bg-chrome-surface-3"
          title={t("Show this section in the preview")}
        >
          <ExternalLink className="h-3 w-3" />
          {t("Preview")}
        </button>
        <div className="flex-1" />
        <Switch
          checked={section.show}
          onCheckedChange={() => { storeApi.getState().toggleSectionVisibility(section.id); }}
          aria-label={section.show ? t("Hide section") : t("Show section")}
          className="shrink-0"
        />
        <button
          onClick={onDuplicate}
          className="rounded-chrome-sm px-2 py-1 text-[11.5px] font-semibold text-chrome-ink-2 hover:bg-chrome-surface-3"
        >
          {t("Duplicate")}
        </button>
        <AlertDialog>
          <AlertDialogTrigger
            render={
              <button className="rounded-chrome-sm px-2 py-1 text-[11.5px] font-semibold text-chrome-danger hover:bg-chrome-danger-bg">
                {t("Delete")}
              </button>
            }
          />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("Delete this section?")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("“{{name}}” will be removed. You can undo with Ctrl+Z.", {
                  name: section.label || section.type,
                })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => { onBack(); storeApi.getState().removeSection(section.id); }}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {t("Delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
