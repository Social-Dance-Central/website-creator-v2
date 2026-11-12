// @ts-check
// server.js: the Notifications plugin's push sender. push-send = the allowlisted,
// time-boxed Web Push fan-out to the festival project's subscriptions and the due-
// announcement pass; push-dispatch = the one-pass-at-a-time runner (announcements, then
// bookmark reminders from reminders.mjs), subscription pruning, the minute timer and the
// organizer-only POST routes. reminders.mjs ships BETWEEN the two parts, inside the
// APP_PUSH_START/END block app-push.test.ts evaluates. Assembly contract: core.mjs.
/** @import { Request, Response, NextFunction } from "express" */
/** @import { Announcement, AnnouncementResult, AppBackendConfig, DispatchResult, Env, PruneResult, PushCallResult, PushDeps, PushJob, PushLimits, PushSubscriptionRow, ReminderPlan, SendSummary, WebPush } from "./types.js" */
import { app, clientIp, makeWindowLimiter, readCappedJson } from "./core.mjs";
import { APP_BACKEND } from "./app-backend-health.mjs";
import { dispatchDueReminders, hasReminders, withReminderResult } from "./reminders.mjs";

// ---SERVER_PART:push-send---
// ---APP_PUSH_START---
// Notifications plugin (Admin → App mode → Plugins): push notifications from THIS server
// to the attendees' phones, with the site's own VAPID keys, through the browsers' push
// services (standard Web Push — no third-party messaging service). Organizers write
// announcements into the festival project from the editor's Notifications tab; this
// server sends every announcement whose publish time has come (a minute-by-minute
// timer, plus POST /api/v1/announcements/dispatch for "send now") and logs the result
// in announcement_deliveries. Subscriptions the push service no longer knows (404/410)
// are removed on the spot; only a push service REJECTING the message (400/413) counts
// up — our own timeouts, network errors, 429 and 5xx never do — and
// POST /api/v1/push/prune drops the ones that failed twice. A 401/403 means the push
// service refused the VAPID key: a subscription made with ANOTHER push key (schema 9
// stores the key each one was made with; "Regenerate push keys" leaves the old ones
// behind) is deleted as stale, and so is one of unknown key (stored before schema 9) on
// a push service that accepted another send of the same pass; only refusals of
// subscriptions made with the CURRENT key mean our own VAPID credentials are wrong
// (a consistent run of them stops the pass, logs one rate-limited configuration error
// and gives the announcement back for the next pass). Only the browsers' known
// push services are ever contacted (PUSH_ENDPOINT_RE); any other stored endpoint is
// deleted unsent. Every send and every pass is time-boxed, so one silent endpoint can
// never wedge the dispatcher, and a failing pass logs one rate-limited line. Both
// routes need an organizer's bearer token (verified against the festival project),
// never a password. The same pass also sends bookmark reminders (schema 7): the
// export bakes every session's start instant (deps.reminders, from APP_REMINDERS);
// each session starting within leadMinutes and not started yet is claimed in bounded
// chunks (claim_session_reminders: a reminders_sent row per attendee who bookmarked it
// and has a subscription, only rows not recorded before come back, at most 500 a call)
// and only the claimed reminders are sent, through the same allowlisted, time-boxed
// send path, with a TTL that expires at the session's start. Self-contained (deps injected) so the
// scaffold tests run the exact shipped code with a mocked fetch and web-push.
const PUSH_TTL_SECONDS = 6 * 60 * 60;
const PUSH_CONCURRENCY = 16;
// Subscriptions are read 250 rows a page: a row can serialise to about 1.5 kB (a 1024-char
// endpoint, keys, the push key), so a full page stays far below pushCall's 1 MiB body cap.
const PUSH_PAGE_SIZE = 250;
// The most of a festival project's answer pushCall reads (readCappedJson, core.mjs).
const PUSH_CALL_MAX_BYTES = 1048576;
const PUSH_BATCH = 10;
// web-push's socket timeout per send; the send itself is also abandoned a little later
// (a push service that trickles bytes keeps the socket "active").
const PUSH_CALL_TIMEOUT_MS = 15000;
const PUSH_SEND_TIMEOUT_MS = 10000;
const PUSH_SEND_DEADLINE_MS = PUSH_SEND_TIMEOUT_MS + 5000;
// A dispatch pass always settles within this, so the next timer tick can run again.
const PUSH_PASS_DEADLINE_MS = 5 * 60 * 1000;
// Web Push caps the encrypted record at 4096 bytes (FCM: 4 KB of payload); the JSON
// payload stays well below that after encryption overhead. The body is cut by BYTES.
const PUSH_PAYLOAD_MAX_BYTES = 3000;
// The due-announcement read. Schema 10 adds the type (info / schedule / urgent), schema 25
// the house (team, its colour, the names it goes by, "only this house"); an older project
// refuses a select naming a column it lacks, so the pass then reads the columns it has
// and sends every announcement with what it knows instead of none.
const ANNOUNCEMENT_COLUMNS = "id,title,body,url,publish_at,kind,team,team_color,team_keys,team_only";
const ANNOUNCEMENT_COLUMNS_SCHEMA_10 = "id,title,body,url,publish_at,kind";
const ANNOUNCEMENT_COLUMNS_SCHEMA_9 = "id,title,body,url,publish_at";
// At most one "[push] … failed" log line per this interval (the timer runs every minute).
const PUSH_ERROR_LOG_INTERVAL_MS = 10 * 60 * 1000;
// 401/403 from a push service = the VAPID JWT was refused. For a subscription made with
// the site's CURRENT push key that is our configuration (key pair, subject, clock skew):
// after this many such refusals with no send delivered, the fan-out stops (the rest of
// the pass would only fail the same way) and what it was sending waits for the next pass.
const PUSH_AUTH_STOP_AFTER = 5;
const PUSH_AUTH_HINT = " (push services refused this server's VAPID credentials: check VAPID_PRIVATE_KEY, VAPID_SUBJECT and the server clock)";
// The browsers' push services: FCM (Chrome, Edge on Android, Samsung, Opera),
// Mozilla autopush (Firefox: updates.push.services.mozilla.com), Apple (Safari:
// web.push.apple.com) and Windows WNS (*.notify.windows.com). Anything else is not a
// push service, so contacting it would be a blind request to an attacker-chosen host.
// Mirror of PUSH_ENDPOINT_RE in src/lib/public/attendee-api.ts and of the
// push_subscriptions_endpoint_push_service CHECK (supabase-app/migrations/0006_push_hardening.sql).
const PUSH_ENDPOINT_RE = /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)(:443)?\//;

