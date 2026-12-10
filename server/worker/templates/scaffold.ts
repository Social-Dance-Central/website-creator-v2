/**
 * @file server/worker/templates/scaffold.ts
 * @description Static template files for the exported Vite project
 *
 * Ported from the v1 editor (`Social-Dance-Central/website-creator`, `server/templates/scaffold.ts`).
 * Re-exports all template strings and generator functions needed by webapp-generator.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getLogger } from "../../shared/logger.js";
import { toCssColor } from "../../shared/css-color.js";
import { resolveAppIdentity } from "../../shared/app-identity.js";
import { escapeHtml, serializeJsonLd } from "../../shared/html-escape.js";
import type { ReminderPlan } from "../../shared/reminder-plan.js";
import { parsePublishedAppUrl } from "../../shared/app-backend.js";
import { normalizeSiteBaseUrl } from "../../shared/site-base-url.js";
import { toPlainText } from "../../shared/plain-text.js";
import { normalizeWebsiteUrl } from "../../shared/website-url.js";
import type { TicketStoreServerConfig } from "../../shared/ticket-store.js";

// Moved to server/shared/css-color.ts (the app identity needs it in the browser too).
export { toCssColor };

/** Public app-backend settings baked into server.js (see generateServerJs). */
export interface AppBackendServerConfig {
  url: string;
  anonKey: string;
  pushPublicKey: string;
  notifications: boolean;
  /**
   * Teams & scores is `ready` with this backend: `/api/live-scores` reads the scoreboard
   * from the festival project (live_scores + live_scores_meta) instead of the media CDN.
   */
  liveScores: boolean;
  expectedSchemaVersion: number;
  tables: readonly string[];
}

/** The look of the server-rendered wristband profile page (`/<wristband id>`), see server/worker/templates/server/wristband-profile.mjs. */
export interface ProfilePageConfig {
  siteName: string;
  /** The site's logo (the navbar's), shown on top of the page; "" without one. */
  logo: string;
  lang: string;
  /** The site's accent, a CSS colour (resolved from the page's HSL triplet): the page's colour for a profile without a team. */
  accent: string;
  /** The site's heading font (the profile's name and team are set in it). */
  fontHeading: string;
  /** The festival's teams (every Schedule section's, merged by name: see profileTeams). */
  teams: { name: string; fullName: string; color: string; emblem: string; background: string }[];
  /**
   * The festival's artists with a photo (every Schedule section's, see profileArtists): an
   * artist whose public profile has no photo of its own shows this one — the same picture as
   * the schedule and the poster — matched on the profile name against `keys` (name + aliases).
   */
  artists: { keys: string[]; photo: string; linkImage: string; linkUrl: string }[];
}

/**
 * The festival's teams for the profile page: every Schedule section's teams (the page's own
 * sections, then its sub-pages'), in first-seen order. A team that appears in several
 * sections (a scoreboard on the home page, the full schedule on a sub-page) keeps the first
 * non-empty colour, emblem and artwork it has anywhere, so a section without emblems never
 * hides the house's shield.
 */
function profileTeams(pageData: Record<string, unknown>): ProfilePageConfig["teams"] {
  const pages = [pageData, ...(Array.isArray(pageData.child_pages) ? (pageData.child_pages as Record<string, unknown>[]) : [])];
  const byKey = new Map<string, ProfilePageConfig["teams"][number]>();
  for (const page of pages) {
    const sections = Array.isArray(page.sections) ? (page.sections as Record<string, unknown>[]) : [];
    for (const section of sections) {
      if (section.type !== "schedule") continue;
      const content = (section.content ?? {}) as Record<string, unknown>;
      const teams = Array.isArray(content.teams) ? (content.teams as Record<string, unknown>[]) : [];
      for (const t of teams) {
        const team = { name: toStr(t.name, "").trim(), fullName: toStr(t.fullName, "").trim(), color: toStr(t.color, "").trim(), emblem: toStr(t.emblem, "").trim(), background: toStr(t.background, "").trim() };
        const key = (team.name || team.fullName).toLowerCase();
        if (!key) continue;
        const seen = byKey.get(key);
        if (!seen) {
          if (byKey.size < 50) byKey.set(key, team);
          continue;
        }
        for (const field of ["fullName", "color", "emblem", "background"] as const) if (!seen[field]) seen[field] = team[field];
      }
    }
  }
  return [...byKey.values()];
}

/**
 * The festival's artists with a photo for the profile page: every Schedule section's artists
 * (the page's own sections, then its sub-pages'), in first-seen order, each as its match keys
 * (its name and aliases, lower-cased — the same keys the schedule matches session names on)
 * and photo. So an artist's public profile with no photo of its own shows the same picture as
 * the schedule card and the poster. Only artists with a name and a photo; capped at 500.
 */
function profileArtists(pageData: Record<string, unknown>): ProfilePageConfig["artists"] {
  const pages = [pageData, ...(Array.isArray(pageData.child_pages) ? (pageData.child_pages as Record<string, unknown>[]) : [])];
  const out: ProfilePageConfig["artists"] = [];
  const seen = new Set<string>();
  for (const page of pages) {
    const sections = Array.isArray(page.sections) ? (page.sections as Record<string, unknown>[]) : [];
    for (const section of sections) {
      if (section.type !== "schedule") continue;
      const content = (section.content ?? {}) as Record<string, unknown>;
      const artists = Array.isArray(content.artists) ? (content.artists as Record<string, unknown>[]) : [];
      for (const a of artists) {
        const name = toStr(a.name, "").trim();
        const photo = toStr(a.photo, "").trim();
        if (!name || !photo) continue;
        const aliases = toStr(a.aliases, "").split(",").map((k) => k.trim()).filter(Boolean);
        const keys = [...new Set([name, ...aliases].map((k) => k.toLowerCase()))];
        const dedupe = keys.join("\u0000");
        if (seen.has(dedupe) || out.length >= 500) continue;
        seen.add(dedupe);
        out.push({ keys, photo, linkImage: toStr(a.linkImage, "").trim(), linkUrl: toStr(a.linkUrl, "").trim() });
      }
    }
  }
  return out;
}

/** The profile page's look from the page: the app's name (the one identity rule, @shared/app-identity), logo, language, the site's accent and heading font, the teams, and the artists' photos. */
export function profilePageConfig(pageData: Record<string, unknown>): ProfilePageConfig {
  return {
    siteName: resolveAppIdentity(pageData).name,
    logo: toStr(pageData.logo, ""),
    lang: toStr(pageData.default_language, "en"),
    accent: toCssColor(toStr(pageData.color_primary, "222 90% 53%"), "hsl(222 90% 53%)"),
    fontHeading: toStr(pageData.font_heading, "Outfit"),
    teams: profileTeams(pageData),
    artists: profileArtists(pageData),
  };
}

// Explicit, reviewed export manifest and lockfile. Never inherit new editor dependencies.
const exportPackageDir = join(process.cwd(), "server/worker/export-package");
export function generatePackageJson(): string {
  return readFileSync(join(exportPackageDir, "package.json"), "utf8");
}
export const PACKAGE_JSON = generatePackageJson();
export const PACKAGE_LOCK_JSON = readFileSync(join(exportPackageDir, "package-lock.json"), "utf8");
// The exported site's Dockerfile is a REAL file next to its package.json, so Dependabot's
// `docker` entry (.github/dependabot.yml) bumps its Node base image in the same PR as the
// editor's root Dockerfile; docker-base-image.parity.test.ts keeps the two on one tag.
export const EXPORT_DOCKERFILE = readFileSync(join(exportPackageDir, "Dockerfile"), "utf8");
// Railway Infrastructure-as-Code for the exported site. Replaces the deprecated
// Config-as-Code `railway.toml` (+ vestigial `railpack.json`), which Railway stops
// reading at the 2026-12-01 cutoff. Written to `.railway/railway.ts` in the export.
//
// This is a STATIC definition — no per-customer values. The GitHub source and any
// custom domains stay DASHBOARD-managed (customer projects are connected by hand;
// nothing in the pipeline runs `railway config apply`), so `source` is intentionally
// omitted (it is optional in `railway/iac`). Build correctness does NOT depend on this
// file being applied: Railway auto-detects the root `Dockerfile` as the builder and its
// `CMD ["node", "server.js"]` is the start command, so the site builds even with no
// config file present. Applying this file (from the export repo root:
// `npm install railway && railway config apply`) additionally pins the healthcheck and
// preserves every operator-set env var server.js reads — it is the forward-compatible
// replacement an operator adopts per project.
export const EXPORT_RAILWAY_IAC = `import { defineRailway, preserve, project, service } from "railway/iac";

// Infrastructure-as-Code for this exported site (replaces the deprecated railway.toml
// Config-as-Code, which Railway stops reading 2026-12-01). Railway auto-detects the
// root Dockerfile as the builder (its CMD \`node server.js\` is the start command), so
// the build works even before this file is applied. Source repo + custom domains stay
// DASHBOARD-managed. To adopt this file as the source of truth run, from the repo root:
//   npm install railway && railway config apply
export default defineRailway(() => {
  const web = service("web", {
    healthcheck: "/",
    env: {
      // Operator-set canonical-host redirect overrides — preserved on apply.
      CANONICAL_HOST: preserve(),
      CANONICAL_HOST_EXCLUDE: preserve(),
      // Operator override of the staff app address (/manage on its own host).
      STAFF_HOST: preserve(),
      // Contact-form email (Resend) — set by hand in Railway; without preserve() an
      // apply would delete them and silently turn form emails off.
      RESEND_API_KEY: preserve(),
      RESEND_FROM_EMAIL: preserve(),
      // Festival app backend (app mode; editor Admin -> App backend). Secrets set by
      // hand in the Railway dashboard, never in the repo: the festival Supabase
      // project's service key and the push (VAPID) private key; optional subject.
      APP_SUPABASE_SERVICE_KEY: preserve(),
      VAPID_PRIVATE_KEY: preserve(),
      VAPID_SUBJECT: preserve(),
      // Ticket store (Stripe embedded checkout + the site's own Turso database). Secrets set
      // by hand: the Stripe secret key (the organizer's own, or the platform's with Stripe
      // Connect), the webhook signing secret(s), an optional API version override, and the
      // Turso database URL + auth token.
      STRIPE_SECRET_KEY: preserve(),
      // The matching publishable key (public; the platform's with Connect), served to the page.
      STRIPE_PUBLISHABLE_KEY: preserve(),
      STRIPE_WEBHOOK_SECRET: preserve(),
      STRIPE_API_VERSION: preserve(),
      TURSO_DATABASE_URL: preserve(),
      TURSO_AUTH_TOKEN: preserve(),
    },
  });

  return project("exported-site", { resources: [web] });
});
`;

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
 * The host of the staff app address (`app_manage_url`, an https origin set in Admin ->
 * App backend), e.g. "staff.festival.com". "" when unset or not an https origin, so a
 * stored value that no longer parses never moves /manage.
 */
