// @ts-check
// server.js: bookmark reminders (app backend schema 7). From the baked plan
// (APP_REMINDERS, push.mjs) every session starting within leadMinutes is claimed once
// per attendee (claim_session_reminders) and sent through push.mjs's send path; the
// dispatch runner folds the result into its pass. Ships between push.mjs's two parts.
// Assembly contract: core.mjs.
/** @import { AppBackendConfig, DispatchResult, Env, PushDeps, PushJob, PushSubscriptionRow, ReminderPlan, ReminderResult, ReminderSession } from "./types.js" */
import { buildPushPayload, pushAuthErrorCode, pushCall, pushErrorCode, pushHeaders, sendToSubscriptions } from "./push.mjs";

// ---SERVER_PART:reminders---
// Bookmark reminders. claim_session_reminders reads at most this many sessions per call.
const REMINDER_SESSIONS_PER_PASS = 200;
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
 * Remind every attendee who bookmarked a session starting soon. Claim first, send
 * after: claim_session_reminders records each (attendee, session) once and returns
 * only the new rows, so concurrent instances and restarts never send twice.
 */
/** @param {AppBackendConfig} config @param {Env} env @param {PushDeps} deps @returns {Promise<ReminderResult>} */
export async function dispatchDueReminders(config, env, deps) {
  const now = deps.now ? deps.now() : Date.now();
  const due = dueReminderSessions(deps.reminders, now);
  /** @type {ReminderResult} */
  const result = { ok: true, sessions: due.length, claimed: 0, sent: 0, failed: 0, removed: 0 };
  if (!due.length) return result;
  const serviceKey = String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim();
  const claim = await pushCall(deps, config.url + "/rest/v1/rpc/claim_session_reminders", {
    method: "POST",
    headers: pushHeaders(serviceKey),
    body: JSON.stringify({ p_session_ids: due.map(function (s) { return s.key; }) }),
  });
  if (claim.status !== 200 || !Array.isArray(claim.json)) return Object.assign(result, { ok: false, error: pushErrorCode("reminder_claim", claim) });
  const bySession = new Map(due.map(function (s) { return [s.key, s]; }));
  const claimed = claim.json.filter(function (r) { return r && REMINDER_USER_ID_RE.test(String(r.user_id)) && bySession.has(r.session_id); });
  result.claimed = claimed.length;
  if (!claimed.length) return result;

  /** @type {string[]} */
  const errors = [];
  const users = Array.from(new Set(claimed.map(function (r) { return String(r.user_id).toLowerCase(); })));
  /** @type {Map<string, PushSubscriptionRow[]>} */
  const subscriptionsOf = new Map();
  for (let i = 0; i < users.length; i += REMINDER_USERS_PER_QUERY) {
    const chunk = users.slice(i, i + REMINDER_USERS_PER_QUERY);
    const r = await pushCall(deps, config.url + "/rest/v1/push_subscriptions?select=id,user_id,endpoint,p256dh,auth,failed_count&user_id=in.(" + chunk.join(",") + ")", {
      headers: pushHeaders(serviceKey),
    });
    if ((r.status !== 200 && r.status !== 206) || !Array.isArray(r.json)) {
      errors.push(pushErrorCode("reminder_subscriptions", r));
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
    // @ts-expect-error every claimed row was filtered to a due session (bySession.has above)
    const session = bySession.get(row.session_id);
    const payload = buildReminderPayload(session);
    // Push services drop the message once the session has started.
    const ttl = Math.max(1, Math.floor((session.at - now) / 1000));
    for (const sub of subscriptionsOf.get(String(row.user_id).toLowerCase()) || []) jobs.push({ sub: sub, payload: payload, ttl: ttl });
  }
  const summary = await sendToSubscriptions(config, env, jobs, deps);
  Object.assign(result, { sent: summary.sent, failed: summary.failed, removed: summary.removed });
  const authCode = pushAuthErrorCode(summary);
  if (authCode) errors.push(authCode);
  return errors.length ? Object.assign(result, { errors: errors }) : result;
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

