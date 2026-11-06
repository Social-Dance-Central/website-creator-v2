/**
 * i18next-parser — extracts editor-chrome strings into JSON catalogs.
 *
 * Scoped to the editor source trees only (the authoring tool's own UI); the
 * published site and page-content translation systems are untouched. Keys are
 * the natural-language English source text, so `keySeparator`/`namespaceSeparator`
 * must be disabled (the text contains ".", ":", "?"). English is fully populated
 * (value === key); other locales get "" for new keys, preserving any existing
 * translations (createOldCatalogs off, merge on).
 *
 * Scripts: `npm run i18n:extract` updates catalogs; `npm run i18n:check`
 * (--fail-on-update) fails CI when a source string was added/changed without a
 * catalog update.
 */
export default {
  locales: ["en", "es"],
  defaultNamespace: "editor",
  keySeparator: false,
  namespaceSeparator: false,
  pluralSeparator: "_",
  input: [
    "src/components/editor/**/*.{ts,tsx}",
    "src/hooks/editor/**/*.{ts,tsx}",
    "src/lib/editor/**/*.{ts,tsx}",
    // The editor route itself (its toasts, loading and error screens). Only this
    // page: the other src/pages are public pages or dev harnesses.
    "src/pages/Edit.tsx",
    // Registry of keys used only via dynamic t(variable) calls (see the file).
    "src/i18n/dynamic-keys.ts",
    "!src/**/*.test.{ts,tsx}",
    "!src/**/*.spec.{ts,tsx}",
    "!src/**/__tests__/**",
  ],
  output: "src/locales/$LOCALE/$NAMESPACE.json",
  sort: true,
  createOldCatalogs: false,
  indentation: 2,
  // English: key === source text. Other locales: empty until translated (missing
  // entries fall back to English at runtime via i18next fallbackLng).
  defaultValue: (locale, _ns, key) => (locale === "en" ? key : ""),
  lexers: {
    ts: ["JavascriptLexer"],
    tsx: ["JsxLexer"],
  },
};
