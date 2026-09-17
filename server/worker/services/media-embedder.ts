/**
 * @file server/worker/services/media-embedder.ts
 * @description Downloads media from external URLs and embeds as local files
 *
 * Ported from oldeditor/server/lib/media-embedder.ts
 */

import { createWriteStream, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable, Transform } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { join } from "node:path";
import type { DiskFile, MediaMapping } from "../../shared/types.js";
import { safeFetch } from "../../shared/safe-download.js";
import { getLogger } from "../../shared/logger.js";

// ── Constants ─────────────────────────────────────────────────────────────────

const VIDEO_HOST_DOMAINS = new Set([
  "youtube.com", "www.youtube.com", "youtu.be",
  "vimeo.com", "player.vimeo.com",
  "dailymotion.com", "www.dailymotion.com",
  "tiktok.com", "www.tiktok.com",
]);

const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".avi", ".mkv", ".m4v"]);

const IMAGE_EXTENSIONS = new Set([
  ".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg",
  ".ico", ".bmp", ".tiff", ".avif",
]);

// Source shared by both the `g`-flagged extractor (needs `g` for `.match()` to
// return every URL in a blob) and the single-URL `.test()` check below (which
// instead builds its own non-global regex per call — sharing one stateful `g`
// regex across call sites is a classic `lastIndex` footgun).
const EXTERNAL_IMAGE_URL_PATTERN_SOURCE =
  "https:\\/\\/[^\"'\\s)]+\\.(?:jpg|jpeg|png|gif|webp|svg|ico|bmp|tiff|avif)";
const EXTERNAL_IMAGE_URL_PATTERN = new RegExp(EXTERNAL_IMAGE_URL_PATTERN_SOURCE, "gi");

const MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 30_000;

const PAGE_IMAGE_FIELDS = [
  "logo", "favicon", "seo_image", "hero_image", "banner", "bottom_cta_bg_image",
] as const;

const SECTION_CONTENT_IMAGE_FIELDS = [
  "image", "background_image",
] as const;

// ── Helpers ───────────────────────────────────────────────────────────────────

function simpleHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash);
}

function urlToFilename(url: string): string {
  try {
    const urlObj = new URL(url);
    const pathParts = urlObj.pathname.split("/");
    const filename = pathParts[pathParts.length - 1] ?? "file";

    let clean = filename
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .toLowerCase();

    if (!clean.includes(".")) {
      const ext = getExtensionFromUrl(url);
      clean += ext ?? ".jpg";
    }

    const hash = simpleHash(url).toString(16).slice(0, 8);
    const dotIndex = clean.lastIndexOf(".");
    const ext = clean.substring(dotIndex);
    const name = clean.substring(0, dotIndex);

    return `${name}_${hash}${ext}`;
  } catch {
    return `media_${simpleHash(url).toString(16).slice(0, 8)}.jpg`;
  }
}

function getExtensionFromUrl(url: string): string | null {
  const lower = url.toLowerCase();
  for (const ext of IMAGE_EXTENSIONS) {
    if (lower.includes(ext)) return ext;
  }
  return null;
}

function isExcludedUrl(url: string): boolean {
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname.toLowerCase();
    if (VIDEO_HOST_DOMAINS.has(hostname)) return true;

    const pathname = urlObj.pathname.toLowerCase();
    const lastDot = pathname.lastIndexOf(".");
    if (lastDot !== -1) {
      const ext = pathname.substring(lastDot);
      if (VIDEO_EXTENSIONS.has(ext)) return true;
    }
    return false;
  } catch {
    return true;
  }
}

function isHttpsUrl(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("https://");
}

const THUMB_QUALITY = "75";

function getSupabaseThumbUrl(url: string): string | null {
  if (!url.includes("/storage/v1/object/public/")) return null;
  return (
    url.replace("/storage/v1/object/public/", "/storage/v1/render/image/public/") +
    `?quality=${THUMB_QUALITY}`
  );
}