export function staffHostFromUrl(url: unknown): string {
  const parsed = parsePublishedAppUrl(typeof url === "string" ? url : "");
  return parsed.ok ? new URL(parsed.origin).host : "";
}

// Exported site's Express server (server.js): ONE standalone ESM program, authored as
// type-checked template modules in ./server/ (`// @ts-check` + JSDoc, checked by
// tsconfig.server-template.json in `npm run typecheck`) and assembled here in
// SERVER_TEMPLATE_PARTS order. The assembly contract (also in ./server/core.mjs):
//  - a module's header, everything above its first `// ---SERVER_PART:<name>---` line,
//    is for tsc and readers only (sibling imports, `@import` types) and never ships;
//  - a part runs from its marker line to the next marker (or the end of the file) and
//    ships verbatim, except that `export ` at the start of a line (a cross-module
//    reference, for tsc) and a TYPE-ONLY line are dropped: a line holding nothing but a
//    one-line JSDoc tag comment (`/** @type {…} */`, `/** @param {…} x @returns {…} */`)
//    or a `// @ts-expect-error <why>` directive.
// The `/*SCAFFOLD:...*/` markers inside the parts are what generateServerJs() fills in.
// server-js-snapshot.test.ts pins the assembled program byte for byte.
export const SERVER_TEMPLATE_PARTS: readonly (readonly [file: string, part: string])[] = [
  ["core.mjs", "setup"],
  ["forms.mjs", "forms"],
  ["tickets.mjs", "tickets"],
  ["core.mjs", "health"],
  ["live-scores.mjs", "live-scores"],
  ["app-backend-health.mjs", "app-backend-health"],
  ["push.mjs", "push-send"],
  ["reminders.mjs", "reminders"],
  ["push.mjs", "push-dispatch"],
  ["wristband-profile.mjs", "wristband-profile"],
  ["scheduled-blog.mjs", "scheduled-blog"],
  ["core.mjs", "static"],
];
const SERVER_PART_MARKER = /^\/\/ ---SERVER_PART:([a-z-]+)---\n/gm;
const TYPE_ONLY_LINE = /^[ \t]*(?:\/\*\* @(?:(?!\*\/)[^\n])*\*\/|\/\/ @ts-expect-error\b[^\n]*)\n/gm;

/** server.js from the template modules (`read` returns a module's source by file name). */
export function assembleServerTemplate(
  read: (file: string) => string = (file) => readFileSync(new URL(`./server/${file}`, import.meta.url), "utf8"),
): string {
  const parts = new Map<string, string>();
  for (const file of new Set(SERVER_TEMPLATE_PARTS.map(([f]) => f))) {
    const source = read(file);
    const markers = [...source.matchAll(SERVER_PART_MARKER)];
    markers.forEach((marker, i) => {
      const start = marker.index + marker[0].length;
      const end = markers[i + 1]?.index ?? source.length;
      parts.set(`${file}#${marker[1] ?? ""}`, source.slice(start, end));
    });
  }
  const order = SERVER_TEMPLATE_PARTS.map(([file, part]) => `${file}#${part}`);
  const unused = [...parts.keys()].filter((key) => !order.includes(key));
  if (unused.length) throw new Error(`server template parts not in SERVER_TEMPLATE_PARTS: ${unused.join(", ")}`);
  return order
    .map((key) => {
      const body = parts.get(key);
      if (body === undefined) throw new Error(`server template part missing: ${key}`);
      return body.replace(TYPE_ONLY_LINE, "").replace(/^export /gm, "");
    })
    .join("")
    .replace(/\n$/, "");
}

/**
 * The assembled server.js before generateServerJs() fills in the `/*SCAFFOLD:...*\/` markers.
 * (The name is historical: the template used to be a single `express-server.mjs`; it is now
 * assembled from `./server/*.mjs`, and `express-server.runtime.test.ts` keeps its old file name.)
 */
export const EXPRESS_SERVER_TEMPLATE = assembleServerTemplate();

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
 * `liveScoresUrl` is the public media URL of the app's live scoreboard JSON, which
 * server.js proxies as `/api/live-scores`; "" when Teams & scores is off (websites), when
 * R2 is not configured, or when the build has a valid app backend (then
 * `appBackend.liveScores` makes server.js read the festival project instead).
 * `appBackend` is the festival app backend's PUBLIC config (project URL, anon key, VAPID
 * public key, expected schema version + tables) for `/api/v1/app-backend/health`; `{}`
 * (websites, no valid backend) reports "not configured". Never pass a secret here.
 * `profilePage` is the look of the wristband profile page server.js renders at
 * `/<wristband id>` when the QR code wristbands plugin is on with an app backend (`{}`
 * otherwise — the route then falls through to the page routes).
 * `reminders` is the bookmark-reminder plan (`buildReminderPlan`: every session's start
 * instant and notification text) the Notifications dispatcher reminds from; `{}` when
 * reminders are off.
 * `staffHost` is the host the organizer screen is served on alone (`app_manage_url`,
 * see `staffHostFromUrl`); "" keeps /manage on the site's own host.
 * `scheduledBlog` are the build's scheduled blog posts (`scheduledBlogServerEntries`), which
 * server.js releases at their time; `[]` for none.
 * `ticketStores` are the site's Ticket store sections by section id (`TicketStoreServerConfig`:
 * passes, prices, capacities, the Stripe money model and the ticket email template); `{}` for
 * none. Only public values: the Stripe and Resend secrets stay in the service's env.
 * `ticketDbUrl` is the site's own Turso database (`libsql://…turso.io`, Admin → Ticket store,
 * `parseTicketDbUrl`); "" = none (TURSO_DATABASE_URL in the env still overrides). Its token
 * is a secret and stays in the env (TURSO_AUTH_TOKEN).
 */
export function generateServerJs(
  canonicalHost = "",
  excludePaths: string[] = [],
  allowedRecipients: string[] = [],
  formConfigs: Record<string, Record<string, unknown>> = {},
  liveScoresUrl = "",
  appBackend: AppBackendServerConfig | Record<string, never> = {},
  profilePage: ProfilePageConfig | Record<string, never> = {},
  reminders: ReminderPlan | Record<string, never> = {},
  staffHost = "",
  scheduledBlog: ScheduledBlogEntry[] = [],
  ticketStores: Record<string, TicketStoreServerConfig> = {},
  ticketDbUrl = "",
): string {
  const normalizedRecipients = Array.from(
    new Set(allowedRecipients.map((e) => e.trim().toLowerCase()).filter(Boolean)),
  );
  // Single pass over the template with one regex matching every marker, substituted
  // from a lookup table — defense-in-depth against marker re-scanning: SEQUENTIAL
  // .replace() calls would each re-scan the growing string, so an earlier substituted
  // value that happens to contain a later marker's literal text (e.g. `/*SCAFFOLD:FORM_CONFIGS*/
  // {}`) would get hijacked and substituted again. Not reachable today (page_slug is
  // charset-constrained by the validate_page_navigation trigger, and these values are
  // JSON-stringified), but a single pass makes it structurally impossible regardless.
  // The replacer is still a FUNCTION (not a string) for the same reason as before:
  // String.prototype.replace() interprets $$, $&, $`, $', $n as substitution patterns in a
  // REPLACEMENT STRING (even for a plain-string/regex search), so a JSON.stringify'd value
  // containing one of those sequences (e.g. a user-editable form field label like "Price in
  // $'s") would otherwise corrupt the generated server.js. A function replacer's return
  // value is inserted literally, with no pattern interpretation.
  const VALUES: Record<string, string> = {
    CANONICAL_HOST: JSON.stringify(canonicalHost),
    CANONICAL_HOST_EXCLUDE: JSON.stringify(excludePaths),
    ALLOWED_RECIPIENTS: JSON.stringify(normalizedRecipients),
    FORM_CONFIGS: JSON.stringify(formConfigs),
    LIVE_SCORES_URL: JSON.stringify(liveScoresUrl),
    APP_BACKEND: JSON.stringify(appBackend),
    PROFILE_PAGE: JSON.stringify(profilePage),
    APP_REMINDERS: JSON.stringify(reminders),
    STAFF_HOST: JSON.stringify(staffHost),
    SCHEDULED_BLOG: JSON.stringify(scheduledBlog),
    TICKET_STORES: JSON.stringify(ticketStores),
    TICKET_DB_URL: JSON.stringify(ticketDbUrl),
  };
  return EXPRESS_SERVER_TEMPLATE.replace(
    /\/\*SCAFFOLD:(\w+)\*\/ (?:""|\[\]|\{\})/g,
    (matched, key: string) => VALUES[key] ?? matched,
  );
}

