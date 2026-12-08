/**
 * @file server/web/mcp/tools.ts
 * @description The tools Claude gets from the editor's connector. Each one runs with the signed-in
 * person's own token through a user-scoped Supabase client, so row-level security decides what it
 * can see and store: a website the person cannot edit does not exist for these tools.
 *
 * Today the tools cover the Search & AI visibility check (Analytics tab):
 * - `list_pages`: the websites the person can edit;
 * - `get_visibility_check`: the check the owner prepared in the editor (the prompt naming the
 *   exact searches to run), while it is waiting for an answer. It is found by the site's address
 *   (what the owner says: "run the check for example.com"), by the website's id or slug, or with
 *   no argument when exactly one check is waiting;
 * - `submit_visibility_report`: store the answer (the `sdc-visibility/1` shape shared with the
 *   editor); the editor computes the score and offers each proposed change with an Apply button.
 * - `get_search_setup` / `submit_search_setup`: the free review that comes first. The site name,
 *   focus keyword and other search phrases decide which searches the paid check runs, so Claude
 *   reviews them from the site's own facts (no search calls) and stores a proposal the editor
 *   shows with an Apply button per field (`search-setup.ts`). Any editor of the website may ask:
 *   the brief is written here, not by a person, and the proposal is data.
 * Nothing here edits a page: a result only proposes changes, and the owner applies them.
 *
 * A check's prompt is instructions for the assistant, so a check is handed out only to the person
 * whose own editor prepared it (`requested_by`), and only that person can answer it. Without that,
 * a co-editor of a website could put instructions into the owner's assistant. The database holds
 * the same line (`page_visibility_checks` policies, `answer_page_visibility_check`).
 * Tools that edit a page belong here too when they come, registered the same way.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { getLogger } from "../../shared/logger.js";
import { toPlainText } from "../../shared/plain-text.js";
import { isUuid } from "../../shared/uuid.js";
import { hostOf, siteKeyOf, visibilityReportSchema, type VisibilityReport } from "../../shared/visibility-report.js";
import { searchSetupProposalSchema, type SearchSetupProposal } from "../../shared/search-setup.js";
import { normalizeSiteBaseUrl } from "../../shared/site-base-url.js";
import { buildSearchSetupBrief, checkProposal, readSetupFacts } from "./search-setup.js";

const QUERY_TIMEOUT_MS = 15_000;
const PAGES_LISTED = 100;
/** How many of the person's checks are looked through to find one by its site or the one that waits. */
const CHECKS_SCANNED = 200;
/** How many of the person's websites under one host are looked through to find one by its address. */
const SITES_SCANNED = 50;
/** Postgres `insufficient_privilege`: row-level security refused the write. */
const NOT_ALLOWED = "42501";
/** Postgres `no_data_found`: what `answer_page_visibility_check` raises when no check is there to answer. */
const NO_CHECK_REQUESTED = "P0002";

const WHERE_TO_PREPARE =
  "Ask them to open the website in the editor, go to the Analytics tab, open “Search & AI visibility” and press “Send to Claude”. Then call this tool again.";
const OWNER_CHOOSES = "Only the website's owner can choose the searches, because each one is paid.";

interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

const say = (text: string): ToolResult => ({ content: [{ type: "text", text }] });
const fail = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });

const pageRowSchema = z.object({
  id: z.string(),
  slug: z.string(),
  status: z.string().nullish(),
  updated_at: z.string().nullish(),
  title: z.string().nullish(),
});

const checkRowSchema = z.object({
  site: z.string(),
  prompt: z.string(),
  requested_at: z.string(),
  answered_at: z.string().nullable(),
  /** Who prepared the check; null once that account is gone. */
  requested_by: z.string().nullable(),
  /** Names this request; an answer must carry it, so an answer to an earlier request is refused. */
  request_id: z.string(),
});

const listedCheckSchema = checkRowSchema.extend({ page_id: z.string() });

