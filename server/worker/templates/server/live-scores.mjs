// @ts-check
// server.js: GET /api/live-scores, the Teams & scores scoreboard the installed app polls.
// Assembly contract: core.mjs.
import { app } from "./core.mjs";
import { APP_BACKEND } from "./app-backend-health.mjs";

// ---SERVER_PART:live-scores---
// Teams & scores live scoreboard (editor: Schedule tab → Teams → "Publish scores"). Two
// sources, one response: `{ v: 1, updatedAt, points }` (the app's parseLiveScores shape).
//  - An app with a valid festival app backend (APP_BACKEND.liveScores, baked when Teams &
//    scores is ready with that backend): the organizer's "Publish scores" writes
//    live_scores (team points) and live_scores_meta (the publish time, set by the
//    project's clock) into the festival project, and this route reads both with the
//    PUBLIC anon key — row-level security lets everyone read them — so it needs no
//    Railway secret and never calls the editor.
//  - Any other app (no valid backend): the editor writes the JSON to one object on the
//    media CDN; this route proxies it, so the media bucket needs no CORS. The ?b= bucket
//    changes every 10s, so the CDN copy is never more than ~10s old whatever its cache
//    rules.
// Either way the 5s memo (one shared in-flight request) keeps a crowd of phones to one
// upstream read per instance. Not an app, or Teams & scores off → 404; never published
// → 204; upstream down (or a publish caught half-way) → the last good copy.
const LIVE_SCORES_URL = /*SCAFFOLD:LIVE_SCORES_URL*/ "";
const LIVE_SCORES_BUCKET_MS = 10000;
const LIVE_SCORES_FETCH_TIMEOUT_MS = 4000;
const LIVE_SCORES_MAX_TEAMS = 1000;
// The CDN copy is written by the editor's "Publish scores" (its route accepts 128 kB of
// JSON); a bigger body is not ours, so it is never buffered past this and never served.
const LIVE_SCORES_CDN_MAX_BYTES = 256 * 1024;
/** @type {{ at: number, body: string, pending: Promise<void> | null }} */
let liveScores = { at: 0, body: "", pending: null };
/** Where this app's scores live: the festival project, the media CDN, or nowhere. */
/** @returns {"backend" | "cdn" | null} */
function liveScoresSource() {
  if (APP_BACKEND.liveScores === true && typeof APP_BACKEND.url === "string" && typeof APP_BACKEND.anonKey === "string") return "backend";
  return LIVE_SCORES_URL ? "cdn" : null;
}
/** The scoreboard JSON from the festival project, or the last good copy when it cannot be read. */
/** @returns {Promise<string>} */
function readBackendScores() {
  const url = String(APP_BACKEND.url) + "/rest/v1/";
  const key = String(APP_BACKEND.anonKey);
  /** @type {Record<string, string>} */
  const headers = { apikey: key, Accept: "application/json" };
  // A legacy anon key is a JWT and also goes in Authorization; a publishable key does not.
  if (key.split(".").length === 3) headers.Authorization = "Bearer " + key;
  const signal = AbortSignal.timeout(LIVE_SCORES_FETCH_TIMEOUT_MS);
  /** @param {string} path */
  const read = function (path) {
    return fetch(url + path, { headers: headers, signal: signal, redirect: "error" }).then(function (r) { return r.ok ? r.json() : null; });
  };
  return Promise.all([
    read("live_scores_meta?select=updated_at&id=eq.1"),
    read("live_scores?select=team_id,points&order=team_id.asc&limit=" + LIVE_SCORES_MAX_TEAMS),
  ]).then(function (answers) {
    const meta = answers[0];
    const rows = answers[1];
    if (!Array.isArray(meta) || !Array.isArray(rows)) return liveScores.body;
    // No publish time: never published (204), or a publish is rewriting it right now (keep the last copy).
    const at = meta[0] ? Date.parse(String(meta[0].updated_at)) : NaN;
    if (!Number.isFinite(at)) return liveScores.body;
    /** @type {Record<string, number>} */
    const points = {};
    for (const row of rows) {
      const n = row && typeof row.points === "string" ? Number(row.points) : row && row.points;
      if (row && typeof row.team_id === "string" && typeof n === "number" && Number.isFinite(n)) points[row.team_id] = n;
    }
    return JSON.stringify({ v: 1, updatedAt: new Date(at).toISOString(), points: points });
  });
}
/**
 * The CDN body read as a stream and dropped (null) once it passes
 * LIVE_SCORES_CDN_MAX_BYTES, so a wrong or hostile object never fills memory.
 */
/** @param {globalThis.Response} r @returns {Promise<string | null>} */
async function readCdnScores(r) {
  if (!r.body) return "";
  const reader = r.body.getReader();
  /** @type {Uint8Array[]} */
  const chunks = [];
  let size = 0;
  for (;;) {
    const step = await reader.read();
    if (step.done) break;
    size += step.value.byteLength;
    if (size > LIVE_SCORES_CDN_MAX_BYTES) {
      reader.cancel().catch(function () {});
      return null;
    }
    chunks.push(step.value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
/** The scoreboard JSON from the media CDN (no redirects followed), or the last good copy. */
/** @param {number} now @returns {Promise<string>} */
function readCdnScoresCopy(now) {
  return fetch(LIVE_SCORES_URL + "?b=" + Math.floor(now / LIVE_SCORES_BUCKET_MS), { signal: AbortSignal.timeout(LIVE_SCORES_FETCH_TIMEOUT_MS), redirect: "error" })
    .then(function (r) {
      if (r.status === 404) return "";
      if (!r.ok) return liveScores.body;
      return readCdnScores(r).then(function (body) { return body === null ? liveScores.body : body; });
    });
}
/** @returns {Promise<void>} */
function refreshLiveScores() {
  if (!liveScores.pending) {
    const now = Date.now();
    const next = liveScoresSource() === "backend" ? readBackendScores() : readCdnScoresCopy(now);
    liveScores.pending = next
      .catch(function () { return liveScores.body; })
      .then(function (body) { liveScores = { at: Date.now(), body: body, pending: null }; });
  }
  return liveScores.pending;
}
app.get("/api/live-scores", async function (req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!liveScoresSource()) return res.status(404).json({ error: "Not found" });
  if (Date.now() - liveScores.at > 5000) await refreshLiveScores();
  if (!liveScores.body) return res.status(204).end();
  res.type("application/json").send(liveScores.body);
});
