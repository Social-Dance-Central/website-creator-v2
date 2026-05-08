/**
 * @file server/lib/r2.ts
 * @description Cloudflare R2 client and helpers for media storage.
 *
 * Single bucket (sdc-media) with per-page prefixes:
 *   pages/{pageId}/media/{filename}
 *   pages/{pageId}/media/t/{filename}  (thumbnails)
 *
 * Editor uploads via presigned URLs (zero server RAM).
 * Exported sites reference R2 public CDN URLs directly.
 */

import {
  S3Client,
  PutObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  R2_ENDPOINT,
  R2_ACCESS_KEY,
  R2_SECRET_KEY,
  R2_BUCKET,
  R2_PUBLIC_URL,
  R2_CONFIGURED,
} from "../config/env.js";

// ── S3 Client ──────────────────────────────────────────────────────────────

let client: S3Client | null = null;

function getClient(): S3Client {
  if (!R2_CONFIGURED) {
    throw new Error(
      "Cloudflare R2 not configured. Set R2_ENDPOINT, R2_ACCESS_KEY, R2_SECRET_KEY, R2_PUBLIC_URL."
    );
  }
  if (!client) {
    client = new S3Client({
      region: "auto",
      endpoint: R2_ENDPOINT,
      credentials: {
        accessKeyId: R2_ACCESS_KEY,
        secretAccessKey: R2_SECRET_KEY,
      },
      forcePathStyle: true,
    });
  }
  return client;
}

// ── Public URL helpers ─────────────────────────────────────────────────────

export function getMediaPublicUrl(pageId: string, filename: string): string {
  return `${R2_PUBLIC_URL}/pages/${pageId}/media/${filename}`;
}

export function getThumbnailPublicUrl(pageId: string, filename: string): string {
  return `${R2_PUBLIC_URL}/pages/${pageId}/media/t/${filename}`;
}

/**
 * Convert an R2 object key to its public CDN URL.
 */
export function keyToPublicUrl(key: string): string {
  return `${R2_PUBLIC_URL}/${key}`;
}

// ── Presigned upload URL ───────────────────────────────────────────────────

/**
 * Generate a presigned PUT URL for direct browser → R2 upload.
 * The browser uploads directly to R2, bypassing the server entirely.
 *
 * @returns { uploadUrl, publicUrl, key }
 */
export async function generateUploadUrl(
  pageId: string,
  filename: string,
  contentType: string,
): Promise<{ uploadUrl: string; publicUrl: string; key: string }> {
  const s3 = getClient();
  const key = `pages/${pageId}/media/${filename}`;

  const command = new PutObjectCommand({
    Bucket: R2_BUCKET,
    Key: key,
    ContentType: contentType,
    CacheControl: "public, max-age=31536000, immutable",
  });

  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 600 }); // 10 min
  const publicUrl = `${R2_PUBLIC_URL}/${key}`;

  return { uploadUrl, publicUrl, key };
}

// ── Delete objects ─────────────────────────────────────────────────────────

/**
 * Delete specific objects by key.
 */
export async function deleteObjects(keys: string[]): Promise<number> {
  if (keys.length === 0) return 0;
  const s3 = getClient();

  let deleted = 0;
  // S3 DeleteObjects supports up to 1000 keys per request
  for (let i = 0; i < keys.length; i += 1000) {
    const batch = keys.slice(i, i + 1000);
    await s3.send(new DeleteObjectsCommand({
      Bucket: R2_BUCKET,
      Delete: { Objects: batch.map(Key => ({ Key })) },
    }));
    deleted += batch.length;
  }

  return deleted;
}

/**
 * Delete all objects under a prefix (e.g., pages/{pageId}/).
 * Used when a page is deleted.
 */
export async function deletePrefix(prefix: string): Promise<number> {
  const objects = await listObjects(prefix);
  if (objects.length === 0) return 0;
  return deleteObjects(objects.map(o => o.key));
}

// ── List objects ───────────────────────────────────────────────────────────

