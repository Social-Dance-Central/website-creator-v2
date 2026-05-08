import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

// Graceful storage: falls back to in-memory when localStorage is unavailable (e.g. test envs)
function makeSafeStorage(): Storage {
  try {
    const test = "__sdc_test__";
    localStorage.setItem(test, test);
    localStorage.removeItem(test);
    return localStorage;
  } catch {
    const map = new Map<string, string>();
    return {
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => { map.set(key, value); },
      removeItem: (key) => { map.delete(key); },
      clear: () => { map.clear(); },
      key: (index) => [...map.keys()][index] ?? null,
      get length() { return map.size; },
    };
  }
}

export interface UIState {
  activeTab: string;
  activeSectionId: string | null;
  isFullScreenPreview: boolean;
  sidebarWidth: number;
  previewSlug: string | null;
}

export interface UIActions {
  setActiveTab: (tab: string) => void;
  setActiveSectionId: (id: string | null) => void;
  toggleFullScreenPreview: () => void;
  setSidebarWidth: (width: number) => void;
  setPreviewSlug: (slug: string | null) => void;
}

export type UIStore = UIState & UIActions;

export const useUIStore = create<UIStore>()(
  persist(
    (set) => ({
      activeTab: "content",
      activeSectionId: null,
      isFullScreenPreview: false,
      sidebarWidth: 380,
      previewSlug: null,

      setActiveTab: (tab) => {
        set({ activeTab: tab });
      },
      setActiveSectionId: (id) => {
        set({ activeSectionId: id });
      },
      toggleFullScreenPreview: () => {
        set((s) => ({ isFullScreenPreview: !s.isFullScreenPreview }));
      },
      setSidebarWidth: (width) => {
        set({ sidebarWidth: width });
      },
      setPreviewSlug: (slug) => {
        set({ previewSlug: slug });
      },
    }),
    {
      name: "sdc-ui-store",
      storage: createJSONStorage(makeSafeStorage),
      partialize: (state) => ({ sidebarWidth: state.sidebarWidth }),
    },
  ),
);
