/**
 * @file server/shared/visibility-report.ts
 * @description The `sdc-visibility/1` answer of a Search & AI visibility check, as one schema for
 * both sides: the editor reads a pasted answer with it (`src/lib/editor/seo/visibility-report.ts`)
 * and the Claude connector (`server/web/mcp`) accepts a submitted one with it, so the two can never
 * disagree about what a valid answer is. The assistant only transcribes what its searches returned
 * (result URLs in rank order, which of them are about the business, what it could read on the home
 * page, which crawlers robots.txt blocks) and proposes changes; ranks and the score are computed by
 * the editor from this data. Per search, `results` are Seltz's index (searched until 2026-12-09); the
 * optional `google`, `chat_gpt` and `claude` parts add Google's ranking and Google's AI Overview
 * (DataForSEO), ChatGPT's answer (DataForSEO) and Claude's own web search. They are optional, so
 * an answer without them (an older one, or one where those tools were not available) still reads. Depends on zod only: browser-safe, allow-listed for the editor in
 * `eslint.config.js` (`EDITOR_SHARED_MODULES`), not shipped in exported sites.
 */
import { z } from "zod";

export const REPORT_SCHEMA_ID = "sdc-visibility/1";

/** Longest search an answer may carry; the editor refuses to send a longer one (`visibility-queries.ts`). */
export const MAX_QUERY_LENGTH = 300;

const urlList = z.array(z.string().min(1).max(2048)).max(60);

/** The sources an AI assistant cited in its answer to one search. */
const aiAnswer = z.object({
  /** False when the assistant gave no answer (the tool failed or was not available). */
  answered: z.boolean(),
  /** URLs of the sources cited in the answer, in the order given. */
  cited: urlList.default([]),
});

export const visibilityReportSchema = z.object({
  schema: z.literal(REPORT_SCHEMA_ID),
  /** The site the check was run for; must be the page's own site. */
  site: z.string().min(1).max(2048),
  checked_at: z.string().min(1).max(40),
  /** The place Google was searched from, as DataForSEO names it (e.g. "Madrid,Community of Madrid,Spain"). */
  google_location: z.string().max(200).optional(),
  /**
   * False since the check stopped searching Seltz's index (2026-12-09): `index` and each search's
   * `results` are empty because nothing was asked, not because nothing was found. Absent on older answers.
   */
  agent_index_checked: z.boolean().optional(),
  /** A search limited to the site's own domain: what the index holds of it. */
  index: z.object({
    results: urlList,
    newest_fetched_at: z.string().max(40).nullish(),
  }),
  queries: z
    .array(
      z.object({
        query: z.string().min(1).max(MAX_QUERY_LENGTH),
        /**
         * Whether it names the business ("brand") or is what a stranger types ("keyword"), as chosen
         * when it was measured. Without it the editor works it out from the business name, which
         * goes wrong on a site named only by its headline once that headline is rewritten.
         */
        kind: z.enum(["brand", "keyword"]).optional(),
        /** Result URLs in rank order: position 1 first. */
        results: urlList,
        /** 1-based ranks of results on OTHER sites that are about this business. */
        about_us: z.array(z.number().int().positive()).max(60).default([]),
        /** Google for the site's place (DataForSEO): organic result URLs in rank order, and its AI Overview. */
        google: z
          .object({
            results: urlList,
            ai_overview: z.object({ shown: z.boolean(), cited: urlList.default([]) }).optional(),
          })
          .optional(),
        /** ChatGPT answering the search with web search on (DataForSEO). */
        chat_gpt: aiAnswer.optional(),
        /** Claude answering the search with its own web search. */
        claude: aiAnswer.optional(),
      }),
    )
    .max(20),
  /** What the assistant could read when it fetched the home page. */
  agent_view: z
    .object({
      fetched: z.boolean(),
      words: z.number().nonnegative().optional(),
      /** Facts a customer would ask for that the page does not state. */
      missing: z.array(z.string().max(200)).max(12).default([]),
    })
    .optional(),
  crawlers: z
    .object({
      checked: z.boolean(),
      blocked: z.array(z.string().max(80)).max(80).default([]),
    })
    .optional(),
  changes: z
    .array(
      z.object({
        target: z.string().min(1).max(200),
        value: z.string().max(2000).optional(),
        title: z.string().max(200).optional(),
        reason: z.string().max(600).default(""),
      }),
    )
    .max(20)
    .default([]),
  summary: z.string().max(2000).default(""),
});

export type VisibilityReport = z.infer<typeof visibilityReportSchema>;
export type ReportChange = VisibilityReport["changes"][number];

/**
 * Which site an address is: its host (as `hostOf`) and its path without a trailing slash, so two
 * sites under one host (`example.org/a`, `example.org/b`) are told apart and `www.` or a final
 * slash do not matter. "" when it does not parse.
 */
export function siteKeyOf(url: string): string {
  const host = hostOf(url);
  if (!host) return "";
  const path = new URL(url).pathname.replace(/\/+$/, "");
  return `${host}${path}`;
}

/** Host of a URL, lower-cased and without a leading "www."; "" when it does not parse. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}