/** @param {unknown} endpoint @returns {boolean} */
function isAllowedPushEndpoint(endpoint) {
  return typeof endpoint === "string" && endpoint.length <= 1024 && PUSH_ENDPOINT_RE.test(endpoint);
}

/** Which push service an (allowlisted) endpoint belongs to: a delivery there proves our credentials work for it. */
/** @param {string} endpoint @returns {string} */
function pushServiceOf(endpoint) {
  const match = /^https:\/\/([^/:]+)/.exec(endpoint);
  const host = match ? match[1] : "";
  for (const suffix of [".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"]) {
    if (host.endsWith(suffix)) return suffix;
  }
  return host;
}

/**
 * Was this subscription made with the push key the server sends with? "current", "stale"
 * (another key: the site regenerated its push keys since) or "unknown" (stored before
 * schema 9, or by an app published before it).
 */
/** @param {PushSubscriptionRow} sub @param {string} currentKey @returns {"current" | "stale" | "unknown"} */
function subscriptionKeyState(sub, currentKey) {
  const key = sub && typeof sub.push_public_key === "string" ? sub.push_public_key : "";
  if (!key) return "unknown";
  return key === currentKey ? "current" : "stale";
}

/** The push message as JSON, at most PUSH_PAYLOAD_MAX_BYTES (UTF-8): the body is cut with "…". */
/** @param {Announcement} announcement @returns {string} */
export function buildPushPayload(announcement) {
  /** @type {{ id: string, title: string, body: string, url: string, kind?: string, team?: string, color?: string }} */
  const message = { id: announcement.id, title: announcement.title, body: announcement.body || "", url: announcement.url || "/" };
  // Schema 10: the type travels for the worker's title prefix and the in-app popup; untyped (info) adds nothing.
  if (announcement.kind === "schedule" || announcement.kind === "urgent") message.kind = announcement.kind;
  // Schema 25: a house announcement carries the house's name (the title prefix) and colour (the in-app label).
  if (announcement.kind === "team" && typeof announcement.team === "string" && announcement.team.trim()) {
    message.kind = "team";
    message.team = announcement.team.trim().slice(0, 80);
    if (typeof announcement.team_color === "string" && announcement.team_color) message.color = announcement.team_color.slice(0, 80);
  }
  /** @param {object} m @returns {number} */
  const size = function (m) { return Buffer.byteLength(JSON.stringify(m), "utf8"); };
  if (size(message) <= PUSH_PAYLOAD_MAX_BYTES) return JSON.stringify(message);
  // A link too long to travel even without the body: the tap opens the app instead.
  if (size(Object.assign({}, message, { body: "…" })) > PUSH_PAYLOAD_MAX_BYTES) message.url = "/";
  const chars = Array.from(message.body); // code points: never split a surrogate pair
  /** @param {number} n */
  const cut = function (n) { return Object.assign({}, message, { body: chars.slice(0, n).join("") + "…" }); };
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (size(cut(mid)) <= PUSH_PAYLOAD_MAX_BYTES) lo = mid; else hi = mid - 1;
  }
  return JSON.stringify(cut(lo));
}

