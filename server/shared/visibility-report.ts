/**
 * @file server/shared/visibility-report.ts
 * @description The `sdc-visibility/1` result of measuring how people find a website, as one schema
 * for both sides: the Claude connector (`server/web/mcp`) accepts a submitted one with it and the
 * editor reads the stored one with it (`src/lib/editor/seo/visibility-report.ts`), so the two can
 * never disagree about what a valid result is. Claude only writes down what its searches returned
 * (Google's result addresses in rank order and its AI Overview, the sources ChatGPT and Claude
 * cite) and what it read on the home page; places and the score are computed by the editor. Each
 * source is optional, so a run where a tool was not available still reads. Keys that older results
 * carry and the schema no longer names are dropped on reading. Depends on zod only: browser-safe,
 * allow-listed for the editor in `eslint.config.js` (`EDITOR_SHARED_MODULES`), not shipped in
 * exported sites.
 */
import { z } from "zod";

export const REPORT_SCHEMA_ID = "sdc-visibility/1";

/** Longest search a result may carry. */
const MAX_QUERY_LENGTH = 300;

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
