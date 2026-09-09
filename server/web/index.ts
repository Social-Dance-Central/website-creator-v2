import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import helmet from "helmet";
import cors from "cors";
import { env } from "./config/env.js";
import { requestId } from "./middleware/request-id.js";
import { globalLimiter } from "./middleware/rate-limit.js";
import { errorHandler } from "./middleware/error-handler.js";
import { healthRoutes } from "./routes/health.js";
import { exportRoutes } from "./routes/exports.js";
import { formRoutes } from "./routes/forms.js";
import { mediaRoutes } from "./routes/media.js";
import { githubRoutes } from "./routes/github.js";
import { stopWebBoss } from "./services/job-queue.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const isDev = env.NODE_ENV !== "production";

// Security headers.
// CSP is intentionally disabled: site owners paste arbitrary third-party embeds
// (Billetweb, TicketTailor, Trustindex, maps, etc.) into Script/Shortcode/HTML-Block
// sections and can already execute arbitrary JS there, so a host allow-list only
// broke legitimate widgets. Other helmet protections (HSTS, frameguard, …) stay on.
app.use(helmet({
  contentSecurityPolicy: false,
  strictTransportSecurity: { maxAge: 31536000, includeSubDomains: true },
}));

// CORS
// The editor SPA is served by this same process and calls the API via relative
// paths (`/api/v1/...`), so editor → API traffic is same-origin and never
// consults this allow-list. It only governs genuine cross-origin browser
// callers, so we keep it to origins we control: localhost for dev and the
// editor's own origin (APP_ORIGIN). We deliberately do NOT allow all of
// `*.up.railway.app` — that is Railway's shared platform domain, so a wildcard
// would grant CORS access to every app anyone deploys on Railway.
const allowedOrigins: string[] = [
  "http://localhost:8080",
  "http://localhost:5173",
];
if (env.APP_ORIGIN) allowedOrigins.push(env.APP_ORIGIN);

app.use(cors({ origin: isDev ? true : allowedOrigins }));

// Core middleware
app.use(requestId);
app.use(express.json({ limit: "10mb" }));

// API routes (rate-limited; static assets are excluded)
app.use("/api/v1", globalLimiter, healthRoutes);
app.use("/api/v1", globalLimiter, formRoutes);
app.use("/api/v1", globalLimiter, exportRoutes);
app.use("/api/v1", globalLimiter, mediaRoutes);
app.use("/api/v1", globalLimiter, githubRoutes);

// Error handler (must be last before static/SPA)
app.use(errorHandler);

async function start() {
  if (isDev) {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "../../dist");
    app.use(express.static(distPath));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = app.listen(env.PORT, () => {
    console.log(`[web] ${isDev ? "Dev" : "Prod"} server running on http://localhost:${String(env.PORT)}`);
  });

  // Graceful shutdown
  const shutdown = (signal: string) => {
    console.log(`[web] ${signal} received, shutting down gracefully`);
    // Release the shared pg-boss pool's Postgres connections before exiting so a
    // redeploy doesn't briefly stack old + new replicas against the session pooler.
    void stopWebBoss();
    server.close(() => { process.exit(0); });
    setTimeout(() => { process.exit(1); }, 10_000);
  };

  process.on("SIGTERM", () => { shutdown("SIGTERM"); });
  process.on("SIGINT", () => { shutdown("SIGINT"); });
}

start().catch((err: unknown) => { console.error(err); process.exit(1); });