/**
 * What a failed send means for the subscription: "gone" (404/410: delete it),
 * "rejected" (400/413, the push service refused this message: counts toward pruning),
 * "auth" (401/403: the push service refused the VAPID key — a stale subscription made
 * with another key, or this server's own key, subject or clock; subscriptionKeyState
 * decides which; never counted toward pruning) or "transient" (timeout, network, 429,
 * 5xx: our side or theirs, never the phone's fault).
 */
/** @param {any} error @returns {"gone" | "rejected" | "auth" | "transient"} */
function pushFailureKind(error) {
  const status = error && typeof error.statusCode === "number" ? error.statusCode : 0;
  if (status === 404 || status === 410) return "gone";
  if (status === 401 || status === 403) return "auth";
  if (status === 400 || status === 413) return "rejected";
  return "transient";
}

/** Settles like `promise`, or rejects with a TimeoutError after `ms`. */
/** @template T @param {Promise<T>} promise @param {number} ms @returns {Promise<T>} */
function withPushDeadline(promise, ms) {
  /** @type {NodeJS.Timeout} */
  // @ts-expect-error null only until the Promise executor below sets it (synchronously)
  let timer = null;
  const expired = new Promise(function (_resolve, reject) {
    timer = setTimeout(function () { reject(Object.assign(new Error("timed out"), { name: "TimeoutError" })); }, ms);
  });
  return Promise.race([promise, expired]).finally(function () { clearTimeout(timer); });
}

/** @param {PushDeps} deps @returns {PushLimits} */
export function pushLimits(deps) {
  return Object.assign({ sendTimeoutMs: PUSH_SEND_TIMEOUT_MS, sendDeadlineMs: PUSH_SEND_DEADLINE_MS, passDeadlineMs: PUSH_PASS_DEADLINE_MS }, deps && deps.limits);
}

/** @param {AppBackendConfig} config @param {Env} env @returns {boolean} */
function pushConfigured(config, env) {
  return !!(config && config.notifications === true && typeof config.url === "string" && config.url && config.anonKey && config.pushPublicKey
    && String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim() && String(env["VAPID_PRIVATE_KEY"] || "").trim());
}

/** @param {string} key @param {Record<string, string>} [extra] @returns {Record<string, string>} */
export function pushHeaders(key, extra) {
  const headers = { apikey: key, Authorization: "Bearer " + key, Accept: "application/json", "Content-Type": "application/json" };
  return Object.assign(headers, extra || {});
}

/**
 * One time-boxed call to the festival project: { status, json, headers } (status 0 =
 * unreachable). The body is streamed under PUSH_CALL_MAX_BYTES: a bigger one is never
 * buffered, and its json is null.
 */
/** @param {PushDeps} deps @param {string} url @param {RequestInit} init @returns {Promise<PushCallResult>} */
export async function pushCall(deps, url, init) {
  try {
    const res = await deps.fetch(url, Object.assign({ redirect: "manual", signal: AbortSignal.timeout(PUSH_CALL_TIMEOUT_MS) }, init));
    const json = await readCappedJson(res, PUSH_CALL_MAX_BYTES);
    return { status: res.status, json: json, headers: res.headers };
  } catch (error) {
    return { status: 0, json: null, headers: null, error: error && error.name === "TimeoutError" ? "timeout" : "network" };
  }
}

/** Is the bearer token a signed-in ORGANIZER of the festival project? (attendees are anonymous → false). */
/** @param {AppBackendConfig} config @param {unknown} token @param {PushDeps} deps @returns {Promise<{ ok: true } | { ok: false, status: number }>} */
async function verifyOrganizer(config, token, deps) {
  const value = String(token || "").trim();
  if (!value) return { ok: false, status: 401 };
  const r = await pushCall(deps, config.url + "/rest/v1/rpc/is_app_organizer", {
    method: "POST",
    // @ts-expect-error the routes reach this only when pushConfigured() (anonKey set)
    headers: { apikey: config.anonKey, Authorization: "Bearer " + value, Accept: "application/json", "Content-Type": "application/json" },
    body: "{}",
  });
  if (r.status === 0) return { ok: false, status: 503 };
  if (r.status === 401) return { ok: false, status: 401 };
  if (r.status !== 200) return { ok: false, status: 403 };
  return r.json === true ? { ok: true } : { ok: false, status: 403 };
}

/**
 * Every push subscription row, PUSH_PAGE_SIZE rows a page, paged by key: ordered by the
 * unique id, each page asks for the ids after the last one read (`id=gt.<last>`), so rows
 * deleted or added while the pages load (an eviction, a sign-out, another instance
 * removing a dead endpoint) never shift the window and skip a device, as an offset did.
 * A page that is not a JSON array (a body over pushCall's 1 MiB cap is not parsed) is an
 * ERROR, never "the last page": read as an empty page it would mean "nobody to send to",
 * and the announcement would be marked sent with no phone reached.
 */
