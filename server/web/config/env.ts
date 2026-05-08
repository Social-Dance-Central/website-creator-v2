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

  APP_ORIGIN: z.string().optional(),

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
