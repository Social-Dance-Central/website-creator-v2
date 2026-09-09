/**
 * @file server/worker/templates/scaffold.ts
 * @description Static template files for the exported Vite project
 *
 * Ported from oldeditor/server/templates/scaffold.ts.
 * Re-exports all template strings and generator functions needed by webapp-generator.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getLogger } from "../../shared/logger.js";

// ── Dependency lists (inlined from oldeditor/server/config/sharedDependencies.ts) ────

const EDITOR_ONLY_DEPENDENCIES = new Set([
  "@supabase/supabase-js",
  "@supabase/ssr",
  "@lovable.dev/cloud-auth-js",
  "@dnd-kit/core",
  "@dnd-kit/sortable",
  "@dnd-kit/utilities",
  "@tanstack/react-query",
  "@tiptap/extension-color",
  "@tiptap/extension-image",
  "@tiptap/extension-link",
  "@tiptap/extension-text-align",
  "@tiptap/extension-text-style",
  "@tiptap/extension-underline",
  "@tiptap/react",
  "@tiptap/starter-kit",
  "jose",
  "express",
  "resend",
  "@aws-sdk/client-s3",
  "@aws-sdk/s3-request-presigner",
  "tsx",
  "next-themes",
  "jszip",
  "@testing-library/dom",
  "@testing-library/jest-dom",
  "@testing-library/react",
  "@testing-library/user-event",
  "vitest",
  "jsdom",
  "@types/dompurify",
  "@types/express",
  // New-editor extras not in oldeditor list
  "pg-boss",
  "helmet",
  "cors",
  "express-rate-limit",
  "@sentry/node",
  "@sentry/react",
  "immer",
  "zundo",
  "zustand",
  // Worker-only: resizes uploaded images into WebP variants. Never used by the
  // exported static site (a heavy native/libvips dep), so keep it out of exports.
  "sharp",
  // Worker-only: consumed solely by server/worker/jobs/transcode-video.ts to
  // re-encode uploaded videos. Each ships a large platform-specific native binary
  // (~80 MB combined) via postinstall. The exported static site never invokes
  // ffmpeg, so keep them out of exports (same rationale as sharp above).
  "ffmpeg-static",
  "ffprobe-static",
]);

const EXPORT_DEV_DEPENDENCIES = [
  "@tailwindcss/vite",
  "@types/node",
  "@types/react",
  "@types/react-dom",
  "@vitejs/plugin-react-swc",
  "shadcn",
  "tailwindcss",
  "typescript",
  "vite",
];

function shouldIncludeInExport(name: string): boolean {
  return !EDITOR_ONLY_DEPENDENCIES.has(name);
}

// ── Package.json generator ────────────────────────────────────────────────────

function getMainPackageJson(): {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
} {
  try {
    const packagePath = join(process.cwd(), "package.json");
    const content = readFileSync(packagePath, "utf8");
    return JSON.parse(content) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
  } catch {
    getLogger().warn("could not read main package.json, using fallback versions");
    return { dependencies: {}, devDependencies: {} };
  }
}

function getExportDependencies(): Record<string, string> {
  const mainPkg = getMainPackageJson();
  const deps: Record<string, string> = {};

  for (const [name, version] of Object.entries(mainPkg.dependencies)) {
    if (shouldIncludeInExport(name)) {
      deps[name] = version;
    }
  }

  // Add express for the static server. Pinned EXACT (not a caret) because exported
  // repos install lockfile-less on Railway — a range floats to the newest published
  // version at each build. Express 4.x line (the exported server.js targets v4, not
  // the editor's v5). Bump this deliberately.
  deps["express"] = "4.22.2";

  return deps;
}

function getExportDevDependencies(): Record<string, string> {
  const mainPkg = getMainPackageJson();
  const deps: Record<string, string> = {};

  for (const name of EXPORT_DEV_DEPENDENCIES) {
    const ver = mainPkg.devDependencies[name];
    if (ver) {
      deps[name] = ver;
    }
  }

  // Exact-pinned for the same lockfile-less reason as express/jsdom below.
  deps["@types/express"] = "4.17.25";

  // jsdom powers the build-time prerender pass (prerender.mjs). Pinned EXACT because
  // exported repos install lockfile-less on Railway (a caret would float to the
  // newest published version at build time). It is a build-only dep — `npm prune
  // --omit=dev` drops it after the build, so it never ships in the served site.
  deps["jsdom"] = "26.1.0";

  return deps;
}

export function generatePackageJson(): string {
  return JSON.stringify(
    {
      name: "exported-website",
      private: true,
      version: "0.0.0",
      type: "module",
      engines: {
        node: ">=24",
      },
      scripts: {
        dev: "vite",
        // Three-stage static build: client bundle → SSR bundle of the entry-server
        // → prerender each route into dist/<route>/index.html (fills #root with real
        // HTML so crawlers/first-paint see content; the client then hydrates).
        build:
          "vite build && vite build --ssr src/entry-server.tsx --outDir dist-ssr && node prerender.mjs",
        preview: "vite preview",
        start: "node server.js",
      },
      dependencies: getExportDependencies(),
      devDependencies: getExportDevDependencies(),
    },
    null,
    2,
  );
}

export const PACKAGE_JSON = generatePackageJson();

export const RAILPACK_JSON = JSON.stringify(
  {
    $schema: "https://schema.railpack.com",
    provider: "node",
    packages: {
      node: "24",
    },
    steps: {
      build: {
        commands: ["npm run build", "npm prune --omit=dev"],
      },
    },
  },
  null,
  2,
);

export const VITE_CONFIG = `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});`;

export const TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": false,
    "noUnusedParameters": false,
    "noFallthroughCasesInSwitch": true,
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["src"],
  "references": [{ "path": "./tsconfig.node.json" }]
}`;

export const TSCONFIG_NODE = `{
  "compilerOptions": {
    "composite": true,
    "skipLibCheck": true,
    "module": "ESNext",
    "moduleResolution": "bundler",
    "allowSyntheticDefaultImports": true,
    "strict": true
  },
  "include": ["vite.config.ts"]
}`;

export const POSTCSS_CONFIG = `export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};`;

export const TAILWIND_CONFIG = `import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
      fontFamily: {
        sans: ["Open Sans", "system-ui", "sans-serif"],
        heading: ["var(--font-heading, 'Unbounded')", "system-ui", "sans-serif"],
      },
      boxShadow: {
        elegant: "var(--shadow-elegant)",
        card: "var(--shadow-card)",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
} satisfies Config;`;

/**
 * Extract the hostname from a site's canonical URL
 * (e.g. "https://www.example.com/" -> "www.example.com"). Returns "" for missing,
 * relative, or unparseable values so the caller treats it as "no canonical host"
 * (redirect disabled). Mirrors generateIndexHtml's canonical precedence.
 */
export function canonicalHostFromUrl(url: unknown): string {
  const raw = typeof url === "string" ? url.trim() : "";
  if (!raw.startsWith("http")) return "";
  try {
    return new URL(raw).host;
  } catch {
    return "";
  }
}

/**
 * Exported site's Express server (server.js). `canonicalHost` is baked in as the
 * default target for the canonical-host redirect; pass "" to ship with the redirect
 * disabled (it can still be enabled at runtime via the CANONICAL_HOST env var).
 * `excludePaths` are paths that must NOT be redirected to the canonical host (e.g. an
 * ads landing that has to keep serving on its campaign domain); baked as the default,
 * overridable at runtime via the CANONICAL_HOST_EXCLUDE env var (comma-separated).
 * `allowedRecipients` is the site's own set of configured form-notification emails (from
 * each form section's `notificationEmail`). It is baked in so the submit-form handler can
 * REJECT any client-supplied recipient that is not one of them — closing the open-relay
 * hole (an attacker could otherwise send mail from the customer's verified domain to any
 * address). An empty list means the site has no form recipient configured (no mail sent).
 */
