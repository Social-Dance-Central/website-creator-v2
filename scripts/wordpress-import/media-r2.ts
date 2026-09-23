/**
 * @file scripts/wordpress-import/media-r2.ts
 * @description Shared R2 media-migration helper used by BOTH seed.ts (migrate at seed
 * time, so the page is correct on first open — no collab-doc reset needed) and
 * improve-prod.ts (retrofit an already-seeded page). Downloads every referenced
 * `wp-content/uploads` asset into R2 (server-side, bypassing host-level blocks like the
 * Spain Cloudflare block) and returns a full referenced-URL → R2-URL map (incl. WP
 * resize variants collapsed to their original).
 */
import { migrateUrlsToR2, isR2MediaConfigured } from "../../server/shared/r2-media.js";

export const UPLOADS_RE = /https?:\/\/[^\s"'<>()]+\/wp-content\/uploads\/[^\s"'<>()]+/gi;
const VARIANT_RE = /-(?:\d+x\d+|scaled)(?=\.[a-z0-9]+$)/i;

const toOriginal = (u: string) => u.replace(VARIANT_RE, "");
const fileNameOf = (u: string) =>
  (decodeURIComponent(new URL(u).pathname).split("/").pop() || "asset").replace(/[^a-zA-Z0-9._-]/g, "_");

export { isR2MediaConfigured };

/** Collect every wp-content/uploads URL from a set of strings. */
export function collectUploadUrls(strings: string[]): Set<string> {
  const out = new Set<string>();
  for (const s of strings) for (const m of (s || "").matchAll(UPLOADS_RE)) out.add(m[0]);
  return out;
}

/**
 * Migrate every referenced upload URL to R2. Returns a map of EVERY referenced URL
 * (including resize variants) → the migrated original's R2 URL. Batches at 200 (the
 * migrateUrlsToR2 cap).
 */
export async function migrateReferencedMedia(
  pageId: string,
  referenced: Set<string>,
): Promise<{ map: Record<string, string>; migrated: number; errors: string[] }> {
  const groups = new Map<string, string[]>();
  for (const u of referenced) {
    const o = toOriginal(u);
    const arr = groups.get(o) ?? [];
    arr.push(u);
    groups.set(o, arr);
  }
  const used = new Set<string>();
  const items = [...groups.keys()].map((originalUrl) => {
    let name = fileNameOf(originalUrl);
    while (used.has(name)) name = `dup-${Math.random().toString(36).slice(2, 6)}-${name}`;
    used.add(name);
    return { originalUrl, filename: name };
  });

  const urlMapping: Record<string, string> = {};
  const errors: string[] = [];
  for (let i = 0; i < items.length; i += 200) {
    const batch = items.slice(i, i + 200);
    const res = await migrateUrlsToR2(pageId, batch);
    Object.assign(urlMapping, res.urlMapping);
    errors.push(...res.errors);
  }

  const map: Record<string, string> = {};
  let migrated = 0;
  for (const [orig, variants] of groups) {
    const r2 = urlMapping[orig];
    if (!r2) continue;
    migrated += 1;
    for (const v of variants) map[v] = r2;
  }
  return { map, migrated, errors };
}

/** Replace every `from` URL with its `to` in a string (plain, non-regex). */
export function rewriteUrls(str: string, map: Record<string, string>): string {
  let out = str;
  for (const [from, to] of Object.entries(map)) out = out.split(from).join(to);
  return out;
}
