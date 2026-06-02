/**
 * @file server/shared/r2-media.ts
 * @description Cloudflare R2 client for editor media uploads (presigned PUT).
 *
 * Self-contained: reads `process.env` directly so it works without touching the
 * Zod env schemas. When R2 is not fully configured, callers fall back to
 * Supabase Storage (see `src/lib/media-upload.ts`).
 *
 * Media lives in a single bucket (default `sdc-media`) under caller-supplied
 * prefixes (e.g. `pages/{pageId}/{filename}`). The browser uploads directly to
 * R2 via a short-lived presigned URL, bypassing server RAM entirely.
 */

import {
  S3Client,
  PutObjectCommand,
  DeleteObjectsCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// ── Environment ──────────────────────────────────────────────────────────────

const R2_ENDPOINT = process.env.R2_ENDPOINT;
const R2_ACCESS_KEY = process.env.R2_ACCESS_KEY;
const R2_SECRET_KEY = process.env.R2_SECRET_KEY;
const R2_MEDIA_BUCKET = process.env.R2_MEDIA_BUCKET ?? "sdc-media";
// Public base URL of the media bucket. Canonical name is
// R2_MEDIA_BUCKET_PUBLIC_URL (pairs with R2_MEDIA_BUCKET); the legacy
// R2_PUBLIC_URL is still accepted as a fallback for existing deployments.
const R2_MEDIA_BUCKET_PUBLIC_URL =
  process.env.R2_MEDIA_BUCKET_PUBLIC_URL ?? process.env.R2_PUBLIC_URL;

/**
 * True only when every value required to talk to R2 and serve public URLs is
 * present. Used to decide whether to issue presigned URLs or signal the client
 * to fall back to Supabase Storage.
 */
export function isR2MediaConfigured(): boolean {
  return Boolean(R2_ENDPOINT && R2_ACCESS_KEY && R2_SECRET_KEY && R2_MEDIA_BUCKET_PUBLIC_URL);
}

/**
 * Non-secret snapshot of the R2 media configuration for diagnostics (exposed
 * via the web /health endpoint). Reports only whether each var is *present*
 * (never its value) plus the resolved bucket name — the bucket isn't a secret
 * and is the usual culprit (a wrong/absent `R2_MEDIA_BUCKET` defaults to
 * `sdc-media`, which fails uploads with NoSuchBucket).
 */
export function r2MediaStatus(): {
  configured: boolean;
  bucket: string;
  vars: { endpoint: boolean; accessKey: boolean; secretKey: boolean; publicUrl: boolean };
} {
  return {
    configured: isR2MediaConfigured(),
    bucket: R2_MEDIA_BUCKET,
    vars: {
      endpoint: Boolean(R2_ENDPOINT),
      accessKey: Boolean(R2_ACCESS_KEY),
      secretKey: Boolean(R2_SECRET_KEY),
      publicUrl: Boolean(R2_MEDIA_BUCKET_PUBLIC_URL),
    },
  };
}

// ── S3 client (lazy singleton) ───────────────────────────────────────────────

let client: S3Client | null = null;

function getClient(): S3Client {
  if (!isR2MediaConfigured()) {
    throw new Error(
      "Cloudflare R2 media not configured. Set R2_ENDPOINT, R2_ACCESS_KEY, R2_SECRET_KEY, R2_MEDIA_BUCKET_PUBLIC_URL.",
    );
  }
  client ??= new S3Client({
    region: "auto",
    endpoint: R2_ENDPOINT,
    credentials: {
      accessKeyId: R2_ACCESS_KEY ?? "",
      secretAccessKey: R2_SECRET_KEY ?? "",
    },
    forcePathStyle: true,
  });
  return client;
}

// ── Presigned upload URL ─────────────────────────────────────────────────────

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

/**
 * Generate a presigned PUT URL for a direct browser → R2 upload.
 *
 * @param path        Object key prefix (e.g. `pages/{pageId}` or `uploads`).
 * @param filename    Original filename; sanitized before use as the key suffix.
 * @param contentType MIME type to bind to the upload.
 * @returns `{ uploadUrl, publicUrl, key }`
 */
export async function generateMediaUploadUrl(
  path: string,
  filename: string,
  contentType: string,
): Promise<{ uploadUrl: string; publicUrl: string; key: string }> {
  const s3 = getClient();
  const safeName = sanitizeFilename(filename);
  const key = `${path}/${safeName}`;

  const command = new PutObjectCommand({
    Bucket: R2_MEDIA_BUCKET,
    Key: key,
    ContentType: contentType,
    CacheControl: "public, max-age=31536000, immutable",
  });

  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 600 });
  const publicUrl = `${R2_MEDIA_BUCKET_PUBLIC_URL ?? ""}/${key}`;

  return { uploadUrl, publicUrl, key };
}

// ── Migrate external URLs → R2 ───────────────────────────────────────────────

/**
 * Download each `originalUrl` and re-upload it to R2 under
 * `pages/{pageId}/media/{filename}`, returning a map from the original URL to
 * its new R2 public URL.
 *
 * Failures are collected per item (the batch is never aborted): a failed
 * download or upload adds an entry to `errors` and simply omits that URL from
 * `urlMapping`, so partial migrations are safe to apply.
 *
 * @param pageId Owning page id; used as the R2 key prefix.
 * @param items  `{ originalUrl, filename }` pairs; `filename` is sanitized and
 *               is expected to already be collision-safe (e.g. hash-prefixed).
 * @returns `{ urlMapping, errors }`
 */
export async function migrateUrlsToR2(
  pageId: string,
  items: { originalUrl: string; filename: string }[],
): Promise<{ urlMapping: Record<string, string>; errors: string[] }> {
  const s3 = getClient();
  const entries: [string, string][] = [];
  const errors: string[] = [];

  for (const { originalUrl, filename } of items) {
    try {
      const response = await fetch(originalUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${String(response.status)}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const contentType =
        response.headers.get("content-type") ?? "application/octet-stream";
      const key = `pages/${pageId}/media/${sanitizeFilename(filename)}`;

      await s3.send(
        new PutObjectCommand({
          Bucket: R2_MEDIA_BUCKET,
          Key: key,
          Body: buffer,
          ContentType: contentType,
          ContentLength: buffer.length,
          CacheControl: "public, max-age=31536000, immutable",
        }),
      );

      entries.push([originalUrl, `${R2_MEDIA_BUCKET_PUBLIC_URL ?? ""}/${key}`]);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`Failed to migrate ${originalUrl}: ${message}`);
    }
  }

  return { urlMapping: Object.fromEntries(entries), errors };
}

// ── Delete objects ───────────────────────────────────────────────────────────

/**
 * Delete media objects by key. S3 `DeleteObjects` accepts up to 1000 keys per
 * request, so larger lists are chunked. Returns the number of keys submitted
 * for deletion.
 */
export async function deleteMediaObjects(keys: string[]): Promise<number> {
  if (keys.length === 0) return 0;
  const s3 = getClient();

  let deleted = 0;
  for (let i = 0; i < keys.length; i += 1000) {
    const batch = keys.slice(i, i + 1000);
    await s3.send(
      new DeleteObjectsCommand({
        Bucket: R2_MEDIA_BUCKET,
        Delete: { Objects: batch.map((Key) => ({ Key })) },
      }),
    );
    deleted += batch.length;
  }

  return deleted;
}
