import { defineRailway, github, group, preserve, project, service } from "railway/iac";

// Hand-authored migration of the services from the deprecated Config-as-Code
// (railway.toml / railway.worker.toml / railway.collab.toml) to Infrastructure-as-Code.
// `railway config pull` mis-generated this (duplicate const, worker start set to
// "start:web", swapped healthcheck/replicas); corrected here from the authoritative
// .toml files. All three services build from the SAME repo Dockerfile (auto-detected
// for a github() source — Dockerfile CMD is `npm run start:web`, overridden per
// service via `start`). Existing env values are kept with preserve().
export default defineRailway(() => {
  const repo = github("Social-Dance-Central/website-creator-v2", { checkSuites: false });

  // WEB — the editor/API service (railway.toml).
  const web = service("web", {
    source: repo,
    start: "npm run start:web",
    healthcheck: "/api/v1/health",
    healthcheckTimeout: 300,
    replicas: { "europe-west4-drams3a": 1 },
    // Custom domains + private-networking endpoint stay DASHBOARD-managed — IaC
    // apply rejects custom-domain registration ("Add … in the dashboard").
    env: {
      CLOUDFLARE_ORIGIN_SECRET: preserve(),
      DATABASE_URL: preserve(),
      GITHUB_APP_ID: preserve(),
      GITHUB_APP_INSTALLATION_ID: preserve(),
      GITHUB_APP_PRIVATE_KEY: preserve(),
      NODE_ENV: preserve(),
      R2_ACCESS_KEY: preserve(),
      R2_ENDPOINT: preserve(),
      R2_EXPORTS_BUCKET: preserve(),
      R2_SECRET_KEY: preserve(),
      SENTRY_DSN: preserve(),
      SUPABASE_SERVICE_ROLE_KEY: preserve(),
      // Ticket store databases (Admin → Ticket store): Turso Platform API.
      TURSO_GROUP: preserve(),
      TURSO_ORG: preserve(),
      TURSO_PLATFORM_API_TOKEN: preserve(),
      VITE_EDITOR_CANONICAL_ORIGIN: preserve(),
      VITE_SENTRY_DSN: preserve(),
      VITE_SUPABASE_PUBLISHABLE_KEY: preserve(),
      VITE_SUPABASE_URL: preserve(),
      // Real-time collaboration (Yjs/Hocuspocus) — build-time Vite vars baked into
      // the editor bundle. Point the client at the self-hosted collab service.
      VITE_COLLAB_URL: "wss://collab.socialdancecentral.com",
    },
  });

  // WORKER — the pg-boss export/transcode worker (railway.worker.toml). 2 replicas;
  // shorter healthcheck; start:worker (the pull wrongly emitted start:web here).
  const worker = service("worker", {
    source: repo,
    start: "npm run start:worker",
    healthcheck: "/api/v1/health",
    healthcheckTimeout: 120,
    replicas: { "europe-west4-drams3a": 2 },
    env: {
      CLOUDFLARE_API_TOKEN: preserve(),
      CLOUDFLARE_ZONE_ID: preserve(),
      DATABASE_URL: preserve(),
      GITHUB_APP_ID: preserve(),
      GITHUB_APP_INSTALLATION_ID: preserve(),
      GITHUB_APP_PRIVATE_KEY: preserve(),
      GITHUB_PUSH_TRACE: preserve(),
      MALLOC_ARENA_MAX: preserve(),
      NODE_ENV: preserve(),
      R2_ACCESS_KEY: preserve(),
      R2_ENDPOINT: preserve(),
      R2_EXPORTS_BUCKET: preserve(),
      R2_SECRET_KEY: preserve(),
      SENTRY_DSN: preserve(),
      SUPABASE_SERVICE_ROLE_KEY: preserve(),
      UV_THREADPOOL_SIZE: preserve(),
      VARIANT_WORKER_CONCURRENCY: preserve(),
      VITE_SENTRY_DSN: preserve(),
      VITE_SUPABASE_PUBLISHABLE_KEY: preserve(),
      VITE_SUPABASE_URL: preserve(),
    },
  });

  // COLLAB — NEW: the self-hosted Hocuspocus real-time collaboration service
  // (railway.collab.toml). Single replica (documents are process-local). Reads the
  // Supabase service role directly; CORS-gates /api/session + /api/flush via
  // COLLAB_ALLOWED_ORIGINS (the editor origins). Secrets are set out-of-band and
  // then preserve()d (never hardcoded here).
  const collab = service("collab", {
    source: repo,
    start: "npm run start:collab",
    healthcheck: "/health/ready",
    healthcheckTimeout: 120,
    replicas: { "europe-west4-drams3a": 1 },
    env: {
      NODE_ENV: "production",
      // CORS allow-list for /api/session + /api/flush = the canonical editor origin
      // (matches web's VITE_EDITOR_CANONICAL_ORIGIN).
      COLLAB_ALLOWED_ORIGINS: "https://websitecreator.socialdancecentral.com",
      SUPABASE_SERVICE_ROLE_KEY: preserve(),
      VITE_SUPABASE_URL: preserve(),
    },
  });

  // STATS — NEW: the visitor statistics service (server/stats). Published sites send their
  // cookieless page-view beacon here (POST /hit); it counts in memory and writes
  // page_visit_stats every few seconds. Separate from web so editor deploys never restart
  // it. Its custom domain (statswebsitecreator.socialdancecentral.com) is dashboard-managed
  // and must be proxied by Cloudflare: CF-IPCountry gives the visitor's country, and the
  // origin-secret header transform must cover this host too. Secrets are set out-of-band,
  // then preserved.
  const stats = service("stats", {
    source: repo,
    start: "npm run start:stats",
    healthcheck: "/health",
    healthcheckTimeout: 120,
    replicas: { "europe-west4-drams3a": 1 },
    env: {
      NODE_ENV: "production",
      CLOUDFLARE_ORIGIN_SECRET: preserve(),
      SENTRY_DSN: preserve(),
      SUPABASE_SERVICE_ROLE_KEY: preserve(),
      VITE_SUPABASE_URL: preserve(),
    },
  });

  const websiteCreatorV2 = group("website-creator-v2", [web, worker, collab, stats]);

  return project("website-creator-v2", {
    resources: [websiteCreatorV2],
  });
});
