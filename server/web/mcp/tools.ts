/**
 * @file server/web/mcp/tools.ts
 * @description The tools Claude gets from the editor's connector. Each one runs with the signed-in
 * person's own token through a user-scoped Supabase client, so row-level security decides what it
 * can see and store: a website the person cannot edit does not exist for these tools.
 *
 * - `list_pages`: the websites the person can edit.
 * - `improve_website`: the whole SEO job from one sentence: measure, fix the draft, store the
 *   result (`improve.ts`). It opens the run's own check in the person's name, so the editor shows
 *   that Claude is working and takes the result over by itself.
 * - `measure_website`: the same measuring for a question ("how visible is my site?"). It changes
 *   nothing on the website.
 * - `submit_visibility_report`: both runs end with it: it stores the result (the
 *   `sdc-visibility/1` shape shared with the editor, which computes the score from it).
 * - `get_draft` / `edit_draft`: Claude changes the website's draft (owner decision 2026-12-09):
 *   the titles and descriptions in Google, the search setup, and image and video descriptions,
 *   through the collaboration server with the person's own token, like one more co-editor
 *   (`draft.ts`). Texts that visitors see stay as they are (owner decision 2026-12-10): they are
 *   refused unless the person asked to change such a text, and always inside `improve_website`.
 *   Both say what the editor's "SEO score & preview" makes of the draft (`score.ts`), so a request
 *   to raise that score or to write a better Google preview needs no paid search. Each applied edit
 *   is logged with its old value so the editor can undo it.
 * Nothing here publishes: the person reviews the draft and presses Publish.
 *
 * A run's instructions are written here, never read from what another person stored, and only the
 * person who started a run can answer it. The database holds the same line
 * (`page_visibility_checks` policies, `answer_page_visibility_check`).
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { getLogger } from "../../shared/logger.js";
import { toPlainText } from "../../shared/plain-text.js";
import { isUuid } from "../../shared/uuid.js";
import { hostOf, siteKeyOf, visibilityReportSchema, type VisibilityReport } from "../../shared/visibility-report.js";
import { normalizeSiteBaseUrl } from "../../shared/site-base-url.js";
import { readSiteFacts, type FactsLookup } from "./site-facts.js";
import { IMPROVE_FIELDS_HEADING, MEASURE_FIELDS_HEADING, RUN_NOTE, buildImproveBrief, buildMeasureBrief } from "./improve.js";
import { changesScore, scoreAfterEdits, scoreBrief } from "./score.js";
import { RUN_MAX_MS } from "../../shared/visibility-steps.js";
import { MAX_DRAFT_EDITS, MAX_DRAFT_EDITS_BODY_BYTES, changesWhatVisitorsSee, checkDraftValue, type DraftEditResult } from "../../shared/draft-fields.js";
import {
  brandedPhrases,
  nameAfterEdits,
  draftBrief,
  draftFieldList,
  unseenFields,
  visibleTexts,
  logDraftEdits,
  problemText,
  readDraftFields,
  sendDraftEdits,
  type CollabCall,
  type CollabClient,
} from "./draft.js";

const QUERY_TIMEOUT_MS = 15_000;
const PAGES_LISTED = 100;
/** How many of the person's websites under one host are looked through to find one by its address. */
const SITES_SCANNED = 50;
/** Postgres `insufficient_privilege`: row-level security refused the write. */
const NOT_ALLOWED = "42501";
/** Postgres `no_data_found`: what `answer_page_visibility_check` raises when no check is there to answer. */
const NO_CHECK_REQUESTED = "P0002";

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
  /** Who started the run; null once that account is gone. */
  requested_by: z.string().nullable(),
  /** Names this run; an answer must carry it, so an answer to an earlier run is refused. */
  request_id: z.string(),
});

type CheckRow = z.infer<typeof checkRowSchema>;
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