export function generateServerJs(
  canonicalHost = "",
  excludePaths: string[] = [],
  allowedRecipients: string[] = [],
): string {
  const normalizedRecipients = Array.from(
    new Set(allowedRecipients.map((e) => e.trim().toLowerCase()).filter(Boolean)),
  );
  return `import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
// Behind Railway's reverse proxy: trust exactly one hop so req.ip resolves to the real
// visitor address (the entry Railway appends to X-Forwarded-For) rather than the proxy
// socket. Required for the per-IP form rate limiter below to bucket visitors individually;
// "1" (not "true") prevents a client from spoofing X-Forwarded-For to evade the limiter.
app.set("trust proxy", 1);
const PORT = process.env.PORT || 3000;

// Security headers, set on EVERY response (static assets, API, canonical redirects,
// 404s) since this runs first and just decorates res before calling next(). helmet is
// deliberately kept out of exported sites (it's an editor-only dependency), so these are
// set by hand — the same protections the editor/API server gets from helmet, minus CSP.
// CSP is intentionally omitted: site owners paste arbitrary third-party embeds
// (TicketTailor, Billetweb, maps, analytics, custom HTML/Script blocks) that can already
// run JS, so a host allow-list only broke legitimate widgets (matches server/web).
app.use(function (req, res, next) {
  // Force HTTPS for a year; Railway terminates TLS at the edge and serves HTTPS.
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  // Stop browsers MIME-sniffing a response away from its declared Content-Type.
  res.setHeader("X-Content-Type-Options", "nosniff");
  // Clickjacking guard: only same-origin pages may frame this site.
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  // Don't leak full URLs (path + query) as the Referer to other origins.
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

// Canonical-host 301 redirect. When a canonical host is configured, any request that
// arrives on a DIFFERENT host is permanently redirected to it, so search engines and
// AI crawlers index a single URL (e.g. apex -> www, or .com -> .es) instead of treating
// both hosts as duplicate content. The default is baked from the site's Canonical URL
// (editor SEO panel) at export time; override at runtime with the CANONICAL_HOST env var.
// Empty disables the redirect. CANONICAL_HOST_EXCLUDE lists paths that must NOT be
// redirected — e.g. an ads landing that has to keep serving on its campaign domain so a
// cross-domain hop doesn't get the ad rejected. It is baked from the site's noindexed
// pages and overridable via the CANONICAL_HOST_EXCLUDE env var (comma-separated); paths
// are matched case-insensitively with any trailing slash ignored. Deliberately skipped:
// non-GET/HEAD requests (form POSTs to /api are never rewritten), /api/* (the health
// check must return 200), and Railway's own *.railway.app hosts (internal health checks +
// the default deploy domain).
const CANONICAL_HOST = process.env.CANONICAL_HOST || ${JSON.stringify(canonicalHost)};
const CANONICAL_HOST_EXCLUDE = new Set(
  (process.env.CANONICAL_HOST_EXCLUDE
    ? process.env.CANONICAL_HOST_EXCLUDE.split(",")
    : ${JSON.stringify(excludePaths)})
    .map(function (p) { return p.trim().toLowerCase().replace(/\\/+$/, ""); })
    .filter(Boolean)
);
app.use(function (req, res, next) {
  const host = req.headers.host;
  const normPath = req.path.toLowerCase().replace(/\\/+$/, "");
  if (
    CANONICAL_HOST &&
    host &&
    host !== CANONICAL_HOST &&
    (req.method === "GET" || req.method === "HEAD") &&
    host.indexOf(".railway.app") === -1 &&
    req.path.indexOf("/api/") !== 0 &&
    !CANONICAL_HOST_EXCLUDE.has(normPath)
  ) {
    return res.redirect(301, "https://" + CANONICAL_HOST + req.originalUrl);
  }
  next();
});

app.use(express.json({ limit: "10mb" }));

// The set of email addresses this site is allowed to notify — one per form section's
// configured recipient, baked in at export time. The submit-form handler will only send to
// an address in this set, so a crafted request cannot turn the customer's verified sending
// domain into an open relay to an arbitrary recipient. Empty = no form recipient configured.
const ALLOWED_RECIPIENTS = new Set(${JSON.stringify(normalizedRecipients)});

// Escape user-controlled text before interpolating it into the notification email HTML, so a
// submitted field label/value (or the form/page title) cannot inject markup into the mail.
function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Minimal in-memory per-IP rate limiter (5 submissions / 15 min fixed window), mirroring
// the editor server's formLimiter. Store one bounded counter per active IP and periodically
// discard expired entries so blocked requests and one-time visitors cannot grow memory forever.
const FORM_WINDOW_MS = 15 * 60 * 1000;
const FORM_MAX = 5;
const formHits = new Map();
let formRequestsSinceSweep = 0;

function sweepExpiredFormHits(now) {
  formRequestsSinceSweep += 1;
  if (formRequestsSinceSweep < 100) return;

  formRequestsSinceSweep = 0;
  for (const [key, entry] of formHits) {
    if (entry.resetAt <= now) formHits.delete(key);
  }
}

function formRateLimited(ip) {
  const key = ip || "unknown";
  const now = Date.now();
  sweepExpiredFormHits(now);

  const entry = formHits.get(key);
  if (!entry || entry.resetAt <= now) {
    formHits.set(key, { count: 1, resetAt: now + FORM_WINDOW_MS });
    return false;
  }

  if (entry.count >= FORM_MAX) return true;

  entry.count += 1;
  return false;
}

app.post("/api/v1/submit-form", async (req, res) => {
  try {
    if (formRateLimited(req.ip)) {
      return res.status(429).json({ error: "Too many form submissions" });
    }

    const { notificationEmail, emailSubject, formTitle, formData, fields, pageTitle } = req.body || {};

    // Reject malformed payloads before doing any work.
    if (typeof formData !== "object" || formData === null || Array.isArray(formData)) {
      return res.status(400).json({ error: "Invalid form data" });
    }
    if (fields != null && !Array.isArray(fields)) {
      return res.status(400).json({ error: "Invalid fields" });
    }

    // Only ever send to an address this site configured. An empty allowlist means no form
    // recipient is configured, so we log and succeed without sending (same as before).
    const recipient = typeof notificationEmail === "string" ? notificationEmail.trim().toLowerCase() : "";
    if (!recipient || ALLOWED_RECIPIENTS.size === 0) {
      console.log("Form data (no email configured):", formData);
      return res.json({ success: true });
    }
    if (!ALLOWED_RECIPIENTS.has(recipient)) {
      console.warn("Rejected form submission to non-allowlisted recipient");
      return res.status(403).json({ error: "Recipient not allowed" });
    }

    const RESEND_API_KEY = process.env.RESEND_API_KEY;
    const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL || "noreply@socialdancecentral.com";

    if (!RESEND_API_KEY) {
      console.warn("RESEND_API_KEY not configured - form data logged only");
      return res.json({ success: true, warning: "Email not sent - API key not configured" });
    }

    const rows = (fields && fields.length)
      ? fields.map(f => ({ label: f.label, value: formData?.[f.id] }))
      : Object.entries(formData || {}).map(([k, v]) => ({ label: k, value: v }));

    const emailBody = rows
      .map(({ label, value }) => {
        const displayValue = Array.isArray(value) ? value.join(", ") : (value || "N/A");
        return "<p><strong>" + escapeHtml(label) + ":</strong> " + escapeHtml(displayValue) + "</p>";
      })
      .join("");

    // The subject is a plain-text mail header (not HTML), so it is used unescaped; only the
    // HTML body below is escaped.
    const safeFormTitle = escapeHtml(formTitle || "Form Submission");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + RESEND_API_KEY,
      },
      body: JSON.stringify({
        from: RESEND_FROM_EMAIL,
        to: recipient,
        subject: (typeof emailSubject === "string" && emailSubject) ? emailSubject : ("New submission: " + (formTitle || pageTitle || "Contact Form")),
        html: "<h2>" + safeFormTitle + "</h2>" +
          "<p>A new form submission was received:</p>" +
          emailBody +
          "<hr />" +
          "<p style=\\"color: #666; font-size: 12px;\\">Submitted at: " + new Date().toISOString() + "</p>",
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Resend API error:", errorText);
      return res.status(500).json({ error: "Failed to send email notification" });
    }

    res.json({ success: true });
  } catch (error) {
    console.error("Form submission error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

const distPath = path.join(__dirname, "dist");

// Cache policy: Vite emits content-hashed, immutable build assets under
// dist/assets/ — cache them for a year so client-side navigations and repeat
// visits never re-request them (the max-age=0 default forced a revalidation
// round-trip for every asset on each full navigation). HTML must always
// revalidate so a new deploy is picked up immediately — a stale index.html would
// reference deleted asset hashes.
const ONE_YEAR = 60 * 60 * 24 * 365;
app.use(express.static(distPath, {
  setHeaders(res, filePath) {
    if (filePath.endsWith(".html")) {
      res.setHeader("Cache-Control", "no-cache");
    } else if (filePath.includes(path.sep + "assets" + path.sep)) {
      res.setHeader("Cache-Control", "public, max-age=" + ONE_YEAR + ", immutable");
    }
  },
}));

// Static prerendering emits dist/<route>/index.html for EXACTLY the valid routes
// (home + child pages + published blog — see getRoutes()). express.static (above)
// serves those directly. For any unmatched path, try the nested prerendered index
// (cold loads of /about, /blog/:slug); if none exists the path is genuinely unknown,
// so serve the prerendered dist/404.html with a real 404 status — NOT the homepage
// shell — so crawlers see a hard not-found instead of a soft-404. The { root } option
// constrains sendFile to distPath (no path traversal); no-cache keeps HTML
// always-revalidated like the static index files above.
app.get("*", (req, res) => {
  const rel = req.path.replace(/^\\/+/, "");
  const htmlOpts = { root: distPath, headers: { "Cache-Control": "no-cache" } };
  res.sendFile(path.join(rel, "index.html"), htmlOpts, (err) => {
    if (err) {
      res.status(404).sendFile("404.html", htmlOpts, (err2) => {
        if (err2) res.status(404).send("Not found");
      });
    }
  });
});

app.listen(PORT, function() {
  console.log("[server] Server running on port " + PORT);
  if (!process.env.RESEND_API_KEY) {
    console.warn("[server] RESEND_API_KEY not set - email notifications disabled");
  }
});`;
}

