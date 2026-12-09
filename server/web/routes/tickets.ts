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
 *  - POST /api/v1/tickets/door-list {pageId, sectionId} → { tickets }
 * Every ticket sold by that Ticket store section (holder, pass, role, emails, status, check-in),
 * read from the site's own database with a read-only token that expires after 5 minutes. Anyone
 * allowed to edit `pageId` (the organizers), rate limited, no-store; the editor turns it into
 * the CSV / PDF door list. Logged without personal data.
 *  - POST /api/v1/tickets/stats {pageId, sectionId} → { sold, free, refunded, passes, roles, countries }
 * The same section's sales numbers from the same database (same access and limit): counts only,
 * no names or emails.
 */
import { Router, type Response } from "express";
import { z } from "zod";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { authorizeOwnership } from "../middleware/authorize.js";
import { validated } from "../middleware/validate.js";
import { ticketDatabaseLimiter, ticketDoorListLimiter, ticketEmailPreviewLimiter, ticketFreePassesLimiter, ticketPromoCodesLimiter } from "../middleware/rate-limit.js";
import { jsonBody } from "../middleware/json-body.js";
import { env } from "../config/env.js";
import { provisionTicketDatabase, readTicketDoorList, readTicketStats, tursoPlatformConfig, TursoPlatformError, type TursoPlatformConfig } from "../services/turso-platform.js";
import { getLogger } from "../../shared/logger.js";
import { changePromoCode, createPromoCode, listPromoCodes } from "../services/ticket-promo-codes.js";
import { FREE_PASSES_PER_REQUEST, issueFreePasses, listFreePasses, voidFreePass } from "../services/ticket-free-passes.js";
import { TICKET_DANCE_ROLES } from "../../shared/ticket-store.js";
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

const doorListSchema = z.object({ pageId: z.guid(), sectionId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) });

router.post(
  "/tickets/door-list",
  requireAuth,
  ticketDoorListLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(doorListSchema, async (req, res) => {
    const config = tursoPlatformConfig(env);
    res.setHeader("Cache-Control", "no-store");
    if (!config) {
      res.status(503).json({ error: "Ticket databases are not set up on this editor (TURSO_PLATFORM_API_TOKEN and TURSO_ORG)." });
      return;
    }
    try {
      const tickets = await readTicketDoorList(req.body.pageId, req.body.sectionId, config);
      getLogger().info({ pageId: req.body.pageId, sectionId: req.body.sectionId, userId: req.user?.id, tickets: tickets.length }, "ticket door list exported");
      res.json({ tickets });
    } catch (error) {
      const status = error instanceof TursoPlatformError && error.status === 404 ? 404 : 502;
      getLogger().warn({ err: error instanceof Error ? error.message : String(error), pageId: req.body.pageId }, "ticket door list not read");
      res.status(status).json({ error: error instanceof TursoPlatformError ? error.message : "The ticket database could not be reached. Try again in a minute." });
    }
  }),
);

router.post(
  "/tickets/stats",
  requireAuth,
  ticketDoorListLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(doorListSchema, async (req, res) => {
    const config = tursoPlatformConfig(env);
    res.setHeader("Cache-Control", "no-store");
    if (!config) {
      res.status(503).json({ error: "Ticket databases are not set up on this editor (TURSO_PLATFORM_API_TOKEN and TURSO_ORG)." });
      return;
    }
    try {
      res.json(await readTicketStats(req.body.pageId, req.body.sectionId, config));
    } catch (error) {
      const status = error instanceof TursoPlatformError && error.status === 404 ? 404 : 502;
      getLogger().warn({ err: error instanceof Error ? error.message : String(error), pageId: req.body.pageId }, "ticket sales numbers not read");
      res.status(status).json({ error: error instanceof TursoPlatformError ? error.message : "The ticket database could not be reached. Try again in a minute." });
    }
  }),
);

// ── Promo codes (live in the site's ticket database; page editors, like the door list) ──

const sectionIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const promoCodeSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{3,32}$/);
const promoListSchema = z.object({ pageId: z.guid(), sectionId: sectionIdSchema });
const promoCreateSchema = z.object({
  pageId: z.guid(),
  sectionId: sectionIdSchema,
  code: promoCodeSchema,
  /** Off each ticket, in the currency's smallest unit. */
  amount: z.number().int().min(1).max(1_000_000),
  passIds: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)).min(1).max(100).nullable(),
  maxUses: z.number().int().min(1).max(100_000).nullable(),
  expiresAt: z.number().int().min(0).nullable(),
});
const promoChangeSchema = z.object({
  pageId: z.guid(),
  sectionId: sectionIdSchema,
  code: promoCodeSchema,
  action: z.enum(["pause", "resume", "delete"]),
});

/** Run one promo code request on the site's database, answering Turso/database trouble plainly. */
async function onTicketDatabase(res: Response, pageId: string, run: (config: TursoPlatformConfig) => Promise<void>): Promise<void> {
  const config = tursoPlatformConfig(env);
  res.setHeader("Cache-Control", "no-store");
  if (!config) {
    res.status(503).json({ error: "Ticket databases are not set up on this editor (TURSO_PLATFORM_API_TOKEN and TURSO_ORG)." });
    return;
  }
  try {
    await run(config);
  } catch (error) {
    const status = error instanceof TursoPlatformError && (error.status === 404 || error.status === 400) ? error.status : 502;
    getLogger().warn({ err: error instanceof Error ? error.message : String(error), pageId }, "ticket promo codes failed");
    res.status(status).json({ error: error instanceof TursoPlatformError ? error.message : "The ticket database could not be reached. Try again in a minute." });
  }
}

