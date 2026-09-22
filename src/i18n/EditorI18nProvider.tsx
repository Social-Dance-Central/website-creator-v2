/**
 * @file EditorI18nProvider.tsx
 * @description Bridges the editor-locale zustand store to the i18next runtime.
 *
 * i18next language changes are imperative, so this provider is the single place
 * that (a) loads the active locale's catalog and switches i18next to it when the
 * store changes, and (b) scopes the editor's dedicated i18next instance to the
 * subtree via <I18nextProvider>. Mount it high in the editor tree (EditorLayout),
 * inside the [data-editor] root. English is active synchronously (bundled) for a
 * flash-free first paint; other locales are awaited before their strings show.
 */
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { useEditorLocaleStore } from "@/store/editor-locale";
import { activateEditorLocale, i18nextEditor } from "./i18n";

export function EditorI18nProvider({ children }: { children: React.ReactNode }) {
  const locale = useEditorLocaleStore((s) => s.locale);

  useEffect(() => {
    if (locale === i18nextEditor.language) return;
    void activateEditorLocale(locale);
  }, [locale]);

  return <I18nextProvider i18n={i18nextEditor}>{children}</I18nextProvider>;
}
