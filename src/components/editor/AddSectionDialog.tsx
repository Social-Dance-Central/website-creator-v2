/**
 * @file AddSectionDialog.tsx
 * @description Section-type picker dialog — every section type grouped by its
 * real category (festival-app types only in app mode), each tile carrying the type's own lucide icon, with a
 * type-to-filter field pinned at the top. Shared by the sidebar "Add Section"
 * button (SectionsPanel) and the inter-section "+" gaps in the live preview.
 */

import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ChromeSearchField } from "@/components/editor/shared/ChromeSearchField";
import { sectionTypesByCategory } from "@/constants/section-types";
import { getSectionTypeIcon } from "@/components/editor/panels/sectionTypeIcon";
import { getSectionTileClass } from "@/components/editor/panels/sectionVisual";
import { cn } from "@/lib/utils";
import type { AppPluginId } from "@shared/app-plugins";
import type { SectionType } from "@/types";

/** A phone/tablet (finger, not mouse/trackpad) — where focusing a field opens the keyboard. */
function isCoarsePointer(): boolean {
  // jsdom (tests) and very old browsers have no matchMedia: treat them as mouse.
  return typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
}

export function AddSectionDialog({
  open,
  onOpenChange,
  onAdd,
  appMode = false,
  plugins,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onAdd: (type: SectionType) => void;
  /** App-mode pages also offer the festival-app section types. */
  appMode?: boolean;
  /** Live app-mode plugins (`enabledPlugins(page)`): also offer their section types. */
  plugins?: ReadonlySet<AppPluginId>;
}) {
  const { t } = useTranslation("editor");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  // Filter within each category, then drop empty categories.
  const groups = useMemo(
    () =>
      Object.entries(sectionTypesByCategory(appMode, plugins))
        .map(
          ([category, types]) =>
            [
              category,
              types.filter(
                (st) =>
                  !q ||
                  t(st.label).toLowerCase().includes(q) ||
                  t(st.description).toLowerCase().includes(q) ||
                  st.label.toLowerCase().includes(q),
              ),
            ] as const,
        )
        .filter(([, types]) => types.length > 0),
    [q, appMode, plugins, t],
  );

  const close = (v: boolean) => {
    onOpenChange(v);
    if (!v) setQuery("");
  };

  const add = (type: SectionType) => {
    onAdd(type);
    close(false);
  };

  const popupRef = useRef<HTMLDivElement>(null);

  return (
    <Dialog open={open} onOpenChange={close}>
      {/* Mouse/keyboard: focus lands on the search field (the first tabbable).
          Touch screens: focus the dialog box itself instead, so the phone keyboard
          doesn't pop up and cover half the type list the moment the dialog opens.
          Keyed off the device's pointer, not Base UI's openType: this dialog opens
          from state (several non-trigger buttons), so its openType is never "touch". */}
      <DialogContent
        ref={popupRef}
        initialFocus={() => (isCoarsePointer() ? popupRef.current : true)}
        className="flex max-h-[80vh] flex-col overflow-hidden p-0 sm:max-w-[720px]"
      >
        <DialogHeader className="px-4 pt-4">
          <DialogTitle>{t("Add a section")}</DialogTitle>
        </DialogHeader>

        <div className="px-4 pt-2">
          <ChromeSearchField
            value={query}
            onChange={setQuery}
            placeholder={t("Search section types…")}
          />
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 pt-3 pb-4">
          {groups.length === 0 && (
            <p className="py-8 text-center text-sm text-chrome-ink-2">
              {t("No section types match “{{query}}”.", { query })}
            </p>
          )}
          {groups.map(([category, types]) => (
            <div key={category}>
              <p className="mb-2 text-[10.5px] font-bold tracking-wide text-chrome-ink-3 uppercase">
                {t(category)}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {types.map((st) => {
                  const Icon = getSectionTypeIcon(st.value);
                  return (
                    <button
                      key={st.value}
                      onClick={() => { add(st.value as SectionType); }}
                      className="flex flex-col gap-1 rounded-[10px] border border-chrome-line bg-chrome-surface p-2.5 text-left transition-colors hover:border-chrome-line-strong focus-visible:border-chrome-accent focus-visible:ring-3 focus-visible:ring-chrome-ring focus-visible:outline-none"
                    >
                      <span
                        className={cn(
                          "flex size-[26px] items-center justify-center rounded-[7px]",
                          getSectionTileClass(st.value),
                        )}
                      >
                        <Icon className="size-3.5" strokeWidth={1.75} />
                      </span>
                      <span className="text-[11.5px] font-semibold text-chrome-ink">
                        {t(st.label)}
                      </span>
                      <span className="text-[10.5px] leading-tight text-chrome-ink-3">
                        {t(st.description)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
