/**
 * @file visibility-queries.ts
 * @description Which searches the Search & AI visibility check runs, and what they cost. The
 * editor decides the searches (one for the business by name, the rest from the focus keyword
 * and the keyword list, each with the town added) so the assistant never chooses how many paid
 * calls to make. The owner can edit the list; `parseQueryLines` reads it back.
 */
import { MAX_QUERY_LENGTH } from "@shared/visibility-report";
import { defaultSearches, queryKind, uniqueQueries, type QueryKind } from "@shared/search-setup";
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
 * Seltz list prices in USD, read from https://docs.seltz.ai/pricing on 2026-12-06: a search
 * costs the same however many results it returns; a page read is billed per URL. The docs
 * say $1 per 1,000 page reads and the marketing page says $10; the higher figure is used so
 * the estimate never undersells.
 */
export const SELTZ_PRICE_USD = { search: 0.005, pageRead: 0.01 } as const;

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
  /** One search per query, plus one to see whether the site is in the index at all. */
  searches: number;
  pageReads: number;
  /** Seltz credit. */
  usd: number;
  /** DataForSEO credit, in total: Google and ChatGPT for every search. */
  dataForSeoUsd: number;
}

export function estimateCost(queryCount: number): CheckCost {
  const searches = queryCount + 1;
  const pageReads = 1;
  return {
    searches,
    pageReads,
    usd: searches * SELTZ_PRICE_USD.search + pageReads * SELTZ_PRICE_USD.pageRead,
    dataForSeoUsd: queryCount * (DATAFORSEO_PRICE_USD.googleTwentyResults + DATAFORSEO_PRICE_USD.chatGpt),
  };
}