/**
 * With `teamKeys` (a house announcement for that house only, schema 25) only the phones of
 * the house's members, through team_push_subscriptions(); no keys, nobody.
 */
/** @param {AppBackendConfig} config @param {string} serviceKey @param {PushDeps} deps @param {string[]} [teamKeys] @returns {Promise<PushSubscriptionRow[]>} */
async function loadSubscriptions(config, serviceKey, deps, teamKeys) {
  /** @type {PushSubscriptionRow[]} */
  const rows = [];
  if (teamKeys && teamKeys.length === 0) return rows;
  let after = "";
  for (;;) {
    const range = "order=id.asc&limit=" + PUSH_PAGE_SIZE + (after ? "&id=gt." + encodeURIComponent(after) : "");
    const r = teamKeys
      ? await pushCall(deps, config.url + "/rest/v1/rpc/team_push_subscriptions?" + range, {
        method: "POST",
        headers: pushHeaders(serviceKey),
        body: JSON.stringify({ p_keys: teamKeys }),
      })
      : await pushCall(deps, config.url + "/rest/v1/push_subscriptions?select=id,endpoint,p256dh,auth,failed_count,push_public_key&" + range, {
        headers: pushHeaders(serviceKey),
      });
    if (r.status !== 200 && r.status !== 206) throw new Error("subscriptions_" + (r.status === 0 ? r.error : "http_" + r.status));
    if (!Array.isArray(r.json)) throw new Error("subscriptions_bad_page");
    /** @type {PushSubscriptionRow[]} */
    const page = r.json;
    rows.push(...page);
    const last = page[page.length - 1];
    if (page.length < PUSH_PAGE_SIZE || !last || typeof last.id !== "string" || !last.id) return rows;
    after = last.id;
  }
}

/**
 * Deliver each job ({ sub, payload, ttl }) to its subscription row: drops dead endpoints,
 * counts the rest. A subscription's jobs (two reminders at once) go out one after the
 * other from one worker; once it is removed (or refused) its remaining jobs count as
 * failed, unsent. Subscriptions made with the current push key go first, so a pass with
 * working credentials delivers early. A refused (401/403) subscription made with another
 * key is deleted; one of unknown key is deleted after the fan-out when its push service
 * accepted another send. Refusals of current-key subscriptions (or of unknown-key ones
 * when there is no current-key subscription at all) can stop the pass: after
 * PUSH_AUTH_STOP_AFTER of them with nothing delivered, or when every one of them was
 * refused and nothing was delivered. `stopped` with `sent === 0` means nothing was
 * delivered, so the caller may give back what it claimed.
 */
