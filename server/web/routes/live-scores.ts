/**
 * Owns: `POST /api/v1/live-scores` (base path `/api/v1`, mounted in
 * server/web/app.ts). Teams & scores → "Publish scores": writes the team points
 * to `pages/{pageId}/live/scores.json` on the media bucket (the CDN copy) so an
 * installed app shows them within seconds, without a full publish + redeploy.
 * The exported server.js (`/api/live-scores`) proxies this object when its build
 * has no valid festival app backend; a build baked WITH a valid backend reads the
 * festival project's live_scores tables instead, which the editor writes directly
 * (publishLiveScores in src/lib/public/organizer-api.ts). The editor writes BOTH when R2 and a valid
 * backend are configured, so an app built before the backend existed (or before
 * #663) keeps updating until it is republished. The app prefers the live copy over
 * the points baked into its bundle only when it is newer than the build.
 */
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { authorizeOwnership } from "../middleware/authorize.js";
import { validated } from "../middleware/validate.js";
import { liveScoresLimiter } from "../middleware/rate-limit.js";
import { jsonBody, LIVE_SCORES_BODY_LIMIT } from "../middleware/json-body.js";
import { isR2MediaConfigured, putMediaObject } from "../../shared/r2-media.js";
import { liveScoresKeyForPage } from "../../shared/media-keys.js";
import { getLogger } from "../../shared/logger.js";

const router = Router();

const liveScoresSchema = z.object({
  pageId: z.guid(),
  /** Team id → points (the Schedule section's `teams[].points`). */
  // The body is capped (128 kB) by the route parser; still check the key count against `unknown` (which never
  // fails per entry) and only `pipe` into the real schema once in bounds, so a huge map
  // of invalid values cannot build a per-entry issue list (same idiom as forms.ts).
  points: z
    .record(z.string(), z.unknown())
    .refine((points) => Object.keys(points).length <= 200, "Too many teams")
    .pipe(z.record(z.string().min(1).max(80), z.number().min(-1e9).max(1e9))),
});

/** Short edge/browser cache: phones poll through server.js, which busts it every 10s. */
const LIVE_CACHE_CONTROL = "public, max-age=10";

router.post(
  "/live-scores",
  requireAuth,
  liveScoresLimiter,
  jsonBody(LIVE_SCORES_BODY_LIMIT),
  // Same IDOR guard as publishing: only someone who can edit the page may write its scores.
  authorizeOwnership,
  validated(liveScoresSchema, async (req, res) => {
    if (!isR2MediaConfigured()) { res.status(503).json({ error: "Media storage unavailable" }); return; }
    const { pageId, points } = req.body;
    const updatedAt = new Date().toISOString();
    const body = Buffer.from(JSON.stringify({ v: 1, updatedAt, points }));
    try {
      await putMediaObject(liveScoresKeyForPage(pageId), body, "application/json", LIVE_CACHE_CONTROL);
      getLogger().info({ pageId, teams: Object.keys(points).length }, "live scores published");
      res.json({ updatedAt });
    } catch (error) {
      getLogger().error({ err: error, pageId }, "failed to publish live scores");
      res.status(502).json({ error: "Could not publish scores" });
    }
  }),
);

export { router as liveScoresRoutes };
