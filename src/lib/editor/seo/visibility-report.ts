/**
 * @file visibility-report.ts
 * @description The paid half of the Search & AI visibility check, as data. The assistant
 * (Claude, with DataForSEO and Seltz) only transcribes what the searches returned, in the
 * `sdc-visibility/1` JSON shape below: result URLs in rank order, which of them are about the
 * business, what it could read on the home page, which crawlers robots.txt blocks, and its
 * proposed changes. Everything derived from that is computed here with fixed rules, so the
 * same answer always gives the same score: the site's rank per search, who shows up instead,
 * and the 0-100 visibility score. `parseVisibilityReport` reads a pasted answer (it finds the
 * JSON block inside the surrounding prose) and rejects anything that is not that shape.
 */
import { REPORT_SCHEMA_ID, siteKeyOf, visibilityReportSchema, type ReportChange, type VisibilityReport } from "@shared/visibility-report";
import { hostOf } from "./text-utils";
import { queryKind, type QueryKind } from "./visibility-queries";

// One schema for the editor and the Claude connector: see server/shared/visibility-report.ts.
export { REPORT_SCHEMA_ID, siteKeyOf, visibilityReportSchema };
export type { ReportChange, VisibilityReport };

export type ParseResult =
  | { ok: true; report: VisibilityReport }
  | { ok: false; problem: "empty" | "no-json" | "bad-json" | "bad-shape"; details: string[] };

/** The JSON object inside a pasted answer: the last fenced block, else the outermost braces. */
function extractJson(text: string): string | null {
  const fenced = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)]
    .map((match) => (match[1] ?? "").trim())
    .filter((block) => block.startsWith("{"));
  const lastFenced = fenced.at(-1);
  if (lastFenced) return lastFenced;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  return start >= 0 && end > start ? text.slice(start, end + 1) : null;
}

