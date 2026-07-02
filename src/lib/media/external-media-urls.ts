/**
 * @file src/lib/media/external-media-urls.ts
 * @description Scan a page for externally-hosted asset URLs that should be
 * migrated into Cloudflare R2, so a published page never depends on a third
 * party (a CDN, the site it was copied from, an embed host) that can
 * rate-limit, break, or disappear.
 *
 * Used by the editor's Media Migration tool. The scan serializes the whole page
 * to JSON and matches every `https://` URL — so it catches references in hero,
 * sections, gallery, testimonials, and inline rich-text / HTML-block content
 * alike — then keeps only downloadable assets and drops things that must NOT be
 * downloaded (embed iframes, and assets already living on our own R2 domain).
 */

import type { Page } from "@/types";

/**
 * File extensions we treat as "downloadable assets" worth migrating. Grouped
 * only for readability; membership is checked against the flat set below.
 */
const IMAGE_EXTENSIONS = [
  "jpg", "jpeg", "png", "gif", "webp", "svg", "ico", "bmp", "tiff", "avif",
];
const VIDEO_EXTENSIONS = ["mp4", "webm", "mov", "m4v", "ogv"];
const AUDIO_EXTENSIONS = ["mp3", "wav", "ogg", "oga", "m4a", "aac", "flac"];
const DOC_EXTENSIONS = ["pdf"];
const FONT_EXTENSIONS = ["woff", "woff2", "ttf", "otf", "eot"];

const ASSET_EXTENSIONS = new Set([
  ...IMAGE_EXTENSIONS,
  ...VIDEO_EXTENSIONS,
  ...AUDIO_EXTENSIONS,
  ...DOC_EXTENSIONS,
  ...FONT_EXTENSIONS,
]);

/**
 * Embed hosts whose URLs are functional iframes/players, not downloadable
 * files — migrating them would break the embed. Mirrors the exclusion list in
 * `server/worker/services/media-embedder.ts`, plus Google Maps.
 */
const EXCLUDED_EMBED_HOSTS = new Set([
  "youtube.com", "www.youtube.com", "youtu.be",
  "vimeo.com", "player.vimeo.com", "www.vimeo.com",
  "dailymotion.com", "www.dailymotion.com",
  "tiktok.com", "www.tiktok.com",
  "google.com", "www.google.com", "maps.google.com",
]);

/**
 * Public host of our own R2 media bucket. Assets already served from here (or
 * matching our `pages/<id>/media/…` key shape on any base) are already
 * migrated, so they're skipped. Kept in sync with the default
 * `R2_MEDIA_BUCKET_PUBLIC_URL` in `server/shared/r2-media.ts`.
 */
export const R2_MEDIA_HOST = "media.socialdancecentral.com";

/** Path shape of a migrated R2 media object: `/pages/<uuid>/media/<file>`. */
const R2_MEDIA_KEY_PATH =
  /\/pages\/[0-9a-f-]{36}\/media\//i;

/**
 * Match every `https://` URL in a blob of text. Backslashes are excluded from
 * the character class on purpose: a real URL never contains a raw `\`, and a
 * stray trailing backslash in the page data would otherwise be captured and
 * make the server-side fetch fail with HTTP 400 (same discipline the original
 * Supabase-only pattern used).
 */
const HTTPS_URL_PATTERN = /https:\/\/[^"'\s\\)<>]+/gi;

/** Hard cap matching the `/migrate-media-to-r2` endpoint's `.max(200)`. */
const MAX_URLS = 200;

/** True for a Supabase Storage public object URL (often has no file extension). */
function isSupabaseStorageUrl(u: URL): boolean {
  return (
    u.hostname.endsWith(".supabase.co") &&
    u.pathname.includes("/storage/v1/object/public/")
  );
}

/** Lowercased extension of the URL's last path segment, or "" if none. */
function pathExtension(u: URL): string {
  const last = u.pathname.split("/").pop() ?? "";
  const dot = last.lastIndexOf(".");
  return dot === -1 ? "" : last.slice(dot + 1).toLowerCase();
}

/**
 * Decide whether a single URL should be migrated to R2.
 * Keep: Supabase Storage URLs, or any URL whose path ends in a known asset
 * extension. Drop: embed hosts, our own R2 assets, and anything unparseable.
 */
function shouldMigrate(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }

  const host = u.hostname.toLowerCase();
  if (EXCLUDED_EMBED_HOSTS.has(host)) return false;
  if (host === R2_MEDIA_HOST) return false;
  if (R2_MEDIA_KEY_PATH.test(u.pathname)) return false;

  if (isSupabaseStorageUrl(u)) return true;
  return ASSET_EXTENSIONS.has(pathExtension(u));
}

/**
 * Collect the de-duplicated set of external asset URLs referenced anywhere in
 * the page that should be migrated to R2. Capped at {@link MAX_URLS}; when the
 * cap is hit, `truncated` is true so callers can surface it.
 */
export function scanExternalMediaUrls(page: Page): {
  urls: string[];
  truncated: boolean;
} {
  const serialized = JSON.stringify(page);
  const matches = serialized.match(HTTPS_URL_PATTERN) ?? [];

  const seen = new Set<string>();
  for (const raw of matches) {
    if (seen.has(raw)) continue;
    if (shouldMigrate(raw)) seen.add(raw);
  }

  const all = [...seen];
  return { urls: all.slice(0, MAX_URLS), truncated: all.length > MAX_URLS };
}
