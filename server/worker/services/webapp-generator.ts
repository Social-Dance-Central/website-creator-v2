/**
 * @file server/worker/services/webapp-generator.ts
 * @description Core logic for generating a complete Vite webapp from page data
 *
 * Ported from the v1 editor (`Social-Dance-Central/website-creator`, `server/lib/webapp-generator.ts`).
 */

import { join } from "node:path";
import { readFileSync, existsSync } from "node:fs";
import type { GenerateWebappInput, GenerateWebappOutput, InMemoryFile, DiskFile } from "../../shared/types.js";
import { getLogger } from "../../shared/logger.js";
import { env } from "../config/env.js";
import { EXPORT_MANIFEST } from "../config/export-manifest.js";
import {
  collectPublicComponentFiles,
  collectUIComponentFiles,
  pruneUnreachableUiComponents,
  collectLibFiles,
  collectRootLibFiles,
  collectSharedRegistryFiles,
  collectSchemaFiles,
  collectConstantFiles,
  collectSharedComponentFiles,
  collectHookFiles,
  collectTypeFiles,
  collectStaticAssets,
  collectFontAssets,
} from "./file-collector.js";
import { embedMedia } from "./media-embedder.js";
import { buildFaviconIcoFile } from "./favicon-asset.js";
import { buildPwaFiles } from "./pwa-assets.js";
import { PUBLIC_PAGE_FIELDS } from "./public-page-fields.js";
import { withPublicBlogFields } from "./public-blog-fields.js";
import { buildReminderPlan } from "../../shared/reminder-plan.js";
import { hiddenPageSectionIds, type PageVisibilitySection } from "../../shared/page-visibility.js";
import { mediaPublicUrlForKey } from "../../shared/r2-media.js";
import { liveScoresKeyForPage } from "../../shared/media-keys.js";
import { APP_BACKEND_TABLES, EXPECTED_APP_SCHEMA_VERSION, resolveAppBackendConfig } from "../../shared/app-backend.js";
import { resolveAppPlugins } from "../../shared/app-plugins.js";
import { parseTicketDbUrl } from "../../shared/ticket-store.js";
import { collectTicketStores } from "./ticket-stores.js";
import {
  PACKAGE_JSON,
  PACKAGE_LOCK_JSON,
  EXPORT_DOCKERFILE,
  EXPORT_RAILWAY_IAC,
  VITE_CONFIG,
  TSCONFIG,
  TSCONFIG_NODE,
  generateServerJs,
  canonicalHostFromUrl,
  staffHostFromUrl,
  MAIN_TSX,
  ENTRY_SERVER_TSX,
  PRERENDER_MJS,
  SITE_CONFIG,
  generateIndexHtml,
  generateAppTsx,
  generateSitemapXml,
  generateRobotsTxt,
  generateLlmsTxt,
  INDEX_PAGE,
  SECTION_PAGE,
  NOT_FOUND_PAGE,
  MANAGE_PAGE,
  PODIUM_PAGE,
  BLOG_PAGE,
  BLOG_POST_PAGE,
  profilePageConfig,
  type VisitStatsConfig,
  scheduledBlogServerEntries,
} from "../templates/scaffold.js";
import { splitScheduledBlogRows } from "../../shared/blog-order.js";
import { withClassSnapshots } from "./class-snapshots.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

function getProjectRoot(): string {
  return process.cwd();
}

/**
 * Recursively sanitize data for export — convert null → undefined,
 * remove undefined entries from objects.
 */
export function sanitizeForExport(obj: unknown): unknown {
  if (obj === null) return undefined;
  if (Array.isArray(obj)) return obj.map(sanitizeForExport);
  if (typeof obj === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      const sanitized = sanitizeForExport(value);
      if (sanitized !== undefined) {
        result[key] = sanitized;
      }
    }
    return result;
  }
  return obj;
}

/**
 * The page data without its hidden pages: each hidden page node, the pages nested
 * under it and the sections placed on them leave the sections array and every
 * language's section translations, so nothing on a hidden page reaches the site.
 * Returns `pageData` itself when no page is hidden.
 */
export function withoutHiddenPages(pageData: Record<string, unknown>): Record<string, unknown> {
  const sections = pageData.sections;
  if (!Array.isArray(sections)) return pageData;
  const hidden = hiddenPageSectionIds(
    (sections as Array<Record<string, unknown>>).filter(
      (s): s is Record<string, unknown> & PageVisibilitySection => typeof s.id === "string",
    ),
  );
  if (hidden.size === 0) return pageData;
  getLogger().info({ count: hidden.size }, "leaving hidden pages out of the export");

  const out: Record<string, unknown> = {
    ...pageData,
    sections: (sections as Array<Record<string, unknown>>).filter((s) => !hidden.has(s.id as string)),
  };
  const translations = pageData.translations;
  if (translations && typeof translations === "object" && !Array.isArray(translations)) {
    out.translations = Object.fromEntries(
      Object.entries(translations as Record<string, unknown>).map(([language, translation]) => {
        if (!translation || typeof translation !== "object" || Array.isArray(translation)) {
          return [language, translation];
        }
        const translated = (translation as Record<string, unknown>).sections;
        if (!translated || typeof translated !== "object" || Array.isArray(translated)) {
          return [language, translation];
        }
        return [language, {
          ...translation,
          sections: Object.fromEntries(
            Object.entries(translated as Record<string, unknown>).filter(([id]) => !hidden.has(id)),
          ),
        }];
      }),
    );
  }
  return out;
}

