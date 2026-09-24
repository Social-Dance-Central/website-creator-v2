/**
 * Fails when a non-source editor catalog has empty (untranslated) values.
 *
 * Missing entries fall back to English at runtime (i18next fallbackLng), so an
 * incomplete catalog is never a runtime bug — this is a quality gate that keeps
 * shipped Spanish complete. The workflow is: `npm run i18n:extract` → translate
 * the new empty keys → commit. CI runs this so a half-translated catalog can't
 * land silently.
 */
import { readFileSync } from "node:fs";

const SOURCE_LOCALE = "en";
const LOCALES = ["es"];
const NAMESPACE = "editor";

let missing = 0;
for (const locale of LOCALES) {
  const path = `src/locales/${locale}/${NAMESPACE}.json`;
  const catalog = JSON.parse(readFileSync(path, "utf8"));
  for (const [key, value] of Object.entries(catalog)) {
    if (typeof value !== "string" || value.trim() === "") {
      console.error(`[i18n] ${locale}: untranslated → "${key}"`);
      missing++;
    }
  }
}

if (missing > 0) {
  console.error(
    `\n${missing} untranslated editor string(s). Fill them in src/locales/<locale>/${NAMESPACE}.json ` +
      `(source: src/locales/${SOURCE_LOCALE}/${NAMESPACE}.json).`,
  );
  process.exit(1);
}
console.log("Editor i18n catalogs complete ✓");
