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
});

export const workerEnvSchema = baseEnvSchema.extend({
  DATABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  GITHUB_APP_ID: z.string().min(1),
  GITHUB_APP_PRIVATE_KEY: z.string().min(1),
  GITHUB_APP_INSTALLATION_ID: z.string().min(1),
  RESEND_API_KEY: z.string().min(1),
  R2_ENDPOINT: optionalUrl,
  R2_ACCESS_KEY: z.string().optional(),
  R2_SECRET_KEY: z.string().optional(),
  R2_EXPORTS_BUCKET: z.string().default("sdc-exports"),
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;
