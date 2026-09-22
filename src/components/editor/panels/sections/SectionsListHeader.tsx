/**
 * @file SectionsListHeader.tsx
 * @description SectionsPanel LIST view's header row (title, count,
 * expand/collapse-all, the Import/Export overflow menu, Add section) plus the
 * search field shown once there's content to search.
 */
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ObjectRowMenuItem } from "@/components/editor/shared/ObjectRow";
import { ChromeSearchField } from "@/components/editor/shared/ChromeSearchField";
import { Plus, MoreHorizontal, Upload, Download, ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import type { RefObject } from "react";

export function SectionsListHeader({
  contentCount,
  groupsLength,
  allExpanded,
  toggleAllGroups,
  importInputRef,
  handleExport,
  onAddClick,
  query,
  setQuery,
}: {
  contentCount: number;
  groupsLength: number;
  allExpanded: boolean;
  toggleAllGroups: () => void;
  importInputRef: RefObject<HTMLInputElement | null>;
  handleExport: () => void;
  onAddClick: () => void;
  query: string;
  setQuery: (v: string) => void;
}) {
  const { t } = useTranslation("editor");
  return (
    <>
      <div className="flex items-center gap-2 pb-2.5">
        <h2 className="text-[15px] font-bold text-chrome-ink">{t("Sections")}</h2>
        <span className="rounded-full bg-chrome-surface-3 px-2 py-0.5 text-[11px] font-semibold text-chrome-ink-2">
          {contentCount}
        </span>
        <div className="flex-1" />
        {groupsLength > 1 && (
          <button
            onClick={toggleAllGroups}
            className="flex size-8 items-center justify-center rounded-chrome-sm text-chrome-ink-2 hover:bg-chrome-surface-3 hover:text-chrome-ink"
            title={allExpanded ? t("Collapse all") : t("Expand all")}
            aria-label={allExpanded ? t("Collapse all groups") : t("Expand all groups")}
          >
            {allExpanded ? (
              <ChevronsDownUp className="h-4 w-4" />
            ) : (
              <ChevronsUpDown className="h-4 w-4" />
            )}
          </button>
        )}
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                className="flex size-8 items-center justify-center rounded-chrome-sm text-chrome-ink-2 hover:bg-chrome-surface-3 hover:text-chrome-ink"
                aria-label={t("More section actions")}
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            }
          />
          <PopoverContent align="end" className="w-44 p-1">
            <ObjectRowMenuItem icon={Upload} onClick={() => { importInputRef.current?.click(); }}>
              {t("Import JSON")}
            </ObjectRowMenuItem>
            <ObjectRowMenuItem icon={Download} onClick={handleExport} disabled={contentCount === 0}>
              {t("Export JSON")}
            </ObjectRowMenuItem>
          </PopoverContent>
        </Popover>
        <Button size="sm" onClick={onAddClick}>
          <Plus className="mr-1 h-4 w-4" />
          {t("Add section")}
        </Button>
      </div>

      {contentCount > 0 && (
        <div className="mb-2.5 flex">
          <ChromeSearchField value={query} onChange={setQuery} placeholder={t("Search sections by title")} />
        </div>
      )}
    </>
  );
}
