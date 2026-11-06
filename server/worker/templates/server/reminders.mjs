// @ts-check
// server.js: bookmark reminders (app backend schema 7; chunked claims schema 9). From the
// baked plan (APP_REMINDERS, push.mjs) every session starting within leadMinutes is
// claimed once per attendee (claim_session_reminders, in chunks) and sent through
// push.mjs's send path; the dispatch runner folds the result into its pass. Ships
// between push.mjs's two parts. Assembly contract: core.mjs.
/** @import { AppBackendConfig, ClaimedReminder, DispatchResult, Env, PushDeps, PushJob, PushSubscriptionRow, ReminderPlan, ReminderResult, ReminderSession, SendSummary } from "./types.js" */
import { buildPushPayload, pushAuthErrorCode, pushCall, pushErrorCode, pushHeaders, pushLimits, sendToSubscriptions } from "./push.mjs";

// ---SERVER_PART:reminders---
// Bookmark reminders. claim_session_reminders reads at most this many sessions per call.
const REMINDER_SESSIONS_PER_PASS = 200;
// Reminders claimed per call (schema 9, p_limit): well under PostgREST's 1000-row response
// cap (Supabase max_rows) and pushCall's 1 MiB read cap (an answer over it is not parsed at
// all). A claimed row that never came back in the response would be recorded as sent and
// never pushed.
const REMINDER_CLAIM_CHUNK = 500;
// Claim calls per pass (10 000 reminders); what is left waits for the next minute.
const REMINDER_MAX_CHUNKS = 20;
// Attendees per subscription lookup: ≤ 10 subscriptions each stays under PostgREST's 1000-row page.
const REMINDER_USERS_PER_QUERY = 50;
const REMINDER_USER_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Mirror of BOOKMARK_KEY_RE (server/shared/session-reminders.ts) and the bookmarks_session_key CHECK.
const REMINDER_KEY_RE = /^[A-Za-z0-9_.:-]{1,100}\/[A-Za-z0-9_.:-]{1,99}$/;

/** @param {ReminderPlan | undefined} plan @returns {plan is Required<ReminderPlan>} */
export function hasReminders(plan) {
  return !!(plan && Array.isArray(plan.sessions) && plan.sessions.length > 0 && Number(plan.leadMinutes) > 0);
}

/**
 * The sessions to remind about at `now`: starting within the plan's lead time and not
 * started yet. Any pass in that window catches a session (a missed minute or a restart
 * only makes the reminder later, never twice); once a session has started it is never
 * reminded.
 */
/** @param {ReminderPlan | undefined} plan @param {number} now @returns {ReminderSession[]} */
function dueReminderSessions(plan, now) {
  if (!hasReminders(plan)) return [];
  const lead = Number(plan.leadMinutes) * 60 * 1000;
  return plan.sessions
    .filter(function (s) { return s && typeof s.key === "string" && REMINDER_KEY_RE.test(s.key) && typeof s.at === "number" && s.at > now && s.at - now <= lead; })
    .slice(0, REMINDER_SESSIONS_PER_PASS);
}

/** The reminder push (byte-capped like an announcement): never an announcement id, so a tap opens the schedule's page. */
/** @param {ReminderSession} session @returns {string} */
function buildReminderPayload(session) {
  return buildPushPayload({ id: "reminder:" + session.key, title: String(session.title || ""), body: String(session.body || ""), url: typeof session.url === "string" ? session.url : "/" });
}

/**
 * Give claimed reminders back (release_session_reminders, schema 9) when they reached no
 * one: their attendees' subscriptions could not be loaded, or the push services refused
 * every send. The next pass, still before the session starts, claims them again.
 */
/** @param {AppBackendConfig} config @param {string} serviceKey @param {PushDeps} deps @param {ClaimedReminder[]} rows @param {string[]} errors */
async function releaseReminders(config, serviceKey, deps, rows, errors) {
  if (!rows.length) return;
  const r = await pushCall(deps, config.url + "/rest/v1/rpc/release_session_reminders", {
    method: "POST",
    headers: pushHeaders(serviceKey),
    body: JSON.stringify({ p_user_ids: rows.map(function (row) { return row.user_id; }), p_session_ids: rows.map(function (row) { return row.session_id; }) }),
  });
  if (r.status !== 200) errors.push(pushErrorCode("reminder_release", r));
}

/**
 * Send one claimed chunk: load the attendees' subscriptions (≤ 10 each, 50 attendees per
 * query), push each reminder to each of them, and give back the rows that reached no one.
 */