type CheckRow = z.infer<typeof checkRowSchema>;
type ListedCheck = z.infer<typeof listedCheckSchema>;
type Lookup<T> = { ok: true; value: T } | { ok: false; unavailable: boolean };

function timeout(): AbortSignal {
  return AbortSignal.timeout(QUERY_TIMEOUT_MS);
}

/** The website with this id or slug, if the person can open it. */
async function findPage(client: SupabaseClient, page: string): Promise<Lookup<z.infer<typeof pageRowSchema>>> {
  const { data, error } = await client
    .from("pages_v2")
    .select("id, slug")
    .eq(isUuid(page) ? "id" : "slug", page)
    .abortSignal(timeout())
    .maybeSingle();
  if (error) return { ok: false, unavailable: true };
  const row = pageRowSchema.safeParse(data);
  return row.success ? { ok: true, value: row.data } : { ok: false, unavailable: false };
}

/** The check prepared for a website, if there is one the person may see. */
async function findCheck(client: SupabaseClient, pageId: string): Promise<Lookup<CheckRow>> {
  const { data, error } = await client
    .from("page_visibility_checks")
    .select("site, prompt, requested_at, answered_at, requested_by, request_id")
    .eq("page_id", pageId)
    .abortSignal(timeout())
    .maybeSingle();
  if (error) return { ok: false, unavailable: true };
  const row = checkRowSchema.safeParse(data);
  return row.success ? { ok: true, value: row.data } : { ok: false, unavailable: false };
}

/**
 * The checks this person prepared, newest request first. A check prepared by someone else is
 * never among them, even for a website the person can edit: see the file header.
 */
async function ownChecks(client: SupabaseClient, userId: string): Promise<ListedCheck[] | null> {
  const { data, error } = await client
    .from("page_visibility_checks")
    .select("page_id, site, prompt, requested_at, answered_at, requested_by, request_id")
    .eq("requested_by", userId)
    .order("requested_at", { ascending: false })
    .limit(CHECKS_SCANNED)
    .abortSignal(timeout());
  if (error) return null;
  const rows = z.array(listedCheckSchema).safeParse(data);
  return rows.success ? rows.data : null;
}

/** A check is waiting until an answer newer than the request is stored (both clocks are the database's). */
function isWaiting(check: CheckRow): boolean {
  return check.answered_at === null || Date.parse(check.answered_at) < Date.parse(check.requested_at);
}

/**
 * The host a person means by "example.com", "www.example.com" or a whole address; "" when the
 * text is not a site address (an id or a slug has no dot).
 */
function hostOfAddress(text: string): string {
  const host = hostOf(asAddress(text));
  return host.includes(".") ? host : "";
}

