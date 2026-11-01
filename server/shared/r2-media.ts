/**
 * @file server/shared/r2-media.ts
 * @description Cloudflare R2 client for editor media uploads (presigned PUT).
 *
 * Config comes from `sharedEnv` (server/shared/env.ts's `baseEnvSchema`)
 * rather than either process-specific schema: this module runs in both the
 * web process (presigned uploads) and the worker (transcode/export media
 * embedding). R2 is the sole media store; when it is not fully configured,
 * uploads are rejected (see `src/lib/media-upload.ts`) — there is no fallback.
 *
 * Media lives in a single bucket (default `sdc-media`) under caller-supplied
 * prefixes (e.g. `pages/{pageId}/{filename}`). The browser uploads directly to
 * R2 via a short-lived presigned URL, bypassing server RAM entirely.
 */

import {
  type S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  HeadBucketCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { getR2Client } from "./r2-client.js";
import { safeFetch } from "./safe-download.js";
import { getLogger } from "./logger.js";
import { mediaUploadPathForPage } from "./media-keys.js";
import { sharedEnv } from "./env.js";

// ── Environment ──────────────────────────────────────────────────────────────

const R2_ENDPOINT = sharedEnv.R2_ENDPOINT;
const R2_ACCESS_KEY = sharedEnv.R2_ACCESS_KEY;
const R2_SECRET_KEY = sharedEnv.R2_SECRET_KEY;
const R2_MEDIA_BUCKET = sharedEnv.R2_MEDIA_BUCKET;
// Public base URL of the media bucket. Canonical name is
// R2_MEDIA_BUCKET_PUBLIC_URL (pairs with R2_MEDIA_BUCKET); the legacy
// R2_PUBLIC_URL is still accepted. Defaults to the SDC media domain — that
// domain must be attached to the R2 media bucket as a custom domain in
// Cloudflare for the resulting URLs to actually resolve.
const R2_MEDIA_BUCKET_PUBLIC_URL =
  sharedEnv.R2_MEDIA_BUCKET_PUBLIC_URL ??
  sharedEnv.R2_PUBLIC_URL ??
  "https://media.socialdancecentral.com";

/**
 * True only when the R2 credentials needed to talk to the bucket are present.
 * The bucket name and public URL both have sensible defaults, so only the
 * endpoint + access/secret keys are required. Used to decide whether to issue
 * presigned URLs or reject the upload as unconfigured (there is no fallback store).
 */
export function isR2MediaConfigured(): boolean {
  return Boolean(R2_ENDPOINT && R2_ACCESS_KEY && R2_SECRET_KEY);
}

/**
 * Non-secret snapshot of the R2 media configuration for diagnostics (exposed
 * via the admin-only web /health/diagnostics endpoint). Credentials are reported
 * only as booleans (never their values); the resolved bucket name and public URL
 * are surfaced
 * directly — they aren't secrets and are the usual culprits (a wrong/absent
 * `R2_MEDIA_BUCKET` defaults to `sdc-media`, which fails uploads with
 * NoSuchBucket; the public URL must point at that same bucket's domain).
 */
export function r2MediaStatus(): {
  configured: boolean;
  bucket: string;
  publicUrl: string;
  vars: { endpoint: boolean; accessKey: boolean; secretKey: boolean };
} {
  return {
    configured: isR2MediaConfigured(),
    bucket: R2_MEDIA_BUCKET,
    publicUrl: R2_MEDIA_BUCKET_PUBLIC_URL,
    vars: {
      endpoint: Boolean(R2_ENDPOINT),
      accessKey: Boolean(R2_ACCESS_KEY),
      secretKey: Boolean(R2_SECRET_KEY),
    },
  };
}

/**
 * Liveness probe for R2: issues a HEAD against the media bucket to confirm the
 * store is reachable and the credentials are accepted. Rejects if unreachable.
 * Used by the /readiness endpoint; callers should treat `!isR2MediaConfigured()`
 * as not-configured rather than calling this (getClient throws in that case).
 */
export async function checkR2Connection(signal?: AbortSignal): Promise<void> {
  await getClient().send(new HeadBucketCommand({ Bucket: R2_MEDIA_BUCKET }), { abortSignal: signal });
}

// ── S3 client (lazy singleton) ───────────────────────────────────────────────

let client: S3Client | null = null;

function getClient(): S3Client {
  if (!isR2MediaConfigured()) {
    throw new Error(
      "Cloudflare R2 media not configured. Set R2_ENDPOINT, R2_ACCESS_KEY, R2_SECRET_KEY.",
    );
  }
  client ??= getR2Client(R2_ENDPOINT, R2_ACCESS_KEY, R2_SECRET_KEY);
  return client;
}

// ── R2 request concurrency gate ──────────────────────────────────────────────

/**
 * Process-wide cap on concurrent in-flight R2 media requests, held BELOW the
 * shared client's httpsAgent `maxSockets` (64, see r2-client.ts). smithy's
 * `connectionTimeout` timer starts the moment a request is handed to the agent;
 * if the socket pool is exhausted the request sits queued with no socket and the
 * timer still fires — reported as "the request socket did not establish a
 * connection … within the configured timeout". Gating dispatch here means smithy
 * never sees more concurrent requests than it has sockets, so that timeout only
 * ever measures a real dial, never queue-wait. This bounds AGGREGATE demand
 * across all pollers/jobs in the process (the per-job IO_BATCH_SIZE in the
 * variant job cannot), which is the actual saturation source during bulk
 * backfills. Default 48 leaves headroom for the ungated direct R2 callers
 * (export / push-to-github / zip / manifests) — the transcode streaming legs
 * (getMediaObjectStream/putMediaObjectStream below) are gated too, just not
 * via a plain withR2Slot wrap; see their own docs for why.
 */
const R2_MAX_INFLIGHT = Math.min(64, Math.max(1, sharedEnv.R2_MAX_INFLIGHT ?? 48));

let r2Inflight = 0;
const r2Waiters: Array<() => void> = [];

function acquireR2Slot(): Promise<void> {
  if (r2Inflight < R2_MAX_INFLIGHT) {
    r2Inflight += 1;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => r2Waiters.push(resolve));
}

function releaseR2Slot(): void {
  const next = r2Waiters.shift();
  if (next) {
    // Hand the slot straight to the next waiter — r2Inflight stays constant.
    next();
  } else {
    r2Inflight -= 1;
  }
}

/**
 * Run `fn` while holding one R2 concurrency slot, releasing it on both success
 * and failure. Wrap the FULL operation (e.g. a GET's body-drain, not just
 * `send()`), so the slot is held for the socket's entire lifetime.
 */
async function withR2Slot<T>(fn: () => Promise<T>): Promise<T> {
  await acquireR2Slot();
  try {
    return await fn();
  } finally {
    releaseR2Slot();
  }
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
  if (contentType.toLowerCase().includes("svg")) throw new Error("SVG requires server sanitization");
  const s3 = getClient();
  const safeName = sanitizeFilename(filename);
  // A caller can name a new upload, but cannot mint a PUT for an existing key.
  const key = `${path}/${randomUUID()}-${safeName}`;

  // NB: only `ContentType` is bound here. Every header set on a presigned
  // PutObjectCommand becomes a *signed* header the browser must replay exactly,
  // and the direct browser PUT (src/lib/media-upload.ts) only sends
  // `Content-Type`. Binding `CacheControl` too would make R2 reject the upload
  // with 403 SignatureDoesNotMatch. Cache-Control on stored objects is set by
  // the server-side puts (putMediaObject / migrateUrlsToR2) and the CDN edge.
  const command = new PutObjectCommand({
    Bucket: R2_MEDIA_BUCKET,
    Key: key,
    ContentType: contentType,
  });

  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 600 });
  const publicUrl = `${R2_MEDIA_BUCKET_PUBLIC_URL}/${key}`;

  return { uploadUrl, publicUrl, key };
}