/** @param {AppBackendConfig} config @param {Env} env @param {PushDeps} deps @param {ClaimedReminder[]} claimed @param {Map<string, ReminderSession>} bySession @param {number} now @param {string[]} errors @returns {Promise<SendSummary>} */
async function sendClaimedReminders(config, env, deps, claimed, bySession, now, errors) {
  const serviceKey = String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim();
  const users = Array.from(new Set(claimed.map(function (r) { return String(r.user_id).toLowerCase(); })));
  /** @type {Map<string, PushSubscriptionRow[]>} */
  const subscriptionsOf = new Map();
  /** Attendees whose subscriptions could not be loaded. @type {Set<string>} */
  const unloaded = new Set();
  for (let i = 0; i < users.length; i += REMINDER_USERS_PER_QUERY) {
    const chunk = users.slice(i, i + REMINDER_USERS_PER_QUERY);
    const r = await pushCall(deps, config.url + "/rest/v1/push_subscriptions?select=id,user_id,endpoint,p256dh,auth,failed_count,push_public_key&user_id=in.(" + chunk.join(",") + ")", {
      headers: pushHeaders(serviceKey),
    });
    if ((r.status !== 200 && r.status !== 206) || !Array.isArray(r.json)) {
      errors.push(pushErrorCode("reminder_subscriptions", r));
      for (const user of chunk) unloaded.add(user);
      continue;
    }
    for (const sub of r.json) {
      const owner = String(sub && sub.user_id).toLowerCase();
      if (!subscriptionsOf.has(owner)) subscriptionsOf.set(owner, []);
      // @ts-expect-error set on the line above when missing
      subscriptionsOf.get(owner).push(sub);
    }
  }
  /** @type {PushJob[]} */
  const jobs = [];
  for (const row of claimed) {
    /** @type {ReminderSession} */
    // @ts-expect-error every claimed row was filtered to a due session (bySession.has)
    const session = bySession.get(row.session_id);
    const payload = buildReminderPayload(session);
    // Push services drop the message once the session has started.
    const ttl = Math.max(1, Math.floor((session.at - now) / 1000));
    for (const sub of subscriptionsOf.get(String(row.user_id).toLowerCase()) || []) jobs.push({ sub: sub, payload: payload, ttl: ttl });
  }
  const summary = await sendToSubscriptions(config, env, jobs, deps);
  // Nothing was delivered on a refused-credentials stop: the whole chunk goes back. Otherwise
  // only the rows of attendees whose subscriptions never loaded (nothing was sent to them).
  const giveBack = summary.stopped && summary.sent === 0
    ? claimed
    : claimed.filter(function (row) { return unloaded.has(String(row.user_id).toLowerCase()); });
  await releaseReminders(config, serviceKey, deps, giveBack, errors);
  return summary;
}

/**
 * Remind every attendee who bookmarked a session starting soon. Claim first, send
 * after, one chunk at a time: claim_session_reminders records each (attendee, session)
 * once and returns only the new rows (at most REMINDER_CLAIM_CHUNK), so concurrent
 * instances and restarts never send twice; the next chunk is claimed only after the
 * previous one was sent, until a claim comes back short, the pass has used half its
 * time budget, or the push services refuse our credentials.
 */
/** @param {AppBackendConfig} config @param {Env} env @param {PushDeps} deps @returns {Promise<ReminderResult>} */
export async function dispatchDueReminders(config, env, deps) {
  const now = deps.now ? deps.now() : Date.now();
  const due = dueReminderSessions(deps.reminders, now);
  /** @type {ReminderResult} */
  const result = { ok: true, sessions: due.length, claimed: 0, sent: 0, failed: 0, removed: 0 };
  if (!due.length) return result;
  const serviceKey = String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim();
  const bySession = new Map(due.map(function (s) { return [s.key, s]; }));
  const keys = due.map(function (s) { return s.key; });
  // Claiming stops after half the pass budget, so every claimed chunk is still sent in time.
  const claimUntil = Date.now() + pushLimits(deps).passDeadlineMs / 2;
  /** @type {string[]} */
  const errors = [];
  for (let round = 0; round < REMINDER_MAX_CHUNKS; round += 1) {
    const claim = await pushCall(deps, config.url + "/rest/v1/rpc/claim_session_reminders", {
      method: "POST",
      headers: pushHeaders(serviceKey),
      body: JSON.stringify({ p_session_ids: keys, p_limit: REMINDER_CLAIM_CHUNK }),
    });
    if (claim.status !== 200 || !Array.isArray(claim.json)) {
      if (round === 0) return Object.assign(result, { ok: false, error: pushErrorCode("reminder_claim", claim) });
      errors.push(pushErrorCode("reminder_claim", claim));
      break;
    }
    /** @type {ClaimedReminder[]} */
    const claimed = claim.json.filter(function (r) { return r && REMINDER_USER_ID_RE.test(String(r.user_id)) && bySession.has(r.session_id); });
    result.claimed += claimed.length;
    if (claimed.length) {
      const summary = await sendClaimedReminders(config, env, deps, claimed, bySession, now, errors);
      result.sent += summary.sent;
      result.failed += summary.failed;
      result.removed += summary.removed;
      const authCode = pushAuthErrorCode(summary);
      if (authCode) errors.push(authCode);
      // Our credentials were refused: claim nothing more this pass.
      if (summary.stopped) break;
    }
    if (claim.json.length < REMINDER_CLAIM_CHUNK || Date.now() >= claimUntil) break;
  }
  return errors.length ? Object.assign(result, { errors: Array.from(new Set(errors)) }) : result;
}

/** The announcement pass's result with the reminder pass folded in (`reminders` + its error codes). */
/** @param {DispatchResult} result @param {Partial<ReminderResult> & { ok: boolean }} reminders @returns {DispatchResult} */
export function withReminderResult(result, reminders) {
  const out = Object.assign({}, result, {
    reminders: { sessions: reminders.sessions || 0, claimed: reminders.claimed || 0, sent: reminders.sent || 0, failed: reminders.failed || 0, removed: reminders.removed || 0 },
  });
  const codes = (result.errors || []).concat(reminders.ok ? reminders.errors || [] : [reminders.error || "reminders_failed"]);
  if (codes.length) out.errors = codes;
  return out;
}

