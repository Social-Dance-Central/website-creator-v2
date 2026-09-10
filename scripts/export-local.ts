import { DEAD_LETTER_QUEUE, QUEUES, queuePolicy } from "../server/shared/queue-policy.js";
/**
 * Enqueue a generate-export job for a page — the CLI equivalent of
 * `POST /api/v1/exports`, so the export/publish worker can pick it up locally.
 *
 * Pair it with `npm run dev:worker:local` (which sets `EXPORT_LOCAL_DIR`): the
 * worker writes the generated site to `<EXPORT_LOCAL_DIR>/<jobId>/site/` and, when a
 * target repo is given, the mocked GitHub push to `<EXPORT_LOCAL_DIR>/<jobId>/github/`.
 * No R2 or GitHub credentials required — both sinks are mocked on the filesystem.
 *
 * Usage:
 *   set -a && . ./.env && set +a && tsx scripts/export-local.ts <pageId> [targetRepo]
 *   npm run export:local -- <pageId> [targetRepo]
 */
/* eslint-disable no-console -- CLI script: console is the intended output channel. */
/* eslint-disable @typescript-eslint/no-unnecessary-condition -- Supabase single() responses are defensively null-checked; strict types over-narrow them. */
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { releasePgBoss } from "../server/shared/pg-boss-lifecycle.js";

async function main(): Promise<void> {
  const [pageId, targetRepo] = process.argv.slice(2);
  if (!pageId) {
    console.error("Usage: npm run export:local -- <pageId> [targetRepo]");
    process.exit(1);
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!supabaseUrl || !serviceKey || !databaseUrl) {
    console.error(
      "Missing env — run with .env loaded: `set -a && . ./.env && set +a && npm run export:local -- <pageId>`",
    );
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  // export_jobs.user_id is NOT NULL — attribute the job to the page owner.
  const { data: page, error: pageErr } = await supabase
    .from("pages_v2")
    .select("owner_id")
    .eq("id", pageId)
    .single();
  if (pageErr || !page) {
    console.error(`Page not found: ${pageId}: ${pageErr?.message ?? ""}`);
    process.exit(1);
  }

  const jobId = randomUUID();
  const { error: insertErr } = await supabase.from("export_jobs").insert({
    id: jobId,
    user_id: (page as { owner_id: string }).owner_id,
    page_id: pageId,
    target_repo: targetRepo ?? null,
    status: "queued",
  });
  if (insertErr) {
    console.error("Failed to insert export_jobs row:", insertErr.message);
    process.exit(1);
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
    await boss.createQueue(QUEUES.generateExport);
    await boss.send(QUEUES.generateExport, { jobId }, queuePolicy(QUEUES.generateExport));
  } finally {
    // Also runs on a failed start()/send(): pg-boss's own stop() is a no-op
    // after a failed start, so this closes the pool directly (bounded).
    await releasePgBoss(boss);
  }

  console.log(`Enqueued generate-export job ${jobId} for page ${pageId}`);
  console.log(`Target repo: ${targetRepo ?? "(none — terminal at 'generated')"}`);
  console.log(`Watch the worker (npm run dev:worker:local); output lands in ./local-exports/${jobId}/`);
}

void main();