/**
 * Extract child pages from sections with navigation_mode === 'page' or
 * navigation_mode === 'hidden' with hidden_location === 'page'.
 */
export function extractChildPages(
  pageData: Record<string, unknown>,
): Array<{ slug: string; title: string; label: string; noindex: boolean; section: unknown }> {
  getLogger().info("starting child page extraction");

  const sections = pageData.sections as Array<Record<string, unknown>> | undefined;

  if (!sections) {
    getLogger().info("no sections array found");
    return [];
  }

  getLogger().info({ sectionCount: sections.length }, "total sections");

  const childPages = sections
    .filter(
      (s) =>
        (s.navigation_mode === "page" ||
          (s.navigation_mode === "hidden" && s.hidden_location === "page")) &&
        s.page_slug &&
        s.show !== false,
    )
    .map((section) => {
      const contentTitle = (section.content as Record<string, unknown> | undefined)?.title;
      const rawTitle =
        typeof section.label === "string" ? section.label :
        typeof contentTitle === "string" ? contentTitle :
        "Page";
      const title = rawTitle;
      // Only honor the per-page noindex when Advanced SEO is enabled. Mirrors
      // isAdvancedSeoEnabled() in src/lib/public/subpage-head.ts (kept inline here
      // because the worker runtime does not import from the client `src/` tree).
      const content = section.content as Record<string, unknown> | undefined;
      const advancedSeo =
        typeof content?.advanced_seo === "boolean"
          ? content.advanced_seo
          : Boolean(content?.seo_title || content?.seo_description || content?.noindex);
      const noindex = advancedSeo && content?.noindex === true;
      return {
        slug: String(section.page_slug),
        title,
        label: title,
        noindex,
        section,
      };
    });

  getLogger().info(
    { slugs: childPages.map((p) => p.slug) },
    "extracted child pages",
  );

  return childPages;
}

/**
 * Collect the site's configured form-notification recipients — one per form section's
 * `content.notificationEmail`. Baked into the exported server.js as an allowlist so the
 * submit-form handler only ever sends to an address the site owner configured (closing the
 * open-relay hole). Includes per-language overrides for each form section because the public
 * renderer merges translated section content before submitting. Normalized
 * (trimmed/lowercased) and deduped; child-page sections are already part of the sections array.
 *
 * NOTE: unlike `formConfigs` in generateWebappBundle (which filters to `show !== false`
 * because those become the live server.js form endpoints), this intentionally does NOT
 * filter out hidden forms — a hidden form's configured recipient still ends up in the
 * allowlist even though no endpoint is mounted for it. That's harmless (an unused allowlist
 * entry, not an extra endpoint) and keeps the allowlist stable if a form is toggled back on
 * without redeploying; if that ever changes, apply the same `show !== false` filter here.
 */
export function extractFormRecipients(pageData: Record<string, unknown>): string[] {
  const sections = pageData.sections as Array<Record<string, unknown>> | undefined;
  if (!Array.isArray(sections)) return [];

  const recipients = new Set<string>();
  const formSectionIds = new Set<string>();
  const addRecipient = (value: unknown) => {
    if (typeof value === "string" && value.trim()) {
      recipients.add(value.trim().toLowerCase());
    }
  };

  for (const section of sections) {
    if (section.type !== "form") continue;
    const sectionId = section.id;
    if (typeof sectionId === "string" || typeof sectionId === "number") {
      formSectionIds.add(sectionId.toString());
    }
    const content = section.content as Record<string, unknown> | undefined;
    addRecipient(content?.notificationEmail);
  }

  const translations = pageData.translations;
  if (translations && typeof translations === "object" && !Array.isArray(translations)) {
    for (const translation of Object.values(translations)) {
      if (!translation || typeof translation !== "object" || Array.isArray(translation)) continue;
      const translatedSections = (translation as Record<string, unknown>).sections;
      if (!translatedSections || typeof translatedSections !== "object" || Array.isArray(translatedSections)) {
        continue;
      }
      for (const [sectionId, translatedSection] of Object.entries(translatedSections)) {
        if (!formSectionIds.has(sectionId) || !translatedSection || typeof translatedSection !== "object") {
          continue;
        }
        const content = (translatedSection as Record<string, unknown>).content;
        if (content && typeof content === "object" && !Array.isArray(content)) {
          addRecipient((content as Record<string, unknown>).notificationEmail);
        }
      }
    }
  }

  return Array.from(recipients);
}

// ── Data file generators ──────────────────────────────────────────────────────

/** Recursively rebuilds arrays/objects so the result shares no references with `value`. */
function deepClone(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => deepClone(item));
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      result[key] = deepClone(val);
    }
    return result;
  }
  return value;
}

/** Returns `content` with the submit-only fields (recipient email, email subject)
 * omitted — resolved server-side instead, from server.js's own
 * ALLOWED_RECIPIENTS/FORM_CONFIGS (see extractFormRecipients above). Non-mutating:
 * rebuilds a new object rather than deleting keys in place. */
