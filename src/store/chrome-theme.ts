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