function addUrlToMap(url: string, urls: Map<string, MediaMapping>, isGalleryImage = false): void {
  if (urls.has(url) || isExcludedUrl(url)) return;
  const filename = urlToFilename(url);
  const mapping: MediaMapping = {
    originalUrl: url,
    filename,
    localPath: `/media/${filename}`,
  };

  if (isGalleryImage) {
    const thumbDownloadUrl = getSupabaseThumbUrl(url);
    if (thumbDownloadUrl) {
      mapping.thumbnailDownloadUrl = thumbDownloadUrl;
      mapping.thumbnailLocalPath = `/media/t/${filename}`;
      mapping.galleryImage = true;
    } else {
      getLogger().warn(
        { url: url.substring(0, 80) },
        "gallery image not a Supabase URL, no thumbnail",
      );
    }
  }

  urls.set(url, mapping);
}

// ── Field-targeted extraction ─────────────────────────────────────────────────

function extractFieldUrls(
  data: Record<string, unknown>,
  urls: Map<string, MediaMapping>,
): void {
  const pageData = data.page as Record<string, unknown> | undefined;
  const blogData = data.blog as Array<Record<string, unknown>> | undefined;

  if (pageData) {
    for (const field of PAGE_IMAGE_FIELDS) {
      const val = pageData[field];
      if (isHttpsUrl(val)) addUrlToMap(val, urls);
    }

    const sections = pageData.sections as Array<Record<string, unknown>> | undefined;
    if (Array.isArray(sections)) {
      for (const section of sections) {
        extractSectionImageUrls(section, urls);
      }
    }
  }

  if (Array.isArray(blogData)) {
    for (const post of blogData) {
      const featured = post.featured_image;
      if (isHttpsUrl(featured)) addUrlToMap(featured, urls);
    }
  }
}

function extractSectionImageUrls(
  section: Record<string, unknown>,
  urls: Map<string, MediaMapping>,
): void {
  const bgImage = section.background_image;
  if (isHttpsUrl(bgImage)) addUrlToMap(bgImage, urls);

  const content = section.content as Record<string, unknown> | undefined;
  if (!content || typeof content !== "object") return;

  for (const field of SECTION_CONTENT_IMAGE_FIELDS) {
    const val = content[field];
    if (isHttpsUrl(val)) addUrlToMap(val, urls);
  }

  const isGallery = section.type === "gallery";
  const images = content.images;
  if (Array.isArray(images)) {
    for (const img of images) {
      if (isHttpsUrl(img)) {
        addUrlToMap(img, urls, isGallery);
      } else if (img && typeof img === "object") {
        const imgObj = img as Record<string, unknown>;
        if (isHttpsUrl(imgObj.url)) addUrlToMap(imgObj.url, urls, isGallery);
        if (isHttpsUrl(imgObj.src)) addUrlToMap(imgObj.src, urls, isGallery);
      }
    }
  }

  const testimonials = content.testimonials;
  if (Array.isArray(testimonials)) {
    for (const t of testimonials) {
      if (t && typeof t === "object") {
        const tObj = t as Record<string, unknown>;
        if (isHttpsUrl(tObj.photo)) addUrlToMap(tObj.photo, urls);
        if (isHttpsUrl(tObj.authorImage)) addUrlToMap(tObj.authorImage, urls);
      }
    }
  }
}

// ── Extension-based generic walk ──────────────────────────────────────────────