interface R2Object {
  key: string;
  size: number;
  lastModified?: Date;
}

/**
 * List all objects under a prefix.
 */
export async function listObjects(prefix: string): Promise<R2Object[]> {
  const s3 = getClient();
  const objects: R2Object[] = [];
  let continuationToken: string | undefined;

  do {
    const response = await s3.send(new ListObjectsV2Command({
      Bucket: R2_BUCKET,
      Prefix: prefix,
      ContinuationToken: continuationToken,
    }));

    for (const obj of response.Contents || []) {
      if (obj.Key && obj.Size !== undefined) {
        objects.push({
          key: obj.Key,
          size: obj.Size,
          lastModified: obj.LastModified,
        });
      }
    }

    continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined;
  } while (continuationToken);

  return objects;
}

// ── Cleanup helpers ────────────────────────────────────────────────────────

/**
 * Find and delete orphaned media files for a page.
 * Compares R2 objects against a set of referenced URLs.
 *
 * @param pageId - The page ID
 * @param referencedUrls - Set of public URLs that are still in use
 * @returns Number of files deleted
 */
export async function cleanupOrphanedMedia(
  pageId: string,
  referencedUrls: Set<string>,
): Promise<{ deleted: number; errors: string[] }> {
  const prefix = `pages/${pageId}/media/`;
  const objects = await listObjects(prefix);
  const errors: string[] = [];

  const orphanedKeys = objects
    .filter(obj => !referencedUrls.has(keyToPublicUrl(obj.key)))
    .map(obj => obj.key);

  if (orphanedKeys.length === 0) {
    return { deleted: 0, errors };
  }

  try {
    const deleted = await deleteObjects(orphanedKeys);
    console.log(`[r2] Cleaned up ${deleted} orphaned files for page ${pageId}`);
    return { deleted, errors };
  } catch (err) {
    const msg = `Failed to delete orphaned files: ${err instanceof Error ? err.message : String(err)}`;
    errors.push(msg);
    return { deleted: 0, errors };
  }
}

/**
 * Migrate a list of Supabase Storage URLs to R2.
 * Downloads each image from Supabase and uploads it to R2 under
 * pages/{pageId}/media/{filename}.
 *
 * @returns urlMapping - Map from original Supabase URL to new R2 URL
 * @returns errors - List of error messages for failed migrations
 */
export async function migrateSupabaseToR2(
  pageId: string,
  supabaseUrls: { originalUrl: string; filename: string }[],
): Promise<{ urlMapping: Map<string, string>; errors: string[] }> {
  const s3 = getClient();
  const urlMapping = new Map<string, string>();
  const errors: string[] = [];

  for (const { originalUrl, filename } of supabaseUrls) {
    try {
      // Download from Supabase into a Buffer
      const response = await fetch(originalUrl);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const contentType = response.headers.get("content-type") || "image/jpeg";
      const key = `pages/${pageId}/media/${filename}`;

      // Upload to R2
      await s3.send(new PutObjectCommand({
        Bucket: R2_BUCKET,
        Key: key,
        Body: buffer,
        ContentType: contentType,
        ContentLength: buffer.length,
        CacheControl: "public, max-age=31536000, immutable",
      }));

      urlMapping.set(originalUrl, `${R2_PUBLIC_URL}/${key}`);
      console.log(`[r2] Migrated: ${key} (${(buffer.length / 1024).toFixed(1)}KB)`);
    } catch (err) {
      const msg = `Failed to migrate ${originalUrl}: ${err instanceof Error ? err.message : String(err)}`;
      console.error(`[r2] ${msg}`);
      errors.push(msg);
    }
  }

  return { urlMapping, errors };
}

/**
 * Check if R2 is configured and available.
 */
export function isR2Available(): boolean {
  return R2_CONFIGURED;
}

/**
 * Get the configured public URL base.
 */
export function getR2PublicUrl(): string {
  return R2_PUBLIC_URL;
}