// Client entry. The site is prerendered to static HTML at build time (see
// entry-server.tsx + prerender.mjs), so the browser HYDRATES the existing #root
// markup rather than creating it from scratch. The Router lives here (client) and
// in entry-server.tsx (server) — App itself is router-agnostic so the same tree
// hydrates cleanly against the StaticRouter-rendered HTML.
export const MAIN_TSX = `import React from "react";
import { hydrateRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import App from "./App";
import "./index.css";

// Stale-chunk recovery. After a republish, old content-hashed section chunks are
// deleted, so a client running a cached entry bundle can 404 on a dynamic import()
// (Vite fires a "vite:preloadError" event). Reload ONCE to pull the fresh HTML +
// chunk set instead of surfacing an error page. The timestamp guard prevents a
// reload loop when the chunk is genuinely, persistently unfetchable (e.g. offline),
// while still allowing recovery from a later, unrelated stale deploy.
const PRELOAD_RELOAD_KEY = "sdc:preload-reload-ts";
function recoverFromStaleChunk(): boolean {
  try {
    const last = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY) || "0");
    if (Date.now() - last < 10000) return false;
    sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()));
  } catch {
    // sessionStorage can throw (private mode / disabled) — reload unguarded once.
  }
  window.location.reload();
  return true;
}
window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  recoverFromStaleChunk();
});

hydrateRoot(
  document.getElementById("root")!,
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);`;

// Server entry used ONLY at build time by prerender.mjs (via `vite build --ssr`).
// Renders each route to an HTML string with the SAME <App/> tree the client
// hydrates, wrapped in a StaticRouter. getRoutes() enumerates every concrete path
// to prerender — it mirrors exactly what generateSitemapXml emits (home + child
// pages + published blog), so the static HTML and the sitemap stay in lock-step.
export const ENTRY_SERVER_TSX = `import { prerender } from "react-dom/static";
import { StaticRouter } from "react-router";
import App from "./App";
import { pageData } from "@/data/pageData";
import { blogPosts } from "@/data/blogData";
import { buildRouteHead } from "@/lib/public/route-head";
import { serializeHead } from "@/lib/public/head-serialize";

export function getRoutes(): string[] {
  const routes: string[] = ["/"];

  const childPages =
    (pageData as { child_pages?: Array<{ slug?: string }> }).child_pages ?? [];
  for (const child of childPages) {
    if (child?.slug) routes.push("/" + child.slug);
  }

  const published = (blogPosts ?? []).filter(
    (p) => p && (p as { published?: boolean }).published,
  );
  if (published.length > 0) {
    routes.push("/blog");
    for (const post of published) {
      const slug = (post as { slug?: string }).slug;
      if (slug) routes.push("/blog/" + slug);
    }
  }

  // De-dupe while preserving order.
  return Array.from(new Set(routes));
}

// Async because the section renderer code-splits every section via React.lazy +
// Suspense. react-dom/static's prerender() waits for all Suspense/lazy boundaries to
// resolve before returning the finished HTML — the legacy synchronous renderToString
// would emit Suspense fallbacks instead and the client would throw a hydration error.
//
// Returns the body HTML PLUS the per-route <head> (title/description/canonical/
// hreflang/og/JSON-LD) built by the shared, pure buildRouteHead + serializeHead, and
// the route's <html lang>. prerender.mjs splices \`head\` into the ROUTE_HEAD marker
// region and rewrites <html lang> so each static route ships its own SEO metadata.
export async function render(
  url: string,
): Promise<{ html: string; head: string; lang: string }> {
  const { prelude } = await prerender(
    <StaticRouter location={url}>
      <App />
    </StaticRouter>,
  );
  // prelude is a web ReadableStream<Uint8Array>; read it fully into a string.
  const html = await new Response(prelude).text();
  const model = buildRouteHead(url, pageData as any, blogPosts as any);
  const head = serializeHead(model);
  return { html, head, lang: model.lang };
}
`;

// Build-time prerender script (plain ESM, no tsx needed). Runs AFTER the client
// build and the SSR build. It installs a jsdom DOM as globals BEFORE importing the
// SSR bundle — DOMPurify (used by SafeHtml during render) auto-instantiates against
// the global \`window\` at import time — then renders each route into a copy of the
// built dist/index.html shell and writes dist/<route>/index.html. A route that
// throws falls back to the client-rendered shell so one bad route can't fail the
// whole build.
export const PRERENDER_MJS = `import { JSDOM } from "jsdom";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const distDir = join(__dirname, "dist");

// Install the DOM globals BEFORE importing the SSR bundle (see file header).
const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", {
  url: "https://example.com/",
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.self = dom.window;
try {
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
  });
} catch {
  // Node exposes a read-only global 'navigator' on some versions — ignore if unsettable.
}

const { render, getRoutes } = await import("./dist-ssr/entry-server.js");

// Read the built client shell ONCE, up front — the "/" route overwrites it below.
const template = readFileSync(join(distDir, "index.html"), "utf8");
const ROOT_RE = /(<div id="root">)([\\s\\S]*?)(<\\/div>)/;
// Per-route SEO region + <html lang> — replaced for EVERY route so inner pages stop
// inheriting the home page's <head> / lang.
const HEAD_RE = /(<!--ROUTE_HEAD:START-->)([\\s\\S]*?)(<!--ROUTE_HEAD:END-->)/;
const HTML_LANG_RE = /<html lang="[^"]*"/;

const routes = getRoutes();
let prerendered = 0;
for (const route of routes) {
  let html;
  try {
    const { html: appHtml, head, lang } = await render(route);
    // Function replacers so \\\`$\\\` in appHtml/head is not treated as a special pattern.
    html = template
      .replace(ROOT_RE, (_m, open, _inner, close) => open + appHtml + close)
      .replace(HEAD_RE, (_m, open, _inner, close) => open + "\\n    " + head + "\\n    " + close)
      .replace(HTML_LANG_RE, '<html lang="' + String(lang).replace(/"/g, "") + '"');
    prerendered++;
  } catch (err) {
    console.error("[prerender] Failed to render " + route + " — writing CSR shell:", err);
    html = template;
  }
  const outDir = route === "/" ? distDir : join(distDir, route);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "index.html"), html);
}

// Prerender dist/404.html — the hard 404 body served by server.js for unknown paths.
// A multi-segment sentinel path is guaranteed to fall through to the <Route path="*">
// NotFound route, so we always render the real 404 page (not a /:slug placeholder).
// NotFound reads no route params, so this markup matches whatever the client hydrates.
try {
  const { html: appHtml, head, lang } = await render("/__404__/__");
  const html404 = template
    .replace(ROOT_RE, (_m, open, _inner, close) => open + appHtml + close)
    .replace(HEAD_RE, (_m, open, _inner, close) => open + "\\n    " + head + "\\n    " + close)
    .replace(HTML_LANG_RE, '<html lang="' + String(lang).replace(/"/g, "") + '"');
  writeFileSync(join(distDir, "404.html"), html404);
} catch (err) {
  console.error("[prerender] Failed to render 404.html — writing CSR shell:", err);
  writeFileSync(join(distDir, "404.html"), template);
}

console.log("[prerender] Wrote " + routes.length + " route(s), " + prerendered + " prerendered.");
`;

export const SITE_CONFIG = `/**
 * Site Configuration
 * Set VITE_SITE_BASE_URL environment variable to override the default behavior.
 */

export const getSiteBaseUrl = (): string => {
  const envUrl = import.meta.env.VITE_SITE_BASE_URL;
  if (envUrl && typeof envUrl === 'string' && envUrl.trim() !== '') {
    return envUrl.trim().replace(/\\/+$/, '');
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }

  return '';
};

export const getAbsoluteUrl = (relativePath: string = '/'): string => {
  const base = getSiteBaseUrl();
  if (!base) return relativePath;
  const path = relativePath.startsWith('/') ? relativePath : '/' + relativePath;
  return base + path;
};

export const hasConfiguredBaseUrl = (): boolean => {
  const envUrl = import.meta.env.VITE_SITE_BASE_URL;
  return !!(envUrl && typeof envUrl === 'string' && envUrl.trim() !== '');
};`;