// ── Migrate external URLs → R2 ───────────────────────────────────────────────

/** Ceiling on a single migrated asset (matches the export embedder's spirit). */
const MAX_MIGRATE_BYTES = 25 * 1024 * 1024;

/**
 * True for a MIME type we're willing to store. We migrate from arbitrary,
 * user-supplied hosts, so an unexpected `text/html` (an error page, a login
 * wall) must never be silently stored as if it were the asset. `octet-stream`
 * is allowed only as a generic-binary fallback (see caller).
 */
function isAllowedMigrateContentType(contentType: string): boolean {
  const type = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  return (
    type.startsWith("image/") ||
    type.startsWith("video/") ||
    type.startsWith("audio/") ||
    type.startsWith("font/") ||
    type === "application/pdf" ||
    type === "application/octet-stream"
  );
}

/**
 * Reject non-`https` URLs and hosts whose literal hostname string names the
 * local machine or a private network range. This is a cheap, fail-fast
 * scheme/format pre-filter only — it does no DNS resolution, so it cannot
 * catch a public hostname that resolves to a private IP. The authoritative
 * SSRF guard is `safeFetch`/`resolvePublicUrl` in safe-download.ts, which
 * pins DNS resolution. Returns a reason string when the URL should be
 * blocked, or null when it's allowed.
 */