function stripSubmitOnlyFields(content: unknown): unknown {
  if (!content || typeof content !== "object" || Array.isArray(content)) return content;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(content as Record<string, unknown>)) {
    if (key === "notificationEmail" || key === "emailSubject") continue;
    result[key] = value;
  }
  return result;
}

/**
 * Deep-clone `pageData` and strip submit-only form config (recipient email,
 * email subject) from every form section's `content` — including per-language
 * translation overrides and the raw section copies carried on `child_pages` —
 * before it is serialized into the PUBLIC client bundle (src/data/pageData.ts).
 * The client only ever needs to POST `{ sectionId, formData }`; the server
 * resolves the recipient from server.js's own ALLOWED_RECIPIENTS/FORM_CONFIGS
 * (built separately from the un-stripped page data, see Step 2b above).
 */
export function stripFormSubmitOnlyFields(pageData: Record<string, unknown>): Record<string, unknown> {
  const cloned = deepClone(pageData) as Record<string, unknown>;

  const sections = cloned.sections as Array<Record<string, unknown>> | undefined;
  const formSectionIds = new Set<string>();
  if (Array.isArray(sections)) {
    for (const section of sections) {
      if (section.type !== "form") continue;
      const sectionId = section.id;
      if (typeof sectionId === "string" || typeof sectionId === "number") {
        formSectionIds.add(sectionId.toString());
      }
      section.content = stripSubmitOnlyFields(section.content);
    }
  }

  const translations = cloned.translations;
  if (translations && typeof translations === "object" && !Array.isArray(translations)) {
    for (const translation of Object.values(translations)) {
      if (!translation || typeof translation !== "object" || Array.isArray(translation)) continue;
      const translatedSections = (translation as Record<string, unknown>).sections;
      if (!translatedSections || typeof translatedSections !== "object" || Array.isArray(translatedSections)) {
        continue;
      }
      for (const [sectionId, translatedSection] of Object.entries(translatedSections as Record<string, unknown>)) {
        if (!formSectionIds.has(sectionId) || !translatedSection || typeof translatedSection !== "object") {
          continue;
        }
        const translatedRecord = translatedSection as Record<string, unknown>;
        translatedRecord.content = stripSubmitOnlyFields(translatedRecord.content);
      }
    }
  }

  // child_pages carry a raw copy of their originating section (see extractChildPages);
  // strip there too in case a form section is ever extracted as a child page.
  const childPages = cloned.child_pages as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(childPages)) {
    for (const child of childPages) {
      const section = child.section as Record<string, unknown> | undefined;
      if (section && section.type === "form") {
        section.content = stripSubmitOnlyFields(section.content);
      }
    }
  }

  return cloned;
}

/** Option keys that make up a points-pool quiz's answer key (which option earns points). */
const POLL_ANSWER_KEY_FIELDS = new Set(["points", "team_bonuses"]);
/** Question keys that stay server-side: the explanation (it often gives the answer away)
 *  and a free-text answer's points. The app receives the explanation only after answering. */
const POLL_SERVER_ONLY_FIELDS = new Set(["explanation", "text_points"]);

/** A poll section's content with its server-only fields and every option's answer-key fields
 *  removed (labels and ids stay). Rebuilds new objects rather than deleting keys in place. */
function stripPollOptionWeights(content: unknown): unknown {
  if (!content || typeof content !== "object" || Array.isArray(content)) return content;
  const record: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(content as Record<string, unknown>)) {
    if (!POLL_SERVER_ONLY_FIELDS.has(key)) record[key] = value;
  }
  if (!Array.isArray(record.options)) return record;
  return {
    ...record,
    options: record.options.map((option: unknown) => {
      if (!option || typeof option !== "object" || Array.isArray(option)) return option;
      const kept: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(option as Record<string, unknown>)) {
        if (!POLL_ANSWER_KEY_FIELDS.has(key)) kept[key] = value;
      }
      return kept;
    }),
  };
}

/**
 * Deep-clone `pageData` and strip the points-pool answer key (each option's `points` and
 * `team_bonuses`, plus the question's `explanation` and free-text `text_points`) from every
 * poll section's `content` — including per-language translation
 * overrides and the raw section copies carried on `child_pages` — before it is serialized
 * into the PUBLIC client bundle (src/data/pageData.ts). A quiz's correct option is the one
 * worth points, so shipping the weights would publish the answers. The app never needs
 * them: answer_poll reads the trusted weights from the festival backend's pool_options,
 * which the editor publishes through the organizer API.
 */
export function stripPollAnswerKeys(pageData: Record<string, unknown>): Record<string, unknown> {
  const cloned = deepClone(pageData) as Record<string, unknown>;

  const pollSectionIds = new Set<string>();
  const sections = cloned.sections as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(sections)) {
    for (const section of sections) {
      if (section.type !== "poll") continue;
      if (typeof section.id === "string" || typeof section.id === "number") pollSectionIds.add(section.id.toString());
      section.content = stripPollOptionWeights(section.content);
    }
  }

  const translations = cloned.translations;
  if (translations && typeof translations === "object" && !Array.isArray(translations)) {
    for (const translation of Object.values(translations)) {
      if (!translation || typeof translation !== "object" || Array.isArray(translation)) continue;
      const translatedSections = (translation as Record<string, unknown>).sections;
      if (!translatedSections || typeof translatedSections !== "object" || Array.isArray(translatedSections)) continue;
      for (const [sectionId, translatedSection] of Object.entries(translatedSections as Record<string, unknown>)) {
        if (!pollSectionIds.has(sectionId) || !translatedSection || typeof translatedSection !== "object") continue;
        const translatedRecord = translatedSection as Record<string, unknown>;
        translatedRecord.content = stripPollOptionWeights(translatedRecord.content);
      }
    }
  }

  const childPages = cloned.child_pages as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(childPages)) {
    for (const child of childPages) {
      const section = child.section as Record<string, unknown> | undefined;
      if (section && section.type === "poll") section.content = stripPollOptionWeights(section.content);
    }
  }

  return cloned;
}

