/**
 * @file scripts/wordpress-import/migrate-media.ts
 * @description Phase 3 (needed for PROD, optional for local review): download every
 * WordPress `wp-content/uploads` asset referenced by the assembled page + blog posts
 * into R2 via the shared `migrateUrlsToR2`, then rewrite every reference (incl. WP
 * resize variants) to the new CDN URL. Writes:
 *   .context/terralivre/media-map.json     (originalUrl → r2Url)
 *   .context/terralivre/site.page.json      (rewritten IN PLACE)
 *   .context/terralivre/blog-media-map is folded into media-map.json
 *
 * Requires R2 env (R2_ENDPOINT / R2_ACCESS_KEY / R2_SECRET_KEY / R2_MEDIA_BUCKET /
 * R2_MEDIA_BUCKET_PUBLIC_URL). Run AFTER seed.ts so the pageId (R2 key prefix) is the
 * real page id — pass it as argv[2], or it reads site.page.json's `id`.
 *
 *   set -a && . ./.env && set +a && tsx scripts/wordpress-import/migrate-media.ts [pageId]
 *
 * NOTE: the ≤200-item batch + 25MB/file caps of migrateUrlsToR2 apply; Terra Livre
 * has ~173 unique originals (one batch). Left UNTESTED against live R2 in the build
 * session — run it against a real bucket before relying on the rewritten URLs.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { migrateUrlsToR2, isR2MediaConfigured } from "../../server/shared/r2-media.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..");
const PAGE_JSON = resolve(ROOT, ".context/terralivre/site.page.json");
const MAP_JSON = resolve(ROOT, ".context/terralivre/media-map.json");

const UPLOADS_RE = /https?:\/\/[^\s"'<>()]+\/wp-content\/uploads\/[^\s"'<>()]+/gi;
// A WP resize/scaled variant suffix immediately before the extension.
const VARIANT_RE = /-(?:\d+x\d+|scaled)(?=\.[a-z0-9]+$)/i;

/** Collapse a WP variant URL to its original (drops `-1024x768` / `-scaled`). */
function toOriginal(url: string): string {
  return url.replace(VARIANT_RE, "");
}

/** Basename of a URL path, sanitized for an R2 object key. */
function fileNameOf(url: string): string {
  const path = decodeURIComponent(new URL(url).pathname);
  return (path.split("/").pop() || "asset").replace(/[^a-zA-Z0-9._-]/g, "_");
}

async function main() {
  if (!isR2MediaConfigured()) {
    console.error("R2 is not configured (need R2_ENDPOINT / R2_ACCESS_KEY / R2_SECRET_KEY).");
    process.exit(1);
  }
  const raw = readFileSync(PAGE_JSON, "utf8");
  const page = JSON.parse(raw);
  const pageId = process.argv[2] || (page.id as string);

  // Every referenced upload URL (page JSON covers sections; blog content is seeded
  // separately but shares the same uploads, so the page-derived originals cover them).
  const referenced = new Set<string>();
  for (const u of raw.matchAll(UPLOADS_RE)) referenced.add(u[0]);

  // Group referenced URLs by original; migrate one canonical original per group.
  const groups = new Map<string, string[]>(); // original → [referenced variants...]
  for (const url of referenced) {
    const orig = toOriginal(url);
    const arr = groups.get(orig) ?? [];
    arr.push(url);
    groups.set(orig, arr);
  }

  const originals = [...groups.keys()];
  console.log(`${referenced.size} referenced URLs → ${originals.length} unique originals`);

  // Unique filenames (guard against basename collisions across folders).
  const usedNames = new Set<string>();
  const items = originals.map((originalUrl) => {
    let name = fileNameOf(originalUrl);
    while (usedNames.has(name)) name = `dup-${Math.random().toString(36).slice(2, 6)}-${name}`;
    usedNames.add(name);
    return { originalUrl, filename: name };
  });

  const { urlMapping, errors } = await migrateUrlsToR2(pageId, items);
  if (errors.length) console.warn(`  ${errors.length} migration errors:\n   ${errors.join("\n   ")}`);

  // Expand the mapping to every referenced variant → the migrated original's URL.
  const fullMap: Record<string, string> = {};
  for (const [orig, variants] of groups) {
    const r2 = urlMapping[orig];
    if (!r2) continue;
    for (const v of variants) fullMap[v] = r2;
  }

  // Rewrite the page JSON in place.
  let rewritten = raw;
  for (const [from, to] of Object.entries(fullMap)) {
    rewritten = rewritten.split(from).join(to);
  }
  writeFileSync(PAGE_JSON, rewritten);
  writeFileSync(MAP_JSON, JSON.stringify(fullMap, null, 2));
  console.log(`  migrated ${Object.keys(urlMapping).length} originals; rewrote ${Object.keys(fullMap).length} refs`);
  console.log(`→ updated ${PAGE_JSON}\n→ wrote ${MAP_JSON}`);
  console.log("Re-run seed.ts (or migrate blog_posts content with media-map.json) to persist R2 URLs.");
}

main().catch((e) => {
  console.error("MEDIA MIGRATION FAILED:", e.message);
  process.exit(1);
});