function extractPatternUrls(
  obj: unknown,
  urls: Map<string, MediaMapping>,
): void {
  if (typeof obj === "string") {
    const matches = obj.match(EXTERNAL_IMAGE_URL_PATTERN);
    if (matches) {
      for (const url of matches) {
        addUrlToMap(url, urls);
      }
    }
  } else if (Array.isArray(obj)) {
    for (const item of obj) {
      extractPatternUrls(item, urls);
    }
  } else if (obj && typeof obj === "object") {
    for (const value of Object.values(obj)) {
      extractPatternUrls(value, urls);
    }
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Extract all media URLs from page data using two-pronged strategy.
 * Input shape mirrors old API: pass { page: pageData, blog: blogData }.
 */
export function extractMediaUrls(data: Record<string, unknown>): MediaMapping[] {
  const urls = new Map<string, MediaMapping>();
  extractFieldUrls(data, urls);
  extractPatternUrls(data, urls);
  return Array.from(urls.values());
}

/**
 * Rewrite media URLs in page data to point to local paths
 */
export function rewriteMediaUrls(
  pageData: Record<string, unknown>,
  urlMapping: Map<string, string>,
): Record<string, unknown> {
  // Longest original URL first: when one mapped URL is a strict prefix of another
  // (e.g. Supabase render/transform variants sharing a base path with differing
  // `?width=` query strings), replacing the shorter one first would mangle the
  // longer URL into a path that was never downloaded, breaking that <img src>.
  const sortedMappings = Array.from(urlMapping).sort(([a], [b]) => b.length - a.length);

  function rewrite(obj: unknown): unknown {
    if (typeof obj === "string") {
      let result = obj;
      for (const [originalUrl, localPath] of sortedMappings) {
        result = result.split(originalUrl).join(localPath);
      }
      return result;
    } else if (Array.isArray(obj)) {
      return obj.map(rewrite);
    } else if (obj && typeof obj === "object") {
      const result: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(obj)) {
        result[key] = rewrite(value);
      }
      return result;
    }
    return obj;
  }

  return rewrite(pageData) as Record<string, unknown>;
}

/**
 * Stream a single URL to disk at destPath, using a .tmp file during download.
 */
async function streamToDisk(url: string, destPath: string): Promise<number> {
  const tmpPath = `${destPath}.tmp`;
  const signal = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
  try {
    const response = await safeFetch(url, { maxBytes: MAX_DOWNLOAD_BYTES, timeoutMs: DOWNLOAD_TIMEOUT_MS, signal });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`HTTP ${response.status.toString()}`);
    }

    const contentLength = response.headers.get("content-length");
    if (contentLength && parseInt(contentLength, 10) > MAX_DOWNLOAD_BYTES) {
      await response.body?.cancel();
      throw new Error(
        `File too large (${(parseInt(contentLength, 10) / 1024 / 1024).toFixed(1)}MB > 10MB limit)`,
      );
    }

    if (!response.body) {
      throw new Error("Response body is null");
    }

    // response.body is ReadableStream<Uint8Array> after the null check above;
    // cast to the node:stream/web type that Readable.fromWeb expects
    const body: WebReadableStream = response.body as unknown as WebReadableStream;
    let receivedBytes = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        receivedBytes += chunk.byteLength;
        if (receivedBytes > MAX_DOWNLOAD_BYTES) {
          callback(new Error("File exceeds the 10MB download limit"));
          return;
        }
        callback(null, chunk);
      },
    });
    // Belt-and-suspenders only: `response.body` here is already a fully-buffered,
    // maxBytes-capped Uint8Array produced by safeFetch (it collects the whole response
    // into memory before returning), so this `limit` Transform never actually sees an
    // unbounded stream — don't treat it as the sole guard or "optimize" it away.
    await pipeline(
      Readable.fromWeb(body),
      limit,
      createWriteStream(tmpPath),
      { signal },
    );

    const { size } = statSync(tmpPath);
    if (size > MAX_DOWNLOAD_BYTES) {
      unlinkSync(tmpPath);
      throw new Error(
        `File too large after download (${(size / 1024 / 1024).toFixed(1)}MB > 10MB limit)`,
      );
    }

    renameSync(tmpPath, destPath);
    return size;
  } catch (err) {
    try { unlinkSync(tmpPath); } catch { /* ignore */ }
    throw err;
  }
}

/**
 * Download media files and stream them to disk under exportDir/media/.
 */
