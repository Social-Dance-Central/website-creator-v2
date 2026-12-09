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
 * - `get_draft` / `edit_draft`: Claude fixes the website's draft itself (owner decision
 *   2026-12-09): titles and descriptions, the search setup, business details, alt text and page
 *   text, through the collaboration server with the person's own token, like one more co-editor
 *   (`draft.ts`). Each applied edit is logged with its old value so the editor can undo it.
 *   Nothing here publishes: the person reviews the draft and presses Publish.
 *
 * - `improve_website`: all of the above in one go (owner decision 2026-12-09): one sentence of the
 *   owner, and Claude chooses the searches, measures, fixes the draft and stores the result
 *   (`improve.ts`). It opens the run's own check, so the result comes back like any other.
 *
 * A check's prompt is instructions for the assistant, so a check is handed out only to the person
 * whose own editor prepared it (`requested_by`), and only that person can answer it. Without that,
 * a co-editor of a website could put instructions into the owner's assistant. The database holds
 * the same line (`page_visibility_checks` policies, `answer_page_visibility_check`).
 */
import { randomUUID } from "node:crypto";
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
import { IMPROVE_RUN_NOTE, buildImproveBrief } from "./improve.js";
import { RUN_MAX_MS } from "../../shared/visibility-steps.js";
import { MAX_DRAFT_EDITS, MAX_DRAFT_EDITS_BODY_BYTES, checkDraftValue, type DraftEditResult } from "../../shared/draft-fields.js";
import {
  brandedPhrases,
  nameAfterEdits,
  draftBrief,
  draftFieldList,
  logDraftEdits,
  problemText,
  readDraftFields,
  sendDraftEdits,
  unpublishedEditsSince,
  type CollabCall,
  type CollabClient,
} from "./draft.js";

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
function isWaiting(check: Pick<CheckRow, "answered_at" | "requested_at">): boolean {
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
  if (check.prompt === IMPROVE_RUN_NOTE) return say(IMPROVE_RUN_NOTE);
  const { error } = await client
    .rpc("pick_up_page_visibility_check", { p_page_id: pageId, p_request_id: check.request_id })
    .abortSignal(timeout());
  if (error) getLogger().warn({ pageId }, "mcp connector could not mark a visibility check as picked up");
  // The check measures the published website: say so when Claude's draft edits came after the
  // newest publish this person can see, so the owner can publish first.
  const unpublished = await unpublishedEditsSince(client, pageId, timeout()).catch(() => null);
  if (!unpublished) return say(check.prompt);
  return say(`${UNPUBLISHED_NOTE.replace("{{at}}", unpublished)}\n\n${check.prompt}`);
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
const NO_ADDRESS = "This website has no address yet, so nobody can find it in a search. Ask the person to publish it and set its address (Canonical URL, in the editor's Analytics tab), then call this tool again.";
const RUN_REPLACED = "No change was made. A newer run for this website has replaced this one, so stop here and tell the person; the newer run carries on by itself.";
const RUN_GOING = "A run for this website is already going in another chat, so this one did not start.";
const PREPARED_BY_ANOTHER = "was prepared by another person, and a check can only be run by the person who prepared it.";
const UNPUBLISHED_NOTE =
  "Before you run it: draft edits were made to this website at {{at}}, and this account sees no publish since then (a publish by another editor may not show here). The check measures the published website, so unless it was published since, those edits are not in it. Ask the person whether the website has been published since; if not, suggest publishing first and running the check after.";
const DRAFT_UNREACHABLE: Record<Exclude<CollabCall<unknown>, { ok: true }>["reason"], string> = {
  "not-configured": "Editing the draft is not switched on for this editor, so nothing was changed. Use submit_search_setup or the visibility check's proposed changes instead.",
  "not-editable": "This account cannot edit that website, so nothing was changed.",
  busy: "The website's draft is busy just now (it is opening, being published or was just reset, or there were many edits in the last minute). Nothing was changed. Try again in a minute.",
  unavailable: UNAVAILABLE,
};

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
  if (message === NOT_EDITABLE || message === DRAFT_UNREACHABLE["not-editable"]) return "not-editable";
  if (message === NO_ADDRESS) return "no-address";
  if (message.startsWith(RUN_GOING)) return "run-in-progress";
  if (message === RUN_REPLACED) return "stale-check";
  if (message === DRAFT_UNREACHABLE["not-configured"]) return "draft-off";
  if (message === DRAFT_UNREACHABLE.busy) return "draft-busy";
  if (message.startsWith("No change was made")) return "draft-refused";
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

/** The website a person names by its id, slug or address. */
async function resolvePage(client: SupabaseClient, typed: string): Promise<{ ok: true; pageId: string } | { ok: false; result: ToolResult }> {
  const found = await findPage(client, typed);
  if (found.ok) return { ok: true, pageId: found.value.id };
  if (found.unavailable) return { ok: false, result: fail(UNAVAILABLE) };
  if (!hostOfAddress(typed)) return { ok: false, result: fail(NO_SUCH_PAGE) };
  const bySite = await findPageBySite(client, typed);
  return bySite.ok ? { ok: true, pageId: bySite.pageId } : { ok: false, result: bySite.result };
}

/** The search setup review brief for a website named by its id, slug or address. */
async function searchSetupBrief(client: SupabaseClient, typed: string): Promise<ToolResult> {
  const resolved = await resolvePage(client, typed);
  if (!resolved.ok) return resolved.result;
  const { pageId } = resolved;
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
    "Stored. The owner now sees the proposal in the editor (Analytics tab, “Search & AI visibility”, Search setup), each field next to its current value with an Apply button. Nothing on the website was changed: applied fields still need Save and Publish, and then the owner can send the visibility check. If the person would rather you make the change, call edit_draft with page.seo_title, page.focus_keyword and page.seo_keywords.",
  );
}

