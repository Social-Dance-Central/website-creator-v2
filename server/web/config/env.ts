import { z } from "zod";

const optionalUrl = z.preprocess(
  (v) => (v === "" ? undefined : v),
  z.string().url().optional(),
);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(8080),

  VITE_SUPABASE_URL: optionalUrl,
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().optional(),

  // Required — the web server uses the service-role client for export jobs and
  // admin checks. Missing it is a boot-time failure, not a runtime 500.
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

  // Required — the web server enqueues export jobs into pg-boss. If it were
  // optional, a missing value would let POST /exports return 202 with a queued
  // row that no worker ever runs (a phantom job that spins "publishing"
  // forever). Fail at boot instead.
  DATABASE_URL: z.string().min(1),

  APP_ORIGIN: z.string().optional(),

  // GitHub App — optional on the web server; only used by the repo-existence
  // check (/api/v1/check-repo). The worker requires these for the actual push.
  GITHUB_APP_ID: z.string().optional(),
  GITHUB_APP_PRIVATE_KEY: z.string().optional(),
  GITHUB_APP_INSTALLATION_ID: z.string().optional(),

  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().email().optional(),
  ),

  SENTRY_DSN: optionalUrl,
});

export type WebEnv = z.infer<typeof envSchema>;

function loadEnv(): WebEnv {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const formatted = result.error.flatten().fieldErrors as Record<string, string[]>;
    const message = Object.entries(formatted)
      .map(([key, errors]) => `  ${key}: ${errors.join(", ")}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${message}`);
  }
  return result.data;
}

export const env = loadEnv();
