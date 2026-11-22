import { z } from "zod";

const optionalUrl = z.preprocess(
  (v) => (v === "" ? undefined : v),
  z.url().optional(),
);

// Empty string -> undefined, but no URL-format enforcement (matches the
// pre-existing plain-string reads in server/shared/r2-media.ts).
const optionalString = z.preprocess((v) => (v === "" ? undefined : v), z.string().optional());

export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  VITE_SUPABASE_URL: optionalUrl,
  // Anon/publishable key — safe to embed in exported sites (never the service role key).
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
  SENTRY_DSN: optionalUrl,
  // Errors-only by default (0). Init in server/shared/sentry.ts reads process.env
  // directly; this entry documents + validates the var.
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).optional(),
  // Railway's deploy commit SHA. Init in server/shared/sentry.ts reads process.env
  // directly (same reason as SENTRY_DSN above); this entry documents + validates it.
  RAILWAY_GIT_COMMIT_SHA: z.string().optional(),
  // Structured-log verbosity. Defaults to `debug` in dev / `info` in prod (see
  // server/shared/logger.ts); set explicitly to override on a deploy.
  LOG_LEVEL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).optional(),
  ),

  // R2 media store (server/shared/r2-media.ts) — used by both the web process
  // (presigned uploads) and the worker (transcode/export media embedding), so
  // it lives here rather than in either process-specific schema. Separate from
  // the worker's own R2_EXPORTS_BUCKET below (same credentials, different bucket).
  R2_ENDPOINT: optionalUrl,
  R2_ACCESS_KEY: z.string().optional(),
  R2_SECRET_KEY: z.string().optional(),
  R2_MEDIA_BUCKET: z.string().default("sdc-media"),
  // Canonical public base URL of the media bucket; legacy R2_PUBLIC_URL is still
  // accepted. Both default (in code) to the SDC media domain when unset.
  R2_MEDIA_BUCKET_PUBLIC_URL: optionalString,
  R2_PUBLIC_URL: optionalString,
  // Process-wide cap on concurrent in-flight R2 media requests (get/head/put in
  // server/shared/r2-media.ts). Kept BELOW the client's httpsAgent maxSockets (64,
  // see r2-client.ts) so a request is never dispatched to smithy while the socket
  // pool is full — otherwise it queues in the agent with no socket and trips
  // connectionTimeout. Defaults to 48 (in code) when unset, leaving headroom for
  // the other, ungated direct R2 callers (export / push / streaming legs).
  R2_MAX_INFLIGHT: z.coerce.number().int().min(1).max(64).optional(),
  // Cloudflare CDN cache purge (server/shared/r2-media.ts purgeMediaCdnCache).
  // Best-effort: purge is skipped (with a warning) when either is unset.
  CLOUDFLARE_API_TOKEN: z.string().optional(),
  CLOUDFLARE_ZONE_ID: z.string().optional(),
});

export const workerEnvSchema = baseEnvSchema.extend({
  // Required to boot + run generate-export.
  DATABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  // Only needed for the push-to-github step — validated there at runtime so the
  // worker can still boot and generate exports without GitHub configured.
  GITHUB_APP_ID: z.string().optional(),
  GITHUB_APP_PRIVATE_KEY: z.string().optional(),
  GITHUB_APP_INSTALLATION_ID: z.string().optional(),
  // Not used by the worker at all — only baked into exported sites' own runtime.
  RESEND_API_KEY: z.string().optional(),
  // OPTIONAL platform-wide fallback key for the Google Places integration (testimonials
  // section). The PRIMARY, documented path is per-client: each page carries its own
  // admin-entered `google_places_api_key` (Advanced → Google reviews), because this is a
  // multi-tenant builder where every client pays for their own Google usage. This env var
  // is only a last-resort fallback for pages with a Place ID but no per-page key — leave it
  // unset in multi-tenant deployments. Server-only; never baked into any site.
  GOOGLE_PLACES_API_KEY: z.string().optional(),
  R2_EXPORTS_BUCKET: z.string().default("sdc-exports"),
  // Local-only: when set, the generated site and the "GitHub push" are written to
  // this directory instead of Cloudflare R2 / the GitHub API (a filesystem mock of
  // both sinks, for end-to-end local testing). See docs/LOCAL_DEVELOPMENT.md.
  EXPORT_LOCAL_DIR: z.string().optional(),
  // Worker's own health-check HTTP port. Read directly from process.env in
  // server/worker/index.ts's startHealthServer() because that must run BEFORE
  // this schema is validated (it has to hold the platform PORT even in stub
  // mode); this entry documents + validates it. Defaults match server/web's PORT.
  PORT: z.coerce.number().default(8080),
  // Tunable concurrency for the image-variant encoder (server/worker/index.ts).
  // Kept as a raw string (not coerced) so an unset/invalid value falls back to
  // "1" exactly like the pre-existing `Number(...) || 1` parsing, instead of
  // failing env validation outright.
  VARIANT_WORKER_CONCURRENCY: z.string().optional(),
  // Where published sites send their page-view beacon (POST /hit on the stats service,
  // server/stats). Unset: the production stats service in production, and no beacon at all elsewhere, so a local
  // or staging export never reports to production. "off" disables it everywhere.
  VISIT_STATS_URL: z.preprocess((v) => (v === "" ? undefined : v), z.union([z.literal("off"), z.url()]).optional()),
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export type BaseEnv = z.infer<typeof baseEnvSchema>;

function loadBaseEnv(): BaseEnv {
  const result = baseEnvSchema.safeParse(process.env);
  if (!result.success) {
    const formatted = z.flattenError(result.error).fieldErrors as Record<string, string[]>;
    const message = Object.entries(formatted)
      .map(([key, errors]) => `  ${key}: ${errors.join(", ")}`)
      .join("\n");
    throw new Error(`Invalid shared environment variables:\n${message}`);
  }
  return result.data;
}

/**
 * Parsed env for modules under server/shared/* that run in BOTH the web and
 * worker processes (e.g. r2-media.ts) and therefore can't depend on either
 * process-specific schema — importing the worker's would wrongly require
 * DATABASE_URL from the web process, and vice versa. Safe to parse eagerly:
 * every field in baseEnvSchema is optional or defaulted.
 */
export const sharedEnv = loadBaseEnv();
