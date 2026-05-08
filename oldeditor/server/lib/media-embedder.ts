/**
 * @file server/lib/media-embedder.ts
 * @description Downloads media from external URLs and embeds as local files
 */

import { createWriteStream, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { join } from "node:path";
import type { DiskFile, MediaMapping } from "../types.js";

// ── Constants ───────────────────────────────────────────────────────────────

/** Video hosting domains — never download */
const VIDEO_HOST_DOMAINS = new Set([
  "youtube.com", "www.youtube.com", "youtu.be",
  "vimeo.com", "player.vimeo.com",
  "dailymotion.com", "www.dailymotion.com",
  "tiktok.com", "www.tiktok.com",
]);

/** Video file extensions — skip */
const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".avi", ".mkv", ".m4v"]);

/** Image file extensions for generic matching (Prong 1) */
const IMAGE_EXTENSIONS = new Set([
  ".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg",
  ".ico", ".bmp", ".tiff", ".avif",
]);

/** Match any https:// URL ending with a known image extension */
const EXTERNAL_IMAGE_URL_PATTERN =
  /https:\/\/[^"'\s)]+\.(?:jpg|jpeg|png|gif|webp|svg|ico|bmp|tiff|avif)/gi;

/** Max file size to embed (10 MB) */
const MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024;

/** Known page-level image fields */
const PAGE_IMAGE_FIELDS = [
  "logo", "favicon", "og_image", "hero_image", "banner", "bottom_cta_bg_image",
] as const;

/** Known section-level content image fields */
const SECTION_CONTENT_IMAGE_FIELDS = [
  "image", "background_image",
] as const;

// ── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Simple hash function for URL deduplication
 */
function simpleHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash);
}

/**
 * Extract a safe filename from a URL
 */
function urlToFilename(url: string): string {
  try {
    const urlObj = new URL(url);
    const pathParts = urlObj.pathname.split("/");
    const filename = pathParts[pathParts.length - 1] || "file";

    // Clean up the filename
    let clean = filename
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .toLowerCase();

    // Ensure it has an extension
    if (!clean.includes(".")) {
      const ext = getExtensionFromUrl(url);
      clean += ext || ".jpg";
    }

    // Add hash of URL to ensure uniqueness
    const hash = simpleHash(url).toString(16).slice(0, 8);
    const ext = clean.substring(clean.lastIndexOf("."));
    const name = clean.substring(0, clean.lastIndexOf("."));

    return `${name}_${hash}${ext}`;
  } catch /* v8 ignore next -- unreachable: isExcludedUrl catches malformed URLs before urlToFilename is called */ {
    return `media_${simpleHash(url).toString(16).slice(0, 8)}.jpg`;
  }
}

/**
 * Try to extract a known image extension from anywhere in the URL
 */
function getExtensionFromUrl(url: string): string | null {
  const lower = url.toLowerCase();
  for (const ext of IMAGE_EXTENSIONS) {
    if (lower.includes(ext)) return ext;
  }
  return null;
}

/**
 * Check if a URL should be excluded (video host or video extension)
 */
function isExcludedUrl(url: string): boolean {
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname.toLowerCase();

    // Check video hosting domains
    if (VIDEO_HOST_DOMAINS.has(hostname)) return true;

    // Check video extensions
    const pathname = urlObj.pathname.toLowerCase();
    const lastDot = pathname.lastIndexOf(".");
    if (lastDot !== -1) {
      const ext = pathname.substring(lastDot);
      if (VIDEO_EXTENSIONS.has(ext)) return true;
    }

    return false;
  } catch /* v8 ignore next -- unreachable: isHttpsUrl guarantees valid URL strings starting with "https://" */ {
    return true; // Malformed URL → exclude
  }
}

/**
 * Check if a string is a valid https URL
 */
function isHttpsUrl(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("https://");
}

/** Supabase storage thumbnail transform: quality only, no dimension restrictions */
const THUMB_QUALITY = 75;

/**
 * Generate a Supabase image transform URL for thumbnails.
 * Returns null if the URL is not a Supabase storage URL.
 */
function getSupabaseThumbUrl(url: string): string | null {
  if (!url.includes('/storage/v1/object/public/')) return null;
  return (
    url.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/') +
    `?quality=${THUMB_QUALITY}`
  );
}

/**
 * Add a URL to the mapping if it passes validation
 */
function addUrlToMap(url: string, urls: Map<string, MediaMapping>, isGalleryImage = false): void {
  if (urls.has(url) || isExcludedUrl(url)) return;
  const filename = urlToFilename(url);
  const mapping: MediaMapping = {
    originalUrl: url,
    filename,
    localPath: `/media/${filename}`,
  };

  // Gallery images get an additional thumbnail download for fast grid loading.
  // Full-size is also downloaded and rewritten to a local path for lightbox use.
  if (isGalleryImage) {
    const thumbDownloadUrl = getSupabaseThumbUrl(url);
    if (thumbDownloadUrl) {
      mapping.thumbnailDownloadUrl = thumbDownloadUrl;
      mapping.thumbnailLocalPath = `/media/t/${filename}`;
      mapping.galleryImage = true;
    } else {
      console.warn(`[media-embedder] Gallery image NOT Supabase URL, no thumbnail: ${url.substring(0, 80)}`);
    }
  }

  urls.set(url, mapping);
}