/**
 * The app-backend fields ship in the client bundle only as the validated public
 * config (resolveAppBackendConfig): a raw value that is not a Supabase URL /
 * publishable key / VAPID public key — e.g. a secret key smuggled in through a
 * full-page JSON import — is dropped instead of being published.
 */
export function withPublicAppBackendFields(pageData: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...pageData };
  delete out.app_backend_url;
  delete out.app_backend_anon_key;
  delete out.app_push_public_key;
  const config = resolveAppBackendConfig(pageData, { allowLocalDev: env.NODE_ENV !== "production" });
  if (config) {
    out.app_backend_url = config.url;
    out.app_backend_anon_key = config.anonKey;
    if (config.pushPublicKey) out.app_push_public_key = config.pushPublicKey;
  }
  return out;
}

/**
 * The page data as the PUBLIC bundle (src/data/pageData.ts) may carry it: only the
 * fields in the explicit allowlist (PUBLIC_PAGE_FIELDS, public-page-fields.ts) ship, so
 * a new private page or settings field stays out of every customer site by default
 * (owner_id, github_repo_name, version, status and other editor-only fields never ship).
 * `child_pages` shrinks to what the site's routes and 404 gate read (slug, title, label,
 * noindex) instead of a second raw copy of every child-page section (the sections
 * themselves are already in `sections`).
 */
export function withPublicPageFields(pageData: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = Object.fromEntries(
    Object.entries(pageData).filter(([key]) => PUBLIC_PAGE_FIELDS.has(key)),
  );
  if (Array.isArray(out.child_pages)) {
    out.child_pages = (out.child_pages as Array<Record<string, unknown>>).map(
      ({ slug, title, label, noindex }) => ({ slug, title, label, noindex }),
    );
  }
  return out;
}

function generatePageDataFile(pageData: Record<string, unknown>): InMemoryFile {
  const stripped = withPublicAppBackendFields(withPublicPageFields(stripPollAnswerKeys(stripFormSubmitOnlyFields(pageData))));
  const sanitized = sanitizeForExport(stripped) as Record<string, unknown>;
  const content = `// Auto-generated - do not edit
import type { Page } from "@/types";

export const pageData: Page = ${JSON.stringify(sanitized, null, 2)} as Page;
`;
  return { path: "src/data/pageData.ts", content, encoding: "utf8" };
}

/** A blog row as the site carries it. Allowlisted like pageData: the job reads whole rows (`select *`). */
function toPublicBlogPost(post: Record<string, unknown>): Record<string, unknown> {
  return sanitizeForExport(withPublicBlogFields(post)) as Record<string, unknown>;
}

/**
 * The bundled posts (live ones only). `hasScheduledBlogPosts` tells the site to ask server.js
 * for scheduled posts already released (src/lib/public/released-blog-posts.ts).
 */
function generateBlogDataFile(blogData: Array<Record<string, unknown>>, hasScheduled: boolean): InMemoryFile {
  const sanitized = blogData.map(toPublicBlogPost);
  const content = `// Auto-generated - do not edit
import type { BlogPost } from "@/types";

export const blogPosts: BlogPost[] = ${JSON.stringify(sanitized, null, 2)} as BlogPost[];

// Alias for backwards compatibility
export const blogData = blogPosts;

// Scheduled posts exist in this build: server.js serves each one from its date on.
export const hasScheduledBlogPosts = ${hasScheduled ? "true" : "false"};
`;
  return { path: "src/data/blogData.ts", content, encoding: "utf8" };
}

/**
 * The scheduled posts (published with a future date), for the PRERENDER only: imported by
 * entry-server.tsx alone, so their text never reaches the client bundle.
 */
function generateScheduledBlogDataFile(posts: Array<Record<string, unknown>>): InMemoryFile {
  const content = `// Auto-generated - do not edit. Imported by entry-server.tsx ONLY (never the client bundle).
import type { BlogPost } from "@/types";

export const scheduledBlogPosts: BlogPost[] = ${JSON.stringify(posts, null, 2)} as BlogPost[];
`;
  return { path: "src/data/scheduledBlogData.ts", content, encoding: "utf8" };
}

function collectIndexCss(projectRoot: string): InMemoryFile | null {
  const cssPath = join(projectRoot, "src/index.css");
  if (existsSync(cssPath)) {
    const content = readFileSync(cssPath, "utf8");
    return { path: "src/index.css", content, encoding: "utf8" };
  }
  return null;
}

// ── Media strategy ────────────────────────────────────────────────────────────

