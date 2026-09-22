/**
 * @file i18n.ts
 * @description The editor-chrome i18next singleton and its catalog loader.
 *
 * Why i18next (not Lingui): this repo builds with Vite 8 + rolldown +
 * @vitejs/plugin-react-swc, where SWC Wasm plugins fail to invoke. Lingui needs
 * a compile-time macro transform (SWC/Babel); i18next is pure runtime, so it has
 * zero build-time coupling and is immune to the bundler toolchain. Strings are
 * wrapped with the natural-language English text as the key (no invented keys),
 * so this stays "the source text IS the message".
 *
 * `i18nextEditor` is imported both by React components (via useTranslation, which
 * subscribes to language changes) and by plain `.ts` modules (toasts in
 * hooks/lib) that translate outside a component with `i18nextEditor.t(...)`.
 * Because it is a singleton, an out-of-React `t()` reads whatever language was
 * last activated — call it inside function bodies, never at module-eval time.
 *
 * The English catalog is bundled statically (default + fallback); other locales
 * are lazy-loaded on first activation, so English users never fetch Spanish.
 */
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import en from "@/locales/en/editor.json";
import {
  DEFAULT_EDITOR_LOCALE,
  EDITOR_NAMESPACE,
  type EditorLocale,
} from "./config";

/** Dedicated i18next instance for the editor chrome (isolated from any other). */
export const i18nextEditor = i18next.createInstance();

void i18nextEditor.use(initReactI18next).init({
  lng: DEFAULT_EDITOR_LOCALE,
  fallbackLng: DEFAULT_EDITOR_LOCALE,
  ns: [EDITOR_NAMESPACE],
  defaultNS: EDITOR_NAMESPACE,
  resources: { en: { [EDITOR_NAMESPACE]: en } },
  // Keys ARE the English source text (contain spaces, ".", ":", "?"), so the
  // key/namespace separators must be disabled or i18next would split them.
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false }, // React already escapes output.
  returnNull: false,
});

/** Load a locale's editor catalog (if needed) and make it the active language. */
export async function activateEditorLocale(locale: EditorLocale): Promise<void> {
  if (
    locale !== DEFAULT_EDITOR_LOCALE &&
    !i18nextEditor.hasResourceBundle(locale, EDITOR_NAMESPACE)
  ) {
    const { default: messages } = (await import(
      `../locales/${locale}/editor.json`
    )) as { default: Record<string, string> };
    i18nextEditor.addResourceBundle(locale, EDITOR_NAMESPACE, messages);
  }
  await i18nextEditor.changeLanguage(locale);
}