router.post(
  "/tickets/promo-codes/list",
  requireAuth,
  ticketPromoCodesLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(promoListSchema, async (req, res) => {
    await onTicketDatabase(res, req.body.pageId, async (config) => {
      res.json({ codes: await listPromoCodes(req.body.pageId, req.body.sectionId, config) });
    });
  }),
);

router.post(
  "/tickets/promo-codes",
  requireAuth,
  ticketPromoCodesLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(promoCreateSchema, async (req, res) => {
    const { pageId, sectionId, ...input } = req.body;
    await onTicketDatabase(res, pageId, async (config) => {
      const saved = await createPromoCode(pageId, sectionId, input, config);
      if (saved === "exists") {
        res.status(409).json({ error: "This code already exists for this ticket store." });
        return;
      }
      getLogger().info({ pageId, sectionId, userId: req.user?.id, amount: input.amount }, "ticket promo code created");
      res.status(201).json({ ok: true });
    });
  }),
);

router.post(
  "/tickets/promo-codes/change",
  requireAuth,
  ticketPromoCodesLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(promoChangeSchema, async (req, res) => {
    const { pageId, sectionId, code, action } = req.body;
    await onTicketDatabase(res, pageId, async (config) => {
      const done = await changePromoCode(pageId, sectionId, code, action, config);
      if (!done) {
        res.status(404).json({ error: "This code no longer exists." });
        return;
      }
      getLogger().info({ pageId, sectionId, userId: req.user?.id, action }, "ticket promo code changed");
      res.json({ ok: true });
    });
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
  /** The editor's language: the section content and page fields above are in it. */
  language: z.string().regex(/^[a-z]{2,3}$|^[a-z]{2,3}-[A-Za-z]{2,4}$/).optional(),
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
    // Direct mode: the payment settings don't change the email, and the preview never pays. The
    // content and page fields come in the editor's language, so that language is the default here
    // (its own words, months and texts).
    const { language, ...fields } = page;
    const built = ticketStoreConfigOf(
      { id: section.id, content: section.content },
      { ...fields, default_language: language ?? "en", ticket_stripe_mode: "direct" },
    );
    res.setHeader("Cache-Control", "no-store");
    if (!built.ok) {
      res.status(422).json({ error: "Add at least one pass with a name and a price to preview the email.", problems: built.problems });
      return;
    }
    res.json(renderTicketEmailPreview(built.config));
  }),
);

// ── Free passes (owner 2026-12-03): given from the editor, extra to seats, emailed right away ──
// ── and passes paid in cash (owner 2026-12-09): the same, but they take a seat ──

const freePassPersonSchema = z.object({
  pass: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  name: z.string().trim().min(1).max(120),
  email: z.email().max(320),
  role: z.enum(TICKET_DANCE_ROLES),
  /** "cash" = paid in cash at `amount` (smallest unit): takes a seat (owner 2026-12-09). */
  payment: z.enum(["free", "cash"]).optional(),
  amount: z.number().int().min(0).max(100_000_000).optional(),
}).refine((p) => p.payment !== "cash" || p.amount !== undefined, { message: "A cash pass needs the amount paid", path: ["amount"] });
const freePassIssueSchema = z.object({
  pageId: z.guid(),
  /** The email's page fields in the editor's language (as Preview email sends them). */
  page: previewPageSchema,
  section: z.object({ id: sectionIdSchema, content: z.record(z.string(), z.unknown()) }),
  people: z.array(freePassPersonSchema).min(1).max(FREE_PASSES_PER_REQUEST),
});
const freePassListSchema = z.object({ pageId: z.guid(), sectionId: sectionIdSchema });
const freePassVoidSchema = z.object({ pageId: z.guid(), sectionId: sectionIdSchema, number: z.string().regex(/^[0-9A-HJKMNP-TV-Z]{10}$/) });

router.post(
  "/tickets/free-passes",
  requireAuth,
  ticketFreePassesLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(freePassIssueSchema, async (req, res) => {
    const { pageId, page, section, people } = req.body;
    const { language, ...fields } = page;
    // The store as the site holds it (its passes, email texts and look), in the editor's language.
    const built = ticketStoreConfigOf(
      { id: section.id, content: section.content },
      { ...fields, default_language: language ?? "en", ticket_stripe_mode: "direct" },
    );
    if (!built.ok) {
      res.status(422).json({ error: "Add at least one pass with a name and a price first.", problems: built.problems });
      return;
    }
    await onTicketDatabase(res, pageId, async (config) => {
      const results = await issueFreePasses(pageId, built.config, people, language ?? "", config, { RESEND_API_KEY: env.RESEND_API_KEY });
      getLogger().info({ pageId, sectionId: section.id, userId: req.user?.id, given: results.filter((r) => r.ok).length }, "ticket free passes given");
      res.json({ results });
    });
  }),
);

router.post(
  "/tickets/free-passes/list",
  requireAuth,
  ticketFreePassesLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(freePassListSchema, async (req, res) => {
    await onTicketDatabase(res, req.body.pageId, async (config) => {
      res.json({ passes: await listFreePasses(req.body.pageId, req.body.sectionId, config) });
    });
  }),
);

router.post(
  "/tickets/free-passes/void",
  requireAuth,
  ticketFreePassesLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(freePassVoidSchema, async (req, res) => {
    const { pageId, sectionId, number } = req.body;
    await onTicketDatabase(res, pageId, async (config) => {
      if (!(await voidFreePass(pageId, sectionId, number, config))) {
        res.status(404).json({ error: "This free pass is already cancelled or doesn't exist." });
        return;
      }
      getLogger().info({ pageId, sectionId, userId: req.user?.id }, "ticket free pass cancelled");
      res.json({ ok: true });
    });
  }),
);

export { router as ticketRoutes };
