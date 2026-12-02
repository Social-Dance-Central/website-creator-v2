/**
 * @file tickets.ts
 * @description Admin → Ticket store: create the site's own Turso database (or a new token for
 * it) through Turso's Platform API (services/turso-platform.ts).
 *  - POST /api/v1/tickets/database {pageId, rotate?} → { name, url, token, created }
 * SDC admins only (the Ticket store plugin and its database are admin settings), allowed to
 * edit `pageId`, rate limited. The token goes back to the admin once, to paste into the site's
 * Railway service as TURSO_AUTH_TOKEN; it is never stored or logged here.
 */
import { Router } from "express";
import { z } from "zod";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { authorizeOwnership } from "../middleware/authorize.js";
import { validated } from "../middleware/validate.js";
import { ticketDatabaseLimiter } from "../middleware/rate-limit.js";
import { jsonBody } from "../middleware/json-body.js";
import { env } from "../config/env.js";
import { provisionTicketDatabase, tursoPlatformConfig, TursoPlatformError } from "../services/turso-platform.js";
import { getLogger } from "../../shared/logger.js";

const router = Router();

const databaseSchema = z.object({ pageId: z.guid(), rotate: z.boolean().optional() });

router.post(
  "/tickets/database",
  requireAuth,
  requireAdmin,
  ticketDatabaseLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(databaseSchema, async (req, res) => {
    const config = tursoPlatformConfig(env);
    if (!config) {
      res.status(503).json({ error: "Ticket databases are not set up on this editor (TURSO_PLATFORM_API_TOKEN and TURSO_ORG)." });
      return;
    }
    try {
      const db = await provisionTicketDatabase(req.body.pageId, config, { rotate: req.body.rotate === true });
      getLogger().info({ pageId: req.body.pageId, database: db.name, created: db.created, rotated: req.body.rotate === true }, "ticket database provisioned");
      res.setHeader("Cache-Control", "no-store");
      res.json(db);
    } catch (error) {
      getLogger().warn({ err: error instanceof Error ? error.message : String(error), pageId: req.body.pageId }, "ticket database not provisioned");
      res.status(502).json({ error: error instanceof TursoPlatformError ? error.message : "Turso could not be reached. Try again in a minute." });
    }
  }),
);

export { router as ticketRoutes };