function httpsSchemeGate(rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return "invalid URL";
  }
  if (url.protocol !== "https:") return "only https URLs are allowed";

  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host.endsWith(".localhost") ||
    host.endsWith(".internal") ||
    host.endsWith(".local") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return "host is not publicly routable";
  }
  return null;
}

/**
 * Download each `originalUrl` and re-upload it to R2 under
 * `pages/{pageId}/media/{filename}`, returning a map from the original URL to
 * its new R2 public URL.
 *
 * Because sources are arbitrary third-party hosts, each download is guarded:
 * a scheme/format pre-filter on the URL ({@link httpsSchemeGate}, followed by
 * `safeFetch`'s DNS-pinned SSRF guard), a {@link MAX_MIGRATE_BYTES} size cap
 * (checked against the `content-length` header and the actual buffer), and a
 * content-type allowlist ({@link isAllowedMigrateContentType}). A URL failing
 * any check is recorded in `errors` and skipped.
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
  if (items.length > 200) throw new Error("Migration batches are limited to 200 items");
  const deadline = Date.now() + 60_000;
  const entries: [string, string][] = [];
  const errors: string[] = [];

  for (const { originalUrl, filename } of items) {
    try {
      const blocked = httpsSchemeGate(originalUrl);
      if (blocked) {
        throw new Error(blocked);
      }

      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("Migration batch timed out; retry remaining URLs");
      const response = await safeFetch(originalUrl, { maxBytes: MAX_MIGRATE_BYTES, timeoutMs: Math.min(20_000, remaining) });
      if (!response.ok) {
        throw new Error(`HTTP ${String(response.status)}`);
      }

      const declaredLength = Number(response.headers.get("content-length"));
      if (Number.isFinite(declaredLength) && declaredLength > MAX_MIGRATE_BYTES) {
        throw new Error(
          `File too large (${(declaredLength / 1024 / 1024).toFixed(1)}MB > 25MB limit)`,
        );
      }

      const contentType =
        response.headers.get("content-type") ?? "application/octet-stream";
      if (!isAllowedMigrateContentType(contentType)) {
        throw new Error(`Unsupported content-type: ${contentType}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      let buffer = Buffer.from(arrayBuffer);
      if (contentType.split(";")[0]?.trim().toLowerCase() === "image/svg+xml") {
        const { sanitizeSvg } = await import("./sanitize-svg.js");
        buffer = Buffer.from(sanitizeSvg(buffer));
      }
      if (buffer.length > MAX_MIGRATE_BYTES) {
        throw new Error(
          `File too large after download (${(buffer.length / 1024 / 1024).toFixed(1)}MB > 25MB limit)`,
        );
      }
      const key = `${mediaUploadPathForPage(pageId)}/${sanitizeFilename(filename)}`;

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

      entries.push([originalUrl, `${R2_MEDIA_BUCKET_PUBLIC_URL}/${key}`]);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`Failed to migrate ${originalUrl}: ${message}`);
    }
  }

  return { urlMapping: Object.fromEntries(entries), errors };
}

// ── Key ↔ public URL helpers ─────────────────────────────────────────────────

/** Public CDN URL for a media object key. */
export function mediaPublicUrlForKey(key: string): string {
  return `${R2_MEDIA_BUCKET_PUBLIC_URL}/${key}`;
}

/**
 * Inverse of `mediaPublicUrlForKey`: recover the R2 object key from a public
 * media URL. Returns `null` for URLs that don't live under the media bucket's
 * public base (e.g. foreign or legacy externally-hosted URLs), which therefore
 * can't be transcoded in place.
 */
export function mediaKeyFromPublicUrl(url: string): string | null {
  const base = `${R2_MEDIA_BUCKET_PUBLIC_URL}/`;
  if (!url.startsWith(base)) return null;
  const key = url.slice(base.length);
  return key.length > 0 ? key : null;
}