/** What a person typed as a full address ("example.com/school" → "https://example.com/school"). */
function asAddress(text: string): string {
  return /^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`;
}

/**
 * Hand Claude a waiting check's instructions, and stamp the check as picked up so the editor's
 * panel can say Claude is running it. A failed stamp does not hold the check back: the panel then
 * keeps saying it waits, which is still true from its side.
 */
async function handOut(client: SupabaseClient, pageId: string, check: CheckRow): Promise<ToolResult> {
  const { error } = await client
    .rpc("pick_up_page_visibility_check", { p_page_id: pageId, p_request_id: check.request_id })
    .abortSignal(timeout());
  if (error) getLogger().warn({ pageId }, "mcp connector could not mark a visibility check as picked up");
  return say(check.prompt);
}

/** The answer for one check: its instructions while it waits, otherwise when it was answered. */
async function checkAnswer(client: SupabaseClient, pageId: string, check: CheckRow, name: string): Promise<ToolResult> {
  if (isWaiting(check)) return handOut(client, pageId, check);
  return say(`The last visibility check for ${name} was already answered on ${check.answered_at ?? ""}. To run a new one, the owner prepares it again. ${WHERE_TO_PREPARE}`);
}

const UNAVAILABLE = "The editor could not be reached just now. Try again in a moment.";
const NO_SUCH_PAGE = "No website with that id or slug is open to this account. Call list_pages to see the websites it can edit.";
const NO_SITE_PREFIX = "No website with the address";
const NOT_EDITABLE = "This account cannot edit that website, so the proposal was not stored.";
const PREPARED_BY_ANOTHER = "was prepared by another person, and a check can only be run by the person who prepared it.";

/** A fixed code for a failed tool call's message, for the logs. */
function failureCode(message: string): string {
  if (message === UNAVAILABLE) return "unavailable";
  if (message === NO_SUCH_PAGE) return "no-such-page";
  if (message.includes(PREPARED_BY_ANOTHER)) return "not-the-askers-check";
  if (message.startsWith("No visibility check")) return "no-check";
  if (message.startsWith("The owner has asked for a new check")) return "stale-check";
  if (message.startsWith("This result is for")) return "other-site";
  if (message.startsWith(NO_SITE_PREFIX)) return "no-such-site";
  if (message.includes("contain the business name") || message.includes("has no text") || message.includes("has no phrases") || message.includes("once written as")) return "bad-proposal";
  if (message === NOT_EDITABLE) return "not-editable";
  return "other";
}

/** No `page` given: the one check that waits, or what to do when none or several do. */
async function waitingCheck(client: SupabaseClient, userId: string): Promise<ToolResult> {
  const checks = await ownChecks(client, userId);
  if (!checks) return fail(UNAVAILABLE);
  const waiting = checks.filter(isWaiting);
  const [only] = waiting;
  if (!only) return say(`No visibility check is waiting for an answer. ${OWNER_CHOOSES} ${WHERE_TO_PREPARE}`);
  if (waiting.length === 1) return handOut(client, only.page_id, only);
  const sites = [...new Set(waiting.map((check) => siteKeyOf(check.site) || check.site))];
  return say(`${String(waiting.length)} visibility checks are waiting, for: ${sites.join(", ")}. Ask which one to run, then call this tool again with \`page\` set to that address.`);
}

/**
 * `page` was a site address: the check this person prepared for that site. The answer is the same
 * for a site of another account and for one of the person's own sites without a check, so it
 * tells nobody which websites exist.
 */
async function checkOfSite(client: SupabaseClient, userId: string, typed: string): Promise<ToolResult> {
  const checks = await ownChecks(client, userId);
  if (!checks) return fail(UNAVAILABLE);
  const host = hostOfAddress(typed);
  const wanted = siteKeyOf(asAddress(typed));
  // A bare host ("example.org", no scheme and no slash) names every site under it. A full address,
  // even the root ("https://example.org/"), names the site it is in: the check whose site address
  // is that path or the longest one above it (a sub-page of a site).
  const bare = !typed.includes("/");
  const inside = (key: string) => wanted === key || wanted.startsWith(`${key}/`);
  const candidates = bare
    ? checks.filter((check) => hostOf(check.site) === host)
    : checks.filter((check) => inside(siteKeyOf(check.site)));
  const longest = Math.max(0, ...candidates.map((check) => siteKeyOf(check.site).length));
  const ofSite = bare ? candidates : candidates.filter((check) => siteKeyOf(check.site).length === longest);
  const sites = [...new Set(ofSite.map((check) => siteKeyOf(check.site)))];
  if (sites.length > 1) {
    const addresses = [...new Set(ofSite.map((check) => check.site))];
    return say(`This account has checks for several sites under ${host}: ${addresses.join(", ")}. Ask which one to run, then call this tool again with \`page\` set to that full address.`);
  }
  const check = ofSite.find(isWaiting) ?? ofSite[0];
  if (check) return checkAnswer(client, check.page_id, check, siteKeyOf(check.site));
  return say(`No visibility check has been prepared for ${wanted} on this account. ${OWNER_CHOOSES} ${WHERE_TO_PREPARE}`);
}

type SiteLookup = { ok: true; pageId: string } | { ok: false; result: ToolResult };

