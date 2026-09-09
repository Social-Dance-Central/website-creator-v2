import { z } from "zod";

const optionalUrl = z.preprocess(
  (v) => (v === "" ? undefined : v),
  z.string().url().optional(),
);

export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  VITE_SUPABASE_URL: optionalUrl,
  // Anon/publishable key — safe to embed in exported sites (never the service role key).
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
  SENTRY_DSN: optionalUrl,
  // Errors-only by default (0). Init in server/shared/sentry.ts reads process.env
  // directly; this entry documents + validates the var.
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).optional(),
  // Structured-log verbosity. Defaults to `debug` in dev / `info` in prod (see
  // server/shared/logger.ts); set explicitly to override on a deploy.
  LOG_LEVEL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).optional(),
  ),
});

export const workerEnvSchema = baseEnvSchema.extend({
  // Required to boot + run generate-export.
  DATABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  // Only needed for the push-to-github step — validated there at runtime so the
  // worker can still boot and generate exports without GitHub configured.
  GITHUB_APP_ID: z.string().optional(),
  GITHUB_APP_PRIVATE_KEY: z.string().optional(),
  GITHUB_APP_INSTALLATION_ID: z.string().optional(),
  // Not used by the worker at all — only baked into exported sites' own runtime.
  RESEND_API_KEY: z.string().optional(),
  R2_ENDPOINT: optionalUrl,
  R2_ACCESS_KEY: z.string().optional(),
  R2_SECRET_KEY: z.string().optional(),
  R2_EXPORTS_BUCKET: z.string().default("sdc-exports"),
  // Local-only: when set, the generated site and the "GitHub push" are written to
  // this directory instead of Cloudflare R2 / the GitHub API (a filesystem mock of
  // both sinks, for end-to-end local testing). See docs/LOCAL_DEVELOPMENT.md.
  EXPORT_LOCAL_DIR: z.string().optional(),
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;