export function parseVisibilityReport(text: string): ParseResult {
  if (!text.trim()) return { ok: false, problem: "empty", details: [] };
  const json = extractJson(text);
  if (json === null) return { ok: false, problem: "no-json", details: [] };
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch (error) {
    return { ok: false, problem: "bad-json", details: [error instanceof Error ? error.message : String(error)] };
  }
  const parsed = visibilityReportSchema.safeParse(data);
  if (!parsed.success) {
    return {
      ok: false,
      problem: "bad-shape",
      details: parsed.error.issues.slice(0, 5).map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`),
    };
  }
  return { ok: true, report: parsed.data };
}

/**
 * Crawlers that fetch pages to answer a question or to build a search index. Blocking one
 * hides the site from that search engine or assistant.
 */
export const ANSWER_BOTS = [
  "Googlebot",
  "Bingbot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Applebot",
] as const;

/** Crawlers that collect pages to train models. Blocking one is a choice, not a fault. */
export const TRAINING_BOTS = [
  "GPTBot",
  "ClaudeBot",
  "Google-Extended",
  "CCBot",
  "Applebot-Extended",
  "meta-externalagent",
  "Amazonbot",
  "Bytespider",
] as const;

export const CRAWLERS_TO_CHECK: readonly string[] = [...ANSWER_BOTS, ...TRAINING_BOTS];

export interface QueryOutcome {
  query: string;
  kind: QueryKind;
  /** How many results the search returned. */
  checked: number;
  /** 1-based position of the site's first result; null when it is not among them. */
  ownRank: number | null;
  ownUrl: string | null;
  /** Results on other sites that are about this business. */
  mentions: { rank: number; url: string; host: string }[];
  /** Google for the site's place; null when the answer has no Google results for this search. */
  google: { checked: number; ownRank: number | null } | null;
  /** Google's AI Overview: whether one was shown and whether it cites the site; null when not reported. */
  aiOverview: AiCitation | null;
  /** ChatGPT's answer; null when not reported. */
  chatGpt: AiCitation | null;
  /** Claude's own answer; null when not reported. */
  claude: AiCitation | null;
}

/** One AI answer to a search: whether there was one (an AI Overview may not be shown) and whether it cites the site. */
export interface AiCitation {
  answered: boolean;
  citesUs: boolean;
}

export interface Competitor {
  host: string;
  /** In how many first-page results of the keyword searches this site appears. */
  appearances: number;
  bestRank: number;
}

export interface ScorePart {
  points: number;
  /** 0 when the answer carried nothing to grade this part on. */
  max: number;
}

export interface VisibilityOutcome {
  /** False when the answer was made for a different site than this page's. */
  siteMatches: boolean;
  /** True only for answers from before 2026-12-09, when the check also searched Seltz's own index. */
  indexChecked: boolean;
  /** Pages of the site the index holds. */
  indexedPages: number;
  queries: QueryOutcome[];
  competitors: Competitor[];
  /** 0-100 across the parts that could be graded. */
  score: number;
  parts: { index: ScorePart; brand: ScorePart; keywords: ScorePart; reading: ScorePart; google: ScorePart; ai: ScorePart };
  blockedAnswerBots: string[];
  blockedOtherBots: string[];
}

const TOP_RANK = 3;
const FIRST_PAGE = 10;
const COMPETITORS_SHOWN = 5;
/**
 * Until 2026-12-09 the check also searched Seltz's index (index, name, keywords); the rest
 * is the readable page, Google's ranking and whether AI answers (Google's AI Overview, ChatGPT,
 * Claude) cite the site.
 * A part the answer carries no data for is left out, and the score is scaled to what was graded.
 */
const MAX_POINTS = { index: 10, brand: 10, keywords: 20, reading: 10, google: 25, ai: 25 } as const;
/** Google results counted as the first two pages. */
const SECOND_PAGE = 20;

/** The site a result must belong to: its domain and its path ("" at the root). */
interface OwnSite {
  domain: string;
  path: string;
}

/** A result is the site's own when its host is the domain (or a sub-domain) and it lies inside the site's path. */
function isOwn(url: string, own: OwnSite): boolean {
  if (!own.domain) return false;
  const host = hostOf(url);
  if (host !== own.domain && !host.endsWith(`.${own.domain}`)) return false;
  if (!own.path) return true;
  // A sibling site under the same host (example.org/other) is not this one.
  const path = siteKeyOf(url).slice(host.length);
  return path === own.path || path.startsWith(`${own.path}/`);
}

function citation(answer: { answered: boolean; cited: string[] } | undefined, own: OwnSite): AiCitation | null {
  if (!answer) return null;
  return { answered: answer.answered, citesUs: answer.answered && answer.cited.some((url) => isOwn(url, own)) };
}

/**
 * Google's results, or undefined when they are only google.com redirect links: those hide which
 * sites ranked, so the site would wrongly show as absent.
 */
function usableGoogle(google: VisibilityReport["queries"][number]["google"]): VisibilityReport["queries"][number]["google"] {
  if (!google || google.results.length === 0) return google;
  return google.results.every((url) => /^google\.[a-z.]+$/.test(hostOf(url))) ? undefined : google;
}

/** A search's kind as noted when it was measured, else worked out from the business name. */
function kindOf(entry: VisibilityReport["queries"][number], name: string): QueryKind {
  return entry.kind ?? queryKind(entry.query, name);
}

function queryOutcome(entry: VisibilityReport["queries"][number], own: OwnSite, name: string): QueryOutcome {
  const ownIndex = entry.results.findIndex((url) => isOwn(url, own));
  const google = usableGoogle(entry.google);
  const googleIndex = google ? google.results.findIndex((url) => isOwn(url, own)) : -1;
  const overview = entry.google?.ai_overview;
  const mentions = [...new Set(entry.about_us)]
    .sort((a, b) => a - b)
    .flatMap((rank) => {
      const url = entry.results[rank - 1];
      return url && !isOwn(url, own) ? [{ rank, url, host: hostOf(url) }] : [];
    });
  return {
    query: entry.query,
    kind: kindOf(entry, name),
    checked: entry.results.length,
    ownRank: ownIndex >= 0 ? ownIndex + 1 : null,
    ownUrl: ownIndex >= 0 ? (entry.results[ownIndex] ?? null) : null,
    mentions,
    google: google ? { checked: google.results.length, ownRank: googleIndex >= 0 ? googleIndex + 1 : null } : null,
    aiOverview: overview ? citation({ answered: overview.shown, cited: overview.cited }, own) : null,
    chatGpt: citation(entry.chat_gpt, own),
    claude: citation(entry.claude, own),
  };
}

/**
 * How well one search went, 0-1: the site in the top three, on the first page, further down,
 * absent but described by another site on the first page, or nowhere.
 */
export function rankFraction(outcome: QueryOutcome): number {
  if (outcome.ownRank !== null) {
    return outcome.ownRank <= TOP_RANK ? 1 : outcome.ownRank <= FIRST_PAGE ? 0.7 : 0.4;
  }
  return outcome.mentions.some((mention) => mention.rank <= FIRST_PAGE) ? 0.25 : 0;
}

function competitorsOf(report: VisibilityReport, own: OwnSite, name: string): Competitor[] {
  const byHost = new Map<string, Competitor>();
  // The first page of every keyword search, in Seltz and in Google: who people see instead.
  const pages = report.queries
    .filter((entry) => kindOf(entry, name) === "keyword")
    .flatMap((entry) => [entry.results, usableGoogle(entry.google)?.results ?? []]);
  for (const results of pages) {
    results.slice(0, FIRST_PAGE).forEach((url, index) => {
      const host = hostOf(url);
      if (!host || isOwn(url, own)) return;
      const known = byHost.get(host);
      if (known) {
        known.appearances += 1;
        known.bestRank = Math.min(known.bestRank, index + 1);
      } else {
        byHost.set(host, { host, appearances: 1, bestRank: index + 1 });
      }
    });
  }
  return [...byHost.values()]
    .sort((a, b) => b.appearances - a.appearances || a.bestRank - b.bestRank || a.host.localeCompare(b.host))
    .slice(0, COMPETITORS_SHOWN);
}

function readingPart(view: VisibilityReport["agent_view"]): ScorePart {
  if (!view) return { points: 0, max: 0 };
  if (!view.fetched) return { points: 0, max: MAX_POINTS.reading };
  const words = view.words ?? 0;
  const forText = words >= 250 ? 6 : words >= 120 ? 4 : words > 0 ? 2 : 0;
  const forFacts = view.missing.length <= 1 ? 4 : view.missing.length <= 3 ? 2 : 0;
  return { points: forText + forFacts, max: MAX_POINTS.reading };
}

/** Google: how high the site ranks for each search Google was asked, averaged (top 3, first page, second page). */
function googlePart(queries: QueryOutcome[]): ScorePart {
  const asked = queries.flatMap((query) => (query.google ? [query.google] : []));
  if (asked.length === 0) return { points: 0, max: 0 };
  const fraction = (rank: number | null) =>
    rank === null ? 0 : rank <= TOP_RANK ? 1 : rank <= FIRST_PAGE ? 0.7 : rank <= SECOND_PAGE ? 0.4 : 0.1;
  const average = asked.reduce((sum, google) => sum + fraction(google.ownRank), 0) / asked.length;
  return { points: Math.round(average * MAX_POINTS.google), max: MAX_POINTS.google };
}

/** AI answers: the share of answers given (AI Overviews shown, ChatGPT, Claude) that cite the site. */
function aiPart(queries: QueryOutcome[]): ScorePart {
  const reported = queries.flatMap((query) => [query.aiOverview, query.chatGpt, query.claude]).filter((answer) => answer !== null);
  if (reported.length === 0) return { points: 0, max: 0 };
  const answered = reported.filter((answer) => answer.answered);
  // No AI gave an answer (no AI Overview shown, the tools failed): nothing to grade, so left out.
  if (answered.length === 0) return { points: 0, max: 0 };
  const citing = answered.filter((answer) => answer.citesUs).length;
  return { points: Math.round((citing / answered.length) * MAX_POINTS.ai), max: MAX_POINTS.ai };
}

/** In how many of the searches that were asked a source shows the site; null when it was not asked. */
export interface FoundCount {
  found: number;
  asked: number;
}

/**
 * The result in one breath: for how many of the searches a new customer types (never the ones
 * with the business name) the site is on Google's first page, and is a source of ChatGPT's and
 * Claude's answers.
 */
export function foundByNewCustomers(outcome: VisibilityOutcome): { google: FoundCount | null; chatGpt: FoundCount | null; claude: FoundCount | null } {
  const searches = outcome.queries.filter((query) => query.kind === "keyword");
  const count = (hits: (boolean | null)[]): FoundCount | null => {
    const asked = hits.filter((hit) => hit !== null);
    return asked.length > 0 ? { found: asked.filter(Boolean).length, asked: asked.length } : null;
  };
  const cites = (answer: AiCitation | null) => (answer?.answered ? answer.citesUs : null);
  return {
    google: count(searches.map(({ google }) => (google ? google.ownRank !== null && google.ownRank <= FIRST_PAGE : null))),
    chatGpt: count(searches.map((query) => cites(query.chatGpt))),
    claude: count(searches.map((query) => cites(query.claude))),
  };
}

/**
 * Everything the panel shows, derived from the transcribed answer with fixed rules.
 * @param site the page's own site: `baseUrl` (its address, path included), `domain` (its host
 * without "www.") and `name`
 */
export function evaluateReport(report: VisibilityReport, site: { baseUrl: string; domain: string; name: string }): VisibilityOutcome {
  const { domain, name } = site;
  const ownSite = siteKeyOf(site.baseUrl);
  const own: OwnSite = { domain, path: ownSite.slice(hostOf(site.baseUrl).length) };
  const queries = report.queries.map((entry) => queryOutcome(entry, own, name));
  const brandQueries = queries.filter((query) => query.kind === "brand");
  const keywordQueries = queries.filter((query) => query.kind === "keyword");
  const indexChecked = report.agent_index_checked !== false;
  const indexedPages = new Set(report.index.results.filter((url) => isOwn(url, own))).size;

  const parts = {
    index: {
      points: indexedPages >= 3 ? MAX_POINTS.index : indexedPages >= 1 ? MAX_POINTS.index / 2 : 0,
      max: indexChecked ? MAX_POINTS.index : 0,
    },
    brand: {
      points: Math.round(Math.max(0, ...brandQueries.map(rankFraction)) * MAX_POINTS.brand),
      max: indexChecked && brandQueries.length > 0 ? MAX_POINTS.brand : 0,
    },
    keywords: {
      points:
        keywordQueries.length > 0
          ? Math.round(
              (keywordQueries.reduce((sum, query) => sum + rankFraction(query), 0) / keywordQueries.length) *
                MAX_POINTS.keywords,
            )
          : 0,
      max: indexChecked && keywordQueries.length > 0 ? MAX_POINTS.keywords : 0,
    },
    reading: readingPart(report.agent_view),
    google: googlePart(queries),
    ai: aiPart(queries),
  };
  const graded = Object.values(parts);
  const max = graded.reduce((sum, part) => sum + part.max, 0);
  const points = graded.reduce((sum, part) => sum + (part.max > 0 ? part.points : 0), 0);

  const answerBots = new Set(ANSWER_BOTS.map((bot) => bot.toLowerCase()));
  const blocked = [...new Set(report.crawlers?.checked ? report.crawlers.blocked : [])];

  return {
    // The same site: same host and same path, so a report for another site under this host never matches.
    siteMatches: ownSite !== "" && siteKeyOf(report.site) === ownSite,
    indexChecked,
    indexedPages,
    queries,
    competitors: competitorsOf(report, own, name),
    score: max > 0 ? Math.round((points / max) * 100) : 0,
    parts,
    blockedAnswerBots: blocked.filter((bot) => answerBots.has(bot.toLowerCase())),
    blockedOtherBots: blocked.filter((bot) => !answerBots.has(bot.toLowerCase())),
  };
}