/**
 * The website a person means by an address ("example.com", "https://example.com/school"): the one
 * whose site address (`canonical_url`) is that address or the longest one above it. A bare host
 * with several websites under it gets their addresses back, so Claude asks which.
 */
async function findPageBySite(client: SupabaseClient, typed: string): Promise<SiteLookup> {
  const host = hostOfAddress(typed);
  const { data, error } = await client
    .from("page_settings")
    .select("page_id, site:settings->>canonical_url")
    .ilike("settings->>canonical_url", `%${host}%`)
    .limit(SITES_SCANNED)
    .abortSignal(timeout());
  if (error) return { ok: false, result: fail(UNAVAILABLE) };
  const rows = z.array(z.object({ page_id: z.string(), site: z.string().nullable() })).safeParse(data);
  if (!rows.success) return { ok: false, result: fail(UNAVAILABLE) };
  // Saved addresses are read as the export reads them ("example.com" → https://example.com).
  const sites = rows.data.flatMap((row) => {
    const site = normalizeSiteBaseUrl(row.site);
    return site && hostOf(site) === host ? [{ pageId: row.page_id, site }] : [];
  });
  const wanted = siteKeyOf(asAddress(typed));
  const bare = !typed.includes("/");
  const inside = (key: string) => wanted === key || wanted.startsWith(`${key}/`);
  const candidates = bare ? sites : sites.filter((entry) => inside(siteKeyOf(entry.site)));
  const longest = Math.max(0, ...candidates.map((entry) => siteKeyOf(entry.site).length));
  const matches = bare ? candidates : candidates.filter((entry) => siteKeyOf(entry.site).length === longest);
  const [only] = matches;
  if (!only) return { ok: false, result: fail(`${NO_SITE_PREFIX} ${wanted || typed} is open to this account. Call list_pages and pass the website's id.`) };
  if (matches.length > 1) {
    return {
      ok: false,
      result: say(`Several websites of this account are under ${host}: ${matches.map((entry) => `${entry.site} (id ${entry.pageId})`).join(", ")}. Ask which one, then call this tool again with \`page\` set to its id.`),
    };
  }
  return { ok: true, pageId: only.pageId };
}

/** The search setup review brief for a website named by its id, slug or address. */
async function searchSetupBrief(client: SupabaseClient, typed: string): Promise<ToolResult> {
  const found = await findPage(client, typed);
  let pageId: string;
  if (found.ok) pageId = found.value.id;
  else if (found.unavailable) return fail(UNAVAILABLE);
  else if (hostOfAddress(typed)) {
    const bySite = await findPageBySite(client, typed);
    if (!bySite.ok) return bySite.result;
    pageId = bySite.pageId;
  } else return fail(NO_SUCH_PAGE);
  const facts = await readSetupFacts(client, pageId, timeout);
  if (!facts.ok) return fail(facts.unavailable ? UNAVAILABLE : NO_SUCH_PAGE);
  return say(buildSearchSetupBrief(facts.facts));
}

/** Store Claude's proposal for the editor, once it is clean and keeps the business name out of the phrases. */
async function storeSearchSetup(client: SupabaseClient, pageId: string, proposal: SearchSetupProposal): Promise<ToolResult> {
  const facts = await readSetupFacts(client, pageId, timeout);
  if (!facts.ok) return fail(facts.unavailable ? UNAVAILABLE : NO_SUCH_PAGE);
  const checked = checkProposal(proposal, facts.facts.name);
  if (!checked.ok) return fail(checked.message);
  const { error } = await client
    .rpc("propose_page_search_setup", { p_page_id: pageId, p_proposal: checked.proposal })
    .abortSignal(timeout());
  if (error) return fail((error as { code?: unknown }).code === NOT_ALLOWED ? NOT_EDITABLE : UNAVAILABLE);
  return say(
    "Stored. The owner now sees the proposal in the editor (Analytics tab, “Search & AI visibility”, Search setup), each field next to its current value with an Apply button. Nothing on the website was changed: applied fields still need Save and Publish, and then the owner can send the visibility check.",
  );
}

