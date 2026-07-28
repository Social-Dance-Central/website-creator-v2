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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const isDev = env.NODE_ENV !== "production";

// Security headers
app.use(helmet({
  contentSecurityPolicy: isDev ? false : {
    directives: {
      defaultSrc: ["'self'"],
      // cdn.trustindex.io: Trustindex Google-Reviews widget pasted into a Script
      // section — its loader.js runs, appends per-widget data scripts, and injects
      // a remote <link rel=stylesheet>, so it needs both script-src and style-src.
      scriptSrc: ["'self'", "https://cdn.tickettailor.com", "https://cdn.trustindex.io"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdn.trustindex.io"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      imgSrc: ["'self'", "https:", "data:"],
      mediaSrc: ["'self'", "https:", "data:", "blob:"],
      connectSrc: [
        "'self'",
        "https://*.supabase.co",
        // Presigned-PUT target for direct browser → Cloudflare R2 media uploads
        // (src/lib/media-upload.ts → tryR2Upload). Without this the browser blocks
        // the PUT and uploads silently fall back to Supabase Storage.
        "https://*.r2.cloudflarestorage.com",
        // Trustindex reviews widget may fetch assets/data via XHR/fetch.
        "https://cdn.trustindex.io",
      ],
      // Keep in sync with ALLOWED_IFRAME_HOSTS in src/lib/sanitize.ts
      frameSrc: [
        "https://www.tickettailor.com",
        "https://www.google.com",
        "https://maps.google.com",
        "https://www.youtube.com",
        "https://www.youtube-nocookie.com",
        "https://player.vimeo.com",
      ],
    },
  },
  strictTransportSecurity: { maxAge: 31536000, includeSubDomains: true },
}));

// CORS
const allowedOrigins: (string | RegExp)[] = [
  "http://localhost:8080",
  "http://localhost:5173",
];
if (env.APP_ORIGIN) allowedOrigins.push(env.APP_ORIGIN);
allowedOrigins.push(/\.up\.railway\.app$/);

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
    server.close(() => { process.exit(0); });
    setTimeout(() => { process.exit(1); }, 10_000);
  };

  process.on("SIGTERM", () => { shutdown("SIGTERM"); });
  process.on("SIGINT", () => { shutdown("SIGINT"); });
}

start().catch((err: unknown) => { console.error(err); process.exit(1); });
