// Startup commands preload this with node --import before the ESM graph loads.
// Keep the import for direct callers; a static import alone cannot instrument ESM.
import "./instrument.js";
import * as Sentry from "@sentry/node";

import { setRootLogger, getLogger } from "../shared/logger.js";
import { withDeadline } from "../shared/deadline.js";
import { env } from "./config/env.js";
import { createCollabServer, deriveShutdownDurabilityTimeoutMs } from "./collab-server.js";

// Graceful shutdown must OUTLAST a full persist + retry sequence in
// onStoreDocument, or server.destroy() gets force-timed-out mid-write and the
// in-flight edit is lost on redeploy during a DB slowdown (audit H2). Derive the
// budget from the SAME operation timeout the persist loop uses (and the default
// persist retry delays createCollabServer runs with), so the two can never
// silently drift — a hardcoded 25_000 was SHORTER than even ONE 30s persist
// attempt.
//
// OPERATIONAL: this durability guarantee only holds if the platform's SIGTERM
// stop-grace period is >= this value. Railway's grace period is NOT set in-repo
// (.railway/railway.ts has no field for it); it must be configured on the collab
// service to exceed SHUTDOWN_DURABILITY_TIMEOUT_MS, otherwise the platform
// SIGKILLs the process before server.destroy() can finish the final persist.
const SHUTDOWN_DURABILITY_TIMEOUT_MS = deriveShutdownDurabilityTimeoutMs(
  env.COLLAB_OPERATION_TIMEOUT_MS,
);

setRootLogger("collab");
getLogger().info("starting collab service");

// Make the operational shutdown-durability requirement VISIBLE and CHECKABLE at boot
// rather than a silent code comment. The durability guarantee only holds if the
// platform's SIGTERM stop-grace >= SHUTDOWN_DURABILITY_TIMEOUT_MS; declare that grace in
// COLLAB_SHUTDOWN_GRACE_MS so we can verify it. When it is set too low we log FATAL-level
// (loud, Sentry-visible) but do NOT refuse to boot — a misconfigured grace should page an
// operator, not take the whole collab service down; when unset we log the required minimum.
function assertShutdownGrace(): void {
  const required = SHUTDOWN_DURABILITY_TIMEOUT_MS;
  const configured = env.COLLAB_SHUTDOWN_GRACE_MS;
  if (configured === undefined) {
    getLogger().warn(
      { requiredPlatformGraceMs: required },
      "COLLAB_SHUTDOWN_GRACE_MS is unset — set the platform SIGTERM stop-grace AND this var " +
        ">= requiredPlatformGraceMs, or a redeploy can SIGKILL mid-persist and lose an in-flight edit",
    );
    return;
  }
  if (configured < required) {
    getLogger().error(
      { configuredGraceMs: configured, requiredPlatformGraceMs: required },
      "COLLAB_SHUTDOWN_GRACE_MS is SHORTER than the shutdown durability budget — the platform " +
        "will SIGKILL before the final persist completes; raise the platform stop-grace to >= requiredPlatformGraceMs",
    );
    return;
  }
  getLogger().info(
    { configuredGraceMs: configured, requiredPlatformGraceMs: required },
    "shutdown durability budget is within the configured SIGTERM stop-grace",
  );
}
assertShutdownGrace();

// env is parsed at import of ./config/env.js and THROWS on invalid env (missing
// SUPABASE_SERVICE_ROLE_KEY / project URL). That is deliberate: this process
// holds the service-role key and gates every tenant's documents, so it must not
// boot half-configured. The throw is caught by the top-level handler below.
async function main(): Promise<void> {
  const server = createCollabServer({
    port: env.COLLAB_PORT,
    debounceMs: env.COLLAB_STORE_DEBOUNCE_MS,
    reauthorizeMs: env.COLLAB_REAUTHORIZE_MS,
    operationTimeoutMs: env.COLLAB_OPERATION_TIMEOUT_MS,
    maxPayloadBytes: env.COLLAB_MAX_WEBSOCKET_PAYLOAD_BYTES,
    wsCompression: env.COLLAB_WS_COMPRESSION,
    allowedOrigins: env.COLLAB_ALLOWED_ORIGINS,
    cloudflareOriginSecret: env.CLOUDFLARE_ORIGIN_SECRET,
  });

  await server.listen();
  getLogger().info(
    {
      port: env.COLLAB_PORT,
      debounceMs: env.COLLAB_STORE_DEBOUNCE_MS,
      reauthorizeMs: env.COLLAB_REAUTHORIZE_MS,
      operationTimeoutMs: env.COLLAB_OPERATION_TIMEOUT_MS,
      maxPayloadBytes: env.COLLAB_MAX_WEBSOCKET_PAYLOAD_BYTES,
      wsCompression: env.COLLAB_WS_COMPRESSION,
      allowedOrigins: [...env.COLLAB_ALLOWED_ORIGINS],
      cloudflareClientIp: Boolean(env.CLOUDFLARE_ORIGIN_SECRET),
    },
    "collab service listening (websocket + HTTP liveness on the same port)",
  );

  const shutdown = async (signal: string): Promise<void> => {
    getLogger().info({ signal }, "shutting down collab service");
    let exitCode = 0;
    try {
      await withDeadline(server.destroy(), SHUTDOWN_DURABILITY_TIMEOUT_MS, "collab shutdown", {
        message: "Timed out waiting for collaboration documents to become durable",
        ref: true, // the timer must keep firing even if nothing else holds the loop
      });
    } catch (err) {
      exitCode = 1;
      getLogger().fatal({ err }, "collab shutdown could not make every document durable");
      Sentry.captureException(err, { tags: { source: "collab-shutdown" } });
    }
    await Sentry.flush(2000);
    process.exit(exitCode);
  };
  process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
  process.on("SIGINT", () => { void shutdown("SIGINT"); });
}

main().catch((err: unknown) => {
  getLogger().fatal({ err }, "collab service failed to start");
  Sentry.captureException(err, { tags: { source: "collab-startup" } });
  void Sentry.flush(2000).finally(() => { process.exit(1); });
});
