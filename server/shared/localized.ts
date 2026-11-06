/**
 * @file localized.ts
 * @description The one language-table lookup and the one `{placeholder}` fill of the
 * festival app: a table maps a language code to its text (English always present), and
 * `pickLocalized` answers for a language the way every built-in string does — the exact
 * code, then its base subtag ("pt-BR" -> "pt"), then English. Only the table's OWN keys
 * count (`Object.hasOwn`), so a hostile `lang` such as "constructor" or "__proto__" can
 * never reach the object prototype, and an empty entry falls through to the next step.
 * Used by the app's ui-strings (`t`/`tf`), the /manage strings (`tm`), the announcement
 * type names, the reminder line and the stock all-rooms label (server/shared + src/lib/public).
 * DOM-free and dependency-free, so it ships in exports (EXPORT_MANIFEST.sharedRegistryFiles).
 */

/** A language table: language code -> text, with English always present. */
export type LocalizedTable = { readonly en: string } & Readonly<Record<string, string | undefined>>;

/** The table's own, non-empty text for `key`, else undefined. */
const own = (table: LocalizedTable, key: string): string | undefined => {
  if (!Object.hasOwn(table, key)) return undefined;
  const text = table[key];
  return typeof text === "string" && text !== "" ? text : undefined;
};

/** The table's text for `lang`: exact code, then base subtag, then English. */
export function pickLocalized(table: LocalizedTable, lang: string | undefined): string {
  if (lang) {
    const exact = own(table, lang);
    if (exact !== undefined) return exact;
    const base = lang.split("-")[0];
    const baseMatch = base ? own(table, base) : undefined;
    if (baseMatch !== undefined) return baseMatch;
  }
  return table.en;
}

/**
 * Replace each `{name}` in `text` by `vars[name]` (a placeholder without an entry is left as
 * written). Only own entries of `vars` count.
 */
export function fillPlaceholders(text: string, vars: Readonly<Record<string, string | number>>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : whole));
}