/** The fields Claude may change on a website, read from its live draft. */
async function draftFields(client: SupabaseClient, draft: DraftAccess, typed: string): Promise<ToolResult> {
  const resolved = await resolvePage(client, typed);
  if (!resolved.ok) return resolved.result;
  const fields = await readDraftFields(draft.collab, resolved.pageId, draft.token);
  if (!fields.ok) return fail(DRAFT_UNREACHABLE[fields.reason]);
  return say(draftBrief(resolved.pageId, fields.value));
}

const runningCheckSchema = z.object({
  requested_at: z.string(),
  answered_at: z.string().nullable(),
  requested_by: z.string().nullable(),
  picked_up_at: z.string().nullable(),
});

/** The website's check while some Claude is still working on it, or null. */
async function runInProgress(client: SupabaseClient, pageId: string): Promise<z.infer<typeof runningCheckSchema> | "unavailable" | null> {
  const { data, error } = await client
    .from("page_visibility_checks")
    .select("requested_at, answered_at, requested_by, picked_up_at")
    .eq("page_id", pageId)
    .abortSignal(timeout())
    .maybeSingle();
  if (error) return "unavailable";
  const row = runningCheckSchema.safeParse(data);
  if (!row.success || !isWaiting(row.data) || row.data.picked_up_at === null) return null;
  return Date.now() - Date.parse(row.data.picked_up_at) < RUN_MAX_MS ? row.data : null;
}

/**
 * One whole run: open a check in the person's name (so `submit_visibility_report` can answer it
 * and the editor shows that Claude is working) and hand Claude the brief with the draft's fields.
 */