/** The production stats service's beacon endpoint (server/stats/app.ts). */
const DEFAULT_VISIT_STATS_URL = "https://statswebsitecreator.socialdancecentral.com/hit";

/**
 * The published site's visitor statistics (Analytics tab → Visitors): on unless the owner
 * switched `visit_stats_enabled` off. The endpoint is VISIT_STATS_URL, else the production
 * stats service in production; a non-production worker without it bakes no beacon.
 */
export function visitStatsConfig(page: Record<string, unknown>): VisitStatsConfig | undefined {
  if (page.visit_stats_enabled === false || typeof page.id !== "string") return undefined;
  const endpoint = env.VISIT_STATS_URL ?? (env.NODE_ENV === "production" ? DEFAULT_VISIT_STATS_URL : undefined);
  if (!endpoint || endpoint === "off") return undefined;
  return { endpoint, pageId: page.id };
}

/**
 * True when R2 object storage is configured for this worker. Reads the
 * validated `env` (server/worker/config/env.ts) rather than raw `process.env`
 * so the generator and server/worker/jobs/generate-export.ts always agree about
 * which sink is active.
 */
export function isR2Configured(): boolean {
  return !!(env.R2_ENDPOINT && env.R2_ACCESS_KEY && env.R2_SECRET_KEY);
}

/**
 * Whether remote media must be downloaded and shipped INSIDE the export.
 *
 * The meaning is inverted from what the old `isR2Available()` name suggested,
 * which is why it is spelled out here: when R2 IS configured we deliberately do
 * NOT embed anything — the exported site keeps referencing the R2/CDN URLs, so
 * the published site stays dependent on R2 remaining reachable and on
 * generate-export.ts having uploaded every file. Only the no-R2 fallback (local
 * dev, self-contained zip) downloads media into the export directory.
 */
export function shouldEmbedMedia(): boolean {
  return !isR2Configured();
}

// ── Main export ───────────────────────────────────────────────────────────────

/**
 * Generate all static site files from page data.
 * Returns in-memory text files and disk-backed media files.
 */
