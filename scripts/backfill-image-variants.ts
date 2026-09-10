import { DEAD_LETTER_QUEUE, QUEUES, queuePolicy } from "../server/shared/queue-policy.js";
/**
 * One-off backfill: enqueue `generate-image-variants` jobs for every existing
 * raster image already stored in R2, so pages uploaded before the
 * resize-at-upload pipeline landed get precomputed WebP variants too.
 *
 * Run MANUALLY (never in CI). Lists R2 keys under `pages/` (and `uploads/` by
 * default), drops non-raster keys and keys that are themselves variants
 * (`…__w{n}.webp`), and enqueues one job per key in a single pg-boss connection.
 * The job itself is idempotent (skips variants that already exist), so re-runs
 * are cheap.
 *
 * Usage:
 *   npm run backfill:variants                 # scan pages/ and uploads/
 *   npm run backfill:variants -- pages/abc     # scope to a single prefix
 */
/* eslint-disable no-console -- CLI script: console is the intended output channel. */
import {
  isR2MediaConfigured,
  listKeysByPrefix,
} from "../server/shared/r2-media.js";
import { isRasterKey, isVariantKey } from "../server/shared/image-variants.js";
import { releasePgBoss } from "../server/shared/pg-boss-lifecycle.js";

async function main(): Promise<void> {
  const prefixArg = process.argv[2];
  const prefixes = prefixArg ? [prefixArg] : ["pages/", "uploads/"];

  if (!isR2MediaConfigured()) {
    console.error(
      "R2 not configured — set R2_ENDPOINT, R2_ACCESS_KEY, R2_SECRET_KEY " +
        "(run with .env loaded: `set -a && . ./.env && set +a && npm run backfill:variants`).",
    );
    process.exit(1);
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("Missing DATABASE_URL — cannot reach the pg-boss queue.");
    process.exit(1);
  }

  const seen = new Set<string>();
  for (const prefix of prefixes) {
    console.log(`Listing keys under ${prefix}…`);
    const keys = await listKeysByPrefix(prefix);
    for (const key of keys) {
      if (isVariantKey(key)) continue;
      if (!isRasterKey(key)) continue;
      seen.add(key);
    }
  }

  const keys = Array.from(seen);
  console.log(`Found ${String(keys.length)} raster originals to enqueue.`);
  if (keys.length === 0) {
    console.log("Nothing to do.");
    return;
  }

  const PgBoss = (await import("pg-boss")).default;
  // One-shot enqueue: a single client is enough, and this run shares the
  // Supabase session pooler with the deployed web + worker (budget in
  // railway.worker.toml). No cron/maintenance either — the worker owns those.
  const bossOptions = {
    connectionString: databaseUrl,
    max: 1,
    schedule: false,
    supervise: false,
    connectionTimeoutMillis: 10_000,
  };
  const boss = new PgBoss(bossOptions);
  try {
    await boss.start();
    await boss.createQueue(DEAD_LETTER_QUEUE);
    await boss.createQueue(QUEUES.generateImageVariants);
    for (const key of keys) {
      await boss.send(
        QUEUES.generateImageVariants,
        { key, trustedMaintenance: true },
        queuePolicy(QUEUES.generateImageVariants),
      );
    }
  } finally {
    // Also runs on a failed start()/send(): pg-boss's own stop() is a no-op
    // after a failed start, so this closes the pool directly (bounded).
    await releasePgBoss(boss);
  }

  console.log(`Enqueued ${String(keys.length)} generate-image-variants jobs.`);
  console.log("Watch the worker (npm run dev:worker:local) to see them processed.");
}

void main();
