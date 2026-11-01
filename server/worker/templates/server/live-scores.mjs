// @ts-check
// server.js: GET /api/live-scores, the same-origin proxy of the Teams & scores
// scoreboard JSON the editor publishes to the media CDN. Assembly contract: core.mjs.
import { app } from "./core.mjs";

// ---SERVER_PART:live-scores---
// Teams & scores live scoreboard (editor: Schedule tab → Teams → "Publish scores"). The
// editor writes the team points to one small JSON object on the media CDN; the installed
// app polls this same-origin route, so the media bucket needs no CORS. The ?b= bucket
// changes every 10s, so the CDN copy is never more than ~10s old whatever its cache rules,
// and the 5s memo (one shared in-flight request) keeps a crowd of phones to one upstream
// fetch per instance. Not an app, or Teams & scores off → baked "" → 404; never published
// → 204; upstream down → the last good copy.
const LIVE_SCORES_URL = /*SCAFFOLD:LIVE_SCORES_URL*/ "";
const LIVE_SCORES_BUCKET_MS = 10000;
const LIVE_SCORES_FETCH_TIMEOUT_MS = 4000;
/** @type {{ at: number, body: string, pending: Promise<void> | null }} */
let liveScores = { at: 0, body: "", pending: null };
/** @returns {Promise<void>} */
function refreshLiveScores() {
  if (!liveScores.pending) {
    const now = Date.now();
    liveScores.pending = fetch(LIVE_SCORES_URL + "?b=" + Math.floor(now / LIVE_SCORES_BUCKET_MS), { signal: AbortSignal.timeout(LIVE_SCORES_FETCH_TIMEOUT_MS) })
      .then(function (r) { return r.status === 404 ? "" : r.ok ? r.text() : liveScores.body; })
      .catch(function () { return liveScores.body; })
      .then(function (body) { liveScores = { at: Date.now(), body: body, pending: null }; });
  }
  return liveScores.pending;
}
app.get("/api/live-scores", async function (req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!LIVE_SCORES_URL) return res.status(404).json({ error: "Not found" });
  if (Date.now() - liveScores.at > 5000) await refreshLiveScores();
  if (!liveScores.body) return res.status(204).end();
  res.type("application/json").send(liveScores.body);
});