export async function generateWebapp(
  input: GenerateWebappInput,
  exportDir: string,
): Promise<GenerateWebappOutput> {
  const files: InMemoryFile[] = [];
  const errors: string[] = [];
  const projectRoot = getProjectRoot();

  getLogger().info({ projectRoot }, "starting generation");
  // Hidden pages are left out before anything reads the page data (media included).
  input = { ...input, pageData: withoutHiddenPages(input.pageData) };
  // Weekly classes read from Bueno: this week and the next are baked into the page.
  input = { ...input, pageData: await withClassSnapshots(input.pageData) };
  // One id per export, shared by the app's service-worker cache, /version.json and the
  // id baked into index.html, so an installed app can tell it is behind a new publish.
  const builtAt = Date.now();
  const buildId = builtAt.toString(36);

  try {
    // ── Step 1: Scaffold files ────────────────────────────────────────────────
    getLogger().info("step 1: adding scaffold files");

    // Bake the canonical host into server.js so it 301-redirects apex↔www onto the
    // single URL the editor's Canonical URL points at (same precedence as index.html:
    // siteConfig.canonicalUrl first, then the page's canonical_url). "" = no redirect.
    const canonicalHost = canonicalHostFromUrl(
      input.siteConfig?.canonicalUrl ?? input.pageData.canonical_url,
    );

    files.push(
      { path: "package.json", content: PACKAGE_JSON, encoding: "utf8" },
      { path: "package-lock.json", content: PACKAGE_LOCK_JSON, encoding: "utf8" },
      { path: "Dockerfile", content: EXPORT_DOCKERFILE, encoding: "utf8" },
      // Railway config as Infrastructure-as-Code (replaces the deprecated railway.toml /
      // railpack.json Config-as-Code). Railway still builds from the root Dockerfile via
      // auto-detection; see EXPORT_RAILWAY_IAC for the operator-apply caveat.
      { path: ".railway/railway.ts", content: EXPORT_RAILWAY_IAC, encoding: "utf8" },
      { path: ".dockerignore", content: "node_modules\ndist\ndist-ssr\ndist-scheduled\n.git\n.env*\n.railway\n", encoding: "utf8" },
      { path: "vite.config.ts", content: VITE_CONFIG, encoding: "utf8" },
      { path: "tsconfig.json", content: TSCONFIG, encoding: "utf8" },
      { path: "tsconfig.node.json", content: TSCONFIG_NODE, encoding: "utf8" },
      { path: "src/main.tsx", content: MAIN_TSX, encoding: "utf8" },
      // Static-prerender build inputs: entry-server.tsx is SSR-built and driven by
      // prerender.mjs during `npm run build` to fill #root with real HTML.
      { path: "src/entry-server.tsx", content: ENTRY_SERVER_TSX, encoding: "utf8" },
      { path: "prerender.mjs", content: PRERENDER_MJS, encoding: "utf8" },
      { path: "src/lib/site-config.ts", content: SITE_CONFIG, encoding: "utf8" },
    );

    // ── Step 2: Media ─────────────────────────────────────────────────────────
    let rewrittenPageData: Record<string, unknown>;
    let rewrittenBlogData: Array<Record<string, unknown>>;
    let mediaFiles: DiskFile[] = [];

    if (!shouldEmbedMedia()) {
      getLogger().info("step 2: R2 configured, skipping media download");
      rewrittenPageData = input.pageData;
      rewrittenBlogData = input.blogData ?? [];
    } else {
      getLogger().info("step 2: processing media (disk fallback)");
      const embedResult = await embedMedia(input.pageData, input.blogData ?? [], exportDir);
      rewrittenPageData = embedResult.rewrittenPageData;
      rewrittenBlogData = embedResult.rewrittenBlogData;
      mediaFiles = embedResult.mediaFiles;
      errors.push(...embedResult.errors);
    }

    // ── Step 2a: Scheduled blog posts ─────────────────────────────────────────
    // A published post dated in the future is scheduled: out of the bundle, sitemap and
    // llms.txt; server.js releases it at its time (scaffold.ts scheduledBlogServerEntries).
    const { live: liveBlogData, scheduled: scheduledBlogRows } = splitScheduledBlogRows(rewrittenBlogData, builtAt);
    const scheduledBlogPosts = scheduledBlogRows.map(toPublicBlogPost);
    const hasScheduledBlog = scheduledBlogPosts.length > 0;
    if (hasScheduledBlog) {
      getLogger().info({ count: scheduledBlogPosts.length }, "scheduled blog posts");
    }

    // ── Step 2b: Extract child pages ──────────────────────────────────────────
    getLogger().info("step 2b: extracting child pages");

    const childPages = extractChildPages(rewrittenPageData);
    const pageDataWithChildren = { ...rewrittenPageData, child_pages: childPages };
    getLogger().info(
      { count: childPages.length, slugs: childPages.map((p) => p.slug) },
      "found child pages",
    );

    // server.js is generated here (not in Step 1) because its canonical-host redirect
    // must NOT touch noindexed pages — e.g. an ads landing that has to keep serving on
    // its campaign domain (a cross-domain 301 can get the ad rejected). Those paths are
    // derived from the child pages just extracted and baked in as the redirect's default
    // exclude list (still overridable at runtime via the CANONICAL_HOST_EXCLUDE env var).
    const canonicalHostExclude = childPages
      .filter((p) => p.noindex)
      .map((p) => `/${p.slug}`);
    // The submit-form handler will only send to one of these baked-in recipients (from each
    // form section's notificationEmail), so it cannot be abused as an open relay.
    const allowedRecipients = extractFormRecipients(pageDataWithChildren);
    const formConfigs = Object.fromEntries(
      ((pageDataWithChildren as Record<string, unknown>).sections as Array<Record<string, unknown>> | undefined ?? [])
        .filter(section => section.type === "form" && section.show !== false)
        .map(section => [String(section.id), section.content as Record<string, unknown> | undefined ?? {}]),
    );
    const pageRecord = pageDataWithChildren as Record<string, unknown>;
    // App mode: the festival app backend's PUBLIC settings, for server.js's
    // /api/v1/app-backend/health (the editor's "Check setup"). Only values that pass
    // @shared/app-backend are baked (never a secret-shaped key); the secrets are the
    // site's own Railway variables. Local CLI gateway URLs only outside production.
    const appBackendPublic = pageRecord.app_mode === true
      ? resolveAppBackendConfig(pageRecord, { allowLocalDev: env.NODE_ENV !== "production" })
      : null;
    // Every plugin gate of the export, from the plugin contract (server/shared/app-plugins.ts).
    const pluginContext = {
      backendOk: appBackendPublic !== null,
      pushKeyOk: (appBackendPublic?.pushPublicKey ?? "") !== "",
    };
    const plugins = resolveAppPlugins(pageRecord, pluginContext);
    // App mode + Teams & scores: where server.js's /api/live-scores reads the scoreboard,
    // fixed for this build until the next publish. Admins change team scores live in the
    // app (/manage → Points → Team points, schema 27 `adjust_team_score`), which writes
    // the festival project's live_scores tables:
    //  - a valid app backend (resolveAppBackendConfig; Teams & scores does NOT need the
    //    Notifications plugin) → the festival project's live_scores tables; server.js
    //    reads them with the baked anon key (`liveScores`);
    //  - otherwise → the media-CDN JSON (needs R2; the no-R2 fallback has no live scores).
    const liveScoresFromBackend = plugins.teams.ready && appBackendPublic !== null;
    const liveScoresUrl =
      !liveScoresFromBackend && isR2Configured() && plugins.teams.ready && typeof pageRecord.id === "string"
        ? mediaPublicUrlForKey(liveScoresKeyForPage(pageRecord.id))
        : "";
    const appBackend = appBackendPublic
      ? {
        ...appBackendPublic,
        // `ready`: on only with a valid push key too, like the app itself.
        notifications: plugins.notifications.ready,
        liveScores: liveScoresFromBackend,
        expectedSchemaVersion: EXPECTED_APP_SCHEMA_VERSION,
        tables: APP_BACKEND_TABLES,
      }
      : {};
    // QR code wristbands plugin: the /manage screen and the /<wristband id> profile page
    // ship only with the plugin on AND a valid backend to talk to (the Admin switch is
    // locked without one).
    const wristbandsOn = plugins.wristbands.ready;
    // Bookmark reminders (Notifications + My schedule `ready` + a festival time zone):
    // every session's start instant, computed here in the festival's zone, baked into
    // server.js.
    const reminderPlan = buildReminderPlan(pageRecord, pluginContext);
    files.push({
      path: "server.js",
      content: generateServerJs(
        canonicalHost,
        canonicalHostExclude,
        allowedRecipients,
        formConfigs,
        liveScoresUrl,
        appBackend,
        wristbandsOn ? profilePageConfig(pageRecord) : {},
        reminderPlan.sessions.length > 0 ? reminderPlan : {},
        // The staff app's own host (Admin -> App backend): only with the organizer screen.
        wristbandsOn ? staffHostFromUrl(pageRecord.app_manage_url) : "",
        scheduledBlogServerEntries(pageDataWithChildren, scheduledBlogPosts, input.siteConfig ?? {}),
        // Every visible Ticket store section (Ticket store plugin on): passes, prices,
        // capacity, roles, the email template and the site's Stripe money model.
        plugins.tickets.enabled ? collectTicketStores(pageRecord, canonicalHost ? "https://" + canonicalHost : undefined) : {},
        // The site's own Ticket store database (Admin → Ticket store, created through
        // Turso's Platform API): only with the plugin on and a valid Turso URL. Not a
        // secret; the database token stays in the site's Railway env (TURSO_AUTH_TOKEN).
        plugins.tickets.enabled ? (parseTicketDbUrl(pageRecord.ticket_db_url) ?? "") : "",
      ),
      encoding: "utf8",
    });

    // ── Step 3: Data files ────────────────────────────────────────────────────
    getLogger().info("step 3: generating data files");

    files.push(generatePageDataFile(pageDataWithChildren));
    files.push(generateBlogDataFile(liveBlogData, hasScheduledBlog));
    files.push(generateScheduledBlogDataFile(scheduledBlogPosts));

    // ── Step 4: index.html ────────────────────────────────────────────────────
    getLogger().info("step 4: generating index.html");

    const indexHtml = generateIndexHtml(pageDataWithChildren, input.siteConfig ?? {}, {
      buildId,
      builtAt,
      liveScores: liveScoresUrl !== "" || liveScoresFromBackend,
    }, visitStatsConfig(pageRecord));
    files.push({ path: "index.html", content: indexHtml, encoding: "utf8" });

    // ── Step 4a: /favicon.ico ─────────────────────────────────────────────────
    // Emit the root /favicon.ico from the SITE's real favicon (same source as the
    // <link rel="icon"> above), not a hardwired SDC default. Under R2 the favicon is
    // a remote URL and is downloaded here; the no-R2 path reuses the already-embedded
    // media. Never fatal — falls back to the bundled default so the probe stays 200.
    getLogger().info("step 4a: building favicon.ico");
    const faviconResult = await buildFaviconIcoFile({
      projectRoot,
      pageData: pageDataWithChildren,
      siteConfig: input.siteConfig,
      exportDir,
      mediaFiles,
    });
    files.push(faviconResult.file);
    if (faviconResult.error) errors.push(faviconResult.error);

    // App mode: make the site installable (manifest + offline service worker +
    // home-screen icons). No-op for regular websites. Never fatal.
    getLogger().info("step 4a2: building app-mode PWA assets");
    const pwaResult = await buildPwaFiles({
      projectRoot,
      pageData: pageDataWithChildren,
      exportDir,
      mediaFiles,
      version: buildId,
      notificationsReady: plugins.notifications.ready,
      pushPublicKey: appBackendPublic?.pushPublicKey ?? "",
      manageReady: wristbandsOn,
    });
    files.push(...pwaResult.files);
    if (pwaResult.error) errors.push(pwaResult.error);

    // ── Step 4b: Sitemap + robots.txt ─────────────────────────────────────────
    getLogger().info("step 4b: generating sitemap.xml and robots.txt");

    const sitemapXml = generateSitemapXml(
      pageDataWithChildren,
      liveBlogData,
      input.siteConfig ?? {},
      hasScheduledBlog,
    );
    if (sitemapXml) {
      files.push({ path: "public/sitemap.xml", content: sitemapXml, encoding: "utf8" });
      getLogger().info("generated sitemap.xml");
    }

    const robotsTxt = generateRobotsTxt(pageDataWithChildren, input.siteConfig ?? {});
    files.push({ path: "public/robots.txt", content: robotsTxt, encoding: "utf8" });
    getLogger().info("generated robots.txt");

    const llmsTxt = generateLlmsTxt(pageDataWithChildren, liveBlogData, input.siteConfig ?? {}, hasScheduledBlog);
    files.push({ path: "public/llms.txt", content: llmsTxt, encoding: "utf8" });
    getLogger().info("generated llms.txt");

    // ── Step 5: App.tsx + pages ───────────────────────────────────────────────
    getLogger().info("step 5: generating App and pages");

    const hasBlog = (input.blogData?.length ?? 0) > 0;
    // The big-screen podium reveal (/podium): Teams & scores on. teams.ready needs no
    // backend, so the route exists whenever there's a scoreboard; it reads live totals
    // from /api/live-scores when a backend is published, baked baseline points otherwise.
    const scoreboardOn = plugins.teams.ready;
    const appTsx = generateAppTsx(rewrittenPageData, hasBlog, wristbandsOn, scoreboardOn);
    files.push({ path: "src/App.tsx", content: appTsx, encoding: "utf8" });
    files.push({ path: "src/pages/Index.tsx", content: INDEX_PAGE, encoding: "utf8" });
    files.push({ path: "src/pages/SectionPage.tsx", content: SECTION_PAGE, encoding: "utf8" });
    files.push({ path: "src/pages/NotFound.tsx", content: NOT_FOUND_PAGE, encoding: "utf8" });
    // The management screen (organizer sign-in + wristband scanner): QR code
    // wristbands plugin on, with a festival project to talk to.
    if (wristbandsOn) files.push({ path: "src/pages/Manage.tsx", content: MANAGE_PAGE, encoding: "utf8" });
    // The standalone podium page (bookmarkable laptop URL): Teams & scores on.
    if (scoreboardOn) files.push({ path: "src/pages/Podium.tsx", content: PODIUM_PAGE, encoding: "utf8" });

    if (hasBlog) {
      files.push({ path: "src/pages/Blog.tsx", content: BLOG_PAGE, encoding: "utf8" });
      files.push({ path: "src/pages/BlogPost.tsx", content: BLOG_POST_PAGE, encoding: "utf8" });
    }

    // ── Step 6: Public components ─────────────────────────────────────────────
    getLogger().info("step 6: collecting component files");

    const publicComponents = collectPublicComponentFiles(projectRoot);
    files.push(...publicComponents);
    getLogger().info({ count: publicComponents.length }, "collected public components");

    const uiComponents = collectUIComponentFiles(projectRoot);
    files.push(...uiComponents);
    getLogger().info({ count: uiComponents.length }, "collected UI components");

    const sharedComponents = collectSharedComponentFiles(projectRoot);
    files.push(...sharedComponents);
    getLogger().info({ count: sharedComponents.length }, "collected shared components");

    // ── Step 7: Lib files ─────────────────────────────────────────────────────
    getLogger().info("step 7: collecting lib files");

    const libFiles = collectLibFiles(projectRoot);
    files.push(...libFiles);
    getLogger().info({ count: libFiles.length }, "collected lib files");

    const rootLibFiles = collectRootLibFiles(projectRoot);
    files.push(...rootLibFiles);
    getLogger().info({ count: rootLibFiles.length }, "collected root lib files");

    const sharedRegistryFiles = collectSharedRegistryFiles(projectRoot);
    files.push(...sharedRegistryFiles);
    getLogger().info({ count: sharedRegistryFiles.length }, "collected shared registry files");

    const schemaFiles = collectSchemaFiles(projectRoot);
    files.push(...schemaFiles);
    getLogger().info({ count: schemaFiles.length }, "collected schema files");

    const constantFiles = collectConstantFiles(projectRoot);
    files.push(...constantFiles);
    getLogger().info({ count: constantFiles.length }, "collected constant files");

    // ── Step 8: Hook files ────────────────────────────────────────────────────
    getLogger().info("step 8: collecting hook files");

    const hookFiles = collectHookFiles(projectRoot);
    files.push(...hookFiles);
    getLogger().info({ count: hookFiles.length }, "collected hook files");

    // ── Step 9: Type files ────────────────────────────────────────────────────
    getLogger().info("step 9: collecting type files");

    const typeFiles = collectTypeFiles(projectRoot);
    files.push(...typeFiles);
    getLogger().info({ count: typeFiles.length }, "collected type files");

    // ── Step 10: index.css ────────────────────────────────────────────────────
    getLogger().info("step 10: copying index.css");

    const indexCss = collectIndexCss(projectRoot);
    if (indexCss) files.push(indexCss);

    // ── Step 11: Static branding assets ───────────────────────────────────────
    getLogger().info("step 11: collecting static branding assets");

    const staticAssets = collectStaticAssets(projectRoot);
    files.push(...staticAssets);
    getLogger().info({ count: staticAssets.length }, "collected branding assets");

    const fontAssets = collectFontAssets(projectRoot);
    files.push(...fontAssets);
    getLogger().info({ count: fontAssets.length }, "collected font assets");

    // ── Step 12: Filter blocked files ─────────────────────────────────────────
    getLogger().info("step 12: filtering blocked files");

    const unblockedFiles = files.filter((f) => {
      if (EXPORT_MANIFEST.blockedFiles.includes(f.path)) {
        getLogger().info({ path: f.path }, "blocking file");
        return false;
      }
      return true;
    });

    // Ship only the src/components/ui primitives the exported site actually imports.
    const filteredFiles = pruneUnreachableUiComponents(unblockedFiles);
    getLogger().info(
      { pruned: unblockedFiles.length - filteredFiles.length },
      "pruned unreachable ui components",
    );

    getLogger().info(
      { fileCount: filteredFiles.length, mediaFileCount: mediaFiles.length },
      "generation complete",
    );

    return {
      success: true,
      files: filteredFiles,
      mediaFiles,
      errors: errors.length > 0 ? errors : undefined,
    };
  } catch (error) {
    getLogger().error({ err: error }, "fatal error");
    return {
      success: false,
      files: [],
      mediaFiles: [],
      errors: [error instanceof Error ? error.message : String(error)],
    };
  }
}
