/**
 * @file chrome-theme.ts
 * @description App-wide zustand singleton for the editor *shell* appearance:
 * light or dark, an explicit per-user choice persisted to localStorage so the
 * chrome opens the way it was left (and renders correctly on the first paint).
 *
 * Consumed by EditorLayout, which puts the `dark` class on the [data-editor]
 * root, and by the toolbar toggle. Invariants: light is the default and the
 * theme is NEVER derived from `prefers-color-scheme`; this is chrome only and
 * must never influence the edited page's own colors or anything exported.
 */

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { makeSafeStorage } from "./safe-storage";

export type ChromeTheme = "light" | "dark";

export interface ChromeThemeState {
  chromeTheme: ChromeTheme;
}

export interface ChromeThemeActions {
  toggleChromeTheme: () => void;
  setChromeTheme: (theme: ChromeTheme) => void;
}

export type ChromeThemeStore = ChromeThemeState & ChromeThemeActions;

/**
 * Editor-chrome light/dark toggle (§3.4D). Light is the product default and is
 * NEVER derived from `prefers-color-scheme` — the theme is an explicit per-user
 * choice. Persisting through a synchronous localStorage-backed store means the
 * first render already reflects the saved value (no flash): the editor mounts
 * behind auth, so no document-level pre-paint script is needed.
 */
export const useChromeThemeStore = create<ChromeThemeStore>()(
  persist(
    (set) => ({
      chromeTheme: "light",
      toggleChromeTheme: () => {
        set((s) => ({ chromeTheme: s.chromeTheme === "dark" ? "light" : "dark" }));
      },
      setChromeTheme: (theme) => {
        set({ chromeTheme: theme });
      },
    }),
    {
      name: "sdc-chrome-theme",
      storage: createJSONStorage(makeSafeStorage),
    },
  ),
);
