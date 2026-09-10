import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { requireAuth } from "../middleware/auth.js";
import { validated } from "../middleware/validate.js";
import {
  getInstallationAccessToken,
  getInstallationOwner,
} from "../../shared/github-auth.js";
import { getLogger } from "../../shared/logger.js";

const router = Router();

const checkRepoSchema = z.object({
  // trim() so the existence check normalizes the name identically to the export
  // path — otherwise a stray space could make the check pass but the push 404.
  repoName: z.string().trim().min(1),
});

/**
 * POST /api/v1/check-repo
 * Returns whether a GitHub repository exists under the App installation's owner,
 * using the GitHub App installation token. Powers the repo-name verification
 * indicator in the editor's Advanced panel.
 *
 * Degrades gracefully: if GitHub App creds aren't configured on the web server,
 * returns { exists: false, error: "GitHub not configured" } (HTTP 200) rather
 * than failing, mirroring the v1 behaviour.
 */
router.post("/check-repo", requireAuth, validated(checkRepoSchema, async (req, res) => {
  const { repoName } = req.body;

  const { GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, GITHUB_APP_INSTALLATION_ID } = env;
  if (!GITHUB_APP_ID || !GITHUB_APP_PRIVATE_KEY || !GITHUB_APP_INSTALLATION_ID) {
    res.json({ exists: false, error: "GitHub not configured" });
    return;
  }

  try {
    const token = await getInstallationAccessToken(
      GITHUB_APP_ID,
      GITHUB_APP_PRIVATE_KEY,
      GITHUB_APP_INSTALLATION_ID,
    );
    const owner = await getInstallationOwner(token);

    const response = await fetch(`https://api.github.com/repos/${owner}/${repoName}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "User-Agent": "SocialDanceCentral-Export",
      },
    });

    const exists = response.ok;
    getLogger().info({ owner, repoName, exists }, "check-repo result");
    res.json({ exists, owner });
  } catch (error) {
    // Never echo the exception text: the GitHub App auth path throws messages
    // that embed the private key's PEM header ("Header was: -----BEGIN …") and
    // other credential shape. The full error stays in the log, correlated by
    // request id; the client gets a fixed string.
    getLogger().error({ err: error }, "check-repo failed");
    res.status(502).json({ exists: false, error: "Repository check unavailable" });
  }
}));

export { router as githubRoutes };