// Client entry. The site is prerendered to static HTML at build time (see
// entry-server.tsx + prerender.mjs), so the browser HYDRATES the existing #root
// markup rather than creating it from scratch. The Router lives here (client) and
// in entry-server.tsx (server) — App itself is router-agnostic so the same tree
// hydrates cleanly against the StaticRouter-rendered HTML.
/**
 * The exported site's stale-chunk recovery, ONE snippet interpolated into both generated files
 * that use it (main.tsx's `vite:preloadError` listener and App.tsx's error boundary), so the
 * two share one sessionStorage guard key and one cooldown. Reload ONCE; the timestamp guard
 * stops a reload loop when a chunk is genuinely unfetchable (offline) while a later, unrelated
 * stale deploy can still recover. Browser-only: called from an event listener and from
 * componentDidCatch, neither of which runs during the prerender.
 * @internal exported for scaffold.test.ts (both generated files must carry it verbatim).
 */
// The same guard as the editor's lazy-with-reload.ts (`reloadForFreshChunks`, also shipped in
// the site for lazy sections): one key, so a reload by either suppresses the other for 10 s,
// and FAIL CLOSED when sessionStorage throws (private mode / disabled): the script runs again
// after every reload, so an unguarded reload would loop for as long as the chunk stays
// unfetchable. stale-chunk-guard.parity.test.ts runs both.
export const STALE_CHUNK_RECOVERY = `const PRELOAD_RELOAD_KEY = "sdc_chunk_reload_at";
// Set by whichever guard copy reloads first, so the other calls for the same failed
// deploy know a reload is coming (expires: a beforeunload prompt can cancel it).
const RELOAD_PENDING_KEY = "__sdcChunkReloadAt";
function recoverFromStaleChunk(): boolean {
  const pendingAt = (window as unknown as Record<string, unknown>)[RELOAD_PENDING_KEY];
  if (typeof pendingAt === "number" && Date.now() - pendingAt < 10000) return true;
  try {
    const last = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY) || "0");
    if (Date.now() - last < 10000) return false;
  } catch {
    // Storage unreadable: never risk a reload loop.
    return false;
  }
  try {
    sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()));
  } catch {
    // Best effort, like the editor guard: the read above already succeeded.
  }
  (window as unknown as Record<string, unknown>)[RELOAD_PENDING_KEY] = Date.now();
  window.location.reload();
  return true;
}`;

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
// while still allowing recovery from a later, unrelated stale deploy. Never
// preventDefault(): Vite would then resolve the failed import() with undefined and
// React.lazy would crash on it instead of the error boundary seeing the real error.
${STALE_CHUNK_RECOVERY}
window.addEventListener("vite:preloadError", () => {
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
// Its "/manage" condition runs INSIDE the exported site and is the one plugin gate
// that cannot call resolveAppPlugins: it equals the generator's
// `resolveAppPlugins(page, ctx).wristbands.ready` because the exported pageData only
// keeps a VALIDATED backend (withPublicAppBackendFields), and
// services/__tests__/manage-route-parity.test.ts checks that parity on every combination.
// getScheduledRoutes() lists the SCHEDULED posts (published with a future date): their pages
// are prerendered too, into dist-scheduled/ (never served as static files), and server.js
// serves each one only once its time has come. scheduledBlogData is imported by this SSR
// entry ONLY, so a scheduled post's text never reaches the client bundle.
export const ENTRY_SERVER_TSX = `import { prerender } from "react-dom/static";
import { StaticRouter } from "react-router";
import App from "./App";
import { pageData } from "@/data/pageData";
import { blogPosts } from "@/data/blogData";
import { scheduledBlogPosts } from "@/data/scheduledBlogData";
import { buildRouteHead } from "@/lib/public/route-head";
import { serializeHead } from "@/lib/public/head-serialize";
import { RELEASED_BLOG_SCRIPT_ID, setReleasedBlogPosts } from "@/lib/public/released-blog-posts";

export function getRoutes(): string[] {
  const routes: string[] = ["/"];
  // The management screen (wristband scanner): QR code wristbands plugin on, with an
  // app backend (pageData keeps its public connection; see withPublicAppBackendFields).
  const app = pageData as { app_mode?: boolean; app_wristbands?: boolean; app_teams?: boolean; app_backend_url?: string; app_backend_anon_key?: string };
  if (app.app_mode === true && app.app_wristbands === true && app.app_backend_url && app.app_backend_anon_key) routes.push("/manage");
  // The big-screen podium reveal (bookmarkable laptop URL): Teams & scores plugin on.
  // teams.ready needs no backend (app-plugins.ts), so this mirrors the generator's
  // resolveAppPlugins(page).teams.ready — see services/__tests__/manage-route-parity.test.ts.
  if (app.app_mode === true && app.app_teams === true) routes.push("/podium");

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

/** The scheduled posts' pages, prerendered into dist-scheduled/ (see prerender.mjs). */
export function getScheduledRoutes(): string[] {
  return (scheduledBlogPosts ?? [])
    .map((post) => (post as { slug?: string }).slug)
    .filter((slug): slug is string => Boolean(slug))
    .map((slug) => "/blog/" + slug);
}

function scheduledPostFor(url: string) {
  return (scheduledBlogPosts ?? []).find((post) => "/blog/" + (post as { slug?: string }).slug === url);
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
//
// A scheduled post's route renders with that ONE post released (and only that route): its
// head also carries the post as JSON (RELEASED_BLOG_SCRIPT_ID), which the client reads
// before hydrating so its first render matches this HTML.
export async function render(
  url: string,
): Promise<{ html: string; head: string; lang: string }> {
  const scheduled = scheduledPostFor(url);
  setReleasedBlogPosts(scheduled ? [scheduled] : []);
  let html: string;
  try {
    const { prelude } = await prerender(
      <StaticRouter location={url}>
        <App />
      </StaticRouter>,
    );
    // prelude is a web ReadableStream<Uint8Array>; read it fully into a string.
    html = await new Response(prelude).text();
  } finally {
    setReleasedBlogPosts([]);
  }
  const model = buildRouteHead(url, pageData as any, (scheduled ? [...blogPosts, scheduled] : blogPosts) as any);
  let head = serializeHead(model);
  if (scheduled) {
    // JSON in a script element: escape "<" so no value can close the element.
    head += '\\n    <script type="application/json" id="' + RELEASED_BLOG_SCRIPT_ID + '">' +
      JSON.stringify([scheduled]).replace(/</g, "\\\\u003c") + "</script>";
  }
  return { html, head, lang: model.lang };
}
`;

// Build-time prerender script (plain ESM, no tsx needed). Runs AFTER the client
// build and the SSR build. It installs a jsdom DOM as globals BEFORE importing the
// SSR bundle — DOMPurify (used by SafeHtml during render) auto-instantiates against
// the global \`window\` at import time — then renders each route into a copy of the
// built dist/index.html shell and writes dist/<route>/index.html. A route that
// throws still gets the client-rendered shell written (so the file exists), but the
// program then exits 1 so the deploy build FAILS instead of publishing pages with an
// empty #root and no per-route SEO head. The native program lives beside this module
// and is copied into server-dist/worker/templates by the root build script. Resolve
// against this module, never cwd: source and compiled workers load the same asset
// layout.
export const PRERENDER_MJS = readFileSync(new URL("./prerender.mjs", import.meta.url), "utf8");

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
 * `window.__googleAdsConversionLabel` (WhatsApp) / `window.__googleAdsPhoneConversionLabel`;
 * `src/lib/google-tags.ts` (`applyGoogleTagsConsent`) loads
 * gtag.js + fires `config` only once the visitor grants the matching consent (GA4 ← analytics,
 * Google Ads ← marketing), with Consent Mode v2 default/update signals.
 */
function generateGoogleTagsSnippet(pageData: Record<string, unknown>): string {
  const enabled = pageData.google_tags_enabled === true;
  const cookieBannerEnabled = pageData.cookie_consent_enabled !== false;
  const ga4Id = sanitizeGa4Id(toStr(pageData.ga4_measurement_id));
  const adsId = sanitizeGoogleAdsId(toStr(pageData.google_ads_id));
  const label = sanitizeConversionLabel(toStr(pageData.google_ads_conversion_label));
  const phoneLabel = sanitizeConversionLabel(toStr(pageData.google_ads_phone_conversion_label));
  // Per-site GA4 lead event names: only valid overrides are emitted (GA4 rule: starts with a
  // letter; letters, digits, underscores; ≤ 40 chars) — anything else keeps the runtime default.
  const leadEvents: Record<string, string> = {};
  for (const [key, field] of [
    ["lead", "ga4_lead_event"],
    ["lead_whatsapp", "ga4_lead_whatsapp_event"],
    ["lead_phone", "ga4_lead_phone_event"],
  ] as const) {
    const name = toStr(pageData[field]).trim();
    if (/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name)) leadEvents[key] = name;
  }
  if (!enabled || !cookieBannerEnabled || (!ga4Id && !adsId)) return "";

  const markers = [
    ga4Id ? `window.__ga4Id='${ga4Id}';` : "",
    adsId ? `window.__googleAdsId='${adsId}';` : "",
    adsId && label ? `window.__googleAdsConversionLabel='${label}';` : "",
    adsId && phoneLabel ? `window.__googleAdsPhoneConversionLabel='${phoneLabel}';` : "",
    ga4Id && Object.keys(leadEvents).length > 0 ? `window.__ga4LeadEvents=${JSON.stringify(leadEvents)};` : "",
  ].join("");

  return `
    <!-- Google tags GA4 + Ads (gtag.js, loaded only after the visitor grants consent) -->
    <script>${markers}</script>`;
}

/**
 * Resolve the raw favicon reference for a page, in priority order:
 * explicit siteConfig.favicon → the page's own favicon → the page's logo.
 * Empty string means "no favicon set" (callers fall through to the SDC default).
 *
 * Shared so the exported `<link rel="icon">` (generateIndexHtml) and the root
 * `/favicon.ico` bytes (server/worker/services/favicon-asset.ts) always resolve to
 * the SAME source and cannot drift apart.
 */
export function resolveRawFavicon(
  pageData: Record<string, unknown>,
  siteConfig: { favicon?: string } = {},
): string {
  return siteConfig.favicon || toStr(pageData.favicon) || toStr(pageData.logo);
}

/** Last-resort default favicon shipped by collectStaticAssets (public/branding/sdc-favicon.png). */
const SDC_DEFAULT_FAVICON_PATH = "/branding/sdc-favicon.png";

/**
 * Rooted favicon paths may ONLY point at these export-shipped asset trees:
 * `/media/...` (owner uploads localized in the no-R2 fallback) and `/branding/...`
 * (the bundled SDC default). Any other rooted path is rejected — see below.
 */
const ALLOWED_FAVICON_PREFIXES = ["/media/", "/branding/"];

export function normalizeFaviconPath(faviconPath: string): string {
  // The bundled SDC favicon (collectStaticAssets ships public/branding/sdc-favicon.png)
  // is the last-resort default. The root "/favicon.ico" is emitted per-site from the
  // page's real favicon by buildFaviconIcoFile — the <link rel="icon"> still points at
  // the resolved favicon source (URL / logo / this default), never at "/favicon.ico".
  if (!faviconPath) return SDC_DEFAULT_FAVICON_PATH;
  if (faviconPath.startsWith("http://") || faviconPath.startsWith("https://")) return faviconPath;
  if (faviconPath.startsWith("data:")) return faviconPath;
  const rooted = faviconPath.startsWith("/") ? faviconPath : "/" + faviconPath;
  // `favicon`/`logo` are unvalidated owner-controlled strings (src/schemas/page.ts)
  // that round-trip through hero_content, and this rooted value feeds a readFileSync
  // sink in favicon-asset.ts. Constrain the shape so it cannot escape the export root:
  // reject any `..` path segment (path traversal) or any path outside the two
  // export-shipped asset trees, falling back to the safe SDC default. Defense-in-depth
  // with readContained() at the read site.
  if (rooted.split("/").includes("..")) return SDC_DEFAULT_FAVICON_PATH;
  if (!ALLOWED_FAVICON_PREFIXES.some((prefix) => rooted.startsWith(prefix))) {
    return SDC_DEFAULT_FAVICON_PATH;
  }
  return rooted;
}

// ── Site base URL normalizer ──────────────────────────────────────────────────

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

/** W3C datetime (ISO 8601, UTC) for a sitemap <lastmod>, or undefined when unparseable. */
function sitemapLastmod(value: unknown): string | undefined {
  if (typeof value !== "string" || value === "") return undefined;
  const t = Date.parse(value);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

type SitemapUrl = { loc: string; priority: string; lastmod?: string };

function sitemapUrlXml(u: SitemapUrl): string {
  return `  <url>\n    <loc>${escapeHtml(u.loc)}</loc>\n${u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>\n` : ""}    <priority>${u.priority}</priority>\n  </url>`;
}

function blogPostSitemapUrl(domain: string, post: Record<string, unknown>): SitemapUrl {
  return { loc: `${domain}/blog/${post.slug as string}`, priority: "0.6", lastmod: sitemapLastmod(post.updated_at) };
}

/**
 * `hasScheduledPosts`: the build also has scheduled posts (published with a future date).
 * They are NOT listed here — server.js adds each one once it is out (scheduledBlogServerEntries)
 * — but the /blog index is, so it is there even before the first post goes live.
 */
export function generateSitemapXml(
  pageData: Record<string, unknown>,
  blogData: Array<Record<string, unknown>>,
  siteConfig: { canonicalUrl?: string } = {},
  hasScheduledPosts = false,
): string | null {
  const domain = normalizeSiteBaseUrl(
    siteConfig.canonicalUrl ?? (pageData.canonical_url as string | undefined),
  );

  const emptyUrlset = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
</urlset>
`;

  // No usable absolute base — never emit relative or `https:/`-single-slash <loc>s
  // (Google discards them). Emit an empty urlset + warn, consistent with robots.txt.
  if (!domain) {
    getLogger().warn(
      "no absolute canonical_url — emitting an empty sitemap (relative <loc>s are invalid)",
    );
    return emptyUrlset;
  }

  // Site-wide noindex (SEO panel's global index toggle, off) — route-head.ts
  // already bakes <meta name="robots" content="noindex"> into every route when
  // this is set, so advertising URLs here would trip Google Search Console's
  // "Submitted URL marked noindex" warning. Mirrors generateRobotsTxt's
  // `Disallow: /` and generateLlmsTxt's H1-only form below.
  if (pageData.robots_index === false) {
    return emptyUrlset;
  }

  const urls: SitemapUrl[] = [];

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
  if (publishedPosts.length > 0 || hasScheduledPosts) {
    // A custom Blog landing already owns this URL, including its noindex decision.
    if (!childPages.some((child) => child.slug === "blog")) {
      urls.push({ loc: `${domain}/blog`, priority: "0.7" });
    }

    // blogData arrives published-only and newest first (generate-export.ts), so posts are
    // listed in the same order as the /blog index; lastmod = the post's updated_at.
    for (const post of publishedPosts) {
      urls.push(blogPostSitemapUrl(domain, post));
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(sitemapUrlXml).join("\n")}
</urlset>
`;
}

export function generateRobotsTxt(
  pageData: Record<string, unknown>,
  siteConfig: { canonicalUrl?: string } = {},
): string {
  // Site-wide noindex (SEO panel's global index toggle, off) — discourage
  // crawling entirely and omit the Sitemap line: pointing crawlers at a
  // (now-empty, see generateSitemapXml) sitemap.xml still invites them to
  // fetch it for nothing. Checked before domain resolution since it applies
  // regardless of whether a canonical_url is configured.
  if (pageData.robots_index === false) {
    return `User-agent: *\nDisallow: /\n`;
  }

  const domain = normalizeSiteBaseUrl(
    siteConfig.canonicalUrl ?? (pageData.canonical_url as string | undefined),
  );

  if (domain) {
    return `User-agent: *\nAllow: /\n\nSitemap: ${domain}/sitemap.xml\n`;
  }

  return `User-agent: *\nAllow: /\n`;
}

// Collapse whitespace/newlines so a value can't break Markdown line structure.
function llmsClean(v: unknown): string {
  const s = typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "";
  return s.replace(/\s+/g, " ").trim();
}

// Markdown-escape a cleaned label so it can't close the `]` early and splice
// in an attacker-controlled URL/markup via the trailing `(url)` that follows
// (e.g. a title of `Foo](https://evil.com) x` resolving as its own link).
function escapeMarkdownLabel(s: string): string {
  return s.replace(/([[\]()\\])/g, "\\$1");
}

/** The videos a site describes, one llms.txt line each: an assistant cannot watch them. */
function describedVideos(pageData: Record<string, unknown>): string[] {
  const line = (url: unknown, description: unknown): string[] => {
    const href = llmsClean(url);
    const label = escapeMarkdownLabel(llmsClean(description));
    // An address with a space, a bracket or a parenthesis would end the link early.
    return label && /^https:\/\/[^\s()<>[\]]+$/.test(href) ? [`- [${label}](${href})`] : [];
  };
  const sections = Array.isArray(pageData.sections) ? (pageData.sections as Array<Record<string, unknown>>) : [];
  const childPages = Array.isArray(pageData.child_pages) ? (pageData.child_pages as Array<{ noindex?: boolean; section?: { id?: unknown } }>) : [];
  const noindexPages = new Set(childPages.flatMap((child) => (child.noindex ? [child.section?.id] : [])));
  const pageIds = new Set(childPages.map((child) => child.section?.id));
  const heroShowsVideo = pageData.show_hero_section !== false && pageData.hero_layout !== "minimal" && pageData.hero_background_type === "video";
  return [
    ...(heroShowsVideo ? line(pageData.hero_video, pageData.hero_video_description) : []),
    ...sections.flatMap((section) => {
      const content = section.content as Record<string, unknown> | undefined;
      // "hidden" only means not in the menu: such a section still shows, on the home page, on the
      // page it is placed on, or on its own. A page kept out of search is not announced here either.
      const owner = section.navigation_mode === "hidden" && section.hidden_location === "parent" ? section.hidden_parent_id : section.id;
      // In app mode the home page is the app's own, without the website's sections.
      const listed = section.show !== false && !noindexPages.has(owner) && (pageData.app_mode !== true || pageIds.has(owner));
      return section.type === "video" && listed ? line(content?.videoUrl, content?.videoDescription) : [];
    }),
  ];
}

function blogPostLlmsLine(domain: string, post: Record<string, unknown>): string {
  const slug = post.slug as string;
  const loc = domain ? `${domain}/blog/${slug}` : `/blog/${slug}`;
  return `- [${escapeMarkdownLabel(llmsClean(post.title) || slug)}](${loc})`;
}

/** The `- [Blog](…)` line llms.txt lists the blog under; server.js adds released posts after it. */
export const LLMS_BLOG_INDEX_PREFIX = "- [Blog](";

/**
 * Generates llms.txt — the emerging convention (https://llmstxt.org) that tells LLM
 * crawlers how to read a site. Lighthouse's "agentic browsing" audit requires a
 * Markdown file with at least one H1; we emit a real one: an H1 site title, a
 * blockquote summary, and Markdown link lists for the home page, indexable child
 * pages, and published blog posts. URLs mirror generateSitemapXml exactly (same
 * canonical domain, same noindex/published filtering) so the two never drift.
 *
 * `siteConfig` is optional/defaulted (rather than required) because the sole
 * caller (webapp-generator.ts) doesn't thread it through here yet the way it
 * does for the sibling generators below — that caller wiring is a follow-up;
 * this signature just makes it possible without a breaking change.
 *
 * `hasScheduledPosts`: as for generateSitemapXml (the Blog list is there before the first post).
 */
export function generateLlmsTxt(
  pageData: Record<string, unknown>,
  blogData: Array<Record<string, unknown>>,
  siteConfig: { canonicalUrl?: string } = {},
  hasScheduledPosts = false,
): string {
  const clean = llmsClean;

  const title = clean(pageData.seo_title ?? pageData.title) || "Website";
  const description = clean(pageData.seo_description ?? pageData.tagline);
  // Route through normalizeSiteBaseUrl (same normalizer as sitemap/robots/index) so
  // llms.txt links are absolute + consistent with the other emitters, not just
  // trailing-slash-stripped. Mirrors generateSitemapXml/generateRobotsTxt/
  // generateIndexHtml's siteConfig.canonicalUrl ?? pageData.canonical_url precedence.
  const domain = normalizeSiteBaseUrl(siteConfig.canonicalUrl ?? (pageData.canonical_url as string | undefined));
  const home = domain || "/";

  // Site-wide noindex (SEO panel's global index toggle, off) — suppress the
  // Pages/Blog link lists so LLM crawlers aren't handed URLs the site owner
  // opted out of indexing. Mirrors generateSitemapXml's empty urlset and
  // generateRobotsTxt's `Disallow: /`. Keep the H1 (+ description, if any) so
  // llms.txt stays a valid non-empty Markdown doc for Lighthouse's
  // agentic-browsing audit.
  if (pageData.robots_index === false) {
    const lines: string[] = [`# ${title}`];
    if (description) lines.push("", `> ${description}`);
    return lines.join("\n") + "\n";
  }

  const lines: string[] = [`# ${title}`, ""];
  if (description) lines.push(`> ${description}`, "");

  lines.push("## Pages", `- [${escapeMarkdownLabel(title)}](${home})`);

  const childPages = (pageData.child_pages ?? []) as Array<{
    slug?: string;
    title?: string;
    label?: string;
    noindex?: boolean;
  }>;
  for (const child of childPages) {
    if (child.slug && child.noindex !== true) {
      const loc = domain ? `${domain}/${child.slug}` : `/${child.slug}`;
      const label = escapeMarkdownLabel(clean(child.title ?? child.label) || child.slug);
      lines.push(`- [${label}](${loc})`);
    }
  }

  const videos = describedVideos(pageData);
  if (videos.length > 0) lines.push("", "## Videos", ...videos);

  const publishedPosts = blogData.filter((p) => p.published !== false && p.slug);
  if (publishedPosts.length > 0 || hasScheduledPosts) {
    const blogIndex = domain ? `${domain}/blog` : "/blog";
    lines.push("", "## Blog", `${LLMS_BLOG_INDEX_PREFIX}${blogIndex})`);
    for (const post of publishedPosts) {
      lines.push(blogPostLlmsLine(domain, post));
    }
  }

  return lines.join("\n") + "\n";
}

/** One scheduled post as server.js holds it (types.d.ts `ScheduledBlogEntry`). */
export interface ScheduledBlogEntry {
  slug: string;
  /** `published_at` in ms: server.js serves the post from then on. */
  at: number;
  /** The post as the site bundle would carry it (public fields only). */
  post: Record<string, unknown>;
  /** Its sitemap.xml `<url>` ("" when the sitemap lists nothing, e.g. site-wide noindex). */
  sitemap: string;
  /** Its llms.txt line ("" when llms.txt lists nothing). */
  llms: string;
}

/**
 * The scheduled posts for server.js, with the sitemap.xml / llms.txt entries the generators
 * above would give them, so a released post is listed exactly like a published one. `posts`
 * are public-field posts (the bundle's shape).
 */
export function scheduledBlogServerEntries(
  pageData: Record<string, unknown>,
  posts: Array<Record<string, unknown>>,
  siteConfig: { canonicalUrl?: string } = {},
): ScheduledBlogEntry[] {
  const domain = normalizeSiteBaseUrl(siteConfig.canonicalUrl ?? (pageData.canonical_url as string | undefined));
  const listed = pageData.robots_index !== false;
  return posts
    .filter((post) => typeof post.slug === "string" && post.slug !== "")
    .map((post) => ({
      slug: post.slug as string,
      at: Date.parse(String(post.published_at)),
      post,
      sitemap: listed && domain ? sitemapUrlXml(blogPostSitemapUrl(domain, post)) : "",
      llms: listed ? blogPostLlmsLine(domain, post) : "",
    }))
    .filter((entry) => Number.isFinite(entry.at));
}

// ── JSON-LD ───────────────────────────────────────────────────────────────────

// Business-type selector value → schema.org @type. Duplicated from
// BUSINESS_TYPE_TO_SCHEMA in src/lib/public/schema-org.ts because the worker tsc
// can't import from src/; the copy is guarded against drift by
// server/worker/templates/__tests__/business-type-parity.test.ts. generateJsonLdSchemas
// below mirrors that module's buildSchemaOrgSchemas (org url/logo/sameAs + address,
// event gating on isEvent). This CSR-shell fallback only renders when a route fails
// to prerender; useSchemaOrg corrects it in place on hydration.
export const BUSINESS_TYPE_TO_SCHEMA: Record<string, string> = {
  organization: "Organization",
  local_business: "LocalBusiness",
  medical: "MedicalBusiness",
  physiotherapy: "Physiotherapy",
  dance_school: "DanceSchool",
  restaurant: "Restaurant",
  cafe: "CafeOrCoffeeShop",
  store: "Store",
  health_club: "HealthClub",
  beauty_salon: "BeautySalon",
  professional_service: "ProfessionalService",
  // Event type: NOT a business — the org block keeps @type "Organization" and the
  // DanceEvent block below (driven by start_date) carries the event data.
  dance_event: "DanceEvent",
};

/** Selector values that represent an Event, not a business. */
export const EVENT_BUSINESS_TYPES = new Set(["dance_event"]);

// Geo + opening-hours helpers. Duplicated from src/lib/public/schema-org.ts (worker tsc
// can't import from src/); behaviour must stay identical — see schema-org.test.ts and
// json-ld-field-parity.test.ts.
const OPENING_HOURS_DAYS = [
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
] as const;
const OPENING_HOURS_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** Parse a string/number coordinate within +-limit to a finite number, else null (mirror of schema-org.ts parseCoordinate). */
function parseCoordinate(value: unknown, limit: number): number | null {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value.trim().replace(",", "."))
        : Number.NaN;
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

/** schema.org GeoCoordinates, only when BOTH coordinates are valid (mirror of schema-org.ts buildGeo). */
function buildGeo(latitude: unknown, longitude: unknown): Record<string, unknown> | null {
  const lat = parseCoordinate(latitude, 90);
  const lng = parseCoordinate(longitude, 180);
  if (lat === null || lng === null) return null;
  return { "@type": "GeoCoordinates", latitude: lat, longitude: lng };
}

/** OpeningHoursSpecification[] from valid business_opening_hours rows, null when none survive (mirror of schema-org.ts buildOpeningHours). */
function buildOpeningHours(rows: unknown): Array<Record<string, unknown>> | null {
  if (!Array.isArray(rows)) return null;
  const specs: Array<Record<string, unknown>> = [];
  for (const row of rows as unknown[]) {
    if (typeof row !== "object" || row === null) continue;
    const { days, opens, closes } = row as { days?: unknown; opens?: unknown; closes?: unknown };
    if (typeof opens !== "string" || !OPENING_HOURS_TIME.test(opens)) continue;
    if (typeof closes !== "string" || !OPENING_HOURS_TIME.test(closes)) continue;
    const validDays = OPENING_HOURS_DAYS.filter(
      (d) => Array.isArray(days) && (days as unknown[]).includes(d),
    );
    if (validDays.length === 0) continue;
    specs.push({ "@type": "OpeningHoursSpecification", dayOfWeek: validDays, opens, closes });
  }
  return specs.length > 0 ? specs : null;
}

function generateJsonLdSchemas(pageData: Record<string, unknown>): string {
  const schemas: Array<Record<string, unknown>> = [];

  schemas.push({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: pageData.seo_title ?? (plainField(pageData.title) || "Website"),
    description: pageData.seo_description ?? plainField(pageData.tagline),
  });

  const businessType = pageData.business_type as string | undefined;
  const isEvent = businessType ? EVENT_BUSINESS_TYPES.has(businessType) : false;

  // PostalAddress shared by the org block and the event location — mirrors the
  // canonical builder in src/lib/public/schema-org.ts (the worker can't import it).
  const postalAddress = ((): Record<string, unknown> | null => {
    const hasStructured = Boolean(
      pageData.business_locality ||
        pageData.business_region ||
        pageData.business_postal_code ||
        pageData.business_country,
    );
    if (!pageData.business_address && !hasStructured) return null;
    const address: Record<string, unknown> = { "@type": "PostalAddress" };
    if (pageData.business_address) address.streetAddress = pageData.business_address;
    if (pageData.business_locality) address.addressLocality = pageData.business_locality;
    if (pageData.business_region) address.addressRegion = pageData.business_region;
    if (pageData.business_postal_code) address.postalCode = pageData.business_postal_code;
    if (pageData.business_country) address.addressCountry = pageData.business_country;
    return address;
  })();

  // The owner types the website by hand ("www.example.com"); schema.org wants an
  // absolute URL (path, query and fragment kept).
  const website = normalizeWebsiteUrl(toStr(pageData.business_website)) || undefined;

  // Only emit an absolute logo URL — a relative `/media/...` value is not a valid
  // schema.org image reference.
  const logo = typeof pageData.logo === "string" && /^https?:\/\//i.test(pageData.logo)
    ? pageData.logo
    : undefined;

  if (pageData.business_name) {
    const orgSchema: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": businessType && !isEvent
        ? BUSINESS_TYPE_TO_SCHEMA[businessType] ?? "Organization"
        : "Organization",
      name: pageData.business_name,
    };
    if (pageData.business_description ?? pageData.seo_description) {
      orgSchema.description = pageData.business_description ?? pageData.seo_description;
    }
    if (website) orgSchema.url = website;
    if (logo) orgSchema.logo = logo;
    if (pageData.business_email) orgSchema.email = pageData.business_email;
    if (pageData.business_phone) orgSchema.telephone = pageData.business_phone;
    if (postalAddress) orgSchema.address = postalAddress;
    // Geo + opening hours: business (non-event) block only — mirrors schema-org.ts.
    const geo = isEvent ? null : buildGeo(pageData.business_latitude, pageData.business_longitude);
    if (geo) orgSchema.geo = geo;
    const openingHours = isEvent ? null : buildOpeningHours(pageData.business_opening_hours);
    if (openingHours) orgSchema.openingHoursSpecification = openingHours;
    // Tolerant social_links → sameAs (mirrors schema-org.ts): exported page JSON is
    // never Zod-parsed, so drop non-array / non-object / url-less entries, and
    // "email" links (an address, not a profile URL).
    const rawSocialLinks: unknown = pageData.social_links;
    const socialUrls = (Array.isArray(rawSocialLinks) ? rawSocialLinks : [])
      .map((link) => (typeof link === "object" && link !== null && (link as { platform?: unknown }).platform !== "email"
        ? (link as { url?: unknown }).url
        : undefined))
      .filter((url): url is string => typeof url === "string" && url.length > 0);
    if (socialUrls.length > 0) orgSchema.sameAs = socialUrls;
    schemas.push(orgSchema);
  }

  // DanceEvent — only when an event business type is chosen AND a start date is
  // set (mirrors schema-org.ts). Previously this fired on `start_date` alone, so a
  // non-event page that happened to carry a start date emitted a spurious event.
  if (isEvent && pageData.start_date) {
    const eventSchema: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": businessType ? BUSINESS_TYPE_TO_SCHEMA[businessType] ?? "DanceEvent" : "DanceEvent",
      name: pageData.business_name ?? pageData.seo_title ?? plainField(pageData.title),
      startDate: pageData.start_date,
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    };
    if (pageData.end_date) eventSchema.endDate = pageData.end_date;
    const eventDescription =
      toStr(pageData.business_description ?? pageData.seo_description) || plainField(pageData.tagline);
    if (eventDescription) eventSchema.description = eventDescription;
    if (website) eventSchema.url = website;
    if (logo) eventSchema.image = logo;
    if (pageData.location_text || postalAddress) {
      const place: Record<string, unknown> = { "@type": "Place" };
      if (pageData.location_text) place.name = pageData.location_text;
      if (postalAddress) place.address = postalAddress;
      eventSchema.location = place;
    }
    schemas.push(eventSchema);
  }

  // `data-schema-org="true"` so the client `useSchemaOrg` hook updates this script
  // in place (rather than appending a duplicate) if the page falls back to CSR.
  const json = serializeJsonLd(schemas);
  return `<script type="application/ld+json" data-schema-org="true">${json}</script>`;
}

