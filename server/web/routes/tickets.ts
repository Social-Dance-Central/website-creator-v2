/**
 * @file tickets.ts
 * @description Admin → Ticket store: create the site's own Turso database (or a new token for
 * it) through Turso's Platform API (services/turso-platform.ts).
 *  - POST /api/v1/tickets/database {pageId, rotate?} → { name, url, token, created }
 * SDC admins only (the Ticket store plugin and its database are admin settings), allowed to
 * edit `pageId`, rate limited. The token goes back to the admin once, to paste into the site's
 * Railway service as TURSO_AUTH_TOKEN; it is never stored or logged here.
 *  - POST /api/v1/tickets/email-preview {pageId, page, section} → { subject, html }
 * The ticket email exactly as the published site sends it, for the section's current (maybe
 * unsaved) settings and the page's branding, with made-up tickets. Anyone allowed to edit
 * `pageId`, rate limited; nothing is sent or stored.
 */
import { Router } from "express";
import { z } from "zod";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { authorizeOwnership } from "../middleware/authorize.js";
import { validated } from "../middleware/validate.js";
import { ticketDatabaseLimiter, ticketEmailPreviewLimiter } from "../middleware/rate-limit.js";
import { jsonBody } from "../middleware/json-body.js";
import { env } from "../config/env.js";
import { provisionTicketDatabase, tursoPlatformConfig, TursoPlatformError } from "../services/turso-platform.js";
import { getLogger } from "../../shared/logger.js";
import { ticketStoreConfigOf } from "../../worker/services/ticket-stores.js";
import { renderTicketEmailPreview } from "../../worker/templates/ticket-email-preview.js";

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

/** The page fields the ticket email uses (branding, dates, place). */
const previewPageSchema = z.object({
  title: z.string().max(300).optional(),
  color_primary: z.string().max(100).optional(),
  color_background: z.string().max(100).optional(),
  logo: z.string().max(2000).optional(),
  seo_image: z.string().max(2000).optional(),
  start_date: z.string().max(40).optional(),
  end_date: z.string().max(40).optional(),
  location_text: z.string().max(300).optional(),
  font_heading: z.string().max(100).optional(),
}).partial();

const emailPreviewSchema = z.object({
  pageId: z.guid(),
  page: previewPageSchema,
  section: z.object({ id: z.string().max(64), content: z.record(z.string(), z.unknown()) }),
});

router.post(
  "/tickets/email-preview",
  requireAuth,
  ticketEmailPreviewLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(emailPreviewSchema, (req, res) => {
    const { page, section } = req.body;
    // Direct mode: the payment settings don't change the email, and the preview never pays.
    const built = ticketStoreConfigOf({ id: section.id, content: section.content }, { ...page, ticket_stripe_mode: "direct" });
    res.setHeader("Cache-Control", "no-store");
    if (!built.ok) {
      res.status(422).json({ error: "Add at least one pass with a name and a price to preview the email.", problems: built.problems });
      return;
    }
    res.json(renderTicketEmailPreview(built.config));
  }),
);

export { router as ticketRoutes };