// ── Get / overwrite a single object ──────────────────────────────────────────

/**
 * Thrown by {@link getMediaObject} when a fetched object exceeds the caller's
 * `maxBytes` ceiling. A distinct type (mirroring the byte-cap message style of
 * {@link migrateUrlsToR2}) so callers can tell an oversized object — a PERMANENT
 * condition that must never be retried — apart from a transient R2 error.
 */
export class MediaObjectTooLargeError extends Error {
  readonly key: string;
  readonly size: number;
  readonly maxBytes: number;
  constructor(key: string, size: number, maxBytes: number) {
    super(
      `R2 object ${key} is ${(size / 1024 / 1024).toFixed(1)}MB, exceeding the ` +
        `${(maxBytes / 1024 / 1024).toFixed(1)}MB limit`,
    );
    this.name = "MediaObjectTooLargeError";
    this.key = key;
    this.size = size;
    this.maxBytes = maxBytes;
  }
}

/**
 * HEAD a media object and return its stored size (`ContentLength`) and content
 * type WITHOUT downloading the body. Used as a pre-flight size guard before a
 * buffering GET (see the image-variant job). Unlike {@link mediaObjectExists}
 * (which maps a 404 → `false`), a missing object / transient error propagates
 * here so callers can decide how to treat it. Dispatches through the same
 * concurrency slot as the other single-object ops.
 */
export async function headMediaObject(
  key: string,
): Promise<{ contentLength?: number; contentType?: string }> {
  const s3 = getClient();
  return withR2Slot(async () => {
    const response = await s3.send(
      new HeadObjectCommand({ Bucket: R2_MEDIA_BUCKET, Key: key }),
    );
    return {
      contentLength: response.ContentLength,
      contentType: response.ContentType,
    };
  });
}

/**
 * Download a media object into memory.
 *
 * @param key      Object key to fetch.
 * @param maxBytes Optional ceiling on the object size. When set, the fetch
 *   rejects with {@link MediaObjectTooLargeError} if either the response's
 *   declared `ContentLength` (checked before the body is drained) or the actual
 *   buffered length exceeds it — a defence-in-depth guard against an oversized
 *   upload OOM-ing a buffering caller. Omitting it preserves the prior
 *   unbounded behaviour for existing callers.
 */
export async function getMediaObject(
  key: string,
  maxBytes?: number,
): Promise<{ body: Buffer; contentType?: string }> {
  const s3 = getClient();
  // Hold the slot across BOTH send() and the body drain: the socket stays busy
  // streaming the response until transformToByteArray() resolves.
  return withR2Slot(async () => {
    const response = await s3.send(
      new GetObjectCommand({ Bucket: R2_MEDIA_BUCKET, Key: key }),
    );
    if (!response.Body) {
      throw new Error(`R2 object has no body: ${key}`);
    }
    // Fail fast on a declared ContentLength before draining the body into RAM.
    if (
      maxBytes !== undefined &&
      typeof response.ContentLength === "number" &&
      response.ContentLength > maxBytes
    ) {
      throw new MediaObjectTooLargeError(key, response.ContentLength, maxBytes);
    }
    // AWS SDK v3 stream → bytes helper (Node + browser runtimes).
    const bytes = await response.Body.transformToByteArray();
    // Belt-and-suspenders: a lying/absent ContentLength still can't overrun RAM.
    if (maxBytes !== undefined && bytes.byteLength > maxBytes) {
      throw new MediaObjectTooLargeError(key, bytes.byteLength, maxBytes);
    }
    return {
      body: Buffer.from(bytes),
      contentType: response.ContentType,
    };
  });
}

/**
 * Stream a media object without materializing it in memory. Unlike
 * `getMediaObject` (which buffers the whole object), this returns the SDK body
 * as a Node `Readable` so callers can pipe it straight to disk. Used by the
 * transcode job to avoid holding the full video (often tens of MB) in RAM.
 *
 * Unlike the other gated ops, the concurrency slot can't be released via
 * `withR2Slot`'s try/finally — the socket stays open for as long as the
 * *caller* drains the returned stream, which happens after this function has
 * already returned. Instead the slot is acquired up front and released
 * exactly once, on the stream's `close` or `error` event (whichever fires
 * first), or immediately on an early failure before the stream is handed
 * back. Callers (currently only transcode-video.ts, which pipes the body to
 * disk immediately and awaits that pipeline before issuing any further R2
 * call) MUST actually consume or destroy the stream — an abandoned,
 * never-read stream would leak its slot for the life of the process.
 */
