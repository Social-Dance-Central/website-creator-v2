/**
 * @file use-section-selection.ts
 * @description Selection state + editor↔preview sync for SectionsPanel: opening
 * a section's detail moves the live preview to its page and flags it active;
 * clicking a section in the preview opens its detail here.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { isPageNodeSection } from "@/lib/page-nodes";
import { useUIStore } from "@/store";
import type { EditorStoreApi } from "@/store";
import { sectionPageSlug } from "./section-list-grouping";

export function useSectionSelection(storeApi: EditorStoreApi) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Two-way sync with the live preview via the UI store's activeSectionId.
  const activeSectionId = useUIStore((s) => s.activeSectionId);
  const lastActiveRef = useRef<string | null>(null);

  // Editor → preview: open a section's detail, move the preview to its page, and
  // flag it active so the preview scrolls to it.
  const handleSelect = useCallback(
    (id: string) => {
      lastActiveRef.current = id;
      setSelectedId(id);
      const secs = storeApi.getState().page?.sections ?? [];
      const sec = secs.find((s) => s.id === id);
      useUIStore.getState().setPreviewSlug(sec ? sectionPageSlug(sec, secs) : null);
      useUIStore.getState().setActiveSectionId(id);
    },
    [storeApi],
  );

  const handleBack = useCallback(() => {
    lastActiveRef.current = null;
    setSelectedId(null);
    useUIStore.getState().setActiveSectionId(null);
  }, []);

  // Duplicate a section, then open the new copy's detail view.
  const handleDuplicate = useCallback(
    (id: string) => {
      const newId = storeApi.getState().duplicateSection(id);
      if (newId) handleSelect(newId);
    },
    [storeApi, handleSelect],
  );

  // Preview → editor: clicking a section in the preview opens its detail here.
  useEffect(() => {
    if (!activeSectionId || activeSectionId === lastActiveRef.current) return;
    lastActiveRef.current = activeSectionId;
    const sec = storeApi.getState().page?.sections?.find((s) => s.id === activeSectionId);
    if (sec && !isPageNodeSection(sec)) setSelectedId(activeSectionId);
  }, [activeSectionId, storeApi]);

  return { selectedId, handleSelect, handleBack, handleDuplicate };
}