/** @param {AppBackendConfig} config @param {Env} env @param {PushJob[]} jobs @param {PushDeps} deps @returns {Promise<SendSummary>} */
export async function sendToSubscriptions(config, env, jobs, deps) {
  const serviceKey = String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim();
  /** @type {{ subject: string, publicKey: string, privateKey: string }} */
  const vapidDetails = {
    subject: String(env["VAPID_SUBJECT"] || "").trim() || "mailto:noreply@socialdancecentral.com",
    // @ts-expect-error the dispatcher runs only when pushConfigured() (pushPublicKey set)
    publicKey: config.pushPublicKey,
    privateKey: String(env["VAPID_PRIVATE_KEY"] || "").trim(),
  };
  const limits = pushLimits(deps);
  const summary = { total: jobs.length, sent: 0, failed: 0, removed: 0 };
  /** @type {Map<string, { sub: PushSubscriptionRow, items: PushJob[] }>} */
  const bySubscription = new Map();
  for (const job of jobs) {
    if (!bySubscription.has(job.sub.id)) bySubscription.set(job.sub.id, { sub: job.sub, items: [] });
    // @ts-expect-error set on the line above when missing
    bySubscription.get(job.sub.id).items.push(job);
  }
  const currentKey = String(config.pushPublicKey || "").trim();
  /** @param {{ sub: PushSubscriptionRow }} entry */
  const keyState = function (entry) { return subscriptionKeyState(entry.sub, currentKey); };
  const rank = { current: 0, unknown: 1, stale: 2 };
  // Stable sort (ES2019): within a rank the load order (oldest first) stays.
  const queue = Array.from(bySubscription.values()).sort(function (a, b) { return rank[keyState(a)] - rank[keyState(b)]; });
  const hasCurrent = queue.some(function (entry) { return keyState(entry) === "current"; });
  /** Refusals of these subscriptions mean OUR credentials are wrong. @param {{ sub: PushSubscriptionRow }} entry */
  const tellsConfig = function (entry) { const state = keyState(entry); return state === "current" || (state === "unknown" && !hasCurrent); };
  const telling = queue.filter(function (entry) { return isAllowedPushEndpoint(entry.sub.endpoint) && tellsConfig(entry); }).length;
  let next = 0;
  let authRejected = 0;
  let configRefused = 0;
  let stopped = false;
  /** Push services that accepted a send in this pass. @type {Set<string>} */
  const delivered = new Set();
  /** Unknown-key subscriptions refused (401/403): stale if their push service delivered for someone else. @type {{ sub: PushSubscriptionRow, remove: () => Promise<PushCallResult> }[]} */
  const unknownRefused = [];
  const worker = async function () {
    while (next < queue.length) {
      const { sub, items } = queue[next++];
      if (stopped) { summary.failed += items.length; continue; }
      const target = config.url + "/rest/v1/push_subscriptions?id=eq." + encodeURIComponent(sub.id);
      const remove = function () { return pushCall(deps, target, { method: "DELETE", headers: pushHeaders(serviceKey, { Prefer: "return=minimal" }) }); };
      if (!isAllowedPushEndpoint(sub.endpoint)) {
        // Not a browser push service (stored before schema 6 enforced the list): never contact it.
        summary.failed += items.length;
        summary.removed += 1;
        await remove();
        continue;
      }
      let failedCount = Number(sub.failed_count) || 0;
      for (let i = 0; i < items.length; i += 1) {
        if (stopped) { summary.failed += items.length - i; break; }
        try {
          // @ts-expect-error the dispatcher runs only with web-push loaded (runDispatch)
          await withPushDeadline(deps.webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            items[i].payload,
            { vapidDetails: vapidDetails, TTL: items[i].ttl, urgency: "high", timeout: limits.sendTimeoutMs },
          ), limits.sendDeadlineMs);
          summary.sent += 1;
          delivered.add(pushServiceOf(sub.endpoint));
        } catch (error) {
          summary.failed += 1;
          const kind = pushFailureKind(error);
          if (kind === "gone") {
            summary.removed += 1;
            summary.failed += items.length - i - 1;
            await remove();
            break;
          } else if (kind === "rejected") {
            failedCount += 1;
            await pushCall(deps, target, { method: "PATCH", headers: pushHeaders(serviceKey, { Prefer: "return=minimal" }), body: JSON.stringify({ failed_count: failedCount }) });
          } else if (kind === "auth") {
            // The rest of this subscription's jobs would be refused the same way.
            summary.failed += items.length - i - 1;
            const state = subscriptionKeyState(sub, currentKey);
            if (state === "stale") {
              // Made with a push key the site has since replaced: it can never receive again.
              summary.removed += 1;
              await remove();
              break;
            }
            authRejected += 1;
            if (state === "unknown") unknownRefused.push({ sub: sub, remove: remove });
            if (tellsConfig({ sub: sub })) {
              configRefused += 1;
              if (summary.sent === 0 && configRefused >= PUSH_AUTH_STOP_AFTER) stopped = true;
            }
            break;
          }
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PUSH_CONCURRENCY, queue.length) }, worker));
  // An old subscription (key unknown) refused by a push service that delivered for others
  // in this pass was made with a replaced key: not our credentials, so drop it.
  for (const refused of unknownRefused) {
    if (!delivered.has(pushServiceOf(refused.sub.endpoint))) continue;
    authRejected -= 1;
    summary.removed += 1;
    await refused.remove();
  }
  // Nothing delivered and every subscription that could tell refused our credentials.
  if (!stopped && summary.sent === 0 && telling > 0 && configRefused >= telling) stopped = true;
  if (authRejected || stopped) Object.assign(summary, { authRejected: authRejected, stopped: stopped });
  return summary;
}

/** The error code a fan-out with refused VAPID credentials adds to its pass ("" when none). */
/** @param {SendSummary} summary @returns {string} */
export function pushAuthErrorCode(summary) {
  return summary.stopped ? "push_auth_stopped" : summary.authRejected ? "push_auth_rejected" : "";
}

/** Send one announcement to the loaded subscriptions; drops dead endpoints, counts the rest. */
/** @param {AppBackendConfig} config @param {Env} env @param {Announcement} announcement @param {PushSubscriptionRow[]} subscriptions @param {PushDeps} deps @returns {Promise<SendSummary>} */
async function sendToAll(config, env, announcement, subscriptions, deps) {
  const payload = buildPushPayload(announcement);
  return sendToSubscriptions(config, env, subscriptions.map(function (sub) { return { sub: sub, payload: payload, ttl: PUSH_TTL_SECONDS }; }), deps);
}