export async function getMediaObjectStream(
  key: string,
): Promise<{ body: Readable; contentType?: string; contentLength?: number }> {
  const s3 = getClient();
  await acquireR2Slot();
  let released = false;
  const release = (): void => {
    if (released) return;
    released = true;
    releaseR2Slot();
  };
  try {
    const response = await s3.send(
      new GetObjectCommand({ Bucket: R2_MEDIA_BUCKET, Key: key }),
    );
    if (!response.Body) {
      throw new Error(`R2 object has no body: ${key}`);
    }
    // Convert the SDK v3 web stream body to a Node Readable (runtime-agnostic;
    // mirrors media-embedder.ts's Readable.fromWeb pattern). The SDK returns a DOM
    // ReadableStream; cast to the node:stream/web type Readable.fromWeb expects.
    const webStream = response.Body.transformToWebStream() as unknown as WebReadableStream;
    const body = Readable.fromWeb(webStream);
    body.once("close", release);
    body.once("error", release);
    return {
      body,
      contentType: response.ContentType,
      contentLength: response.ContentLength,
    };
  } catch (error) {
    release();
    throw error;
  }
}

/**
 * True when an object exists at `key`. Uses a cheap HEAD request; a 404
 * (NotFound / NoSuchKey) resolves to `false`. Used by the image-variant job to
 * skip variants that already exist, so re-runs (pg-boss retries, backfill) are
 * idempotent and don't re-encode work already done.
 */
export async function mediaObjectExists(key: string): Promise<boolean> {
  const s3 = getClient();
  return withR2Slot(async () => {
    try {
      await s3.send(new HeadObjectCommand({ Bucket: R2_MEDIA_BUCKET, Key: key }));
      return true;
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata
        ?.httpStatusCode;
      const name = (error as { name?: string }).name;
      if (status === 404 || name === "NotFound" || name === "NoSuchKey") {
        return false;
      }
      throw error;
    }
  });
}

/**
 * Write (overwrite) a media object at an exact key. Used by the transcode job to
 * replace an uploaded video with its web-safe re-encode in place, keeping the
 * already-persisted public URL valid. Media is immutable by default; mutable
 * objects (the live scoreboard JSON) pass a short `cacheControl`.
 */
export async function putMediaObject(
  key: string,
  body: Buffer,
  contentType: string,
  cacheControl = "public, max-age=31536000, immutable",
): Promise<void> {
  if (contentType === "image/svg+xml") {
    const { sanitizeSvg } = await import("./sanitize-svg.js");
    body = sanitizeSvg(body);
  }
  const s3 = getClient();
  await withR2Slot(() =>
    s3.send(
      new PutObjectCommand({
        Bucket: R2_MEDIA_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
        ContentLength: body.length,
        CacheControl: cacheControl,
      }),
    ),
  );
}

/**
 * Stream-overwrite a media object from a Node `Readable` with a known length.
 * The transcode job uses this to upload its re-encoded temp file without
 * reading it back into a Buffer. A single PUT with an explicit `ContentLength`
 * streams the body to R2 — no multipart / `@aws-sdk/lib-storage` needed. Unlike
 * `putMediaObject`, this has no SVG-sanitize branch (video-only path).
 *
 * Gated the same way as `putMediaObject`: unlike the streaming GET above,
 * `s3.send()` for a PutObjectCommand doesn't resolve until the whole request
 * body (here, the full stream) has been sent, so `withR2Slot` already holds
 * the slot for the socket's entire lifetime — no event-based release needed.
 */
