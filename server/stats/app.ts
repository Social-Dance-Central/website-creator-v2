/**
 * @file server/stats/app.ts
 * @description The visitor statistics service's HTTP surface:
 *  - `POST /hit`: the page-view beacon every published site sends (the inline script
 *    `VISIT_STATS_JS` in server/worker/templates/scaffold.ts). Public and unauthenticated
 *    like any analytics endpoint: it only ever adds to counters, a page that does not
 *    exist is dropped when the batch is written, and it is rate limited per IP. The body
 *    comes from `navigator.sendBeacon` as text/plain (a "simple" request: no CORS
 *    preflight, and the answer is never read). The same script also reports a tap on a
 *    link that leaves the site (`{ p, k }`, counted as a "click", not a page view).
 *  - `GET /health`: the platform health check.
 * Counting and privacy rules live in visit-stats.ts; the editor reads the counters
 * straight from `page_visit_stats` under row-level security.
 */
import express, { type Request } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { CLOUDFLARE_ORIGIN_HEADER, originSecretMatches, resolveClientIp, type ClientIpPolicy } from "../shared/client-ip.js";
import { limiterKey } from "../shared/limiter-key.js";
import type { ClickHit, VisitHit } from "./visit-stats.js";

/** A beacon is a few hundred bytes. */
const HIT_BODY_LIMIT = "2kb";

const hitSchema = z.object({
  /** Page id baked into the site at export. */
  p: z.guid(),
  /** Path. */
  u: z.string().min(1).max(500),
  /** External referrer origin (first view of a visit only). */
  r: z.string().max(500).optional(),
  /** utm_source (first view of a visit only). */
  s: z.string().max(200).optional(),
  /** 1 = first view of a visit (a page load), 0 = an in-site navigation. */
  n: z.union([z.literal(0), z.literal(1)]),
  /** navigator.language. */
  l: z.string().max(35).optional(),
  /** 1 = touch screen. */
  t: z.union([z.literal(0), z.literal(1)]).optional(),
});

/** A tap on a link that leaves the site. */
const clickSchema = z.object({
  /** Page id baked into the site at export. */
  p: z.guid(),
  /** The link's destination (absolute URL). */
  k: z.string().min(1).max(500),
}).strict();

export interface StatsAppOptions {
  /** Where a valid hit goes (the collector's `add`). */
  count: (hit: VisitHit) => void;
  /** Where a valid outbound-link tap goes (the collector's `addClick`). */
  countClick?: (hit: ClickHit) => void;
  /** Cloudflare origin secret + Railway marker, as for the editor (server/shared/client-ip.ts). */
  ipPolicy: ClientIpPolicy;
  rateLimitMax: number;
}

export function createStatsApp({ count, countClick, ipPolicy, rateLimitMax }: StatsAppOptions): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", false);

  const clientIp = (req: Request) =>
    resolveClientIp({ header: (name) => req.get(name), remoteAddress: req.socket.remoteAddress }, ipPolicy).ip;

  app.get("/health", (_req, res) => { res.json({ status: "ok" }); });

  // With the secret configured, only Cloudflare reaches the service (health excepted), so
  // the CF-Connecting-IP and CF-IPCountry headers can be believed.
  app.use((req, res, next) => {
    const secret = ipPolicy.cloudflareOriginSecret;
    if (!secret || originSecretMatches(req.get(CLOUDFLARE_ORIGIN_HEADER)?.trim(), secret)) { next(); return; }
    res.status(403).json({ error: "Forbidden" });
  });

  app.post(
    "/hit",
    rateLimit({
      windowMs: 60_000,
      max: rateLimitMax,
      standardHeaders: false,
      legacyHeaders: false,
      keyGenerator: (req) => limiterKey(clientIp(req)),
      message: { error: "Too many page views" },
    }),
    express.text({ type: () => true, limit: HIT_BODY_LIMIT }),
    (req, res) => {
      let raw: unknown;
      try {
        raw = JSON.parse(typeof req.body === "string" ? req.body : "");
      } catch {
        res.status(400).end();
        return;
      }
      const click = clickSchema.safeParse(raw);
      if (click.success) {
        countClick?.({ pageId: click.data.p, target: click.data.k, userAgent: req.get("user-agent") ?? "", ip: clientIp(req) });
        res.status(204).end();
        return;
      }
      const parsed = hitSchema.safeParse(raw);
      if (!parsed.success) { res.status(400).end(); return; }
      const hit = parsed.data;
      count({
        pageId: hit.p,
        path: hit.u,
        referrer: hit.r,
        source: hit.s,
        landing: hit.n === 1,
        language: hit.l,
        touch: hit.t === 1,
        userAgent: req.get("user-agent") ?? "",
        ip: clientIp(req),
        country: req.get("cf-ipcountry"),
      });
      res.status(204).end();
    },
  );

  app.use((_req, res) => { res.status(404).end(); });
  return app;
}