/**
 * Send every announcement whose publish_at has come and that no one sent yet. The
 * subscriptions are loaded first; then each announcement is claimed (sent_at set only
 * where still null, representation returned), so two server instances never send the
 * same announcement twice, and a failed load leaves it due for the next pass. A fan-out
 * that stopped on refused credentials with nothing delivered gives its claim back
 * (sent_at reset), so the announcement goes out once the credentials work.
 */
/** @param {AppBackendConfig} config @param {Env} env @param {PushDeps} deps @returns {Promise<DispatchResult>} */
async function dispatchDueAnnouncements(config, env, deps) {
  const serviceKey = String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim();
  const nowIso = new Date(deps.now ? deps.now() : Date.now()).toISOString();
  /** @param {string} columns */
  const dueWith = function (columns) {
    return pushCall(deps, config.url + "/rest/v1/announcements?select=" + columns + "&sent_at=is.null&publish_at=lte." + encodeURIComponent(nowIso) + "&order=publish_at.asc&limit=" + PUSH_BATCH, {
      headers: pushHeaders(serviceKey),
    });
  };
  /** @param {PushCallResult} r */
  const missingColumn = function (r) { return r.status === 400 && r.json !== null && typeof r.json === "object" && r.json.code === "42703"; };
  let due = await dueWith(ANNOUNCEMENT_COLUMNS);
  // A project before schema 25 has no house columns, one at schema 9 no kind (PostgREST: 400,
  // Postgres 42703): read what it has.
  if (missingColumn(due)) due = await dueWith(ANNOUNCEMENT_COLUMNS_SCHEMA_10);
  if (missingColumn(due)) due = await dueWith(ANNOUNCEMENT_COLUMNS_SCHEMA_9);
  if (due.status !== 200 || !Array.isArray(due.json)) return { ok: false, error: pushErrorCode("announcements", due), results: [] };
  /** @type {AnnouncementResult[]} */
  const results = [];
  /** @type {string[]} */
  const errors = [];
  /** @type {PushSubscriptionRow[] | null} */
  let subscriptions = null;
  /** @param {unknown} error */
  const loadError = function (error) {
    const message = error && typeof error === "object" && "message" in error ? error.message : "";
    return typeof message === "string" && /^subscriptions_[a-z0-9_]+$/.test(message) ? message : "subscriptions_failed";
  };
  for (const announcement of due.json) {
    /** @type {PushSubscriptionRow[]} */
    let audience;
    if (announcement.team_only === true) {
      // For one house only (schema 25): its members' phones, read for this announcement.
      const keys = Array.isArray(announcement.team_keys) ? announcement.team_keys.filter(/** @param {unknown} k @returns {k is string} */ function (k) { return typeof k === "string" && k !== ""; }) : [];
      try {
        audience = await loadSubscriptions(config, serviceKey, deps, keys);
      } catch (error) {
        // Not claimed: the next pass tries again.
        errors.push(loadError(error));
        continue;
      }
    } else {
      // Everyone: loaded once per pass, before the first claim; read again only after a
      // fan-out removed rows (dead endpoints), so the next announcement never targets them.
      if (subscriptions === null) {
        try {
          subscriptions = await loadSubscriptions(config, serviceKey, deps);
        } catch (error) {
          // Not claimed: the next pass tries again (the next announcement would fail the same way).
          errors.push(loadError(error));
          break;
        }
      }
      audience = subscriptions;
    }
    const claim = await pushCall(deps, config.url + "/rest/v1/announcements?id=eq." + encodeURIComponent(announcement.id) + "&sent_at=is.null", {
      method: "PATCH",
      headers: pushHeaders(serviceKey, { Prefer: "return=representation" }),
      body: JSON.stringify({ sent_at: nowIso }),
    });
    if (claim.status !== 200) errors.push(pushErrorCode("claim", claim));
    // 200 with no row: another instance claimed it first.
    if (claim.status !== 200 || !Array.isArray(claim.json) || claim.json.length === 0) continue;
    /** @type {SendSummary} */
    let summary;
    try {
      summary = await sendToAll(config, env, announcement, audience, deps);
    } catch {
      errors.push("send_failed");
      summary = { total: 0, sent: 0, failed: 0, removed: 0 };
    }
    if (summary.removed > 0) subscriptions = null;
    const authCode = pushAuthErrorCode(summary);
    if (summary.stopped && summary.sent === 0) {
      // Our credentials were refused and no one got it: give the claim back for a pass that works.
      const release = await pushCall(deps, config.url + "/rest/v1/announcements?id=eq." + encodeURIComponent(announcement.id) + "&sent_at=eq." + encodeURIComponent(nowIso), {
        method: "PATCH",
        headers: pushHeaders(serviceKey, { Prefer: "return=minimal" }),
        body: JSON.stringify({ sent_at: null }),
      });
      if (release.status < 200 || release.status >= 300) errors.push(pushErrorCode("release", release));
      results.push({ id: announcement.id, title: announcement.title, total: summary.total, sent: summary.sent, failed: summary.failed, removed: summary.removed });
      errors.push(authCode);
      break;
    }
    const log = await pushCall(deps, config.url + "/rest/v1/announcement_deliveries", {
      method: "POST",
      headers: pushHeaders(serviceKey, { Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify({ announcement_id: announcement.id, sent: summary.sent, failed: summary.failed, finished_at: new Date().toISOString() }),
    });
    // 409 with a foreign-key violation (23503): an organizer deleted the announcement while it
    // was being sent (any announcement can be deleted). Nothing left to log it against, and
    // not a dispatch failure.
    const deletedMeanwhile = log.status === 409 && log.json !== null && typeof log.json === "object" && log.json.code === "23503";
    if ((log.status < 200 || log.status >= 300) && !deletedMeanwhile) errors.push(pushErrorCode("delivery_log", log));
    results.push({ id: announcement.id, title: announcement.title, total: summary.total, sent: summary.sent, failed: summary.failed, removed: summary.removed });
    if (authCode) errors.push(authCode);
    // The push services refused our credentials: leave the rest unclaimed for the next pass.
    if (summary.stopped) break;
  }
  return errors.length ? { ok: true, results: results, errors: errors } : { ok: true, results: results };
}

/** A log-safe code for a failed project call ("claim_http_401", "announcements_timeout"); never a key, token or URL. */
/** @param {string} step @param {PushCallResult} r @returns {string} */
export function pushErrorCode(step, r) {
  return step + "_" + (r.status === 0 ? r.error || "network" : "http_" + r.status);
}

// ---SERVER_PART:push-dispatch---
/**
 * The dispatcher behind the minute timer and "send now": at most one pass at a time,
 * and every pass settles within passDeadlineMs (a pass still running then is left to
 * finish on its own — announcements and reminders are claimed before sending, so
 * nothing is sent twice). A pass sends due announcements, then due bookmark reminders
 * (when the export baked a reminder plan into deps.reminders). A failing pass logs ONE
 * line of error codes, at most once per PUSH_ERROR_LOG_INTERVAL_MS (the passes in
 * between are counted, not logged).
 */
/** @param {AppBackendConfig} config @param {Env} env @param {PushDeps} deps @returns {() => Promise<DispatchResult>} */
function createDispatchRunner(config, env, deps) {
  const limits = pushLimits(deps);
  const log = deps.log || function (line) { console.error(line); };
  const clock = deps.now || Date.now;
  /** @type {Promise<DispatchResult> | null} */
  let pending = null;
  /** @type {number | null} */
  let lastLogAt = null;
  let unlogged = 0;
  /** @param {DispatchResult} result */
  const report = function (result) {
    const codes = (!result.ok ? [result.error || "failed"] : []).concat(result.errors || []);
    if (!codes.length) return;
    const now = clock();
    if (lastLogAt !== null && now - lastLogAt < PUSH_ERROR_LOG_INTERVAL_MS) { unlogged += 1; return; }
    const safe = Array.from(new Set(codes.map(function (c) { return /^[a-z0-9_]{1,60}$/.test(String(c)) ? String(c) : "error"; })));
    const hint = safe.some(function (c) { return c.indexOf("push_auth_") === 0; }) ? PUSH_AUTH_HINT : "";
    log("[push] announcement dispatch failed: " + safe.join(", ") + hint + (unlogged ? " (+" + unlogged + " failing passes not logged)" : ""));
    lastLogAt = now;
    unlogged = 0;
  };
  return function runDispatch() {
    if (!pending) {
      /** @type {NodeJS.Timeout} */
      // @ts-expect-error null only until the Promise executor below sets it (synchronously)
      let timer = null;
      /** @type {Promise<DispatchResult>} */
      const deadline = new Promise(function (resolve) {
        timer = setTimeout(function () { resolve({ ok: false, error: "pass_deadline", results: [] }); }, limits.passDeadlineMs);
      });
      const pass = Promise.resolve()
        .then(function () { return dispatchDueAnnouncements(config, env, deps); })
        .catch(function () { return { ok: false, error: "failed", results: [] }; })
        .then(/** @param {DispatchResult} result */ function (result) {
          // A pass whose announcement fan-out stopped on refused VAPID credentials does not
          // claim reminders it could not deliver either.
          if (!hasReminders(deps.reminders) || (result.errors || []).indexOf("push_auth_stopped") >= 0) return result;
          return Promise.resolve()
            .then(function () { return dispatchDueReminders(config, env, deps); })
            .catch(function () { return { ok: false, error: "reminders_failed" }; })
            .then(function (reminders) { return withReminderResult(result, reminders); });
        });
      pending = Promise.race([pass, deadline])
        .then(function (result) { report(result); return result; })
        .finally(function () { clearTimeout(timer); pending = null; });
    }
    return pending;
  };
}

/** Drop subscriptions that failed the last two sends; answer with what is left. */
/** @param {AppBackendConfig} config @param {Env} env @param {PushDeps} deps @returns {Promise<PruneResult>} */
async function pruneSubscriptions(config, env, deps) {
  const serviceKey = String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim();
  const gone = await pushCall(deps, config.url + "/rest/v1/push_subscriptions?failed_count=gte.2&select=id", {
    method: "DELETE",
    headers: pushHeaders(serviceKey, { Prefer: "return=representation" }),
  });
  if (gone.status !== 200) return { ok: false, error: gone.status === 0 ? gone.error : "http_" + gone.status };
  const left = await pushCall(deps, config.url + "/rest/v1/push_subscriptions?select=id", {
    headers: pushHeaders(serviceKey, { Range: "0-0", "Range-Unit": "items", Prefer: "count=exact" }),
  });
  const range = left.headers && typeof left.headers.get === "function" ? left.headers.get("content-range") || "" : "";
  // @ts-expect-error exec() matches: the same pattern just passed test()
  const remaining = /\/(\d+)$/.test(range) ? Number(/\/(\d+)$/.exec(range)[1]) : null;
  return { ok: true, removed: Array.isArray(gone.json) ? gone.json.length : 0, remaining: remaining };
}
// ---APP_PUSH_END---

const PUSH_ON = pushConfigured(APP_BACKEND, process.env);
/** @type {WebPush | null} */
let webpushLib = null;
if (PUSH_ON) {
  try { webpushLib = (await import("web-push")).default; } catch (error) { console.error("[push] web-push unavailable:", error && error.message); }
}
// Bookmark reminders (schema 7): every session's start instant + notification text, baked
// at export (server/shared/reminder-plan.ts); {} when reminders are off (no
// festival time zone, or the Notifications / My schedule plugin is off).
/** @type {ReminderPlan} */
const APP_REMINDERS = /*SCAFFOLD:APP_REMINDERS*/ {};
/** @type {PushDeps} */
const pushDeps = { fetch: fetch, webpush: webpushLib, reminders: APP_REMINDERS };
// One pass at a time, each time-boxed; a failing pass logs one rate-limited line (createDispatchRunner).
/** @type {() => Promise<DispatchResult>} */
const runDispatch = PUSH_ON && webpushLib
  ? createDispatchRunner(APP_BACKEND, process.env, pushDeps)
  : function () { return Promise.resolve({ ok: false, error: "not_configured", results: [] }); };
const PUSH_FIRST_DISPATCH_DELAY_MS = 10000;
const PUSH_DISPATCH_INTERVAL_MS = 60000;
if (PUSH_ON && webpushLib) {
  // Scheduled announcements and bookmark reminders: checked every minute; the first pass shortly after boot.
  setTimeout(function () { runDispatch().catch(function () {}); }, PUSH_FIRST_DISPATCH_DELAY_MS).unref();
  setInterval(function () { runDispatch().catch(function () {}); }, PUSH_DISPATCH_INTERVAL_MS).unref();
}
// The editor calls these cross-origin with the organizer's bearer token: allow the preflight.
/** @param {Request} req @param {Response} res @param {NextFunction} next */
function pushCors(req, res, next) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Max-Age", "600");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
}
// The organizer routes' own per-IP budget (not shared with "Check setup", which any visitor can call).
const pushLimited = makeWindowLimiter({ windowMs: 15 * 60 * 1000, max: 30, maxKeys: 10000 });
/** @param {Request} req @param {Response} res @returns {Promise<boolean>} */
async function organizerOnly(req, res) {
  if (!PUSH_ON) { res.status(404).json({ error: "Notifications are not enabled on this site." }); return false; }
  if (pushLimited(clientIp(req))) { res.status(429).json({ error: "Too many requests" }); return false; }
  const auth = String(req.headers.authorization || "");
  const token = auth.indexOf("Bearer ") === 0 ? auth.slice(7) : "";
  const who = await verifyOrganizer(APP_BACKEND, token, pushDeps);
  if (!who.ok) { res.status(who.status).json({ error: who.status === 401 ? "Sign in as an organizer." : who.status === 403 ? "Only organizers can do this." : "The festival project could not be reached." }); return false; }
  return true;
}
app.options("/api/v1/announcements/dispatch", pushCors);
app.post("/api/v1/announcements/dispatch", pushCors, async function (req, res) {
  if (!(await organizerOnly(req, res))) return;
  res.json(await runDispatch());
});
app.options("/api/v1/push/prune", pushCors);
app.post("/api/v1/push/prune", pushCors, async function (req, res) {
  if (!(await organizerOnly(req, res))) return;
  res.json(await pruneSubscriptions(APP_BACKEND, process.env, pushDeps));
});

