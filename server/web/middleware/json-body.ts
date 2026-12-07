import express from "express";
import type { RequestHandler } from "express";

/**
 * JSON body ceilings, sized to what each route can legitimately carry.
 *
 * There is deliberately NO app-wide parser: a global `express.json` runs before
 * rate limiting and authentication, so any caller (even to a path that does not
 * exist) could make the single web process buffer and `JSON.parse` a large body.
 * Each route instead mounts `jsonBody(...)` AFTER its limiter and auth gate
 * (`requireAuth -> limiter -> jsonBody -> authorizeOwnership -> validated(...)`),
 * and `authorizeOwnership` / `validated` only read `req.body` after that.
 * Page saves do not come through here (collab owns them).
 */
export const JSON_BODY_LIMIT = "64kb";
/** Public contact-form submission; same ceiling as the exported site's own server.js. */
export const FORM_BODY_LIMIT = "64kb";
/** Up to 200 URLs / media keys per request (generate-image-variants, migrate, delete). */
export const URL_LIST_BODY_LIMIT = "512kb";
/** The SVG schema allows 2 MiB of markup; JSON escaping needs a little headroom. */
export const SVG_BODY_LIMIT = "2.5mb";
/** Teams & scores "Publish scores": up to 200 team ids (80 chars) with their points. */
export const LIVE_SCORES_BODY_LIMIT = "128kb";
/** Admin bulk media deletion: a page id and its list of media keys. */
export const DELETE_KEYS_BODY_LIMIT = "256kb";
/** One MCP request from the Claude connector: the largest is a submitted visibility answer (result URLs of up to 20 searches). */
export const MCP_BODY_LIMIT = "256kb";

/** Per-route JSON parser. Oversized bodies are rejected with 413 by body-parser. */
export function jsonBody(limit: string = JSON_BODY_LIMIT): RequestHandler {
  return express.json({ limit });
}
