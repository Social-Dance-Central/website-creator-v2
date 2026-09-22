/**
 * @file config.ts
 * @description Which locales the EDITOR chrome is actually translated into.
 *
 * This is deliberately a small allow-list (not the full SUPPORTED_LANGUAGES from
 * the published-site multi-language feature): the editor UI only offers a
 * language once a real catalog exists for it (src/locales/{locale}/editor.po).
 * Adding a language = translate the catalog, then add its code here.
 *
 * NOTE: this axis is the editor TOOL's display language. It is unrelated to the
 * visitor language of a published site or the page-content language being
 * edited — see the header of ./i18n.ts.
 */
import { getLanguageByCode, type Language } from "@/lib/public/languages";

/** The single i18next namespace all editor-chrome strings live under. */
export const EDITOR_NAMESPACE = "editor";

/** Locales the editor chrome ships translations for. `en` is source + fallback. */
export const EDITOR_LOCALES = ["en", "es"] as const;

export type EditorLocale = (typeof EDITOR_LOCALES)[number];

export const DEFAULT_EDITOR_LOCALE: EditorLocale = "en";

/** Type guard: is `code` a locale the editor chrome is translated into? */
export function isEditorLocale(code: string): code is EditorLocale {
  return (EDITOR_LOCALES as readonly string[]).includes(code);
}

/** Display metadata (nativeName/flag) for an editor locale, from the shared list. */
export function editorLocaleLanguage(code: EditorLocale): Language {
  // Every EDITOR_LOCALES code is present in SUPPORTED_LANGUAGES, so this is defined.
  return getLanguageByCode(code) ?? { code, name: code, nativeName: code, flag: "" };
}
