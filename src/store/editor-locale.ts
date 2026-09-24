/**
 * @file editor-locale.ts
 * @description App-wide zustand singleton for the editor CHROME's display
 * language (the language the authoring tool's own UI is shown in). An explicit
 * per-user choice, persisted to localStorage so the editor opens in the same
 * language it was left (and renders correctly on first paint).
 *
 * THREE distinct "language" axes exist in this app — do not conflate them:
 *   1. THIS store — the editor TOOL's UI language (chrome). Key: sdc-editor-locale.
 *   2. src/hooks/public/use-public-language.ts — a published site VISITOR's
 *      language. Key: sdc-language. (Never reuse that key here.)
 *   3. src/contexts/EditorLanguageContext.tsx — which of the user's page-content
 *      languages the panels are currently editing.
 *
 * Invariants (mirrors chrome-theme.ts): English is the default; the locale is
 * NEVER derived from navigator.language automatically (explicit choice only);
 * persistence is synchronous so the first render already reflects the saved
 * value. Chrome-only — never influences the edited page or anything exported.
 */
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { makeSafeStorage } from "./safe-storage";
import {
  DEFAULT_EDITOR_LOCALE,
  isEditorLocale,
  type EditorLocale,
} from "@/i18n/config";

export interface EditorLocaleState {
  locale: EditorLocale;
}

export interface EditorLocaleActions {
  /** Set the editor UI language. Unknown/unsupported codes are ignored. */
  setLocale: (locale: string) => void;
}

export type EditorLocaleStore = EditorLocaleState & EditorLocaleActions;

export const useEditorLocaleStore = create<EditorLocaleStore>()(
  persist(
    (set) => ({
      locale: DEFAULT_EDITOR_LOCALE,
      setLocale: (locale) => {
        if (isEditorLocale(locale)) set({ locale });
      },
    }),
    {
      name: "sdc-editor-locale",
      storage: createJSONStorage(makeSafeStorage),
      // Guard against a persisted code that is no longer a shipped locale
      // (e.g. a language was removed): fall back to the default.
      migrate: (persisted) => {
        const state = persisted as Partial<EditorLocaleState> | undefined;
        const locale =
          state && isEditorLocale(state.locale ?? "")
            ? (state.locale as EditorLocale)
            : DEFAULT_EDITOR_LOCALE;
        return { locale };
      },
      version: 1,
    },
  ),
);
