/**
 * @file server/shared/visibility-steps.ts
 * @description How an assistant measures a website in Google, ChatGPT and its own web search, and
 * reads the pages that matter, as
 * one copy for both prompts that ask for it: the check the owner sends from the editor
 * (`src/lib/editor/seo/visibility-prompt.ts`) and the connector's one-go run
 * (`server/web/mcp/improve.ts`). Each function returns one step's text, without its number. The
 * parameters were tried against the live DataForSEO tools on 2026-12-09 (docs/claude-connector.md
 * lists what they really return): Google's own `url` is an opaque redirect, so addresses are read
 * from `breadcrumb`, and two result pages are asked for. Also here: the country a site's searches
 * come from. Browser-safe, no dependencies; allow-listed for the editor in `eslint.config.js`.
 */

/** Countries the searches can be made from (ISO 3166-1 alpha-2), the editor's customers first. */
export const SEARCH_COUNTRIES = [
  "ES", "GB", "IE", "US", "FR", "PT", "IT", "DE", "NL", "BE", "CH", "AT", "DK", "SE", "NO", "PL",
  "MX", "AR", "CO", "CL", "PE", "BR", "CA", "AU",
] as const;

const COUNTRY_OF_LANGUAGE: Record<string, string> = {
  es: "ES", ca: "ES", eu: "ES", gl: "ES", en: "GB", fr: "FR", pt: "PT", it: "IT", de: "DE", nl: "NL", da: "DK", sv: "SE", no: "NO", nb: "NO", nn: "NO", pl: "PL",
};

/** The country a site's searches default to, from its language; Spain when the language says nothing. */
export function defaultCountry(language: string): string {
  const code = language.toLowerCase();
  // A regional language names its country ("pt-BR" → Brazil); otherwise the language's usual country.
  const region = /^[a-z]{2,3}-([a-z]{2})$/.exec(code)?.[1]?.toUpperCase();
  if (region && (SEARCH_COUNTRIES as readonly string[]).includes(region)) return region;
  return COUNTRY_OF_LANGUAGE[code.split("-")[0] ?? ""] ?? "ES";
}

/** English name of a country code, as DataForSEO names countries ("ES" → "Spain"). */
export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** What a report may hold, whichever prompt asked for it. */
export const REPORTING_RULE =
  "Report only what the tools return. Copy each URL without its query string (from `?`) and fragment (from `#`), otherwise exactly, and cut any URL longer than 200 characters at 200 (this keeps the whole answer far below the editor's size limit). If a search returns nothing, its list is empty. If a call fails, leave that search's part out (`google`, `chat_gpt` or `claude`) instead of writing an empty list. Never guess a rank.";

export interface StepContext {
  /** The site's domain, without "www.". */
  domain: string;
  /** The site's language code, as the tools take it ("es"). */
  language: string;
  /** Which searches the step runs, in the prompt's words ("each line of step 2"). */
  searches: string;
  /** One of those searches, in the prompt's words ("the line"). */
  search: string;
}

export function googleStep({ domain, language, searches, search, place }: StepContext & { place: string }): string {
  return `Google: for ${searches}, DataForSEO \`serp_organic_live_advanced\` with search_engine "google", keyword = ${search} exactly, location_name = ${place}, language_code ${JSON.stringify(language)}, depth 20, max_crawl_pages 2, device "desktop", resolve_poisoned_results false, resolve_goto_urls false. Google hides each result's \`url\` behind a google.com/goto link, so never copy \`url\`: for every item of type "organic", in rank order, write the address shown in its \`breadcrumb\`, with " › " turned into "/" and cut at the first "…" or "..." ("https://example.com › clases › ..." becomes "https://example.com/clases"). When the breadcrumb is not an address, write the site named in \`website_name\` (for example "https://www.facebook.com"), or "unknown", so that every result keeps its position. If an item of type "ai_overview" is there with its references loaded, the AI Overview was shown: copy the URLs of its references, at most 10 (every URL on ${domain} first). If it is there but its references are not loaded (for example it is marked asynchronous), leave \`ai_overview\` out for that search. If there is no such item, it was not shown.`;
}

export function chatGptStep({ domain, language, searches, search, country }: StepContext & { country: string }): string {
  return `ChatGPT: for ${searches}, DataForSEO \`ai_optimization_chat_gpt_scraper\` with keyword = ${search} exactly, location_name ${country}, language_code ${JSON.stringify(language)}, force_web_search true. Copy the URLs of the sources ChatGPT cites (the \`sources\` of each item, and the \`url\` of each business in a "chat_gpt_local_businesses" item), at most 10 (every URL on ${domain} first). If it gave no answer, "answered" is false.`;
}

export function claudeStep({ domain, searches }: Pick<StepContext, "domain" | "searches">): string {
  return `Claude: for ${searches}, answer it yourself as you would answer a person who asked it, using your own web search (not Seltz, not DataForSEO). Copy the URLs you would cite in that answer, at most 10 (every URL on ${domain} first). Do not favour the site: answer as if you had never seen this check.`;
}

/** Pages read in one check with Seltz `fetch`, which bills per page: the home page and the best of the others. */
export const PAGES_READ = 3;

/**
 * Reading pages, the only use of Seltz (owner decision 2026-12-09): `fetch` bills per page read and
 * costs less than its `search`, which looks in Seltz's own index and says nothing about Google.
 * Tried live on 2026-12-09: it returns a page's text as Markdown, as an assistant reads it.
 */
export function readPagesStep({ homeUrl }: { homeUrl: string }): string {
  return `The pages: one Seltz \`fetch\` call with at most ${String(PAGES_READ)} URLs together: ${homeUrl} and the ${String(PAGES_READ - 1)} pages of other businesses that rank highest in Google for the searches without the business name (without Google results, the ones your own web search finds). Never a directory, a review, ticket or marketplace site, or a social network; fewer pages is fine. When Google showed only part of a page's address, use that site's home page. Read ${homeUrl} the way an assistant would: count the words of its text, and list up to 6 facts a new customer would ask for that it does not state (for example prices, opening hours, who works there, how to book, the area served). Read the others only to learn what their title, headings and opening lines say that this website could truthfully say too. Without Seltz, read the same pages with your own web fetch.`;
}

/**
 * How long a run Claude picked up counts as still going. After this without an answer it did not
 * finish (a closed chat, a limit): the panel says so, and a new run may replace it unasked.
 */
export const RUN_MAX_MS = 30 * 60_000;