// ── Crawler noscript fallback ─────────────────────────────────────────────────

function toStr(val: unknown, fallback = ""): string {
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  return fallback;
}

/** A rich-text page field (hero title, tagline) as plain text for head tags and JSON-LD. */
function plainField(val: unknown): string {
  return toPlainText(toStr(val));
}

function generateCrawlerFallback(pageData: Record<string, unknown>): string {
  const childPages = (pageData.child_pages ?? []) as Array<{ slug: string; label: string; noindex?: boolean }>;
  // Title and tagline are rich text (`<p>…</p>`): escaping the raw HTML showed the tags
  // as visible text to crawlers, so reduce them to plain text first.
  const title = escapeHtml(plainField(pageData.title));
  const tagline = escapeHtml(plainField(pageData.tagline));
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
          <p><strong>${title}</strong></p>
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

/** Per-export facts the installed app reads at runtime as `window.__SDC_APP__` (src/hooks/public/use-live-scores.ts). */
export interface AppBuildInfo {
  /** Same id as /version.json and the service-worker cache. */
  buildId: string;
  /** Epoch ms of the export; live scores older than this lose to the baked points. */
  builtAt: number;
  /**
   * server.js answers /api/live-scores: Teams & scores ready AND either a valid festival
   * app backend (it reads the project's live_scores tables) or R2 (it proxies the
   * media-CDN copy).
   */
  liveScores: boolean;
}

/**
 * Takes a sign-in link's one-time token (`#sdc-login=<token hash>`, attendee Accounts) out of the
 * address bar BEFORE anything else in the head runs: the PostHog snippet records
 * `$current_url` at init, and a consented Meta / GA4 page view can fire before the app's account
 * chunk loads. The fragment is handed to the app in a window variable instead (`__sdcLoginHash`,
 * read once by `takeLoginLinkToken` in src/lib/public/attendee-account.ts); the account sheet still
 * asks before it verifies anything. Inline and CSP-free like the rest of the head; the parameter and
 * the variable are pinned by src/lib/public/__tests__/sign-in-link.parity.test.ts.
 */
const LOGIN_LINK_STRIP_JS = `(function () {
        try {
          var hash = location.hash;
          if (hash.indexOf("sdc-login=") < 0) return;
          window.__sdcLoginHash = hash;
          history.replaceState(history.state, "", location.pathname + location.search);
        } catch (e) {}
      })();`;

/** Where and as which page the published site reports page views (Analytics tab → Visitors). */
export interface VisitStatsConfig {
  /** The stats service's beacon endpoint (POST /hit, server/stats/app.ts). */
  endpoint: string;
  pageId: string;
}

/**
 * The page-view beacon (the stats service counts it: server/stats/app.ts). Cookieless: it stores
 * nothing in the browser and sends only the path, the referring site's origin and
 * utm_source on the first view of a visit, the browser language and whether the screen
 * is touch. One beacon per page load and per in-site navigation (history.pushState /
 * replaceState / popstate, which is how the client router moves); the same path twice in
 * a row is one view. The staff screen (/manage) is not counted. sendBeacon sends text/plain,
 * so there is no CORS preflight, and it survives the page being closed.
 */
const VISIT_STATS_JS = `(function () {
        var c = window.__SDC_STATS__, nav = navigator;
        if (!c || !nav.sendBeacon || nav.webdriver) return;
        var last = "", first = true;
        function send() {
          var path = location.pathname;
          if (path === last) return;
          last = path;
          if (/^[/]manage([/]|$)/i.test(path)) return;
          var hit = { p: c.page, u: path.slice(0, 500), n: first ? 1 : 0 };
          if (first) {
            try {
              var ref = document.referrer && new URL(document.referrer);
              if (ref && ref.host !== location.host) hit.r = ref.origin;
              var source = new URLSearchParams(location.search).get("utm_source");
              if (source) hit.s = source.slice(0, 200);
            } catch (e) {}
          }
          first = false;
          if (nav.language) hit.l = String(nav.language).slice(0, 35);
          if (nav.maxTouchPoints > 1) hit.t = 1;
          try { nav.sendBeacon(c.url, JSON.stringify(hit)); } catch (e) {}
        }
        ["pushState", "replaceState"].forEach(function (name) {
          var original = history[name];
          history[name] = function () {
            var result = original.apply(this, arguments);
            setTimeout(send, 0);
            return result;
          };
        });
        window.addEventListener("popstate", function () { setTimeout(send, 0); });
        send();
        // A tap on a link that leaves the site (e.g. an Instagram button) is counted as a
        // "click" to its destination — origin + path, never the query. Capture phase and
        // composedPath(), so links inside shadow-DOM buttons count too.
        document.addEventListener("click", function (event) {
          if (/^[/]manage([/]|$)/i.test(location.pathname)) return;
          var path = event.composedPath ? event.composedPath() : [event.target];
          for (var i = 0; i < path.length; i++) {
            var el = path[i];
            if (!el || el.tagName !== "A" || !el.href) continue;
            try {
              var to = new URL(el.href, location.href);
              if ((to.protocol === "http:" || to.protocol === "https:") && to.host !== location.host) {
                nav.sendBeacon(c.url, JSON.stringify({ p: c.page, k: (to.origin + to.pathname).slice(0, 500) }));
              }
            } catch (e) {}
            return;
          }
        }, true);
      })();`;

/**
 * Keeps an installed app current. Phones resume a backgrounded app without reloading
 * it, so a new publish would otherwise stay invisible until the OS kills the app.
 * Whenever the app returns to the foreground it asks the browser to re-check sw.js and
 * fetches /version.json; on a newer build it reloads straight away (the user is just
 * reopening the app). While it stays open it re-checks every 2 minutes but only reloads
 * once the user has been idle for a minute, and at most once per build (a weak network
 * may keep serving the cached page — no reload loop).
 */
const APP_UPDATE_CHECK_JS = `(function () {
        var build = window.__SDC_APP__.build, checkedAt = 0, touchedAt = Date.now();
        function check(onResume) {
          if (Date.now() - checkedAt < 15000) return;
          checkedAt = Date.now();
          if ("serviceWorker" in navigator) {
            navigator.serviceWorker.getRegistration().then(function (r) { if (r) return r.update(); }).catch(function () {});
          }
          fetch("/version.json", { cache: "no-store" })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (v) {
              if (!v || !v.build || v.build === build) return;
              var tried = null;
              try { tried = sessionStorage.getItem("sdc:reloaded-for"); sessionStorage.setItem("sdc:reloaded-for", v.build); } catch (e) {}
              if (onResume || (tried !== v.build && Date.now() - touchedAt > 60000)) location.reload();
            })
            .catch(function () {});
        }
        document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") check(true); });
        window.addEventListener("pageshow", function (e) { if (e.persisted) check(true); });
        ["pointerdown", "keydown", "scroll"].forEach(function (type) {
          window.addEventListener(type, function () { touchedAt = Date.now(); }, { capture: true, passive: true });
        });
        setInterval(function () { if (document.visibilityState === "visible") check(false); }, 120000);
      })();`;

export function generateIndexHtml(
  pageData: Record<string, unknown>,
  siteConfig: { canonicalUrl?: string; favicon?: string; ogImage?: string } = {},
  appBuild?: AppBuildInfo,
  visitStats?: VisitStatsConfig,
): string {
  const title = plainField(pageData.home_seo_title) || plainField(pageData.title) || "Website";
  const description = toStr(pageData.seo_description, plainField(pageData.tagline));
  const ogTitle = toStr(pageData.og_title, title);
  const ogDescription = toStr(pageData.og_description, description);
  const ogImage = siteConfig.ogImage ?? toStr(pageData.seo_image);
  // Favicon fallback chain so the exported <head> always points at a real, shipped
  // asset: an explicit favicon → the site's own logo → the bundled SDC favicon.
  // (Empty falls through normalizeFaviconPath's /branding/sdc-favicon.png default.)
  // Shared with buildFaviconIcoFile so /favicon.ico matches this <link>.
  const favicon = normalizeFaviconPath(resolveRawFavicon(pageData, siteConfig));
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
  );

  // App mode: installable-app tags (manifest + iOS standalone meta) and the offline
  // service worker registration. The files themselves come from pwa-assets.ts.
  // Kept OUTSIDE the ROUTE_HEAD region so per-route prerendering never strips them.
  const isApp = pageData.app_mode === true;
  // Theme colour + iOS home-screen title from the one app identity rule
  // (server/shared/app-identity.ts): the same values as the manifest and the app.
  const appIdentity = resolveAppIdentity(pageData);
  const appThemeColor = isApp ? appIdentity.themeColor : cssBg;
  const appShortName = appIdentity.shortName;
  // Install banner (App mode setting, on unless switched off; mirror of resolveAppConfig): keep
  // Chrome's install event, which can fire before React loads, for AppInstallBanner.
  const installBannerOn = isApp && pageData.app_install_banner !== false;
  const appHead = isApp
    ? `
    <!-- App mode: a sign-in link's token leaves the address bar before any analytics runs -->
    <script>${LOGIN_LINK_STRIP_JS}</script>
    <!-- App mode: installable on phones -->
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="${escapeHtml(appShortName)}" />
    <script>
      if ("serviceWorker" in navigator) {
        window.addEventListener("load", function () { navigator.serviceWorker.register("/sw.js").catch(function () {}); });
      }${installBannerOn ? `
      window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); window.__sdcInstallPrompt = e; });
      window.addEventListener("appinstalled", function () { window.__sdcInstallPrompt = undefined; });` : ""}${appBuild ? `
      window.__SDC_APP__ = ${serializeJsonLd({ build: appBuild.buildId, builtAt: appBuild.builtAt, liveScores: appBuild.liveScores })};
      ${APP_UPDATE_CHECK_JS}` : ""}
    </script>`
    : "";

  // Kept OUTSIDE the ROUTE_HEAD region (like appHead) so every prerendered route counts.
  const visitStatsHead = visitStats
    ? `
    <!-- Visitor statistics: cookieless page-view counter (no cookies, nothing stored) -->
    <script>
      window.__SDC_STATS__ = ${serializeJsonLd({ url: visitStats.endpoint, page: visitStats.pageId })};
      ${VISIT_STATS_JS}
    </script>`
    : "";

  return `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="${escapeHtml(faviconType)}" href="${escapeHtml(favicon)}" />
    <meta name="theme-color" content="${escapeHtml(appThemeColor)}" />
    <style>html,body{background-color:${escapeHtml(cssBg)};}</style>
${ticketTailorHead}${appHead}${visitStatsHead}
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
        var base = ${serializeJsonLd(canonicalBase)};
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

export function generateAppTsx(pageData: Record<string, unknown>, hasBlog: boolean, hasManage = false, hasPodium = false): string {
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
${hasManage || hasPodium ? 'import { lazyWithReload } from "@/lib/lazy-with-reload";\n' : ""}import { ScrollManager } from "@/components/public/ScrollManager";
import { SiteNavigateProvider } from "@/components/public/SiteNavigateContext";
import { AuthorScriptsProvider, RUN_AUTHOR_SCRIPTS } from "@/components/public/AuthorScriptsContext";
import { BlogPostsProvider } from "@/components/public/blog/BlogPostsContext";
import { blogPosts, hasScheduledBlogPosts } from "@/data/blogData";
import { useSiteBlogPosts } from "@/lib/public/released-blog-posts";
import { PageTransition } from "@/components/public/PageTransition";
import { t as uiString } from "@/lib/public/ui-strings";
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
    /Importing a module script failed/i.test(msg) ||
    /Unable to preload CSS/i.test(msg)
  );
}

${hasManage ? `// The organizer screen is its own chunk: attendees never download it. Prerender waits for it;
// on the client its Suspense keeps the prerendered HTML until the chunk is in.
const Manage = lazyWithReload(() => import("@/pages/Manage"));

