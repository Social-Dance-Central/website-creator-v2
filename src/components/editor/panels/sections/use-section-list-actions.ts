/**
 * @file use-section-list-actions.ts
 * @description Add/export/import actions for SectionsPanel's LIST view header
 * and empty states.
 */
import { useCallback, useRef } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { pluralize } from "@/lib/editor/format";
import {
  dedupeImportedSections,
  exportSectionsToJson,
  parseSectionsFromJson,
} from "@/lib/section-transfer";
import { withUniqueBackendIds } from "@/lib/editor/section-backend-ids";
import { MAX_SECTIONS } from "@/constants/limits";
import { assignToPageNodePatch } from "@/lib/page-nodes";
import { useUIStore } from "@/store";
import type { EditorStoreApi } from "@/store";
import type { SectionType } from "@/types";

export function useSectionListActions(storeApi: EditorStoreApi, pageId: string) {
  const { t } = useTranslation("editor");
  const importInputRef = useRef<HTMLInputElement>(null);

  const handleAdd = useCallback(
    (type: SectionType) => {
      // Drop the new section onto whatever page the live preview is showing: if a
      // sub-page is being previewed (previewSlug), attach it there; otherwise Main.
      const slug = useUIStore.getState().previewSlug;
      if (slug) {
        const anchor = (storeApi.getState().page?.sections ?? []).find(
          (s) =>
            s.page_slug === slug &&
            (s.navigation_mode === "page" ||
              (s.navigation_mode === "hidden" && s.hidden_location === "page")),
        );
        if (anchor) {
          storeApi.getState().addSection(type, undefined, assignToPageNodePatch(anchor.id));
          return;
        }
      }
      storeApi.getState().addSection(type);
    },
    [storeApi],
  );

  const handleExport = useCallback(() => {
    const json = exportSectionsToJson(storeApi.getState().page?.sections ?? []);
    const blob = new Blob([json], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sections-${pageId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [storeApi, pageId]);

  const handleImportFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>): void => {
      const file = e.target.files?.[0];
      if (importInputRef.current) importInputRef.current.value = "";
      if (!file) return;
      void file.text().then((text) => {
        const imported = parseSectionsFromJson(text);
        const existing = storeApi.getState().page?.sections ?? [];
        // Skip sections whose content already lives on the page: the importer
        // ADDS sections, so re-importing an export of the same page would
        // otherwise clone every one with a fresh id and balloon the list.
        const { accepted, skipped } = dedupeImportedSections(imported, existing);
        if (accepted.length === 0) {
          toast.info(
            `Nothing imported — all ${pluralize(imported.length, "section")} already exist on this page.`,
          );
          return;
        }
        // Hard cap: an unbounded section list silently exceeds the collab frame /
        // projection-payload limits and the page stops syncing (see MAX_SECTIONS).
        if (existing.length + accepted.length > MAX_SECTIONS) {
          toast.error(
            `Can't import: this page would exceed the ${String(MAX_SECTIONS)}-section limit ` +
              `(${String(existing.length)} existing + ${String(accepted.length)} new). ` +
              `Split the content across sub-pages first.`,
          );
          return;
        }
        // An imported poll/survey whose backend id a section on the page already uses gets
        // its own (after the de-dup above, which compares content including that id).
        storeApi.getState().updatePage({
          sections: [
            ...existing,
            ...withUniqueBackendIds(accepted, existing).map((s, i) => ({ ...s, sort_order: existing.length + i })),
          ],
        });
        // TODO(i18n): plural — pluralize() nouns stay English (format.ts helper).
        toast.success(
          skipped > 0
            ? t("Imported {{sections}} ({{skipped}} skipped)", {
                sections: pluralize(accepted.length, "section"),
                skipped: `${String(skipped)} duplicate${skipped === 1 ? "" : "s"}`,
              })
            : t("Imported {{sections}}", { sections: pluralize(accepted.length, "section") }),
        );
      }).catch((err: unknown) => {
        toast.error(
          t("Import failed: {{message}}", {
            message: err instanceof Error ? err.message : t("Unknown error"),
          }),
        );
      });
    },
    [storeApi, t],
  );

  return { importInputRef, handleAdd, handleExport, handleImportFile };
}