async function improveWebsite(client: SupabaseClient, userId: string, draft: DraftAccess, typed: string, restart: boolean): Promise<ToolResult> {
  const resolved = await resolvePage(client, typed);
  if (!resolved.ok) return resolved.result;
  const { pageId } = resolved;
  const [facts, fields, running] = await Promise.all([
    readSetupFacts(client, pageId, timeout),
    readDraftFields(draft.collab, pageId, draft.token),
    runInProgress(client, pageId),
  ]);
  if (running === "unavailable") return fail(UNAVAILABLE);
  // A website has one check: opening another would make the answer of the run still going unusable,
  // after its searches were paid. The person decides for their own run; someone else's is left alone.
  if (running && running.requested_by !== userId) return fail(`${RUN_GOING} It was started by another person who edits this website. Tell the person, and offer to try again in half an hour.`);
  if (running && !restart) return fail(`${RUN_GOING} Its result appears in the editor when it finishes. Tell the person; if that chat was closed or stopped and they want to start over, call this tool again with restart true.`);
  if (!facts.ok) return fail(facts.unavailable ? UNAVAILABLE : NO_SUCH_PAGE);
  if (!facts.facts.site) return fail(NO_ADDRESS);
  if (!fields.ok) return fail(DRAFT_UNREACHABLE[fields.reason]);
  const checkId = randomUUID();
  const brief = buildImproveBrief({ facts: facts.facts, checkId, today: new Date().toISOString().slice(0, 10) });
  const opened = await client
    .rpc("request_page_visibility_check", { p_page_id: pageId, p_site: facts.facts.site, p_prompt: IMPROVE_RUN_NOTE, p_request_id: checkId })
    .abortSignal(timeout());
  if (opened.error) return fail((opened.error as { code?: unknown }).code === NOT_ALLOWED ? DRAFT_UNREACHABLE["not-editable"] : UNAVAILABLE);
  const picked = await client
    .rpc("pick_up_page_visibility_check", { p_page_id: pageId, p_request_id: checkId })
    .abortSignal(timeout());
  // The searches cost money: hand out the job only while this run is still the website's check.
  if (picked.error) return fail(UNAVAILABLE);
  if (picked.data === false) return fail(`${RUN_GOING} It started at the same moment. Tell the person, and offer to try again when it finishes.`);
  return say(`${brief}\n\n${draftFieldList(fields.value)}`);
}

interface DraftEditArg { target: string; value: string; reason?: string | undefined }