` : ""}${hasPodium ? `// The big-screen podium reveal is its own chunk too (only the ceremony laptop loads it).
const Podium = lazyWithReload(() => import("@/pages/Podium"));

` : ""}// Stale-chunk recovery: the same snippet as main.tsx (STALE_CHUNK_RECOVERY in scaffold.ts).
${STALE_CHUNK_RECOVERY}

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
    // Recoverable stale-chunk failure → reload to pick up the fresh chunk set. When the guard
    // refuses (a reload in the last 10 s, or sessionStorage unreadable) no reload is coming:
    // show the error screen with its Refresh button instead of leaving the page blank.
    if (isChunkLoadError(error) && !recoverFromStaleChunk()) this.setState({ isChunkError: false });
  }

  render() {
    if (this.state.hasError) {
      // Chunk-load error: a guarded reload is in flight — render nothing rather than
      // flash (and let Google index) an error screen over the good prerendered page.
      if (this.state.isChunkError) return null;
      // Genuine app error: a minimal user-facing fallback. NEVER render the raw error
      // message/stack — it leaks internals and gets indexed by crawlers. It sits outside the
      // page's language provider, so it speaks the language baked into <html lang>.
      const lang = typeof document !== "undefined" ? document.documentElement.lang : "en";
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
            <h1 style={{ fontSize: "22px", marginBottom: "12px" }}>{uiString("chromeErrorTitle", lang)}</h1>
            <p style={{ opacity: 0.8, marginBottom: "20px" }}>
              {uiString("chromeErrorBody", lang)}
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
              {uiString("chromeErrorRefresh", lang)}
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
  // The bundled posts plus the scheduled ones whose time has come (released-blog-posts.ts).
  const posts = useSiteBlogPosts(blogPosts, hasScheduledBlogPosts);
  // The exported site is the ONLY place page-author Script/Shortcode JavaScript
  // runs: it has its own origin. Every other render of these components (editor
  // preview, editor-hosted routes) is inert by default (re-audit R3-H1).
  return (
    <ErrorBoundary>
      <AuthorScriptsProvider value={RUN_AUTHOR_SCRIPTS}>
        <SiteNavigateProvider value={navigate}>
          <BlogPostsProvider value={posts}>
            <ScrollManager />
            <PageTransition durationMs={${transitionMs}}>
              <Routes>
                <Route path="/" element={<Index />} />
  ${hasManage ? '            <Route path="/manage" element={<React.Suspense fallback={null}><Manage /></React.Suspense>} />' : ""}
  ${hasPodium ? '            <Route path="/podium" element={<React.Suspense fallback={null}><Podium /></React.Suspense>} />' : ""}
                <Route path="/:slug" element={<SectionPage />} />
  ${hasBlog ? '            <Route path="/blog" element={<Blog />} />\n            <Route path="/blog/:slug" element={<BlogPost />} />' : ""}
                <Route path="*" element={<NotFound />} />
              </Routes>
            </PageTransition>
            <Toaster />
          </BlogPostsProvider>
        </SiteNavigateProvider>
      </AuthorScriptsProvider>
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

/**
 * The management screen (`/manage`, app backend only): organizers sign in and scan
 * wristbands. Prerendered as a neutral shell (ManageApp renders nothing session-bound
 * before mount) so cold loads at the venue get HTML at once; server.js serves the
 * prerendered dist/manage/index.html like any other route.
 */
export const MANAGE_PAGE = `import { pageData } from "@/data/pageData";
import { ManageApp } from "@/components/public/manage/ManageApp";

