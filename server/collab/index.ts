// Startup commands preload this with node --import before the ESM graph loads.
// Keep the import for direct callers; a static import alone cannot instrument ESM.
import "./instrument.js";
import * as Sentry from "@sentry/node";

import { setRootLogger, getLogger } from "../shared/logger.js";
import { env } from "./config/env.js";
import { createCollabServer } from "./collab-server.js";

const SHUTDOWN_DURABILITY_TIMEOUT_MS = 25_000;

setRootLogger("collab");
getLogger().info("starting collab service");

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
    },
    "collab service listening (websocket + HTTP liveness on the same port)",
  );

  const shutdown = async (signal: string): Promise<void> => {
    getLogger().info({ signal }, "shutting down collab service");
    let exitCode = 0;
    try {
      await Promise.race([
        server.destroy(),
        new Promise<never>((_resolve, reject) => {
          setTimeout(() => {
            reject(new Error("Timed out waiting for collaboration documents to become durable"));
          }, SHUTDOWN_DURABILITY_TIMEOUT_MS);
        }),
      ]);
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