export async function downloadMediaFiles(
  mediaUrls: MediaMapping[],
  exportDir: string,
): Promise<{ files: DiskFile[]; errors: string[] }> {
  mkdirSync(join(exportDir, "media", "t"), { recursive: true });

  const files: DiskFile[] = [];
  const errors: string[] = [];
  const BATCH_SIZE = 5;

  for (let i = 0; i < mediaUrls.length; i += BATCH_SIZE) {
    const batch = mediaUrls.slice(i, i + BATCH_SIZE);

    const results = await Promise.allSettled(
      batch.map(async (mapping) => {
        const outputFiles: DiskFile[] = [];

        if (mapping.galleryImage && mapping.thumbnailDownloadUrl) {
          try {
            const thumbDiskPath = join(exportDir, "media", "t", mapping.filename);
            const thumbSize = await streamToDisk(mapping.thumbnailDownloadUrl, thumbDiskPath);
            outputFiles.push({
              path: `public/media/t/${mapping.filename}`,
              diskPath: thumbDiskPath,
              encoding: "binary" as const,
              size: thumbSize,
            });
          } catch (thumbErr) {
            getLogger().error(
              { err: thumbErr, filename: mapping.filename },
              "thumbnail download failed",
            );
            // Mirror the main-image rejection handling below (reason?.message ??
            // fallback) so a swallowed thumbnail failure still surfaces in manifest.errors.
            errors.push(
              thumbErr instanceof Error ? thumbErr.message : "Unknown download error",
            );
          }
        }

        const headResponse = await safeFetch(mapping.originalUrl, { method: "HEAD", maxBytes: MAX_DOWNLOAD_BYTES, timeoutMs: DOWNLOAD_TIMEOUT_MS }).catch(() => null);
        const contentType = headResponse?.headers.get("content-type") ?? "";
        // Fresh, non-global regex per call: the shared EXTERNAL_IMAGE_URL_PATTERN
        // is `g`-flagged (needed for `.match()` elsewhere), and a `g` regex's
        // `.test()` is stateful (advances `lastIndex`) — reusing it here would
        // silently skip matches on alternating calls without a manual reset.
        const hasImageExtension = new RegExp(EXTERNAL_IMAGE_URL_PATTERN_SOURCE, "i").test(
          mapping.originalUrl,
        );

        if (!hasImageExtension && contentType && !contentType.startsWith("image/")) {
          throw new Error(`Not an image (content-type: ${contentType})`);
        }

        const fullDiskPath = join(exportDir, "media", mapping.filename);
        const size = await streamToDisk(mapping.originalUrl, fullDiskPath);

        outputFiles.push({
          path: `public/media/${mapping.filename}`,
          diskPath: fullDiskPath,
          encoding: "binary" as const,
          size,
        });

        return outputFiles;
      }),
    );

    for (const result of results) {
      if (result.status === "fulfilled") {
        files.push(...result.value);
      } else {
        const reason = result.reason as Error | undefined;
        errors.push(reason?.message ?? "Unknown download error");
      }
    }
  }

  return { files, errors };
}

/**
 * Full pipeline: extract URLs, download media, rewrite URLs in page/blog data.
 */
export async function embedMedia(
  pageData: Record<string, unknown>,
  blogData: Array<Record<string, unknown>>,
  exportDir: string,
): Promise<{
  rewrittenPageData: Record<string, unknown>;
  rewrittenBlogData: Array<Record<string, unknown>>;
  mediaFiles: DiskFile[];
  errors: string[];
}> {
  const allData = { page: pageData, blog: blogData };
  const mediaUrls = extractMediaUrls(allData);

  const galleryCount = mediaUrls.filter((m) => m.galleryImage).length;
  const withThumb = mediaUrls.filter((m) => m.thumbnailDownloadUrl).length;
  getLogger().info(
    { total: mediaUrls.length, galleryCount, withThumb },
    "found media URLs",
  );

  const { files: mediaFiles, errors } = await downloadMediaFiles(mediaUrls, exportDir);

  const thumbCount = mediaFiles.filter((f) => f.path.includes("/media/t/")).length;
  const fullCount = mediaFiles.length - thumbCount;
  getLogger().info(
    { fullCount, thumbCount, errorCount: errors.length },
    "downloaded media files",
  );

  const urlMapping = new Map<string, string>();
  for (const mapping of mediaUrls) {
    const wasDownloaded = mediaFiles.some((f) => f.path === `public/media/${mapping.filename}`);
    if (wasDownloaded) {
      urlMapping.set(mapping.originalUrl, mapping.localPath);
    }
  }

  const rewrittenPageData = rewriteMediaUrls(pageData, urlMapping);
  const rewrittenBlogData = blogData.map((post) => rewriteMediaUrls(post, urlMapping));

  return { rewrittenPageData, rewrittenBlogData, mediaFiles, errors };
}
