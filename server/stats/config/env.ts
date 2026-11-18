import { z } from "zod";

const optionalUrl = z.preprocess((v) => (v === "" ? undefined : v), z.url().optional());

/**
 * Environment for the visitor statistics service (server/stats). A small separate Railway
 * service, so editor deploys and restarts never drop the counters it holds in memory.
 * It writes through the service role (record_page_visit_stats is service-role only), so
 * the key and a project URL are boot-time requirements, like the collab service.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  // Railway injects PORT; STATS_PORT wins for local runs beside the editor.
  STATS_PORT: z.coerce.number().int().positive().optional(),
  PORT: z.coerce.number().int().positive().default(8090),
  SUPABASE_URL: optionalUrl,
  VITE_SUPABASE_URL: optionalUrl,
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  // Same contract as the editor (server/web/middleware/cloudflare-origin.ts): only requests
  // carrying Cloudflare's origin header are accepted (health excepted), and
  // CF-Connecting-IP is trusted as the visitor's address. Required in production.
  CLOUDFLARE_ORIGIN_SECRET: z.preprocess((v) => (v === "" ? undefined : v), z.string().min(32).optional()),
  RAILWAY_ENVIRONMENT_ID: z.string().optional(),
  // How often counters are written. Short, so a crash loses little.
  STATS_FLUSH_MS: z.coerce.number().int().min(1000).max(600_000).default(10_000),
  // Page views per IP per minute before the beacon answers 429.
  STATS_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
});

export type StatsEnv = z.infer<typeof envSchema> & { port: number; supabaseUrl: string };

export function loadStatsEnv(input: NodeJS.ProcessEnv = process.env): StatsEnv {
  const result = envSchema.safeParse(input);
  if (!result.success) {
    const formatted = z.flattenError(result.error).fieldErrors as Record<string, string[]>;
    const message = Object.entries(formatted).map(([key, errors]) => `  ${key}: ${errors.join(", ")}`).join("\n");
    throw new Error(`Invalid stats environment variables:\n${message}`);
  }
  const supabaseUrl = result.data.SUPABASE_URL ?? result.data.VITE_SUPABASE_URL;
  if (!supabaseUrl) throw new Error("Invalid stats environment variables:\n  SUPABASE_URL: required (or VITE_SUPABASE_URL)");
  // Without the secret the visitor's address is Cloudflare's shared edge (X-Real-IP), so
  // every visitor would look like one person and share one rate-limit bucket.
  if (result.data.NODE_ENV === "production" && !result.data.CLOUDFLARE_ORIGIN_SECRET) {
    throw new Error("Invalid stats environment variables:\n  CLOUDFLARE_ORIGIN_SECRET: required in production");
  }
  return { ...result.data, port: result.data.STATS_PORT ?? result.data.PORT, supabaseUrl };
}
