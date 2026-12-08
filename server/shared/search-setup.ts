/**
 * @file server/shared/search-setup.ts
 * @description A website's search setup: its site name (`seo_title`), focus keyword and other
 * search phrases (`seo_keywords`). These three fields decide what the paid Search & AI
 * visibility check measures (one search for the business by name, one per keyword phrase), so
 * they are reviewed first, for free. One module for both sides:
 * - the rules that turn the setup into searches (`foldText`, `queryKind`, `defaultSearches`),
 *   used by the editor's check (`src/lib/editor/seo/visibility-queries.ts`) and by the Claude
 *   connector's review brief (`server/web/mcp/search-setup.ts`), so the brief shows the exact
 *   searches the next check would run;
 * - `setupFindings`: what is wrong with a setup (a brand inside the focus keyword, no other
 *   phrases...), shown as nudges in the editor and handed to Claude in the brief;
 * - the `sdc-search-setup/1` proposal Claude stores with the connector's `submit_search_setup`,
 *   which the editor shows as current → proposed with an Apply button per field.
 * Depends on zod only: browser-safe, allow-listed for the editor in `eslint.config.js`
 * (`EDITOR_SHARED_MODULES`), not shipped in exported sites.
 */
import { z } from "zod";

export const SEARCH_SETUP_SCHEMA_ID = "sdc-search-setup/1";

/** Longest value each field takes; the editor's Apply refuses a longer one (`visibility-apply.ts`). */
export const SEARCH_SETUP_LIMITS = { seo_title: 60, focus_keyword: 80, seo_keywords: 300 } as const;

export type SearchSetupField = keyof typeof SEARCH_SETUP_LIMITS;

export const SEARCH_SETUP_FIELDS = Object.keys(SEARCH_SETUP_LIMITS) as SearchSetupField[];

/** How many keyword phrases the default list of searches takes (on top of the brand search). */
export const DEFAULT_KEYWORD_SEARCHES = 5;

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

function withPlace(phrase: string, locality: string): string {
  return locality && !foldText(phrase).includes(foldText(locality)) ? `${phrase} ${locality}` : phrase;
}

/** Drops blanks and repeats (accent- and case-blind), keeping the first spelling. */
export function uniqueQueries(queries: string[]): string[] {
  const seen = new Set<string>();
  return queries.filter((query) => {
    const key = foldText(query);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export interface SearchSetup {
  /** The business name as the site publishes it. */
  name: string;
  /** Town or city the business is in; "" when unknown. */
  locality: string;
  focusKeyword: string;
  keywords: string[];
}

/**
 * The searches a visibility check runs by default: the business by name (with its town), then
 * the focus keyword and the other phrases that do not contain the name, each with the town.
 */
export function defaultSearches(setup: SearchSetup): string[] {
  const brand = setup.name ? [withPlace(setup.name, setup.locality)] : [];
  const keywords = uniqueQueries([setup.focusKeyword, ...setup.keywords])
    .filter((keyword) => queryKind(keyword, setup.name) === "keyword")
    .slice(0, DEFAULT_KEYWORD_SEARCHES)
    .map((keyword) => withPlace(keyword, setup.locality));
  return uniqueQueries([...brand, ...keywords]);
}

export type SetupFinding =
  | "no-focus-keyword"
  | "focus-keyword-has-name"
  | "no-keywords"
  | "keywords-have-name"
  | "site-name-differs";

export interface SetupForReview extends SearchSetup {
  /** The stored `seo_title`: the name in structured data and the suffix of sub-page titles. */
  siteName: string;
  /** The business name the owner typed (footer details); "" when they have not. */
  businessName: string;
}

/** What keeps the setup from measuring how new customers find the site. */
export function setupFindings(setup: SetupForReview): SetupFinding[] {
  const findings: SetupFinding[] = [];
  const named = (phrase: string) => queryKind(phrase, setup.name) === "brand";
  if (!setup.focusKeyword) findings.push("no-focus-keyword");
  else if (named(setup.focusKeyword)) findings.push("focus-keyword-has-name");
  if (setup.keywords.length === 0) findings.push("no-keywords");
  else if (setup.keywords.some(named)) findings.push("keywords-have-name");
  if (setup.businessName && setup.siteName && foldText(setup.siteName) !== foldText(setup.businessName)) {
    findings.push("site-name-differs");
  }
  return findings;
}

const proposedField = (max: number) =>
  z.object({
    value: z.string().min(1).max(max),
    reason: z.string().max(600).default(""),
  });

export const searchSetupProposalSchema = z.object({
  schema: z.literal(SEARCH_SETUP_SCHEMA_ID),
  /** Fields left out are fine as they are. */
  seo_title: proposedField(SEARCH_SETUP_LIMITS.seo_title).optional(),
  focus_keyword: proposedField(SEARCH_SETUP_LIMITS.focus_keyword).optional(),
  seo_keywords: proposedField(SEARCH_SETUP_LIMITS.seo_keywords).optional(),
  summary: z.string().max(1200).default(""),
});

export type SearchSetupProposal = z.infer<typeof searchSetupProposalSchema>;
