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
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;
