/**
 * @file visibility-queries.ts
 * @description Which searches the Search & AI visibility check runs, and what they cost. The
 * editor decides the searches (one for the business by name, the rest from the focus keyword
 * and the keyword list, each with the town added) so the assistant never chooses how many paid
 * calls to make. The owner can edit the list; `parseQueryLines` reads it back.
 */
import { MAX_QUERY_LENGTH } from "@shared/visibility-report";
import { foldText } from "./text-utils";
import type { SiteFacts } from "./site-facts";

/** "brand": a search for the business by name. "keyword": a search a new customer would type. */
export type QueryKind = "brand" | "keyword";

export interface TargetQuery {
  query: string;
  kind: QueryKind;
}

/** Each search is billed, so the list is capped. */
export const MAX_QUERIES = 8;
const SUGGESTED_KEYWORD_QUERIES = 5;

/**
 * Seltz list prices in USD, read from https://docs.seltz.ai/pricing on 2026-12-06: a search
 * costs the same however many results it returns; a page read is billed per URL. The docs
 * say $1 per 1,000 page reads and the marketing page says $10; the higher figure is used so
 * the estimate never undersells.
 */
export const SELTZ_PRICE_USD = { search: 0.005, pageRead: 0.01 } as const;

export function queryKind(query: string, name: string): QueryKind {
  const brand = foldText(name);
  return brand !== "" && foldText(query).includes(brand) ? "brand" : "keyword";
}

function withPlace(phrase: string, locality: string): string {
  return locality && !foldText(phrase).includes(foldText(locality)) ? `${phrase} ${locality}` : phrase;
}

function unique(queries: string[]): string[] {
  const seen = new Set<string>();
  return queries.filter((query) => {
    const key = foldText(query);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The default list: the business by name, then the focus keyword and the keywords. */
export function suggestQueries(facts: SiteFacts): TargetQuery[] {
  const brand = facts.name ? [withPlace(facts.name, facts.locality)] : [];
  const keywords = unique([facts.focusKeyword, ...facts.keywords])
    .filter((keyword) => queryKind(keyword, facts.name) === "keyword")
    .slice(0, SUGGESTED_KEYWORD_QUERIES)
    .map((keyword) => withPlace(keyword, facts.locality));
  return unique([...brand, ...keywords]).map((query) => ({ query, kind: queryKind(query, facts.name) }));
}

/**
 * 1-based numbers of the lines longer than an answer may carry (`MAX_QUERY_LENGTH`). The prompt
 * asks for each search word for word, so a longer one would make the paid answer unreadable: the
 * panel names these lines and sends nothing until they are shortened.
 */
export function overlongQueryLines(text: string): number[] {
  return text.split("\n").flatMap((line, index) => (Array.from(line.trim()).length > MAX_QUERY_LENGTH ? [index + 1] : []));
}

export { MAX_QUERY_LENGTH };

/** One search per line; blank lines and repeats are dropped and the list is capped. */
export function parseQueryLines(text: string, facts: SiteFacts): TargetQuery[] {
  return unique(text.split("\n").map((line) => line.trim()))
    .slice(0, MAX_QUERIES)
    .map((query) => ({ query, kind: queryKind(query, facts.name) }));
}

export interface CheckCost {
  /** One search per query, plus one to see whether the site is in the index at all. */
  searches: number;
  pageReads: number;
  usd: number;
}

export function estimateCost(queryCount: number): CheckCost {
  const searches = queryCount + 1;
  const pageReads = 1;
  return {
    searches,
    pageReads,
    usd: searches * SELTZ_PRICE_USD.search + pageReads * SELTZ_PRICE_USD.pageRead,
  };
}