// ── Prong 2: Field-Targeted Extraction ──────────────────────────────────────

/**
 * Extract image URLs from known image fields in page/blog data.
 * Handles extension-less CDN URLs (Unsplash, Cloudinary, etc.)
 */
function extractFieldUrls(
  data: Record<string, unknown>,
  urls: Map<string, MediaMapping>,
): void {
  const pageData = data.page as Record<string, unknown> | undefined;
  const blogData = data.blog as Array<Record<string, unknown>> | undefined;

  if (pageData) {
    // Page-level image fields
    for (const field of PAGE_IMAGE_FIELDS) {
      const val = pageData[field];
      if (isHttpsUrl(val)) addUrlToMap(val, urls);
    }

    // Section-level fields
    const sections = pageData.sections as Array<Record<string, unknown>> | undefined;
    if (Array.isArray(sections)) {
      for (const section of sections) {
        extractSectionImageUrls(section, urls);
      }
    }
  }

  // Blog posts
  if (Array.isArray(blogData)) {
    for (const post of blogData) {
      const featured = post.featured_image;
      if (isHttpsUrl(featured)) addUrlToMap(featured, urls);
    }
  }
}

/**
 * Extract image URLs from a single section's known fields
 */
function extractSectionImageUrls(
  section: Record<string, unknown>,
  urls: Map<string, MediaMapping>,
): void {
  // Direct section fields
  const bgImage = section.background_image;
  if (isHttpsUrl(bgImage)) addUrlToMap(bgImage, urls);

  const content = section.content as Record<string, unknown> | undefined;
  if (!content || typeof content !== "object") return;

  // content.image, content.background_image
  for (const field of SECTION_CONTENT_IMAGE_FIELDS) {
    const val = content[field];
    if (isHttpsUrl(val)) addUrlToMap(val, urls);
  }

  // content.images[] — can be string[] or {url: string}[]
  // Gallery images get thumbnail variants for fast grid loading
  const isGallery = section.type === "gallery";
  if (isGallery && Array.isArray(content.images)) {
    console.log(`[media-embedder] Gallery section "${section.label}": ${content.images.length} images`);
  }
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

  // content.testimonials[].photo / .authorImage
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

// ── Prong 1: Extension-Based Generic Walk ───────────────────────────────────

/**
 * Walk all strings in the data and extract URLs matching the image extension pattern
 */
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

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * Extract all media URLs from page data using two-pronged strategy:
 *   Prong 1 — Extension-based: any https URL with known image extension
 *   Prong 2 — Field-targeted: known image fields (handles extension-less CDN URLs)
 */
export function extractMediaUrls(pageData: Record<string, unknown>): MediaMapping[] {
  const urls = new Map<string, MediaMapping>();

  // Prong 2 first — field-targeted (handles extension-less URLs)
  extractFieldUrls(pageData, urls);

  // Prong 1 — generic walk with extension matching
  extractPatternUrls(pageData, urls);

  return Array.from(urls.values());
}

/**
 * Rewrite media URLs in page data to point to local paths
 */
export function rewriteMediaUrls(
  pageData: Record<string, unknown>,
  urlMapping: Map<string, string>
): Record<string, unknown> {
  function rewrite(obj: unknown): unknown {
    if (typeof obj === "string") {
      let result = obj;
      for (const [originalUrl, localPath] of urlMapping) {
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
 * Returns the final file size on success, throws on failure.
 */
async function streamToDisk(
  url: string,
  destPath: string,
): Promise<number> {
  const tmpPath = `${destPath}.tmp`;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    // Size guard: check Content-Length before streaming
    const contentLength = response.headers.get("content-length");
    if (contentLength && parseInt(contentLength, 10) > MAX_DOWNLOAD_BYTES) {
      throw new Error(
        `File too large (${(parseInt(contentLength, 10) / 1024 / 1024).toFixed(1)}MB > 10MB limit)`
      );
    }

    if (!response.body) {
      throw new Error("Response body is null");
    }

    await pipeline(
      Readable.fromWeb(response.body as import("stream/web").ReadableStream),
      createWriteStream(tmpPath),
    );

    // Check actual file size after streaming
    const { size } = statSync(tmpPath);
    if (size > MAX_DOWNLOAD_BYTES) {
      unlinkSync(tmpPath);
      throw new Error(
        `File too large after download (${(size / 1024 / 1024).toFixed(1)}MB > 10MB limit)`
      );
    }

    renameSync(tmpPath, destPath);
    return size;
  } catch (err) {
    // Clean up tmp file if it exists
    try { unlinkSync(tmpPath); } catch { /* ignore */ }
    throw err;
  }
}

/**
 * Download media files and stream them to disk under exportDir/media/.
 * Includes size guard (10MB max) and content-type validation for extension-less URLs.
 */
export async function downloadMediaFiles(
  mediaUrls: MediaMapping[],
  exportDir: string,
): Promise<{ files: DiskFile[]; errors: string[] }> {
  // Ensure media directories exist
  mkdirSync(join(exportDir, "media", "t"), { recursive: true });

  const files: DiskFile[] = [];
  const errors: string[] = [];

  // Process in batches to avoid overwhelming the server
  const BATCH_SIZE = 5;

  for (let i = 0; i < mediaUrls.length; i += BATCH_SIZE) {
    const batch = mediaUrls.slice(i, i + BATCH_SIZE);

    const results = await Promise.allSettled(
      batch.map(async (mapping) => {
        try {
          const outputFiles: DiskFile[] = [];

          // Gallery images: download thumbnail via Supabase transform API.
          // Full-size is also downloaded below for lightbox use.
          if (mapping.galleryImage && mapping.thumbnailDownloadUrl) {
            try {
              const thumbDiskPath = join(exportDir, "media", "t", mapping.filename);
              const thumbSize = await streamToDisk(
                mapping.thumbnailDownloadUrl,
                thumbDiskPath,
              );
              outputFiles.push({
                path: `public/media/t/${mapping.filename}`,
                diskPath: thumbDiskPath,
                encoding: "binary" as const,
                size: thumbSize,
              });
            } catch (thumbErr) {
              console.error(`[media-embedder] Thumbnail download FAILED for ${mapping.filename}: ${thumbErr}`);
            }
          }

          // Full-size: check content-type for extension-less URLs before streaming
          const headResponse = await fetch(mapping.originalUrl, { method: "HEAD" }).catch(() => null);
          const contentType = headResponse?.headers.get("content-type") || "";
          const hasImageExtension = EXTERNAL_IMAGE_URL_PATTERN.test(mapping.originalUrl);
          // Reset regex lastIndex since it's global
          EXTERNAL_IMAGE_URL_PATTERN.lastIndex = 0;

          if (!hasImageExtension && contentType && !contentType.startsWith("image/")) {
            throw new Error(`Not an image (content-type: ${contentType})`);
          }

          const fullDiskPath = join(exportDir, "media", mapping.filename);
          const size = await streamToDisk(
            mapping.originalUrl,
            fullDiskPath,
          );

          outputFiles.push({
            path: `public/media/${mapping.filename}`,
            diskPath: fullDiskPath,
            encoding: "binary" as const,
            size,
          });

          return outputFiles;
        } catch (error) {
          throw new Error(`Failed to download ${mapping.originalUrl}: ${error}`);
        }
      })
    );

    for (const result of results) {
      if (result.status === "fulfilled") {
        files.push(...result.value);
      } else {
        errors.push(result.reason?.message || "Unknown download error");
      }
    }
  }

  return { files, errors };
}

/**
 * Process page data: extract URLs, download media, rewrite URLs
 */
export async function embedMedia(
  pageData: Record<string, unknown>,
  blogData: Array<Record<string, unknown>> = [],
  exportDir: string,
): Promise<{
  rewrittenPageData: Record<string, unknown>;
  rewrittenBlogData: Array<Record<string, unknown>>;
  mediaFiles: DiskFile[];
  errors: string[];
}> {
  // Extract all media URLs from page and blog data
  const allData = { page: pageData, blog: blogData };
  const mediaUrls = extractMediaUrls(allData);

  const galleryCount = mediaUrls.filter(m => m.galleryImage).length;
  const withThumb = mediaUrls.filter(m => m.thumbnailDownloadUrl).length;
  console.log(`[media-embedder] Found ${mediaUrls.length} media URLs (${galleryCount} gallery, ${withThumb} with thumbnail URL)`);

  // Download all media files
  const { files: mediaFiles, errors } = await downloadMediaFiles(mediaUrls, exportDir);

  const thumbCount = mediaFiles.filter(f => f.path.includes('/media/t/')).length;
  const fullCount = mediaFiles.length - thumbCount;
  console.log(`[media-embedder] Downloaded ${fullCount} full-size + ${thumbCount} thumbnails, ${errors.length} errors`);

  // Create URL mapping for successful downloads
  const urlMapping = new Map<string, string>();
  for (const mapping of mediaUrls) {
    // Check if we successfully downloaded this file
    const wasDownloaded = mediaFiles.some(f => f.path === `public/media/${mapping.filename}`);
    if (wasDownloaded) {
      urlMapping.set(mapping.originalUrl, mapping.localPath);
    }
  }

  // Rewrite URLs in page and blog data
  const rewrittenPageData = rewriteMediaUrls(pageData, urlMapping);
  const rewrittenBlogData = blogData.map(post => rewriteMediaUrls(post, urlMapping));

  return {
    rewrittenPageData,
    rewrittenBlogData,
    mediaFiles,
    errors,
  };
}
