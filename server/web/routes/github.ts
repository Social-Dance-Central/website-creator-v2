/**
 * Owns: `POST /api/v1/check-repo` (base path `/api/v1`, mounted in
 * server/web/app.ts). Checks GitHub repository existence via the GitHub App
 * installation token — authenticated, rate-limited, and page-scoped per user
 * (the caller must be able to edit the given `pageId`); only a confirmed 404 is
 * reported as "missing", provider failures return a redacted 503.
 *
 * Implements the audit L-1 follow-up deferred in #461: the endpoint now requires
 * a `pageId` and runs `authorizeOwnership` on it (mirroring
 * server/web/routes/exports.ts), so only a user who may edit the page can probe
 * repo existence under the installation's owner. The client caller
 * (src/components/editor/panels/advanced/use-github-repo-status.ts) sends the
 * current page's id. The resolved `owner` is not echoed in the response.
 */
import { fetchWithRetry } from "../../shared/github-request.js";
import { repoProbeLimiter } from "../middleware/rate-limit.js";
import { jsonBody } from "../middleware/json-body.js";
import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { requireAuth } from "../middleware/auth.js";
import { authorizeOwnership } from "../middleware/authorize.js";
import { validated } from "../middleware/validate.js";
import {
  getInstallationAccessToken,
  getInstallationOwner,
} from "../../shared/github-auth.js";
import { getLogger } from "../../shared/logger.js";

const router = Router();

const checkRepoSchema = z.object({
  // The page whose repo-name indicator this probe backs. authorizeOwnership
  // gates the request on `user_can_edit_page(pageId, user)`, so only a user who
  // may edit this page can probe repo existence under the installation org.
  pageId: z.guid(),
  // trim() so the existence check normalizes the name identically to the export
  // path — otherwise a stray space could make the check pass but the push 404.
  repoName: z.string().trim().min(1).max(100).regex(/^[a-zA-Z0-9_.-]+$/),
});

/**
 * POST /api/v1/check-repo
 * Returns whether a GitHub repository exists under the App installation's owner,
 * using the GitHub App installation token. Powers the repo-name verification
 * indicator in the editor's Advanced panel. Page-scoped: the caller must be able
 * to edit the given `pageId`.
 *
 * Only a confirmed GitHub 404 means missing; configuration/provider failures return 503.
 */
router.post("/check-repo", requireAuth, repoProbeLimiter, jsonBody(), authorizeOwnership, validated(checkRepoSchema, async (req, res) => {
  const { repoName } = req.body;

  const { GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, GITHUB_APP_INSTALLATION_ID } = env;
  if (!GITHUB_APP_ID || !GITHUB_APP_PRIVATE_KEY || !GITHUB_APP_INSTALLATION_ID) {
    res.status(503).json({ error: "GitHub not configured" });
    return;
  }

  try {
    const token = await getInstallationAccessToken(
      GITHUB_APP_ID,
      GITHUB_APP_PRIVATE_KEY,
      GITHUB_APP_INSTALLATION_ID,
    );
    const owner = await getInstallationOwner(token);

    const response = await fetchWithRetry(`https://api.github.com/repos/${owner}/${repoName}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "User-Agent": "SocialDanceCentral-Export",
      },
    });

    if (!response.ok && response.status !== 404) throw new Error("GitHub repository check unavailable");
    const exists = response.ok;
    getLogger().info({ owner, repoName, exists }, "check-repo result");
    // `owner` is deliberately not echoed to the client — the caller only needs
    // `exists`, and the route never uses `owner` for authorization.
    res.json({ exists });
  } catch (error) {
    getLogger().error({ err: error }, "check-repo failed");
    res.status(503).json({ error: "Repository check unavailable. Please try again." });
  }
}));

export { router as githubRoutes };
