/**
 * @file server/stats/index.ts
 * @description Entry point of the visitor statistics service: a separate Railway service
 * (`npm run start:stats`, .railway/railway.ts) so the counters it holds in memory between
 * flushes and the day's visitor hashes are not lost when the editor is redeployed. It
 * flushes every STATS_FLUSH_MS and once more on SIGTERM before exiting.
 */
import "./instrument.js";
import * as Sentry from "@sentry/node";
import { createClient } from "@supabase/supabase-js";
import { setRootLogger, getLogger } from "../shared/logger.js";
import { softDeadline } from "../shared/soft-deadline.js";
import { loadStatsEnv } from "./config/env.js";
import { createStatsApp } from "./app.js";
import { VisitStatsCollector, type VisitStatRow } from "./visit-stats.js";

/** Railway's default stop grace is 30s; the last flush and Sentry fit well inside it. */
const SHUTDOWN_FLUSH_MS = 15_000;

setRootLogger("stats");
const env = loadStatsEnv();
const supabase = createClient(env.supabaseUrl, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

async function recordRows(rows: VisitStatRow[]): Promise<void> {
  const { error } = await supabase
    .rpc("record_page_visit_stats", { p_rows: rows })
    .abortSignal(AbortSignal.timeout(10_000));
  if (error) throw new Error(error.message);
}

const collector = new VisitStatsCollector(recordRows);
const app = createStatsApp({
  count: (hit) => { collector.add(hit); },
  countClick: (hit) => { collector.addClick(hit); },
  ipPolicy: { cloudflareOriginSecret: env.CLOUDFLARE_ORIGIN_SECRET, onRailway: Boolean(env.RAILWAY_ENVIRONMENT_ID) },
  rateLimitMax: env.STATS_RATE_LIMIT_MAX,
});

const timer = setInterval(() => { void collector.flush(); }, env.STATS_FLUSH_MS);
const server = app.listen(env.port, () => {
  getLogger().info({ port: env.port, flushMs: env.STATS_FLUSH_MS }, "stats service listening");
});

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  getLogger().info({ signal, pendingRows: collector.pendingRows }, "stats service shutting down");
  clearInterval(timer);
  // Stop taking hits, then write what is counted so far.
  await softDeadline(new Promise<void>((resolve) => { server.close(() => { resolve(); }); }), 5_000);
  // Twice: the first may only join a flush already in flight.
  const lastFlush = collector.flush().then(() => collector.flush());
  await softDeadline(Promise.all([lastFlush, Sentry.flush(2000)]), SHUTDOWN_FLUSH_MS);
  process.exit(0);
}
process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
process.on("SIGINT", () => { void shutdown("SIGINT"); });