/** Apply Claude's edits to the draft, log what changed, and say what happened to each one. */
async function editDraft(
  client: SupabaseClient,
  draft: DraftAccess,
  pageId: string,
  edits: DraftEditArg[],
  summary: string,
  checkId?: string,
): Promise<ToolResult> {
  if (checkId !== undefined) {
    // An improve_website run that was started over must not write over the newer run's texts.
    const check = await findCheck(client, pageId);
    if (!check.ok && check.unavailable) return fail(UNAVAILABLE);
    if (!check.ok || check.value.request_id !== checkId) return fail(RUN_REPLACED);
  }
  const sending = edits.map(({ target, value }) => ({ target, value }));
  const bytes = Buffer.byteLength(JSON.stringify({ edits: sending }));
  if (bytes > MAX_DRAFT_EDITS_BODY_BYTES) {
    return fail(`No change was made. These edits are too large for one call (${String(Math.ceil(bytes / 1024))} KB, at most ${String(MAX_DRAFT_EDITS_BODY_BYTES / 1024)} KB). Split them into smaller edit_draft calls.`);
  }
  const touchesName = edits.some((edit) => edit.target === "page.title");
  if (touchesName || edits.some((edit) => edit.target === "page.focus_keyword" || edit.target === "page.seo_keywords")) {
    const facts = await readSetupFacts(client, pageId, timeout);
    if (!facts.ok) return fail(facts.unavailable ? UNAVAILABLE : NO_SUCH_PAGE);
    // The phrases as they will be after this batch: the new ones, else the ones already set.
    const phrases = [
      edits.find((edit) => edit.target === "page.focus_keyword") ?? { target: "page.focus_keyword", value: facts.facts.focusKeyword },
      edits.find((edit) => edit.target === "page.seo_keywords") ?? { target: "page.seo_keywords", value: facts.facts.keywords.join(", ") },
    ];
    // Checked against the name before AND after this batch: a headline edit the editor
    // refuses must not let a phrase with the current name through.
    const names = [...new Set([nameAfterEdits(edits, facts.facts), nameAfterEdits([], facts.facts)])].filter(Boolean);
    const hit = names.map((candidate) => ({ name: candidate, named: brandedPhrases(phrases, candidate) })).find((entry) => entry.named.length > 0);
    if (hit) {
      const { name, named } = hit;
      return fail(`No change was made. These search phrases contain the business name (${JSON.stringify(name)}), and the visibility check never searches such a phrase as a keyword: ${named.map((phrase) => JSON.stringify(phrase)).join(", ")}. Rewrite them without the name (send page.focus_keyword / page.seo_keywords in the same call) and call edit_draft again.`);
    }
  }
  // The values before, so a change that lands after a timeout can still be listed with Undo.
  const before = await readDraftFields(draft.collab, pageId, draft.token);
  if (!before.ok) return fail(DRAFT_UNREACHABLE[before.reason]);
  const sent = await sendDraftEdits(draft.collab, pageId, draft.token, sending);
  let results: DraftEditResult[];
  let saved = true;
  let unconfirmed = false;
  if (sent.ok) {
    ({ results, saved } = sent.value);
  } else if (sent.reason === "unavailable") {
    // No answer in time: the edit may still have gone in. Compare the draft with before.
    const after = await readDraftFields(draft.collab, pageId, draft.token);
    if (!after.ok) return fail(`${UNAVAILABLE} Some changes may have reached the draft: call get_draft to see it before trying again.`);
    // Only a field that now holds exactly the value this call asked for counts: a different
    // new value is a co-editor's, not Claude's.
    const now = new Map(after.value.map((field) => [field.target, field.value]));
    results = before.value.flatMap((field) => {
      const current = now.get(field.target);
      const asked = sending.find((edit) => edit.target === field.target);
      if (current === undefined || current === field.value || !asked) return [];
      const expected = checkDraftValue(field, asked.value);
      return "value" in expected && expected.value === current
        ? [{ target: field.target, ok: true as const, before: field.value, after: current, changed: true }]
        : [];
    });
    if (results.length === 0) return fail(UNAVAILABLE);
    unconfirmed = true;
  } else {
    return fail(DRAFT_UNREACHABLE[sent.reason]);
  }
  const applied = results.flatMap((r) => (r.ok && r.changed ? [{ target: r.target, before: r.before, after: r.after }] : []));
  const unchanged = results.filter((r) => r.ok && !r.changed).map((r) => r.target);
  const refused = results.flatMap((r) => (r.ok ? [] : [`- \`${r.target}\`: ${problemText(r.problem, r.max)}`]));
  const logged = await logDraftEdits(client, pageId, summary, applied, timeout()).catch(() => false);
  if (!logged) getLogger().warn({ pageId }, "mcp connector could not log draft edits");
  const short = (text: string): string => {
    const plain = toPlainText(text);
    return plain ? JSON.stringify(plain.length > 120 ? `${plain.slice(0, 117)}...` : plain) : "(empty)";
  };
  const lines: string[] = [];
  if (unconfirmed) {
    lines.push("The editor did not confirm in time, but the draft now shows these changes. Any other change you sent was not made: call get_draft before sending it again.");
  }
  if (applied.length === 0 && refused.length > 0) lines.push("No change was made.");
  if (applied.length > 0) {
    lines.push(`Changed ${String(applied.length)} field(s) in the draft:`);
    for (const edit of applied) lines.push(`- \`${edit.target}\`: ${short(edit.before)} → ${short(edit.after)}`);
  }
  if (unchanged.length > 0) lines.push(`Already as asked (left alone): ${unchanged.map((t) => `\`${t}\``).join(", ")}.`);
  if (refused.length > 0) lines.push("Refused:", ...refused, "Fix those values (get_draft lists the fields and limits) and call edit_draft again for them only.");
  if (!saved && results.some((r) => r.ok)) {
    lines.push("The changes are in the live draft, but its saved copy could not be updated yet. Call edit_draft again with the same values in a minute to finish saving (nothing is changed twice).");
  }
  if (applied.length > 0) {
    lines.push(
      "",
      "If you are in the middle of improve_website, go on with its next step now. Otherwise:",
      "Nothing is published yet. Tell the person, in the language they wrote to you in, what you changed and why. In the editor these changes are already in the draft (anyone with it open sees them), and the Analytics tab → “Search & AI visibility” lists them under “Review the changes”, each with Undo and one Publish button. When they are happy, they press Publish; after that they can send the visibility check, which measures the published website.",
    );
    if (!logged) lines.push("(The list in the editor could not be updated this time; the changes are in the draft all the same.)");
  }
  const text = lines.join("\n");
  return applied.length === 0 && refused.length > 0 ? fail(text) : say(text);
}

/** What the draft tools need besides the user-scoped client. */
export interface DraftAccess {
  /** The person's own access token, sent to the collaboration server. */
  token: string;
  collab: CollabClient;
}

/**
 * @param client a Supabase client that acts with the signed-in person's own token
 * @param userId that person's id, as the token verifier read it from the same token
 * @param draft the person's token and how to reach the collaboration server (draft tools)
 */
export function registerConnectorTools(server: McpServer, client: SupabaseClient, userId: string, draft: DraftAccess): void {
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
    "improve_website",
    {
      title: "Improve a website's SEO, start to finish",
      description:
        "Use this when the person asks to improve or fix the SEO of one of their websites, or to make it easier to find in Google, ChatGPT or other AI assistants. It rewrites texts in the website's draft, so do not use it when they only ask how the website is doing, where it ranks or for an opinion: get_visibility_check, get_search_setup and get_draft look without changing anything. It is the whole job in one go: it returns the website's facts, the fields you may change and four steps (choose the searches, measure, fix the draft, store the result). Do all four without asking in between. Nothing is published: the person looks over the changes in the editor, can undo any, and presses Publish. The other tools are for doing one part only.",
      inputSchema: z.object({
        page: z
          .string()
          .min(1)
          .max(200)
          .describe("Which website: its address or domain (for example example.com), or its id or slug as list_pages returns them."),
        restart: z
          .boolean()
          .optional()
          .describe("Leave it out. Only true when this tool said a run is already going and the person told you to start again anyway."),
      }),
      // Opens a check in the editor; it changes nothing on the website.
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    logged("improve_website", async ({ page, restart }: { page: string; restart?: boolean | undefined }): Promise<ToolResult> => improveWebsite(client, userId, draft, page.trim(), restart === true)),
  );

  server.registerTool(
    "get_visibility_check",
    {
      title: "Get the visibility check to run",
      description:
        "Returns the Search & AI visibility check the owner prepared in the editor for one website: the site's facts, the exact searches to run and pages to read, and the shape of the result. Use it when asked how visible a website is in search engines or to AI assistants, or to run its visibility check. Follow the returned instructions exactly (they fix which paid searches may be made), then finish with submit_visibility_report.",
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
        "Stored. If this was the last step of improve_website, you are done with the tools: write the owner the short closing message it describes. Otherwise: the owner now sees the result in the editor (Analytics tab, “Search & AI visibility”): the score, where the site ranks for each search, and each proposed change with an Apply button. Nothing on the website was changed. If the person wants the fixes made for them, call get_draft and then edit_draft with the changes they agree to; they still review and Publish.",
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

  server.registerTool(
    "get_draft",
    {
      title: "Read the fields you may change on a website",
      description:
        "Lists the fields of one of the person's websites that edit_draft can change, with their current values and limits, read from the editor's live draft: titles and descriptions (including each sub-page's meta description), the search setup (site name, focus keyword, other search phrases), business details (email, phone, street, postcode, town, website), image alt text, and page text (section headings, subtitles and text). Use it before edit_draft, for example to apply the fixes a visibility check or a search setup review found.",
      inputSchema: z.object({
        page: z
          .string()
          .min(1)
          .max(200)
          .describe("Which website: its address or domain (for example example.com), or its id or slug as list_pages returns them."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    logged("get_draft", async ({ page }: { page: string }): Promise<ToolResult> => draftFields(client, draft, page.trim())),
  );

  server.registerTool(
    "edit_draft",
    {
      title: "Change fields in a website's draft",
      description:
        "Writes changes into the editor's draft of one of the person's websites, as one more co-editor: anyone with the editor open sees them arrive, each change is listed in the editor with Undo, and nothing is published (the person reviews and presses Publish). Only the fields get_draft lists can be changed; values are plain text and are refused (never cut) when over the field's limit. Make only the changes the person asked for or agreed to, and tell them what you changed.",
      inputSchema: z.object({
        page_id: z.guid().describe("The website's id, as get_draft names it."),
        edits: z
          .array(z.object({
            target: z.string().min(1).max(300).describe("A target exactly as get_draft lists it, e.g. page.seo_description or section:<id>.description."),
            value: z.string().max(20000).describe("The new text, plain (no HTML). In a field marked [paragraphs], put each paragraph on its own line."),
            reason: z.string().max(300).optional().describe("Why, in a few words."),
          }))
          .min(1)
          .max(MAX_DRAFT_EDITS),
        summary: z.string().min(1).max(500).describe("One or two sentences for the person: what these changes are for."),
        check_id: z.guid().optional().describe("Only inside an improve_website run: the check_id its instructions name. Leave it out otherwise."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    logged("edit_draft", async ({ page_id: pageId, edits, summary, check_id: checkId }: { page_id: string; edits: DraftEditArg[]; summary: string; check_id?: string | undefined }): Promise<ToolResult> =>
      editDraft(client, draft, pageId, edits, summary, checkId)),
  );
}
