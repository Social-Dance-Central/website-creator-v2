// @ts-check
// server.js: GET /api/live-scores, the Teams & scores scoreboard the installed app polls.
// Assembly contract: core.mjs.
import { app, readCapped, readCappedJson } from "./core.mjs";
import { APP_BACKEND } from "./app-backend-health.mjs";

// ---SERVER_PART:live-scores---
// Teams & scores live scoreboard (editor: Schedule tab → Teams → "Publish scores"). Two
// sources, one response: `{ v: 1, updatedAt, points }` (the app's parseLiveScores shape;
// from the festival project at schema 34 also `members`, each team's members' personal
// points by lower-cased team name, which the app adds to the team it names).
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
// → 204; upstream down, or a read that may mix two publishes (see readBackendScores) →
// the last good copy.
const LIVE_SCORES_URL = /*SCAFFOLD:LIVE_SCORES_URL*/ "";
const LIVE_SCORES_BUCKET_MS = 10000;
const LIVE_SCORES_FETCH_TIMEOUT_MS = 4000;
const LIVE_SCORES_MAX_TEAMS = 1000;
// The CDN copy is written by the editor's "Publish scores" (its route accepts 128 kB of
// JSON) and the project holds at most LIVE_SCORES_MAX_TEAMS short rows; a bigger body is
// not ours, so it is never buffered past this (readCapped, core.mjs) and never served.
const LIVE_SCORES_MAX_BYTES = 256 * 1024;
/** @type {{ at: number, body: string, pending: Promise<void> | null }} */
let liveScores = { at: 0, body: "", pending: null };
/** Where this app's scores live: the festival project, the media CDN, or nowhere. */
/** @returns {"backend" | "cdn" | null} */
function liveScoresSource() {
  if (APP_BACKEND.liveScores === true && typeof APP_BACKEND.url === "string" && typeof APP_BACKEND.anonKey === "string") return "backend";
  return LIVE_SCORES_URL ? "cdn" : null;
}
/**
 * The scoreboard JSON from the festival project, or the last good copy when it cannot be
 * read. The publish time (live_scores_meta) and the points (live_scores) are two
 * PostgREST requests, i.e. two snapshots, so they are read like a seqlock: the time, then
 * the points, then the time again, one after the other. Only when both times are the same
 * valid time do the points belong to that publish (or to a later one whose time is not
 * committed yet, which the next read picks up with its newer time): a new time is never
 * paired with the points of the publish before it, which phones would keep (they refuse a
 * later copy with the same time). Schema 13's publish_live_scores() writes both tables in
 * one transaction; a project at schema 12 or below gets the editor's separate requests,
 * which delete and re-insert the meta row, so its time can also be missing for a moment.
 * Any difference, a missing time on either read or a failed request keeps the last copy
 * ("" = never published → 204) until the next refresh.
 */
/** @returns {Promise<string>} */
async function readBackendScores() {
  const url = String(APP_BACKEND.url) + "/rest/v1/";
  const key = String(APP_BACKEND.anonKey);
  /** @type {Record<string, string>} */
  const headers = { apikey: key, Accept: "application/json" };
  // A legacy anon key is a JWT and also goes in Authorization; a publishable key does not.
  if (key.split(".").length === 3) headers.Authorization = "Bearer " + key;
  const signal = AbortSignal.timeout(LIVE_SCORES_FETCH_TIMEOUT_MS);
  /** @param {string} path @returns {Promise<unknown>} */
  const read = async function (path) {
    const r = await fetch(url + path, { headers: headers, signal: signal, redirect: "error" });
    if (!r.ok) {
      r.body?.cancel().catch(function () {});
      return null;
    }
    return readCappedJson(r, LIVE_SCORES_MAX_BYTES);
  };
  /** The publish time in ms, NaN when there is none (or the answer is not the expected array). */
  /** @param {unknown} meta @returns {number} */
  const publishedAt = function (meta) {
    return Array.isArray(meta) && meta[0] ? Date.parse(String(meta[0].updated_at)) : NaN;
  };
  const META = "live_scores_meta?select=updated_at&id=eq.1";
  const before = publishedAt(await read(META));
  if (!Number.isFinite(before)) return liveScores.body;
  const rows = await read("live_scores?select=team_id,points&order=team_id.asc&limit=" + LIVE_SCORES_MAX_TEAMS);
  if (!Array.isArray(rows)) return liveScores.body;
  // The members' personal points per lower-cased team name (schema 34), read inside the same
  // seqlock: every change to them stamps live_scores_meta. A project before schema 34 has no
  // such function (404): the scoreboard alone. Any other failure keeps the last copy, so a
  // copy without the members is never served under a time phones would then hold on to.
  const membersRes = await fetch(url + "rpc/team_member_points", { headers: headers, signal: signal, redirect: "error" });
  /** @type {unknown} */
  let memberRows = null;
  if (membersRes.ok) memberRows = await readCappedJson(membersRes, LIVE_SCORES_MAX_BYTES);
  else {
    membersRes.body?.cancel().catch(function () {});
    if (membersRes.status !== 404) return liveScores.body;
  }
  if (membersRes.ok && (!memberRows || typeof memberRows !== "object" || Array.isArray(memberRows))) return liveScores.body;
  const after = publishedAt(await read(META));
  if (after !== before) return liveScores.body;
  /** @type {Record<string, number>} */
  const points = {};
  for (const row of rows) {
    const n = row && typeof row.points === "string" ? Number(row.points) : row && row.points;
    if (row && typeof row.team_id === "string" && typeof n === "number" && Number.isFinite(n)) points[row.team_id] = n;
  }
  /** @type {{ v: number, updatedAt: string, points: Record<string, number>, members?: Record<string, number> }} */
  const body = { v: 1, updatedAt: new Date(before).toISOString(), points: points };
  if (memberRows) {
    /** @type {Record<string, number>} */
    const members = {};
    for (const [team, value] of Object.entries(/** @type {Record<string, unknown>} */ (memberRows)).slice(0, LIVE_SCORES_MAX_TEAMS)) {
      const n = typeof value === "string" ? Number(value) : value;
      if (team.length > 0 && team.length <= 80 && typeof n === "number" && Number.isFinite(n)) members[team] = n;
    }
    body.members = members;
  }
  return JSON.stringify(body);
}
/** The scoreboard JSON from the media CDN (no redirects followed), or the last good copy. */
/** @param {number} now @returns {Promise<string>} */
function readCdnScoresCopy(now) {
  return fetch(LIVE_SCORES_URL + "?b=" + Math.floor(now / LIVE_SCORES_BUCKET_MS), { signal: AbortSignal.timeout(LIVE_SCORES_FETCH_TIMEOUT_MS), redirect: "error" })
    .then(function (r) {
      if (r.status === 404 || !r.ok) {
        // The body is not needed: release the connection instead of leaving it to GC.
        r.body?.cancel().catch(function () {});
        return r.status === 404 ? "" : liveScores.body;
      }
      return readCapped(r, LIVE_SCORES_MAX_BYTES).then(function (body) { return body === null ? liveScores.body : body; });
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
