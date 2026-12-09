/**
 * @file server/shared/search-setup.ts
 * @description The rules a website's search phrases follow, as one copy for the editor and the
 * Claude connector: how texts are compared (`foldText`), whether a search names the business or is
 * what a new customer types (`queryKind`), how the comma list is read (`splitKeywords`), the
 * longest value of the three search fields (site name, focus keyword, other phrases), and a
 * language's English name for instructions written to an assistant.
 * No dependencies: browser-safe, allow-listed for the editor in `eslint.config.js`
 * (`EDITOR_SHARED_MODULES`), not shipped in exported sites.
 */

/** Longest value each field takes; the editor's Apply refuses a longer one (`visibility-apply.ts`). */
export const SEARCH_SETUP_LIMITS = { seo_title: 60, focus_keyword: 80, seo_keywords: 300 } as const;

const LANGUAGE_NAMES: Record<string, string> = {
  ca: "Catalan",
  de: "German",
  en: "English",
  es: "Spanish",
  fr: "French",
  it: "Italian",
  nl: "Dutch",
  pt: "Portuguese",
};

/** "es" → "Spanish", for instructions written to an assistant; an unknown code is returned as is. */
export function languageName(code: string): string {
  return LANGUAGE_NAMES[code] ?? code;
}

/** Lower-case, accent-free form for "does this text contain that name" comparisons. */
export function foldText(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** "brand": a search for the business by name. "keyword": a search a new customer would type. */
export type QueryKind = "brand" | "keyword";

export function queryKind(query: string, name: string): QueryKind {
  const brand = foldText(name);
  return brand !== "" && foldText(query).includes(brand) ? "brand" : "keyword";
}

/** "a, b , ,c" → ["a", "b", "c"]. */
export function splitKeywords(text: string | null | undefined): string[] {
  return (text ?? "").split(",").map((keyword) => keyword.trim()).filter(Boolean);
}