export async function putMediaObjectStream(
  key: string,
  body: Readable,
  contentType: string,
  contentLength: number,
): Promise<void> {
  const s3 = getClient();
  await withR2Slot(() =>
    s3.send(
      new PutObjectCommand({
        Bucket: R2_MEDIA_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
        ContentLength: contentLength,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    ),
  );
}

// ── CDN cache purge ──────────────────────────────────────────────────────────

/**
 * Best-effort Cloudflare cache purge for specific URLs. The media bucket is
 * fronted by Cloudflare with an immutable, long-max-age cache, so an in-place
 * overwrite (e.g. after transcoding) is shadowed by any already-cached copy
 * until purged. No-op (with a warning) when `CLOUDFLARE_API_TOKEN` /
 * `CLOUDFLARE_ZONE_ID` aren't set — never throws, since purge failure must not
 * fail the surrounding job.
 */
export async function purgeMediaCdnCache(urls: string[]): Promise<void> {
  if (urls.length === 0) return;
  const token = sharedEnv.CLOUDFLARE_API_TOKEN;
  const zoneId = sharedEnv.CLOUDFLARE_ZONE_ID;
  if (!token || !zoneId) {
    getLogger().warn(
      "CDN purge skipped (CLOUDFLARE_API_TOKEN / CLOUDFLARE_ZONE_ID unset); " +
        "overwritten objects may serve a stale cached copy until TTL expiry.",
    );
    return;
  }
  // Cloudflare accepts at most 30 URLs per purge-by-URL call.
  for (let i = 0; i < urls.length; i += PURGE_BATCH_SIZE) {
    const files = urls.slice(i, i + PURGE_BATCH_SIZE);
    try {
      const res = await fetch(
        `https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ files }),
          // Undici's default fetch timeout is ~300s and batches run sequentially,
          // so a stalled Cloudflare API call would stall the whole job. A timeout
          // lands in the catch below, like any other network error.
          signal: AbortSignal.timeout(PURGE_FETCH_TIMEOUT_MS),
        },
      );
      if (!res.ok) {
        getLogger().warn(
          { status: res.status, body: (await res.text()).slice(0, PURGE_LOG_BODY_MAX_CHARS) },
          "CDN purge returned non-OK response",
        );
      }
    } catch (error) {
      getLogger().warn({ err: error }, "CDN purge failed");
    }
  }
}

const PURGE_BATCH_SIZE = 30;
/** Per-batch budget for the Cloudflare purge-by-URL call (also covers reading the body). */
const PURGE_FETCH_TIMEOUT_MS = 10_000;
/** An error body is only logged for diagnosis; never log an unbounded response. */
const PURGE_LOG_BODY_MAX_CHARS = 500;

// ── List objects ─────────────────────────────────────────────────────────────

/**
 * List all object keys under a prefix (e.g. `pages/{pageId}/`). S3
 * `ListObjectsV2` returns at most 1000 keys per page, so the continuation
 * token is followed until the listing is no longer truncated. Used by the
 * cleanup endpoint, since `DeleteObjects` takes no wildcards.
 */
export async function listKeysByPrefix(prefix: string): Promise<string[]> {
  const s3 = getClient();
  const keys: string[] = [];
  let continuationToken: string | undefined;

  do {
    const response = await s3.send(
      new ListObjectsV2Command({
        Bucket: R2_MEDIA_BUCKET,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    );

    for (const obj of response.Contents ?? []) {
      if (obj.Key) keys.push(obj.Key);
    }

    continuationToken = response.IsTruncated
      ? response.NextContinuationToken
      : undefined;
  } while (continuationToken);

  return keys;
}

// ── Delete objects ───────────────────────────────────────────────────────────

/**
 * Delete media objects by key. S3 `DeleteObjects` accepts up to 1000 keys per
 * request, so larger lists are chunked. Returns the number of keys submitted
 * minus any per-key failures (`response.Errors`, e.g. AccessDenied) — NOT
 * `response.Deleted?.length`, which is AWS-verbose-mode semantics that R2
 * doesn't reliably populate on success (a fully-successful cleanup could
 * report 0 deleted). Errors are still logged with the failed keys, so
 * callers reporting this count to a user never overstate what was removed.
 */
export async function deleteMediaObjects(keys: string[]): Promise<number> {
  if (keys.length === 0) return 0;
  const s3 = getClient();

  let deleted = 0;
  for (let i = 0; i < keys.length; i += 1000) {
    const batch = keys.slice(i, i + 1000);
    const response = await s3.send(
      new DeleteObjectsCommand({
        Bucket: R2_MEDIA_BUCKET,
        Delete: { Objects: batch.map((Key) => ({ Key })) },
      }),
    );
    deleted += batch.length - (response.Errors?.length ?? 0);
    if (response.Errors && response.Errors.length > 0) {
      getLogger().error(
        { errors: response.Errors.map((e) => ({ key: e.Key, code: e.Code, message: e.Message })) },
        "deleteMediaObjects: some keys were not deleted",
      );
    }
  }

  return deleted;
}
