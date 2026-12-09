/**
 * @file visibility-queries.ts
 * @description Which searches the Search & AI visibility check runs, and what they cost. The
 * editor decides the searches (one for the business by name, the rest from the focus keyword
 * and the keyword list, each with the town added) so the assistant never chooses how many paid
 * calls to make. The owner can edit the list; `parseQueryLines` reads it back.
 */
import { MAX_QUERY_LENGTH } from "@shared/visibility-report";
import { defaultSearches, queryKind, uniqueQueries, type QueryKind } from "@shared/search-setup";
import { PAGES_READ } from "@shared/visibility-steps";
import type { SiteFacts } from "./site-facts";

export { SEARCH_COUNTRIES, defaultCountry } from "@shared/visibility-steps";

// One rule for "is this search for the business by name", shared with the Claude connector.
export { queryKind, type QueryKind };

export interface TargetQuery {
  query: string;
  kind: QueryKind;
}

/** Each search is billed, so the list is capped. */
export const MAX_QUERIES = 8;

/**
 * Seltz's price for reading one page (`fetch`) in USD, read again on 2026-12-09. The docs say $1 per
 * 1,000 pages and the marketing page says $10; the higher figure is used so the estimate never
 * undersells.
 */
export const SELTZ_PAGE_USD = 0.01;

/**
 * DataForSEO's live prices (dataforseo.com/pricing, read 2026-12-08): a Google result page of 10
 * is $0.002 (the check reads 20 results, two pages), a ChatGPT answer $0.004.
 */
export const DATAFORSEO_PRICE_USD = { googleTwentyResults: 0.004, chatGpt: 0.004 } as const;

/** The default list: the business by name, then the focus keyword and the keywords (`defaultSearches`). */
export function suggestQueries(facts: SiteFacts): TargetQuery[] {
  return defaultSearches(facts).map((query) => ({ query, kind: queryKind(query, facts.name) }));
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
  return uniqueQueries(text.split("\n").map((line) => line.trim()))
    .slice(0, MAX_QUERIES)
    .map((query) => ({ query, kind: queryKind(query, facts.name) }));
}

export interface CheckCost {
  /** Pages read with Seltz: the home page and the ones that rank above it. */
  pageReads: number;
  /** Everything together: Google and ChatGPT for every search (DataForSEO) and the pages read (Seltz). */
  usd: number;
}

export function estimateCost(queryCount: number): CheckCost {
  return {
    pageReads: PAGES_READ,
    usd: queryCount * (DATAFORSEO_PRICE_USD.googleTwentyResults + DATAFORSEO_PRICE_USD.chatGpt) + PAGES_READ * SELTZ_PAGE_USD,
  };
}