/**
 * @param client a Supabase client that acts with the signed-in person's own token
 * @param userId that person's id, as the token verifier read it from the same token
 */
export function registerConnectorTools(server: McpServer, client: SupabaseClient, userId: string): void {
  /**
   * One log line per tool call: which tool, for whom, and whether it failed with a fixed code
   * (`failureCode`). Never the arguments, the message Claude got (it can name sites) or a check's
   * instructions.
   */
  const logged = <A extends unknown[]>(tool: string, run: (...args: A) => Promise<ToolResult>) =>
    async (...args: A): Promise<ToolResult> => {
      const result = await run(...args);
      const failed = result.isError === true;
      getLogger().info(
        { tool, userId, failed, ...(failed ? { failure: failureCode(result.content.map((block) => block.text).join(" ")) } : {}) },
        "mcp tool call",
      );
      return result;
    };
  server.registerTool(
    "list_pages",
    {
      title: "List my websites",
      description:
        "Lists the websites the signed-in person can open in the Social Dance Central website editor, most recently changed first: id, slug, title and whether it is published. get_visibility_check takes a website's id or slug as `page`; submit_visibility_report takes the ids the check's instructions name.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    logged("list_pages", async (): Promise<ToolResult> => {
      const { data, error } = await client
        .from("pages_v2")
        .select("id, slug, status, updated_at, title:hero_content->>title")
        .order("updated_at", { ascending: false })
        .limit(PAGES_LISTED)
        .abortSignal(timeout());
      if (error) return fail(UNAVAILABLE);
      const rows = z.array(pageRowSchema).safeParse(data);
      if (!rows.success) return fail(UNAVAILABLE);
      if (rows.data.length === 0) return say("This account has no websites in the editor yet.");
      const pages = rows.data.map((row) => ({
        id: row.id,
        slug: row.slug,
        title: toPlainText(row.title),
        status: row.status ?? "draft",
        updated_at: row.updated_at ?? null,
      }));
      return say(JSON.stringify({ pages }, null, 2));
    }),
  );

  server.registerTool(
    "get_visibility_check",
    {
      title: "Get the visibility check to run",
      description:
        "Returns the Search & AI visibility check the owner prepared in the editor for one website: the site's facts, the exact searches to run with the Seltz tools, and the shape of the result. Use it when asked how visible a website is in search engines or to AI assistants, or to run its visibility check. Follow the returned instructions exactly (they fix which paid searches may be made), then finish with submit_visibility_report.",
      inputSchema: z.object({
        page: z
          .string()
          .max(200)
          .optional()
          .describe("Which website: its address or domain (for example example.com), or its id or slug as list_pages returns them. Leave it out to get the check that is waiting when there is only one."),
      }),
      // Not read-only: handing out a waiting check stamps it as picked up (nothing on the website changes).
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    logged("get_visibility_check", async ({ page }: { page?: string | undefined }): Promise<ToolResult> => {
      const wanted = page?.trim() ?? "";
      if (!wanted) return waitingCheck(client, userId);
      const found = await findPage(client, wanted);
      if (!found.ok) {
        if (found.unavailable) return fail(UNAVAILABLE);
        return hostOfAddress(wanted) ? checkOfSite(client, userId, wanted) : fail(NO_SUCH_PAGE);
      }
      const name = `“${found.value.slug}”`;
      const check = await findCheck(client, found.value.id);
      if (!check.ok) {
        if (check.unavailable) return fail(UNAVAILABLE);
        return say(`No visibility check has been prepared for ${name}. ${OWNER_CHOOSES} ${WHERE_TO_PREPARE}`);
      }
      if (isWaiting(check.value) && check.value.requested_by !== userId) {
        return say(`The visibility check for ${name} ${PREPARED_BY_ANOTHER} ${WHERE_TO_PREPARE}`);
      }
      return checkAnswer(client, found.value.id, check.value, name);
    }),
  );

  server.registerTool(
    "submit_visibility_report",
    {
      title: "Submit the visibility check's result",
      description:
        "Stores the result of a visibility check so the owner sees it in the editor, where the editor computes the score and offers each proposed change with an Apply button. Call it once, after running the searches that get_visibility_check listed. `report` must hold only what the search tools returned: never an invented URL or rank. It changes nothing on the website itself.",
      inputSchema: z.object({
        page_id: z.guid().describe("The website's id, as named in the check's instructions."),
        check_id: z.guid().describe("The check's id, as named in the check's instructions."),
        report: visibilityReportSchema.describe("The result, in the shape the check's instructions give."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    logged("submit_visibility_report", async ({ page_id: pageId, check_id: checkId, report }: { page_id: string; check_id: string; report: VisibilityReport }): Promise<ToolResult> => {
      const check = await findCheck(client, pageId);
      if (!check.ok) {
        return fail(check.unavailable ? UNAVAILABLE : `No visibility check was prepared for that website, so there is nothing to answer. ${WHERE_TO_PREPARE}`);
      }
      if (check.value.requested_by !== userId) {
        return fail(`The visibility check for that website ${PREPARED_BY_ANOTHER} ${WHERE_TO_PREPARE}`);
      }
      if (check.value.request_id !== checkId) {
        return fail("The owner has asked for a new check for this website since this one was prepared, so this result is not stored. Call get_visibility_check for the new one; do not run the old searches again.");
      }
      const expected = siteKeyOf(check.value.site);
      const reported = siteKeyOf(report.site);
      if (!expected || reported !== expected) {
        return fail(`This result is for ${reported || "an unknown site"}, but the check was prepared for ${expected || "another site"}. Run the check for that site and submit its result.`);
      }
      const { error } = await client
        .rpc("answer_page_visibility_check", { p_page_id: pageId, p_request_id: checkId, p_report: report })
        .abortSignal(timeout());
      if (error) {
        const code = (error as { code?: unknown }).code;
        return fail(code === NO_CHECK_REQUESTED ? `No visibility check was prepared for that website. ${WHERE_TO_PREPARE}` : UNAVAILABLE);
      }
      return say(
        "Stored. The owner now sees the result in the editor (Analytics tab, “Search & AI visibility”): the score, where the site ranks for each search, and each proposed change with an Apply button. Nothing on the website was changed.",
      );
    }),
  );
  server.registerTool(
    "get_search_setup",
    {
      title: "Review a website's search setup",
      description:
        "Returns what you need to review the search setup of one of the person's websites: its site name (seo_title), focus keyword and other search phrases (seo_keywords), which decide the searches the paid Search & AI visibility check runs, together with the site's own facts and the rules for each field. Use it when asked to review or improve a website's keywords, search phrases or search setup, and before a first visibility check. The review is free: it makes no search calls. Finish with submit_search_setup.",
      inputSchema: z.object({
        page: z
          .string()
          .min(1)
          .max(200)
          .describe("Which website: its address or domain (for example example.com), or its id or slug as list_pages returns them."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    logged("get_search_setup", async ({ page }: { page: string }): Promise<ToolResult> => searchSetupBrief(client, page.trim())),
  );

  server.registerTool(
    "submit_search_setup",
    {
      title: "Submit a proposed search setup",
      description:
        "Stores your proposed site name, focus keyword and other search phrases for a website, so the owner sees each one next to its current value in the editor with an Apply button. Call it once, after get_search_setup. A phrase that contains the business name is refused. It changes nothing on the website itself.",
      inputSchema: z.object({
        page_id: z.guid().describe("The website's id, as named in get_search_setup's instructions."),
        proposal: searchSetupProposalSchema.describe("The proposal, in the shape get_search_setup gives. Leave out a field that is fine as it is."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    logged("submit_search_setup", async ({ page_id: pageId, proposal }: { page_id: string; proposal: SearchSetupProposal }): Promise<ToolResult> =>
      storeSearchSetup(client, pageId, proposal)),
  );
}