/** The website's last run, if there is one the person may see. */
async function findCheck(client: SupabaseClient, pageId: string): Promise<Lookup<CheckRow>> {
  const { data, error } = await client
    .from("page_visibility_checks")
    .select("site, requested_by, request_id")
    .eq("page_id", pageId)
    .abortSignal(timeout())
    .maybeSingle();
  if (error) return { ok: false, unavailable: true };
  const row = checkRowSchema.safeParse(data);
  return row.success ? { ok: true, value: row.data } : { ok: false, unavailable: false };
}

/** A check is waiting until an answer newer than the request is stored (both clocks are the database's). */
function isWaiting(check: { answered_at: string | null; requested_at: string }): boolean {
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

const UNAVAILABLE = "The editor could not be reached just now. Try again in a moment.";
const NO_SUCH_PAGE = "No website with that id or slug is open to this account. Call list_pages to see the websites it can edit.";
const NO_SITE_PREFIX = "No website with the address";
const NO_ADDRESS = "This website has no address yet, so nobody can find it in a search. Ask the person to publish it and set its address (Canonical URL, in the editor's Analytics tab), then call this tool again.";
const RUN_REPLACED = "No change was made. A newer run for this website has replaced this one, so stop here and tell the person; the newer run carries on by itself.";
const RESULT_REPLACED = "This result is not stored. A newer run for this website has replaced this one, so stop here and tell the person; the newer run carries on by itself.";
const RUN_GOING = "A run for this website is already going in another chat, so this one did not start.";
const NO_RUN = "No run is open for that website, so there is nothing to store. Call improve_website or measure_website first.";
const RUN_OF_ANOTHER = "Another person started the run for that website, and only they can store its result.";
const DRAFT_UNREACHABLE: Record<Exclude<CollabCall<unknown>, { ok: true }>["reason"], string> = {
  "not-configured": "Editing the draft is not switched on for this editor, so nothing was changed. Tell the person to ask whoever runs the editor to switch it on.",
  "not-editable": "This account cannot edit that website, so nothing was changed.",
  busy: "The website's draft is busy just now (it is opening, being published or was just reset, or there were many edits in the last minute). Nothing was changed. Try again in a minute.",
  unavailable: UNAVAILABLE,
};

/** A fixed code for a failed tool call's message, for the logs. */
function failureCode(message: string): string {
  if (message === UNAVAILABLE) return "unavailable";
  if (message === NO_SUCH_PAGE) return "no-such-page";
  if (message === NO_RUN) return "no-run";
  if (message === RUN_OF_ANOTHER) return "run-of-another";
  if (message.startsWith("This result is for")) return "other-site";
  if (message.startsWith(NO_SITE_PREFIX)) return "no-such-site";
  if (message === DRAFT_UNREACHABLE["not-editable"]) return "not-editable";
  if (message === NO_ADDRESS) return "no-address";
  if (message.startsWith(RUN_GOING)) return "run-in-progress";
  if (message === RUN_REPLACED || message === RESULT_REPLACED) return "stale-run";
  if (message === DRAFT_UNREACHABLE["not-configured"]) return "draft-off";
  if (message === DRAFT_UNREACHABLE.busy) return "draft-busy";
  if (message.startsWith("No change was made")) return "draft-refused";
  return "other";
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

/** The fields Claude may change on a website, read from its live draft. */
async function draftFields(client: SupabaseClient, draft: DraftAccess, typed: string, visibleText: boolean): Promise<ToolResult> {
  const resolved = await resolvePage(client, typed);
  if (!resolved.ok) return resolved.result;
  const [fields, facts] = await Promise.all([
    readDraftFields(draft.collab, resolved.pageId, draft.token),
    readSiteFacts(client, resolved.pageId, timeout),
  ]);
  if (!fields.ok) return fail(DRAFT_UNREACHABLE[fields.reason]);
  // The fields are the answer; without the facts only the score is left out.
  return say(draftBrief(resolved.pageId, fields.value, facts.ok ? scoreBrief(fields.value, facts.facts) : null, visibleText));
}

const runningCheckSchema = z.object({
  requested_at: z.string(),
  answered_at: z.string().nullable(),
  requested_by: z.string().nullable(),
  picked_up_at: z.string().nullable(),
});

/** The website's run while some Claude is still working on it, or null. */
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

/** What a run is for: "improve" ends with the draft changed, "measure" changes nothing. */
type RunKind = "improve" | "measure";

/**
 * Start one run: open a check in the person's name (so `submit_visibility_report` can answer it
 * and the editor shows that Claude is working) and hand Claude the brief with the draft's fields.
 */
async function startRun(client: SupabaseClient, userId: string, draft: DraftAccess, kind: RunKind, typed: string, restart: boolean): Promise<ToolResult> {
  const resolved = await resolvePage(client, typed);
  if (!resolved.ok) return resolved.result;
  const { pageId } = resolved;
  const [facts, fields, running] = await Promise.all([
    readSiteFacts(client, pageId, timeout),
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
  const opened = await client
    .rpc("request_page_visibility_check", { p_page_id: pageId, p_site: facts.facts.site, p_prompt: RUN_NOTE, p_request_id: checkId })
    .abortSignal(timeout());
  if (opened.error) return fail((opened.error as { code?: unknown }).code === NOT_ALLOWED ? DRAFT_UNREACHABLE["not-editable"] : UNAVAILABLE);
  const picked = await client
    .rpc("pick_up_page_visibility_check", { p_page_id: pageId, p_request_id: checkId })
    .abortSignal(timeout());
  // The searches cost money: hand out the job only while this run is still the website's check.
  if (picked.error) return fail(UNAVAILABLE);
  if (picked.data === false) return fail(`${RUN_GOING} It started at the same moment. Tell the person, and offer to try again when it finishes.`);
  const input = { facts: facts.facts, checkId, today: new Date().toISOString().slice(0, 10) };
  return say(
    kind === "improve"
      ? [buildImproveBrief(input), scoreBrief(fields.value, facts.facts), "", IMPROVE_FIELDS_HEADING, "", draftFieldList(unseenFields(fields.value)), visibleTexts(fields.value)].join("\n")
      : [buildMeasureBrief(input), MEASURE_FIELDS_HEADING, "", draftFieldList(fields.value)].join("\n"),
  );
}

interface DraftEditArg { target: string; value: string; reason?: string | undefined }

/** Apply Claude's edits to the draft, log what changed, and say what happened to each one. */
async function editDraft(
  client: SupabaseClient,
  userId: string,
  draft: DraftAccess,
  pageId: string,
  asked: DraftEditArg[],
  summary: string,
  visibleText: boolean,
  checkId?: string,
): Promise<ToolResult> {
  // SEO work never changes what visitors see: only a person who asked for exactly that opens those
  // texts, and an improve_website run never does, also when its call leaves out the run's id.
  let mayTouchVisible = visibleText && checkId === undefined;
  if (mayTouchVisible && asked.some((edit) => changesWhatVisitorsSee(edit.target))) {
    const running = await runInProgress(client, pageId);
    if (running === "unavailable") return fail(UNAVAILABLE);
    if (running?.requested_by === userId) mayTouchVisible = false;
  }
  const edits = asked.filter((edit) => mayTouchVisible || !changesWhatVisitorsSee(edit.target));
  const barred = asked.filter((edit) => !edits.includes(edit)).map((edit) => `- \`${edit.target}\`: ${problemText("visible-text")}`);
  if (edits.length === 0) return fail(["No change was made.", ...barred].join("\n"));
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
  let facts: FactsLookup | undefined;
  if (touchesName || edits.some((edit) => edit.target === "page.focus_keyword" || edit.target === "page.seo_keywords")) {
    facts = await readSiteFacts(client, pageId, timeout);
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
      return fail(`No change was made. These search phrases contain the business name (${JSON.stringify(name)}), so they only find people who already know it: ${named.map((phrase) => JSON.stringify(phrase)).join(", ")}. Rewrite them without the name (send page.focus_keyword / page.seo_keywords in the same call) and call edit_draft again.`);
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
  if (barred.length > 0) getLogger().info({ pageId, barred: barred.length }, "mcp connector left visible text alone");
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
  if (barred.length > 0) lines.push("Left alone:", ...barred);
  if (!saved && results.some((r) => r.ok)) {
    lines.push("The changes are in the live draft, but its saved copy could not be updated yet. Call edit_draft again with the same values in a minute to finish saving (nothing is changed twice).");
  }
  if (applied.length > 0) {
    if (changesScore(applied.map((edit) => edit.target))) {
      facts ??= await readSiteFacts(client, pageId, timeout);
      if (facts.ok) lines.push("", scoreAfterEdits(before.value, applied, facts.facts));
    }
    lines.push(
      "",
      "If you are in the middle of improve_website, go on with its next step now. Otherwise:",
      "Nothing is published yet. Tell the person, in the language they wrote to you in, what you changed and why. In the editor these changes are already in the draft (anyone with it open sees them), and the Analytics tab → “Search & AI visibility” lists them under “Review the changes”, each with Undo and one Publish button. When they are happy, they press Publish.",
    );
    if (!logged) lines.push("(The list in the editor could not be updated this time; the changes are in the draft all the same.)");
  }
  const text = lines.join("\n");
  return applied.length === 0 && refused.length > 0 ? fail(text) : say(text);
}

/** Opens the texts that visitors see to a change; off for every SEO job. */
const VISIBLE_TEXT_ARG = z
  .boolean()
  .optional()
  .describe("Leave it out. Only true when the person's own message asks to change words that visitors read on the page (\"change the headline to…\", \"update the phone number\"). Never for SEO, the score, the Google preview, AI assistants or accessibility.");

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
   * (`failureCode`). Never the arguments or the message Claude got (it can name sites).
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
        "Lists the websites the signed-in person can open in the Social Dance Central website editor, most recently changed first: id, slug, title and whether it is published. The other tools take a website's id, slug or address as `page`.",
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
        "Use this when the person asks to improve or fix the SEO of one of their websites, or to make it easier to find in Google, ChatGPT or other AI assistants. It writes in the website's draft, only what search engines, AI assistants and screen readers read (titles in Google, descriptions, search phrases, image and video descriptions): the pages keep looking and reading the same. Do not use it when they only ask how the website is doing, where it ranks or for an opinion: measure_website and get_draft look without changing anything. It is the whole job in one go: it returns the website's facts, the fields you may change and four steps (choose the searches, measure, fix the draft, store the result). Do all four without asking in between. Nothing is published: the person looks over the changes in the editor, can undo any, and presses Publish. For the SEO score or the Google preview alone, get_draft and edit_draft are enough and make no paid search.",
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
    logged("improve_website", async ({ page, restart }: { page: string; restart?: boolean | undefined }): Promise<ToolResult> => startRun(client, userId, draft, "improve", page.trim(), restart === true)),
  );

  server.registerTool(
    "measure_website",
    {
      title: "Measure how people find a website",
      description:
        "Use this when the person asks how one of their websites is doing: where it appears in Google, whether ChatGPT or other AI assistants name it, who shows up instead. It changes nothing on the website. It returns the website's facts and three steps (choose the searches, measure, store the result); do all three without asking in between. It makes a few paid searches. When they ask to improve or fix the website, use improve_website instead: it measures too.",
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
    logged("measure_website", async ({ page, restart }: { page: string; restart?: boolean | undefined }): Promise<ToolResult> => startRun(client, userId, draft, "measure", page.trim(), restart === true)),
  );

  server.registerTool(
    "submit_visibility_report",
    {
      title: "Store what a run measured",
      description:
        "Stores the result of an improve_website or measure_website run, so the owner sees it in the editor. Call it once, at the end of the run, with the ids its instructions name. `report` must hold only what the search tools returned: never an invented URL or rank. It changes nothing on the website itself.",
      inputSchema: z.object({
        page_id: z.guid().describe("The website's id, as named in the run's instructions."),
        check_id: z.guid().describe("The check's id, as named in the run's instructions."),
        report: visibilityReportSchema.describe("The result, in the shape the run's instructions give."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    logged("submit_visibility_report", async ({ page_id: pageId, check_id: checkId, report }: { page_id: string; check_id: string; report: VisibilityReport }): Promise<ToolResult> => {
      const check = await findCheck(client, pageId);
      if (!check.ok) return fail(check.unavailable ? UNAVAILABLE : NO_RUN);
      if (check.value.requested_by !== userId) return fail(RUN_OF_ANOTHER);
      if (check.value.request_id !== checkId) return fail(RESULT_REPLACED);
      const expected = siteKeyOf(check.value.site);
      const reported = siteKeyOf(report.site);
      if (!expected || reported !== expected) {
        return fail(`This result is for ${reported || "an unknown site"}, but the run is for ${expected || "another site"}. Nothing was stored: check the report's site.`);
      }
      const { error } = await client
        .rpc("answer_page_visibility_check", { p_page_id: pageId, p_request_id: checkId, p_report: report })
        .abortSignal(timeout());
      if (error) {
        const code = (error as { code?: unknown }).code;
        return fail(code === NO_CHECK_REQUESTED ? NO_RUN : UNAVAILABLE);
      }
      return say(
        "Stored. You are done with the tools: write the person the short closing message the run's instructions describe. The result is now in the editor (Analytics tab, “Search & AI visibility”).",
      );
    }),
  );

  server.registerTool(
    "get_draft",
    {
      title: "Read the fields you may change on a website",
      description:
        "Lists the fields of one of the person's websites that edit_draft can change, with their current values and limits, read from the editor's live draft: the titles and descriptions in Google (also each sub-page's), the search setup (site name, focus keyword, other search phrases), the town and country, and image and video descriptions. Visitors see none of these. The texts that visitors do see come along to read, not to change. It also gives the website's SEO score as the editor shows it (Analytics tab, “SEO score & preview”) and what is still open in it. Use it before edit_draft. When the person asks for a better SEO score or Google preview, fix everything that is open and true in one edit_draft call, without asking first: they look over the changes in the editor before publishing.",
      inputSchema: z.object({
        page: z
          .string()
          .min(1)
          .max(200)
          .describe("Which website: its address or domain (for example example.com), or its id or slug as list_pages returns them."),
        visible_text: VISIBLE_TEXT_ARG,
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    logged("get_draft", async ({ page, visible_text: visibleText }: { page: string; visible_text?: boolean | undefined }): Promise<ToolResult> => draftFields(client, draft, page.trim(), visibleText === true)),
  );

  server.registerTool(
    "edit_draft",
    {
      title: "Change fields in a website's draft",
      description:
        "Writes changes into the editor's draft of one of the person's websites, as one more co-editor: anyone with the editor open sees them arrive, each change is listed in the editor with Undo, and nothing is published (the person reviews and presses Publish). Only the fields get_draft lists can be changed. Texts that visitors see on the page (headline, headings, paragraphs, contact details) are refused, so the website keeps looking and reading the same; values are plain text and are refused (never cut) when over the field's limit. When the edits touch the SEO score, the answer gives the score before and now. Make only the changes the person asked for or agreed to, and tell them what you changed.",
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
        visible_text: VISIBLE_TEXT_ARG,
        check_id: z.guid().optional().describe("Only inside an improve_website run: the check_id its instructions name. Leave it out otherwise."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    logged("edit_draft", async ({ page_id: pageId, edits, summary, visible_text: visibleText, check_id: checkId }: { page_id: string; edits: DraftEditArg[]; summary: string; visible_text?: boolean | undefined; check_id?: string | undefined }): Promise<ToolResult> =>
      editDraft(client, userId, draft, pageId, edits, summary, visibleText === true, checkId)),
  );
}
