/**
 * @file ui-store.ts
 * @description App-wide zustand singleton for transient editor *chrome* state:
 * which sidebar tab is open, which section is selected (the two-way link between
 * the sidebar and the live preview), whether the preview is fullscreen, and which
 * sub-page the preview is showing.
 *
 * Consumed by EditorSidebar/EditorLayout, the section + pages panels, and the
 * preview. Invariant: nothing here belongs to the edited document — it is never
 * saved, never exported, and never part of undo history.
 */

import { create } from "zustand";
import { isEditorTab, type EditorTab } from "@/constants/editor-tabs";

export interface UIState {
  activeTab: EditorTab;
  activeSectionId: string | null;
  isFullScreenPreview: boolean;
  previewSlug: string | null;
  /** A blog post was saved, (un)published or deleted since the last publish of the site. */
  blogChangedSincePublish: boolean;
}

export interface UIActions {
  /** Ignores unknown values, so an untyped base-ui callback can be wired directly. */
  setActiveTab: (tab: string) => void;
  setActiveSectionId: (id: string | null) => void;
  toggleFullScreenPreview: () => void;
  setPreviewSlug: (slug: string | null) => void;
  setBlogChangedSincePublish: (changed: boolean) => void;
}

export type UIStore = UIState & UIActions;

export const useUIStore = create<UIStore>()((set) => ({
  activeTab: "content",
  activeSectionId: null,
  isFullScreenPreview: false,
  previewSlug: null,
  blogChangedSincePublish: false,

  setActiveTab: (tab) => {
    if (!isEditorTab(tab)) return;
    set({ activeTab: tab });
  },
  setActiveSectionId: (id) => {
    set({ activeSectionId: id });
  },
  toggleFullScreenPreview: () => {
    set((s) => ({ isFullScreenPreview: !s.isFullScreenPreview }));
  },
  setPreviewSlug: (slug) => {
    set({ previewSlug: slug });
  },
  setBlogChangedSincePublish: (changed) => {
    set({ blogChangedSincePublish: changed });
  },
}));
