import { z } from "zod";

const optionalUrl = z.preprocess(
  (v) => (v === "" ? undefined : v),
  z.url().optional(),
);

/**
 * Environment for the Hocuspocus collaboration service (C3b).
 *
 * This is a long-lived Node process that holds the SUPABASE_SERVICE_ROLE_KEY
 * (bypasses RLS) and serves EVERY tenant's page Y.Docs over websockets, so both
 * the service-role key and a Supabase URL are HARD requirements — missing either
 * is a boot-time failure, not a runtime error. The service role is the only way
 * to read/write the RLS-locked `page_ydoc` table and to call the SECURITY
 * DEFINER `user_can_edit_page` authz RPC.
 *
 * Mirrors server/web/config/env.ts. Either SUPABASE_URL or VITE_SUPABASE_URL may
 * carry the project URL (document-persistence.ts reads VITE_SUPABASE_URL); we
 * accept both and require at least one.
 */
const rawEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),

    // The project URL. Either name is accepted; document-persistence.ts's
    // service-role factory reads VITE_SUPABASE_URL, so if only SUPABASE_URL is
    // set we mirror it onto VITE_SUPABASE_URL in loadEnv() below.
    SUPABASE_URL: optionalUrl,
    VITE_SUPABASE_URL: optionalUrl,

    // Required — see the file header. The auth gate (onAuthenticate) and the
    // persistence layer both use the service-role client.
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

    // Websocket listen port for the collab service. Railway injects PORT, while
    // local/explicit deployments may use COLLAB_PORT. loadEnvInput() below
    // applies the precedence COLLAB_PORT > PORT > 1234.
    COLLAB_PORT: z.coerce.number().int().positive().default(1234),

    // How long (ms) onStoreDocument is debounced so we persist on a settle,
    // not on every keystroke. See server/collab/collab-server.ts.
    COLLAB_STORE_DEBOUNCE_MS: z.coerce.number().default(2000),

    // Bound how long a removed collaborator or revoked token may keep using an
    // already-open websocket before the next inbound message is rejected.
    COLLAB_REAUTHORIZE_MS: z.coerce.number().int().min(0).default(5000),

    // Deadline for each auth/load/persist/project data-plane operation. A hung
    // upstream must not wedge the per-page serializer or graceful shutdown.
    // Raised to 30s so a large page (many sections) can finish its persist +
    // normalized projection without the AbortSignal firing and silently leaving
    // pages_v2 stale (see the balloon incident on the Terra Livre page).
    COLLAB_OPERATION_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),

    // The platform's configured SIGTERM stop-grace period, in ms, mirrored here so
    // the process can VERIFY at boot that it is >= the shutdown durability budget
    // (deriveShutdownDurabilityTimeoutMs). The graceful-shutdown guarantee (finish the
    // in-flight persist before exit, audit H2) only holds if the platform waits at
    // least that long before SIGKILL — and that period is NOT expressible in
    // .railway/railway.ts, so it must be set on the service AND declared here. Optional:
    // when unset, index.ts logs the required minimum instead of asserting.
    COLLAB_SHUTDOWN_GRACE_MS: z.coerce.number().int().positive().optional(),

    // Max size (bytes) of a single inbound websocket frame. The initial full
    // Y.Doc sync of a large page arrives as one frame; if it exceeds this the
    // `ws` library rejects it and closes the socket (code 1009) BEFORE the doc is
    // ever persisted — the editor just shows "Offline — reconnecting" and the
    // page silently cannot save. Default 16MB gives ample headroom over the
    // biggest legitimate pages. NOTE: any upstream proxy (Cloudflare) imposes its
    // own websocket message ceiling; keep this at or below it.
    COLLAB_MAX_WEBSOCKET_PAYLOAD_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(16 * 1024 * 1024),

    // Enable WebSocket permessage-deflate compression. The initial full Y.Doc
    // sync of a large page compresses ~5-10x on the wire (Yjs updates + repeated
    // JSON/text), keeping the frame under an upstream proxy's (Cloudflare)
    // websocket MESSAGE ceiling, which can sit well below our maxPayload above and
    // silently drop a multi-MB frame before it is ever persisted. On by default;
    // set to "false" to disable. (z.coerce.boolean treats "false" as truthy, so
    // parse explicitly.)
    COLLAB_WS_COMPRESSION: z
      .string()
      .default("true")
      .transform((v) => v !== "false"),

    // CORS allow-list for the browser-facing POST /api/flush endpoint (C4b):
    // the editor origin(s) the publish barrier is allowed to be called from.
    // Comma-separated; defaults to the local editor dev origin. In production
    // set this to the canonical editor origin (see
    // VITE_EDITOR_CANONICAL_ORIGIN on the web app). Parsed into a Set for O(1)
    // membership checks in makeOnRequest.
    COLLAB_ALLOWED_ORIGINS: z
      .string()
      .default("http://localhost:8095")
      .transform(
        (v) => new Set(v.split(",").map((origin) => origin.trim()).filter((origin) => origin.length > 0)),
      ),

    // Optional. The same 32+ character value as the web service's, set only once a
    // Cloudflare Request Header Transform Rule also writes X-SDC-Origin-Verify on the
    // collab host. Then CF-Connecting-IP (the real visitor) keys the pre-auth
    // /api/session + /api/flush limits; without it those requests are limited per
    // authenticated user only (server/shared/client-ip.ts, SEC-PUB-2). Never used to
    // reject a request, so a missing or wrong rule cannot lock editors out.
    CLOUDFLARE_ORIGIN_SECRET: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.string().min(32).optional(),
    ),

    SENTRY_DSN: optionalUrl,
    SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).optional(),
    LOG_LEVEL: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).optional(),
    ),
  })
  .refine((v) => Boolean(v.SUPABASE_URL ?? v.VITE_SUPABASE_URL), {
    message: "SUPABASE_URL or VITE_SUPABASE_URL is required",
    path: ["SUPABASE_URL"],
  });

/** Map platform-standard PORT into the service-specific setting without
 * overriding an explicit COLLAB_PORT. Empty strings behave like unset values. */
function loadEnvInput(input: unknown): unknown {
  if (input === null || typeof input !== "object") return input;
  const values = input as Record<string, unknown>;
  const collabPort = typeof values.COLLAB_PORT === "string"
    ? values.COLLAB_PORT.trim()
    : values.COLLAB_PORT;
  const platformPort = typeof values.PORT === "string"
    ? values.PORT.trim()
    : values.PORT;
  return {
    ...values,
    COLLAB_PORT: collabPort || platformPort || undefined,
  };
}

const envSchema = z.preprocess(loadEnvInput, rawEnvSchema);

export type CollabEnv = z.infer<typeof envSchema>;

function loadEnv(): CollabEnv {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const formatted = z.flattenError(result.error).fieldErrors as Record<string, string[]>;
    const message = Object.entries(formatted)
      .map(([key, errors]) => `  ${key}: ${errors.join(", ")}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${message}`);
  }
  // The service-role client factory (document-persistence.ts) reads
  // VITE_SUPABASE_URL from process.env directly. If the operator only set
  // SUPABASE_URL, mirror it so that factory keeps working.
  if (!process.env.VITE_SUPABASE_URL && result.data.SUPABASE_URL) {
    process.env.VITE_SUPABASE_URL = result.data.SUPABASE_URL;
  }
  return result.data;
}

export const env = loadEnv();