// ── SEO helpers ───────────────────────────────────────────────────────────────

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// ── PostHog analytics injection ───────────────────────────────────────────────

const POSTHOG_DEFAULT_HOST = "https://eu.i.posthog.com";

/** PostHog project keys look like `phc_<token>`; allow only safe token chars so the
 *  value cannot break out of the inline JS string context. */
function sanitizePosthogKey(key: string): string {
  return key.replace(/[^A-Za-z0-9_]/g, "");
}

/** Only accept a valid https URL; strip trailing slashes. Falls back to the EU host. Any
 *  serialization containing characters that could break out of the inline-JS string context
 *  (quotes, backslash, angle brackets, whitespace) is rejected outright. */
function sanitizePosthogHost(host: string): string {
  if (!host) return POSTHOG_DEFAULT_HOST;
  try {
    const u = new URL(host);
    if (u.protocol !== "https:") return POSTHOG_DEFAULT_HOST;
    const normalized = (u.origin + u.pathname).replace(/\/+$/, "");
    if (/['"\\<>\s]/.test(normalized)) return POSTHOG_DEFAULT_HOST;
    return normalized;
  } catch {
    return POSTHOG_DEFAULT_HOST;
  }
}

/**
 * Builds the PostHog loader for the exported `<head>`. Returns `""` (no injection)
 * unless analytics is enabled, the cookie banner is enabled, and a non-empty key is set —
 * the `cookie_consent_enabled !== false` clause is a defensive backstop mirroring the
 * Advanced-panel dependency (analytics never ships without the banner).
 *
 * Runtime behaviour depends on the consent mode:
 *   - "cookieless-default" (legacy): cookieless/anonymous (`persistence:'memory'`) with
 *     capturing ON, upgrading to cookie-based tracking once the visitor consents.
 *   - "consent-first": capturing is held OFF until the visitor explicitly accepts, so no
 *     events (or third-party asset request that reveals the visitor's IP) fire pre-consent.
 * Either way the inline script reads the stored consent decision synchronously so a prior
 * opt-out (or, in consent-first mode, the absence of consent) is honored on first paint —
 * no stray pageview. Session recording is always disabled (analytics, not replay).
 */
function generatePosthogSnippet(pageData: Record<string, unknown>): string {
  const enabled = pageData.posthog_enabled === true;
  const cookieBannerEnabled = pageData.cookie_consent_enabled !== false;
  const key = sanitizePosthogKey(toStr(pageData.posthog_api_key));
  if (!enabled || !cookieBannerEnabled || !key) return "";
  const host = sanitizePosthogHost(toStr(pageData.posthog_api_host));
  const consentFirst = pageData.posthog_consent_mode === "consent-first";
  // In consent-first mode nothing is captured until analytics===true; otherwise capture runs
  // unless the visitor has explicitly opted out. This literal is our own — never user input.
  const optOutByDefault = consentFirst ? "analytics!==true" : "analytics===false";

  return `
    <!-- PostHog analytics (${consentFirst ? "consent-first: no capture until the visitor accepts" : "cookieless by default; upgrades to cookie-based on consent"}) -->
    <script>
      !function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="init capture identify alias set_config register register_once unregister opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing clear_opt_in_out_capturing reset group setPersonProperties".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
      (function(){
        var prefs=null;try{prefs=JSON.parse(localStorage.getItem('cookie_preferences')||'null')}catch(e){}
        var analytics=prefs&&typeof prefs.analytics==='boolean'?prefs.analytics:null;
        posthog.init('${key}',{api_host:'${host}',defaults:'2026-05-30',persistence:analytics===true?'localStorage+cookie':'memory',opt_out_capturing_by_default:${optOutByDefault},disable_session_recording:true});
      })();
    </script>`;
}

// ── Meta Pixel (Facebook Pixel) injection ─────────────────────────────────────

/** Meta pixel ids are numeric; strip everything else so the value cannot break out of the
 *  inline JS string context. */
function sanitizeMetaPixelId(id: string): string {
  return id.replace(/[^0-9]/g, "");
}

/**
 * Builds the Meta Pixel marker for the exported `<head>`. Returns `""` (no injection) unless the
 * pixel is enabled, the cookie banner is enabled, and a non-empty numeric id is set — the
 * `cookie_consent_enabled !== false` clause mirrors the Advanced-panel dependency (the pixel never
 * ships without the banner).
 *
 * Consent-first: unlike PostHog, this does NOT load `fbevents.js`, init, or send anything here.
 * It only advertises the pixel id via `window.__metaPixelId`; `src/lib/meta-pixel.ts`
 * (`applyMetaPixelConsent`) loads the base code + fires `PageView` only once the visitor grants
 * marketing consent. No `<noscript>` image is emitted because it cannot be consent-gated.
 */
function generateMetaPixelSnippet(pageData: Record<string, unknown>): string {
  const enabled = pageData.meta_pixel_enabled === true;
  const cookieBannerEnabled = pageData.cookie_consent_enabled !== false;
  const id = sanitizeMetaPixelId(toStr(pageData.meta_pixel_id));
  if (!enabled || !cookieBannerEnabled || !id) return "";

  return `
    <!-- Meta Pixel (loaded only after the visitor grants marketing consent) -->
    <script>window.__metaPixelId='${id}';</script>`;
}

// ── Google tags (GA4 + Google Ads) injection ──────────────────────────────────

/** GA4 measurement ids look like `G-XXXXXXXXXX`; keep only the safe id charset so the value cannot
 *  break out of the inline JS string context. */
function sanitizeGa4Id(id: string): string {
  return id.replace(/[^A-Za-z0-9-]/g, "");
}

/** Google Ads ids look like `AW-XXXXXXXXX`; keep only the safe id charset. */
function sanitizeGoogleAdsId(id: string): string {
  return id.replace(/[^A-Za-z0-9-]/g, "");
}

/** Ads conversion labels are opaque alphanumeric tokens; keep only a safe charset. */
function sanitizeConversionLabel(label: string): string {
  return label.replace(/[^A-Za-z0-9_-]/g, "");
}

/**
 * Builds the Google tags marker for the exported `<head>`. Returns `""` (no injection) unless
 * Google tags are enabled, the cookie banner is enabled, and at least one id (GA4 or Ads) is set —
 * the `cookie_consent_enabled !== false` clause mirrors the Advanced-panel dependency (the tags
 * never ship without the banner).
 *
 * Consent-first: this uses gtag.js **directly** (not GTM) but does NOT load it here. It only
 * advertises the ids via `window.__ga4Id` / `window.__googleAdsId` /
 * `window.__googleAdsConversionLabel`; `src/lib/google-tags.ts` (`applyGoogleTagsConsent`) loads
 * gtag.js + fires `config` only once the visitor grants marketing consent.
 */
function generateGoogleTagsSnippet(pageData: Record<string, unknown>): string {
  const enabled = pageData.google_tags_enabled === true;
  const cookieBannerEnabled = pageData.cookie_consent_enabled !== false;
  const ga4Id = sanitizeGa4Id(toStr(pageData.ga4_measurement_id));
  const adsId = sanitizeGoogleAdsId(toStr(pageData.google_ads_id));
  const label = sanitizeConversionLabel(toStr(pageData.google_ads_conversion_label));
  if (!enabled || !cookieBannerEnabled || (!ga4Id && !adsId)) return "";

  const markers = [
    ga4Id ? `window.__ga4Id='${ga4Id}';` : "",
    adsId ? `window.__googleAdsId='${adsId}';` : "",
    adsId && label ? `window.__googleAdsConversionLabel='${label}';` : "",
  ].join("");

  return `
    <!-- Google tags GA4 + Ads (gtag.js, loaded only after the visitor grants marketing consent) -->
    <script>${markers}</script>`;
}

function normalizeFaviconPath(faviconPath: string): string {
  // The bundled SDC favicon (collectStaticAssets ships public/branding/sdc-favicon.png)
  // is the last-resort default — NEVER "/favicon.ico", which the export doesn't emit
  // (a 404 there is why Google shows a broken/default globe for unbranded sites).
  if (!faviconPath) return "/branding/sdc-favicon.png";
  if (faviconPath.startsWith("http://") || faviconPath.startsWith("https://")) return faviconPath;
  if (faviconPath.startsWith("data:")) return faviconPath;
  if (!faviconPath.startsWith("/")) return "/" + faviconPath;
  return faviconPath;
}

// ── Site base URL normalizer ──────────────────────────────────────────────────

/**
 * Normalize a site base URL to an absolute, well-formed origin (+path) with no
 * trailing slash; returns "" when there is no usable host. Repairs a collapsed
 * protocol (`https:/host` → `https://host`) and a bare host (`host` →
 * `https://host`).
 *
 * NOTE: byte-identical to `src/lib/public/normalize-site-base-url.ts`
 * (`normalizeSiteBaseUrl`), duplicated because server code (rootDir `server`, no
 * `@/*` path alias) cannot import from `src`. Keep the two in sync — both tested.
 */
function normalizeSiteBaseUrl(url: string | null | undefined): string {
  if (typeof url !== "string") return "";
  let value = url.trim();
  if (!value) return "";

  value = value.replace(/^(https?):\/(?!\/)/i, "$1://");
  if (!/^https?:\/\//i.test(value)) {
    if (value.startsWith("/")) return "";
    value = `https://${value}`;
  }
  value = value.replace(/\/+$/, "");

  try {
    const parsed = new URL(value);
    if (!parsed.hostname) return "";
  } catch {
    return "";
  }

  return value;
}

// The <link rel="icon"> type must match the actual asset — a hardcoded image/png on
// an .svg/.ico href makes some crawlers reject the icon. Derive it from the extension.
function faviconMimeType(faviconPath: string): string {
  if (faviconPath.startsWith("data:")) {
    const m = /^data:([^;,]+)/.exec(faviconPath);
    return m?.[1] ?? "image/png";
  }
  const path = (faviconPath.split(/[?#]/)[0] ?? "").toLowerCase();
  if (path.endsWith(".svg")) return "image/svg+xml";
  if (path.endsWith(".ico")) return "image/x-icon";
  if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
  if (path.endsWith(".webp")) return "image/webp";
  if (path.endsWith(".gif")) return "image/gif";
  return "image/png";
}

// ── Sitemap & robots.txt ──────────────────────────────────────────────────────

export function generateSitemapXml(
  pageData: Record<string, unknown>,
  blogData: Array<Record<string, unknown>>,
  siteConfig: { canonicalUrl?: string } = {},
): string | null {
  const domain = normalizeSiteBaseUrl(
    siteConfig.canonicalUrl ?? (pageData.canonical_url as string | undefined),
  );

  // No usable absolute base — never emit relative or `https:/`-single-slash <loc>s
  // (Google discards them). Emit an empty urlset + warn, consistent with robots.txt.
  if (!domain) {
    getLogger().warn(
      "no absolute canonical_url — emitting an empty sitemap (relative <loc>s are invalid)",
    );
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
</urlset>
`;
  }

  const urls: Array<{ loc: string; priority: string }> = [];

  urls.push({ loc: domain, priority: "1.0" });

  const childPages = (pageData.child_pages ?? []) as Array<{ slug: string; noindex?: boolean }>;
  for (const child of childPages) {
    // Skip pages opted out of indexing (campaign/ads landings) — a noindexed page
    // must not be advertised to crawlers via the sitemap.
    if (child.slug && child.noindex !== true) {
      urls.push({ loc: `${domain}/${child.slug}`, priority: "0.8" });
    }
  }

  const publishedPosts = blogData.filter((p) => p.published !== false && p.slug);
  if (publishedPosts.length > 0) {
    urls.push({ loc: `${domain}/blog`, priority: "0.7" });

    for (const post of publishedPosts) {
      urls.push({ loc: `${domain}/blog/${post.slug as string}`, priority: "0.6" });
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${escapeHtml(u.loc)}</loc>\n    <priority>${u.priority}</priority>\n  </url>`).join("\n")}
</urlset>
`;
}

export function generateRobotsTxt(
  pageData: Record<string, unknown>,
  siteConfig: { canonicalUrl?: string } = {},
): string {
  const domain = normalizeSiteBaseUrl(
    siteConfig.canonicalUrl ?? (pageData.canonical_url as string | undefined),
  );

  if (domain) {
    return `User-agent: *\nAllow: /\n\nSitemap: ${domain}/sitemap.xml\n`;
  }

  return `User-agent: *\nAllow: /\n`;
}

/**
 * Generates llms.txt — the emerging convention (https://llmstxt.org) that tells LLM
 * crawlers how to read a site. Lighthouse's "agentic browsing" audit requires a
 * Markdown file with at least one H1; we emit a real one: an H1 site title, a
 * blockquote summary, and Markdown link lists for the home page, indexable child
 * pages, and published blog posts. URLs mirror generateSitemapXml exactly (same
 * canonical domain, same noindex/published filtering) so the two never drift.
 */
export function generateLlmsTxt(
  pageData: Record<string, unknown>,
  blogData: Array<Record<string, unknown>>,
): string {
  // Collapse whitespace/newlines so a value can't break Markdown line structure.
  const clean = (v: unknown): string => {
    const s = typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "";
    return s.replace(/\s+/g, " ").trim();
  };

  const title = clean(pageData.seo_title ?? pageData.title) || "Website";
  const description = clean(pageData.seo_description ?? pageData.tagline);
  const canonicalUrl = typeof pageData.canonical_url === "string" ? pageData.canonical_url : "";
  const domain = canonicalUrl.replace(/\/+$/, "");
  const home = domain || "/";

  const lines: string[] = [`# ${title}`, ""];
  if (description) lines.push(`> ${description}`, "");

  lines.push("## Pages", `- [${title}](${home})`);

  const childPages = (pageData.child_pages ?? []) as Array<{
    slug?: string;
    title?: string;
    label?: string;
    noindex?: boolean;
  }>;
  for (const child of childPages) {
    if (child.slug && child.noindex !== true) {
      const loc = domain ? `${domain}/${child.slug}` : `/${child.slug}`;
      const label = clean(child.title ?? child.label) || child.slug;
      lines.push(`- [${label}](${loc})`);
    }
  }

  const publishedPosts = blogData.filter((p) => p.published !== false && p.slug);
  if (publishedPosts.length > 0) {
    const blogIndex = domain ? `${domain}/blog` : "/blog";
    lines.push("", "## Blog", `- [Blog](${blogIndex})`);
    for (const post of publishedPosts) {
      const slug = post.slug as string;
      const loc = domain ? `${domain}/blog/${slug}` : `/blog/${slug}`;
      const label = clean(post.title) || slug;
      lines.push(`- [${label}](${loc})`);
    }
  }

  return lines.join("\n") + "\n";
}

// ── JSON-LD ───────────────────────────────────────────────────────────────────

function generateJsonLdSchemas(pageData: Record<string, unknown>): string {
  const schemas: Array<Record<string, unknown>> = [];

  schemas.push({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: pageData.seo_title ?? pageData.title ?? "Website",
    description: pageData.seo_description ?? pageData.tagline ?? "",
  });

  if (pageData.business_name) {
    const orgSchema: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: pageData.business_name,
    };
    if (pageData.business_description ?? pageData.seo_description) {
      orgSchema.description = pageData.business_description ?? pageData.seo_description;
    }
    if (pageData.business_email) orgSchema.email = pageData.business_email;
    if (pageData.business_phone) orgSchema.telephone = pageData.business_phone;
    if (pageData.business_address) {
      orgSchema.address = {
        "@type": "PostalAddress",
        streetAddress: pageData.business_address,
      };
    }
    schemas.push(orgSchema);
  }

  const sections = (pageData.sections ?? []) as Array<Record<string, unknown>>;
  for (const section of sections) {
    if (section.show !== false && section.type === "location") {
      const content = (section.content ?? {}) as Record<string, unknown>;
      if (content.address ?? content.venueName) {
        const danceSchoolSchema: Record<string, unknown> = {
          "@context": "https://schema.org",
          "@type": "DanceSchool",
          name: content.venueName ?? pageData.business_name ?? pageData.title,
        };
        if (content.address) {
          danceSchoolSchema.address = {
            "@type": "PostalAddress",
            streetAddress: content.address,
            ...(content.city ? { addressLocality: content.city } : {}),
            ...(content.country ? { addressCountry: content.country } : {}),
          };
        }
        schemas.push(danceSchoolSchema);
        break;
      }
    }
  }

  if (pageData.start_date) {
    const eventSchema: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "DanceEvent",
      name: pageData.title,
      startDate: pageData.start_date,
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    };
    if (pageData.end_date) eventSchema.endDate = pageData.end_date;
    if (pageData.seo_description ?? pageData.tagline) {
      eventSchema.description = pageData.seo_description ?? pageData.tagline;
    }
    if (pageData.location_text) {
      eventSchema.location = { "@type": "Place", name: pageData.location_text };
    }
    schemas.push(eventSchema);
  }

  // `data-schema-org="true"` so the client `useSchemaOrg` hook updates this script
  // in place (rather than appending a duplicate) if the page falls back to CSR.
  return `<script type="application/ld+json" data-schema-org="true">${JSON.stringify(schemas)}</script>`;
}

// ── Crawler noscript fallback ─────────────────────────────────────────────────

function toStr(val: unknown, fallback = ""): string {
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  return fallback;
}

function generateCrawlerFallback(pageData: Record<string, unknown>): string {
  const childPages = (pageData.child_pages ?? []) as Array<{ slug: string; label: string; noindex?: boolean }>;
  const title = escapeHtml(toStr(pageData.title));
  const tagline = pageData.tagline ? escapeHtml(toStr(pageData.tagline)) : "";
  const businessName = pageData.business_name ? escapeHtml(toStr(pageData.business_name)) : "";

  const navLinks = childPages
    .filter((p) => p.noindex !== true)
    .slice(0, 10)
    .map((p) => `<a href="/${escapeHtml(p.slug)}">${escapeHtml(p.label || p.slug)}</a>`)
    .join(" | ");

  return `
    <noscript>
      <main role="main" aria-label="Page content">
        <header>
          <h1>${title}</h1>
          ${tagline ? `<p>${tagline}</p>` : ""}
        </header>
        <nav aria-label="Site navigation">
          <a href="/">Home</a>${navLinks ? ` | ${navLinks}` : ""}
        </nav>
        ${businessName ? `<footer><p>&copy; ${String(new Date().getFullYear())} ${businessName}</p></footer>` : ""}
      </main>
    </noscript>`;
}

// ── index.html generator ──────────────────────────────────────────────────────

/**
 * Coerce a stored background color into a valid CSS color. `color_background` is
 * either a ready CSS value (hex `#100e25`, `rgb(...)`, `hsl(...)`, or a named
 * color) or a legacy bare HSL triplet like `25 33% 95%` that needs wrapping.
 */
function toCssColor(value: string, fallback = "hsl(25 33% 95%)"): string {
  const v = value.trim();
  if (!v) return fallback;
  if (/^(#|rgb|hsl|[a-z]+$)/i.test(v)) return v;
  return `hsl(${v})`;
}

export function generateIndexHtml(
  pageData: Record<string, unknown>,
  siteConfig: { canonicalUrl?: string; favicon?: string; ogImage?: string } = {},
): string {
  const title = toStr(pageData.title, "Website");
  const description = toStr(pageData.seo_description, toStr(pageData.tagline));
  const ogTitle = toStr(pageData.og_title, title);
  const ogDescription = toStr(pageData.og_description, description);
  const ogImage = siteConfig.ogImage ?? toStr(pageData.seo_image);
  // Favicon fallback chain so the exported <head> always points at a real, shipped
  // asset: an explicit favicon → the site's own logo → the bundled SDC favicon.
  // (Empty falls through normalizeFaviconPath's /branding/sdc-favicon.png default.)
  const rawFavicon =
    siteConfig.favicon || toStr(pageData.favicon) || toStr(pageData.logo);
  const favicon = normalizeFaviconPath(rawFavicon);
  const faviconType = faviconMimeType(favicon);
  const lang = toStr(pageData.default_language, "en");
  const bgColor = toStr(pageData.color_background, "25 33% 95%");
  // Effective CSS background for the document itself — so overscroll and the
  // client-side page-transition fade reveal the site's own background color, never
  // the browser-default white (which reads as a flash between pages).
  const cssBg = toCssColor(bgColor);

  const jsonLdSchemas = generateJsonLdSchemas(pageData);
  const noscriptContent = generateCrawlerFallback(pageData);

  // Only warm the TicketTailor origins when this page actually embeds the widget
  // — otherwise every page paid for an unused connection + a "preloaded but not
  // used" console warning. We keep preconnect/dns-prefetch (cheap TLS/DNS warm-up
  // that speeds the eventual fetch) but NOT rel=preload: the widget script is now
  // lazy-loaded on scroll (TicketTailorSection + use-in-view), so preloading it
  // high-priority would defeat the deferral and contend with LCP resources.
  //
  // TWO origins: `cdn.tickettailor.com` serves the tiny widget.js/.css, while the
  // heavy part — the checkout iframe (all-tickets → new-session → view-event,
  // Cloudflare-fronted) — loads from `www.tickettailor.com`. That origin's cold
  // TLS handshake (~200ms) otherwise lands on the critical path the moment the
  // widget script runs; pre-warming it during hydration overlaps that cost so the
  // ticket list paints sooner.
  const ttSections = (pageData.sections ?? []) as Array<Record<string, unknown>>;
  const hasTicketTailor = ttSections.some(
    (s) => s.type === "ticket_tailor" && s.show !== false,
  );
  const ticketTailorHead = hasTicketTailor
    ? `
    <!-- TicketTailor connection warm-up (widget script + checkout iframe are lazy-loaded on scroll) -->
    <link rel="preconnect" href="https://cdn.tickettailor.com" crossorigin />
    <link rel="dns-prefetch" href="https://cdn.tickettailor.com" />
    <link rel="preconnect" href="https://www.tickettailor.com" crossorigin />
    <link rel="dns-prefetch" href="https://www.tickettailor.com" />`
    : "";
  const canonicalBase = normalizeSiteBaseUrl(
    siteConfig.canonicalUrl ?? toStr(pageData.canonical_url),
  ).replace(/'/g, "\\'");

  return `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="${escapeHtml(faviconType)}" href="${escapeHtml(favicon)}" />
    <meta name="theme-color" content="${escapeHtml(cssBg)}" />
    <style>html,body{background-color:${escapeHtml(cssBg)};}</style>
${ticketTailorHead}
    <!-- Google Fonts preconnect: custom fonts are injected client-side after hydration
         (use-document-head.ts); warming these origins in the shell avoids a late
         connection + font swap/reflow. Harmless when the page uses only default fonts. -->
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />

    <!-- ROUTE_HEAD: per-route SEO region. The static-prerender (prerender.mjs)
         OVERWRITES everything between these markers for EVERY route (incl. "/")
         with the shared serializeHead() output, so each exported route ships its
         own title/description/canonical/hreflang/og/JSON-LD. The tags below are the
         home-page fallback used only when a route fails to prerender (CSR shell). -->
    <!--ROUTE_HEAD:START-->
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />

    <!-- Canonical and OG URLs - dynamically resolved -->
    <link rel="canonical" href="" data-dynamic-url="true" />
    <meta property="og:url" content="" data-dynamic-url="true" />

    <!-- Open Graph -->
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeHtml(ogTitle)}" />
    <meta property="og:description" content="${escapeHtml(ogDescription)}" />
    ${ogImage ? `<meta property="og:image" content="${escapeHtml(ogImage)}" data-local-path="${escapeHtml(ogImage)}" />` : ""}

    <!-- Twitter Card -->
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(ogTitle)}" />
    <meta name="twitter:description" content="${escapeHtml(ogDescription)}" />
    ${ogImage ? `<meta name="twitter:image" content="${escapeHtml(ogImage)}" data-local-path="${escapeHtml(ogImage)}" />` : ""}

    <!-- JSON-LD Structured Data -->
    ${jsonLdSchemas}
    <!--ROUTE_HEAD:END-->

    <!-- Dynamic URL Resolution Script -->
    <script>
      (function() {
        var base = '${canonicalBase}';
        if (!base && typeof window !== 'undefined' && window.location && window.location.origin) {
          base = window.location.origin;
        }
        var path = (typeof window !== 'undefined' && window.location) ? window.location.pathname : '/';
        if (base) {
          document.querySelectorAll('[data-dynamic-url="true"]').forEach(function(el) {
            if (el.tagName === 'LINK') el.href = base + path;
            else el.content = base + path;
          });
          document.querySelectorAll('[data-local-path]').forEach(function(el) {
            var localPath = el.getAttribute('data-local-path');
            if (localPath && !localPath.startsWith('http')) {
              el.content = base + (localPath.startsWith('/') ? localPath : '/' + localPath);
            }
          });
        }
      })();
    </script>
${generatePosthogSnippet(pageData)}
${generateMetaPixelSnippet(pageData)}
${generateGoogleTagsSnippet(pageData)}
  </head>
  <body>
    <div id="root"></div>
    ${noscriptContent}
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`;
}

// ── App.tsx generator ─────────────────────────────────────────────────────────

export function generateAppTsx(pageData: Record<string, unknown>, hasBlog: boolean): string {
  // Page-to-page fade duration (ms) from the editor's Animation → Page Transition
  // control: "sharp" → 400, "none" → 0 (disabled), everything else (incl. unset) →
  // 800 ("relaxing", the default). PageTransition treats <= 0 as no fade.
  const pageTransition = pageData.page_transition;
  const transitionMs = String(pageTransition === "sharp" ? 400 : pageTransition === "none" ? 0 : 800);
  return `import React from "react";
import { Routes, Route, useNavigate } from "react-router";
import { Toaster } from "sonner";
import Index from "@/pages/Index";
import SectionPage from "@/pages/SectionPage";
import NotFound from "@/pages/NotFound";
import { ScrollManager } from "@/components/public/ScrollManager";
import { SiteNavigateProvider } from "@/components/public/SiteNavigateContext";
import { PageTransition } from "@/components/public/PageTransition";
${hasBlog ? 'import Blog from "@/pages/Blog";\nimport BlogPost from "@/pages/BlogPost";' : ""}

// A failed dynamic import() of a section chunk (e.g. a stale/deleted hash after a
// republish) surfaces as one of these signatures. It's recoverable — unlike a real
// app bug — so we reload rather than paint an error screen crawlers would index.
function isChunkLoadError(error: unknown): boolean {
  const err = error as { name?: string; message?: string } | null;
  const msg = err?.message || "";
  return (
    err?.name === "ChunkLoadError" ||
    /dynamically imported module/i.test(msg) ||
    /Loading chunk [\\d]+ failed/i.test(msg) ||
    /Importing a module script failed/i.test(msg)
  );
}

// Stale-chunk recovery (mirrors main.tsx): reload ONCE, guarded by a timestamp so a
// genuinely-unfetchable chunk doesn't loop, while a later unrelated stale deploy can
// still recover.
const PRELOAD_RELOAD_KEY = "sdc:preload-reload-ts";
function recoverFromStaleChunk(): boolean {
  try {
    const last = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY) || "0");
    if (Date.now() - last < 10000) return false;
    sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()));
  } catch {
    // sessionStorage unavailable (private mode) — fall through to an unguarded reload.
  }
  if (typeof window !== "undefined") window.location.reload();
  return true;
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; isChunkError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, isChunkError: false };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, isChunkError: isChunkLoadError(error) };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("[ErrorBoundary] Caught error:", error);
    console.error("[ErrorBoundary] Component stack:", errorInfo.componentStack);
    // Recoverable stale-chunk failure → reload to pick up the fresh chunk set.
    if (isChunkLoadError(error)) recoverFromStaleChunk();
  }

  render() {
    if (this.state.hasError) {
      // Chunk-load error: a guarded reload is in flight — render nothing rather than
      // flash (and let Google index) an error screen over the good prerendered page.
      if (this.state.isChunkError) return null;
      // Genuine app error: a minimal user-facing fallback. NEVER render the raw error
      // message/stack — it leaks internals and gets indexed by crawlers.
      return (
        <div style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "20px",
          textAlign: "center"
        }}>
          <div style={{ maxWidth: "480px" }}>
            <h1 style={{ fontSize: "22px", marginBottom: "12px" }}>Something went wrong</h1>
            <p style={{ opacity: 0.8, marginBottom: "20px" }}>
              Please refresh the page to try again.
            </p>
            <button
              type="button"
              onClick={() => { if (typeof window !== "undefined") window.location.reload(); }}
              style={{
                padding: "10px 18px",
                borderRadius: "8px",
                border: "1px solid currentColor",
                background: "transparent",
                color: "inherit",
                cursor: "pointer",
                fontSize: "15px"
              }}
            >
              Refresh
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// App is router-agnostic: the Router is supplied by the entry that mounts it
// (BrowserRouter in main.tsx on the client, StaticRouter in entry-server.tsx during
// prerender). ScrollManager stays inside App so its useLocation resolves against
// that router; it renders null + is useLayoutEffect-driven, so it is inert during
// server renderToString.
function App() {
  // Publish react-router's client-side navigate to the render tree so CTA / nav /
  // section links navigate WITHOUT a full document reload (no blank-page flash).
  // Inert during prerender (StaticRouter) — it's only invoked on a real click.
  const navigate = useNavigate();
  return (
    <ErrorBoundary>
      <SiteNavigateProvider value={navigate}>
        <ScrollManager />
        <PageTransition durationMs={${transitionMs}}>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/:slug" element={<SectionPage />} />
${hasBlog ? '            <Route path="/blog" element={<Blog />} />\n            <Route path="/blog/:slug" element={<BlogPost />} />' : ""}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </PageTransition>
        <Toaster />
      </SiteNavigateProvider>
    </ErrorBoundary>
  );
}

export default App;`;
}

// ── Static page templates ─────────────────────────────────────────────────────

export const INDEX_PAGE = `import { pageData } from "@/data/pageData";
import { PublicLanding } from "@/components/public/PublicLanding";

export default function Index() {
  return <PublicLanding page={pageData} />;
}`;

export const SECTION_PAGE = `import { useParams } from "react-router";
import { pageData } from "@/data/pageData";
import { SectionPagePreview } from "@/components/public/SectionPagePreview";
import NotFound from "./NotFound";

export default function SectionPage() {
  const { slug } = useParams<{ slug: string }>();

  // Gate against the bundled valid-slug set (mirrors getRoutes/sitemap). Unknown
  // slugs render the real 404 page so the client matches server.js's 404 response
  // (no soft-404, no hydration mismatch) instead of a "section not found" placeholder.
  const validSlugs = ((pageData as { child_pages?: Array<{ slug?: string }> }).child_pages ?? [])
    .map((c) => c.slug);
  if (!slug || !validSlugs.includes(slug)) {
    return <NotFound />;
  }

  return <SectionPagePreview page={pageData} slug={slug} />;
}`;

export const BLOG_PAGE = `import { pageData } from "@/data/pageData";
import { blogPosts } from "@/data/blogData";
import { BlogIndexContent } from "@/components/public/blog/BlogIndexContent";
import { NavigationHeader } from "@/components/public/navigation/NavigationHeader";
import { FooterSection } from "@/components/public/FooterSection";
import { CookieConsent } from "@/components/public/CookieConsent";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";
import { toCSS } from "@/lib/colors";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { useStyleSettings } from "@/hooks/public/use-style-settings";
import { useDocumentHead } from "@/hooks/public/use-document-head";

export default function Blog() {
  const colors = useEffectiveColors(pageData);
  const styles = useStyleSettings(pageData);

  const canonicalBase = (pageData as any).canonical_url?.replace(/\\/+$/, '');
  useDocumentHead({
    canonicalUrl: canonicalBase ? canonicalBase + '/blog' : undefined,
    fontHeading: styles.fontHeading,
    fontBody: styles.fontBody,
  });

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "long", day: "numeric", year: "numeric"
    });
  };

  return (
    <div style={{ backgroundColor: colors.background, minHeight: "100vh" }}>
      <NavigationHeader
        logo={colors.logo}
        logoAlt={(pageData as any).logo_alt}
        sections={pageData.sections || []}
        backgroundColor={colors.background}
        textColor={colors.text}
        primaryColor={colors.primary}
      />
      <main className="pt-16">
        <BlogIndexContent
          posts={blogPosts.filter(p => p.published)}
          effectiveColors={{
            text: colors.text,
            primary: colors.primary,
            cardBackground: colors.cardBg,
            secondaryText: colors.secondaryText,
            buttonText: colors.buttonText,
            border: colors.border,
          }}
          formatDate={formatDate}
        />
      </main>
      <FooterSection
        page={pageData}
        effectiveColorFooterBg={colors.footerBg}
        effectiveColorBorder={colors.border}
        effectiveColorSecondaryText={colors.secondaryText}
        effectiveColorLink={colors.link}
        effectiveColorPrimary={colors.primary}
        effectiveColorText={colors.text}
        fontHeading={styles.fontHeading}
      />
      {((pageData as any).posthog_enabled === true || (pageData as any).meta_pixel_enabled === true || (pageData as any).google_tags_enabled === true) && (pageData as any).cookie_consent_enabled !== false && (
        <PublicLanguageProvider value={(pageData as any).default_language || "en"}>
          <CookieConsent
            effectiveColorPrimary={toCSS(colors.primary)}
            effectiveColorFooterBg={toCSS(colors.footerBg)}
            effectiveColorBorder={toCSS(colors.border)}
            effectiveColorText={toCSS(colors.text)}
            effectiveColorSecondaryText={toCSS(colors.secondaryText)}
            effectiveColorButtonText={toCSS(colors.buttonText)}
            footerTextOverride={(pageData as any).color_footer_text}
            privacyPolicyUrl={(pageData as any).privacy_policy_url}
            analyticsEnabled={(pageData as any).posthog_enabled === true}
            marketingEnabled={(pageData as any).meta_pixel_enabled === true || (pageData as any).google_tags_enabled === true}
          />
        </PublicLanguageProvider>
      )}
    </div>
  );
}`;

export const BLOG_POST_PAGE = `import { useEffect } from "react";
import { useParams } from "react-router";
import { pageData } from "@/data/pageData";
import { blogPosts } from "@/data/blogData";
import { BlogPostContent } from "@/components/public/blog/BlogPostContent";
import { NavigationHeader } from "@/components/public/navigation/NavigationHeader";
import { FooterSection } from "@/components/public/FooterSection";
import { CookieConsent } from "@/components/public/CookieConsent";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";
import { BottomCTA } from "@/components/public/BottomCTA";
import { FloatingCTA } from "@/components/public/FloatingCTA";
import { useCTAHandlers } from "@/hooks/public/use-cta-handlers";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { useStyleSettings } from "@/hooks/public/use-style-settings";
import { useDocumentHead } from "@/hooks/public/use-document-head";
import { getSiteBaseUrl } from "@/lib/site-config";
import { toCSS } from "@/lib/colors";
import NotFound from "./NotFound";

export default function BlogPost() {
  const { slug } = useParams<{ slug: string }>();
  const colors = useEffectiveColors(pageData);
  const styles = useStyleSettings(pageData);
  const { handleBottomCTA, handleFloatingCTA } = useCTAHandlers({ page: pageData as any, isPreview: false });

  const post = blogPosts.find(p => p.slug === slug);

  const canonicalBase = (pageData as any).canonical_url?.replace(/\\/+$/, '');
  useDocumentHead({
    title: post ? (post.seo_title || post.title) + ' | ' + ((pageData as any).title || '') : undefined,
    description: post?.seo_description || post?.excerpt,
    canonicalUrl: (canonicalBase && post) ? canonicalBase + '/blog/' + post.slug : undefined,
    fontHeading: styles.fontHeading,
    fontBody: styles.fontBody,
  });

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "long", day: "numeric", year: "numeric"
    });
  };

  useEffect(() => {
    if (!post) return;
    const baseUrl = getSiteBaseUrl();
    const blogPostingSchema = {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: post.seo_title || post.title,
      description: post.seo_description || post.excerpt || "",
      author: post.author ? { "@type": "Person", name: post.author } : undefined,
      datePublished: post.published_at || post.created_at,
      dateModified: post.updated_at,
      image: post.featured_image ? (
        post.featured_image.startsWith("http")
          ? post.featured_image
          : baseUrl + (post.featured_image.startsWith("/") ? post.featured_image : "/" + post.featured_image)
      ) : undefined,
      url: baseUrl + "/blog/" + post.slug,
      mainEntityOfPage: { "@type": "WebPage", "@id": baseUrl + "/blog/" + post.slug },
      ...(post.tags && post.tags.length > 0 ? { keywords: post.tags.join(", ") } : {})
    };
    const cleanSchema = JSON.parse(JSON.stringify(blogPostingSchema));
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.id = "blog-post-jsonld";
    script.textContent = JSON.stringify(cleanSchema);
    const existing = document.getElementById("blog-post-jsonld");
    if (existing) existing.remove();
    document.head.appendChild(script);
    return () => {
      const el = document.getElementById("blog-post-jsonld");
      if (el) el.remove();
    };
  }, [post]);

  // Unknown post slug: render the real 404 page so the client matches server.js's
  // 404 response (an unprerendered /blog/:slug is served 404.html) — no soft-404.
  if (!post) {
    return <NotFound />;
  }

  return (
    <div style={{ backgroundColor: colors.background, minHeight: "100vh" }}>
      <NavigationHeader
        logo={colors.logo}
        logoAlt={(pageData as any).logo_alt}
        sections={pageData.sections || []}
        backgroundColor={colors.background}
        textColor={colors.text}
        primaryColor={colors.primary}
      />
      <main className="pt-16">
        <BlogPostContent
          post={post}
          effectiveColors={{
            background: colors.background,
            text: colors.text,
            primary: colors.primary,
            secondaryText: colors.secondaryText,
          }}
          formatDate={formatDate}
        />
      </main>
      {(pageData as any).show_bottom_cta !== false && (pageData as any).bottom_cta_all_pages && ((pageData as any).bottom_cta_label || (pageData as any).main_cta_label) && (
        <BottomCTA
          label={(pageData as any).bottom_cta_label || (pageData as any).main_cta_label || ""}
          onCTAClick={handleBottomCTA}
          primaryColor={toCSS(colors.accent)}
          buttonTextColor={colors.buttonText}
          animationType={styles.ctaAnimationType}
          buttonStyle={styles.buttonStyle}
          gradientStart={toCSS((pageData as any).button_gradient_start || colors.primary)}
          gradientEnd={toCSS((pageData as any).button_gradient_end || colors.gradientEnd)}
          heading={(pageData as any).bottom_cta_heading || "Ready to Join?"}
          description={(pageData as any).bottom_cta_description || "Don't miss out on this amazing experience. Secure your spot now!"}
          bgType={(pageData as any).bottom_cta_bg_type || "default"}
          bgColor={(pageData as any).bottom_cta_bg_color || "#1F2937"}
          bgGradientStart={(pageData as any).bottom_cta_bg_gradient_start || "#3B82F6"}
          bgGradientEnd={(pageData as any).bottom_cta_bg_gradient_end || "#8B5CF6"}
          bgImage={(pageData as any).bottom_cta_bg_image}
        />
      )}
      {(pageData as any).show_floating_cta && (pageData as any).floating_cta_all_pages && ((pageData as any).floating_cta_label || (pageData as any).main_cta_label) && (
        <FloatingCTA
          label={(pageData as any).floating_cta_label || (pageData as any).main_cta_label || ""}
          onCTAClick={handleFloatingCTA}
          primaryColor={toCSS(colors.accent)}
          buttonTextColor={colors.buttonText}
          animationType={styles.ctaAnimationType}
          buttonStyle={styles.buttonStyle}
          gradientStart={toCSS((pageData as any).button_gradient_start || colors.primary)}
          gradientEnd={toCSS((pageData as any).button_gradient_end || colors.gradientEnd)}
        />
      )}
      <FooterSection
        page={pageData}
        effectiveColorFooterBg={colors.footerBg}
        effectiveColorBorder={colors.border}
        effectiveColorSecondaryText={colors.secondaryText}
        effectiveColorLink={colors.link}
        effectiveColorPrimary={colors.primary}
        effectiveColorText={colors.text}
        fontHeading={styles.fontHeading}
      />
      {((pageData as any).posthog_enabled === true || (pageData as any).meta_pixel_enabled === true || (pageData as any).google_tags_enabled === true) && (pageData as any).cookie_consent_enabled !== false && (
        <PublicLanguageProvider value={(pageData as any).default_language || "en"}>
          <CookieConsent
            effectiveColorPrimary={toCSS(colors.primary)}
            effectiveColorFooterBg={toCSS(colors.footerBg)}
            effectiveColorBorder={toCSS(colors.border)}
            effectiveColorText={toCSS(colors.text)}
            effectiveColorSecondaryText={toCSS(colors.secondaryText)}
            effectiveColorButtonText={toCSS(colors.buttonText)}
            footerTextOverride={(pageData as any).color_footer_text}
            privacyPolicyUrl={(pageData as any).privacy_policy_url}
            analyticsEnabled={(pageData as any).posthog_enabled === true}
            marketingEnabled={(pageData as any).meta_pixel_enabled === true || (pageData as any).google_tags_enabled === true}
          />
        </PublicLanguageProvider>
      )}
    </div>
  );
}`;

export const NOT_FOUND_PAGE = `import { Link } from "react-router";
import { pageData } from "@/data/pageData";
import { NavigationHeader } from "@/components/public/navigation/NavigationHeader";
import { FooterSection } from "@/components/public/FooterSection";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { useStyleSettings } from "@/hooks/public/use-style-settings";

export default function NotFound() {
  const colors = useEffectiveColors(pageData);
  const styles = useStyleSettings(pageData);

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: colors.background }}
    >
      <NavigationHeader
        logo={colors.logo}
        logoAlt={(pageData as any).logo_alt}
        sections={pageData.sections || []}
        backgroundColor={colors.background}
        textColor={colors.text}
        primaryColor={colors.primary}
      />
      <main className="flex-1 flex flex-col items-center justify-center px-4">
        <div className="text-center">
          {pageData.logo && (
            <img
              src={pageData.logo as string}
              alt={(pageData as any).logo_alt || "Logo"}
              className="h-16 w-auto mx-auto mb-8"
            />
          )}
          <h1
            className="text-8xl md:text-9xl font-bold mb-4"
            style={{ color: colors.primary }}
          >
            404
          </h1>
          <p
            className="text-xl md:text-2xl mb-8"
            style={{ color: colors.text }}
          >
            Page not found
          </p>
          <Link
            to="/"
            className="inline-block px-6 py-3 rounded-lg font-medium transition-opacity hover:opacity-90"
            style={{
              backgroundColor: colors.primary,
              color: colors.buttonText
            }}
          >
            Go back home
          </Link>
        </div>
      </main>
      <FooterSection
        page={pageData}
        effectiveColorFooterBg={colors.footerBg}
        effectiveColorBorder={colors.border}
        effectiveColorSecondaryText={colors.secondaryText}
        effectiveColorLink={colors.link}
        effectiveColorPrimary={colors.primary}
        effectiveColorText={colors.text}
        fontHeading={styles.fontHeading}
      />
    </div>
  );
}`;