export default function Manage() {
  return <ManageApp page={pageData} />;
}`;

/**
 * The big-screen podium reveal (`/podium`, Teams & scores on): a bookmarkable URL for
 * the ceremony laptop — the top-three podium with an animated reveal, on the real live
 * totals (`/api/live-scores`), no /manage sign-in. Prerendered as a neutral shell
 * (PublicPodium renders the baked teams before mount, then applies live scores) so a
 * cold load has HTML at once; server.js serves dist/podium/index.html like any route.
 */
export const PODIUM_PAGE = `import { pageData } from "@/data/pageData";
import { PublicPodium } from "@/components/public/PublicPodium";

export default function Podium() {
  return <PublicPodium page={pageData} />;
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

// This is emitted source for the exported customer site, NOT compiled by this repo's
// tsc — do not refactor its `as any`/syntax as if it were live code here.
export const BLOG_PAGE = `import { SectionPagePreview } from "@/components/public/SectionPagePreview";
import { pageData } from "@/data/pageData";
import { useBlogPosts } from "@/components/public/blog/BlogPostsContext";
import { BlogIndexContent } from "@/components/public/blog/BlogIndexContent";
import { buildNavbarProps } from "@/lib/public/navbar-config";
import { formatBlogDate, publishedBlogPostsNewestFirst } from "@/lib/public/blog-posts";
import { NavigationHeader } from "@/components/public/navigation/NavigationHeader";
import { FooterSection } from "@/components/public/FooterSection";
import { CookieConsent } from "@/components/public/CookieConsent";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";
import { toCSS } from "@/lib/colors";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { useStyleSettings } from "@/hooks/public/use-style-settings";
import { useDocumentHead } from "@/hooks/public/use-document-head";

export default function Blog() {
  const landing = pageData.sections?.find((section) => section.show && section.page_slug === "blog" &&
    (section.navigation_mode === "page" || (section.navigation_mode === "hidden" && section.hidden_location === "page")));
  return landing ? <SectionPagePreview page={pageData} slug="blog" /> : <DefaultBlog />;
}

function DefaultBlog() {
  // App's BlogPostsProvider: the bundled posts plus released scheduled ones.
  const blogPosts = useBlogPosts() ?? [];
  const colors = useEffectiveColors(pageData);
  const styles = useStyleSettings(pageData);

  const canonicalBase = (pageData as any).canonical_url?.replace(/\\/+$/, '');
  useDocumentHead({
    title: pageData.title ? "Blog - " + pageData.title : "Blog",
    description: pageData.seo_description || "Read our latest blog posts",
    ogTitle: pageData.title ? "Blog - " + pageData.title : "Blog",
    ogDescription: pageData.seo_description || "Read our latest blog posts",
    canonicalUrl: canonicalBase ? canonicalBase + '/blog' : undefined,
    robotsIndex: pageData.robots_index,
    robotsFollow: pageData.robots_follow,
    fontHeading: styles.fontHeading,
    fontBody: styles.fontBody,
  });

  // Site language, UTC-pinned (prerender/hydration parity) — see blog-posts.ts.
  const formatDate = (dateString: string | null) =>
    formatBlogDate(dateString, (pageData as any).default_language || "en");

  return (
    <div style={{ backgroundColor: colors.background, minHeight: "100vh" }}>
      <NavigationHeader
        logo={colors.logo}
        logoAlt={(pageData as any).logo_alt}
        sections={pageData.sections || []}
        backgroundColor={colors.background}
        textColor={colors.text}
        primaryColor={colors.primary}
        {...buildNavbarProps(pageData as any)}
      />
      <main className="pt-16">
        <BlogIndexContent
          posts={publishedBlogPostsNewestFirst(blogPosts)}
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

// This is emitted source for the exported customer site, NOT compiled by this repo's
// tsc — do not refactor its `as any`/syntax as if it were live code here.
export const BLOG_POST_PAGE = `import { useEffect } from "react";
import { useParams } from "react-router";
import { pageData } from "@/data/pageData";
import { useBlogPosts } from "@/components/public/blog/BlogPostsContext";
import { BlogPostContent } from "@/components/public/blog/BlogPostContent";
import { buildNavbarProps } from "@/lib/public/navbar-config";
import { formatBlogDate } from "@/lib/public/blog-posts";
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
import { buildFloatingCtaProps } from "@/lib/public/cta-props";
import { buildBlogPostTitle } from "@/lib/public/blog-post-title";
import { buildBlogPostSchema } from "@/lib/public/blog-post-schema";
import NotFound from "./NotFound";

export default function BlogPost() {
  const { slug } = useParams<{ slug: string }>();
  const colors = useEffectiveColors(pageData);
  const styles = useStyleSettings(pageData);
  const { handleBottomCTA, handleFloatingCTA } = useCTAHandlers({ page: pageData as any, isPreview: false });
  // The floating button every other page shows (label, link, style, animation, icon):
  // the shared builder, never a local copy of its props.
  const floatingCtaProps = buildFloatingCtaProps(pageData as any, colors, styles);

  // App's BlogPostsProvider: the bundled posts plus released scheduled ones.
  const post = (useBlogPosts() ?? []).find(p => p.slug === slug);

  const canonicalBase = (pageData as any).canonical_url?.replace(/\\/+$/, '');
  useDocumentHead({
    // Shared with the baked export head (route-head.ts) — see buildBlogPostTitle.
    title: post ? buildBlogPostTitle(post, pageData as any) : undefined,
    description: post?.seo_description || post?.excerpt,
    canonicalUrl: (canonicalBase && post) ? canonicalBase + '/blog/' + post.slug : undefined,
    fontHeading: styles.fontHeading,
    fontBody: styles.fontBody,
  });

  // Site language, UTC-pinned (prerender/hydration parity) — see blog-posts.ts.
  const formatDate = (dateString: string | null) =>
    formatBlogDate(dateString, (pageData as any).default_language || "en");

  useEffect(() => {
    if (!post) return;
    // Shared with the baked export head (route-head.ts) — see buildBlogPostSchema.
    const cleanSchema = buildBlogPostSchema(post, getSiteBaseUrl());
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
        {...buildNavbarProps(pageData as any)}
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
          page={pageData as any}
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
      {(pageData as any).show_floating_cta && (pageData as any).floating_cta_all_pages && floatingCtaProps.label && (
        <FloatingCTA {...floatingCtaProps} onCTAClick={handleFloatingCTA} />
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
