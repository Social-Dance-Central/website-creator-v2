import { z } from "zod";

const optionalUrl = z.preprocess(
  (v) => (v === "" ? undefined : v),
  z.url().optional(),
);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(8080),
  // Coarse per-IP DoS ceiling for the global limiter (requests/min). Tunable so
  // the burst headroom can be adjusted without a code change, and so tests can
  // set a small ceiling to exercise quota exhaustion deterministically. See the
  // sizing rationale in server/web/middleware/rate-limit.ts.
  GLOBAL_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(1500),

  VITE_SUPABASE_URL: optionalUrl,
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().optional(),

  // Required — the web server uses the service-role client for export jobs and
  // admin checks. Missing it is a boot-time failure, not a runtime 500.
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

  APP_ORIGIN: z.string().optional(),

  // The Claude connector (/mcp, server/web/mcp). "on" serves it, "off" never does. Unset: on
  // outside production and off in production, so a public editor only gets it on purpose.
  // Production also needs APP_ORIGIN: the connector's public address is `${APP_ORIGIN}/mcp`.
  CLAUDE_CONNECTOR: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.enum(["on", "off"]).optional(),
  ),

  // Where the connector reaches the collaboration server for Claude's draft edits
  // (server/web/mcp/draft.ts). COLLAB_HTTP_URL wins (e.g. Railway's private address); otherwise
  // the editor's own VITE_COLLAB_URL (wss://…) is used as https://…. Neither set: edits are off.
  COLLAB_HTTP_URL: optionalUrl,
  VITE_COLLAB_URL: z.string().optional(),

  // Optional during rollout. Once set in Railway, Cloudflare must overwrite
  // X-SDC-Origin-Verify with the same 32+ character value on origin requests.
  CLOUDFLARE_ORIGIN_SECRET: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().min(32).optional(),
  ),

  // Set by Railway's own runtime; used as a signal that the process is running
  // there (server/web/middleware/rate-limit.ts trusts X-Real-IP only then).
  RAILWAY_ENVIRONMENT_ID: z.string().optional(),

  // Backs the shared web pg-boss instance (server/web/services/job-queue.ts).
  // Optional: enqueue routes degrade to "queue unavailable" when unset (e.g.
  // local dev without Postgres).
  DATABASE_URL: z.string().optional(),

  // GitHub App — optional on the web server; only used by the repo-existence
  // check (/api/v1/check-repo). The worker requires these for the actual push.
  GITHUB_APP_ID: z.string().optional(),
  GITHUB_APP_PRIVATE_KEY: z.string().optional(),
  GITHUB_APP_INSTALLATION_ID: z.string().optional(),

  // Turso Platform API (Admin → Ticket store → Create database): the editor creates each
  // site's own Turso database and a database token. Unset = the button explains it is off.
  TURSO_PLATFORM_API_TOKEN: z.string().optional(),
  TURSO_ORG: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/).optional(),
  TURSO_GROUP: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/).optional(),

  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.email().optional(),
  ),

  SENTRY_DSN: optionalUrl,
  // Errors-only by default (0). Init in server/shared/sentry.ts reads process.env
  // directly; this entry documents + validates the var. Also exposes the public
  // client DSN so it's recorded here even though Vite reads it via import.meta.env.
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).optional(),
  VITE_SENTRY_DSN: optionalUrl,
  // Structured-log verbosity. Defaults to `debug` in dev / `info` in prod (see
  // server/shared/logger.ts); set explicitly to override on a deploy.
  LOG_LEVEL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).optional(),
  ),
});

export type WebEnv = z.infer<typeof envSchema>;

function loadEnv(): WebEnv {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const formatted = z.flattenError(result.error).fieldErrors as Record<string, string[]>;
    const message = Object.entries(formatted)
      .map(([key, errors]) => `  ${key}: ${errors.join(", ")}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${message}`);
  }
  return result.data;
}

export const env = loadEnv();
