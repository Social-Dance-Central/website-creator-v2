import { getSupabaseClient } from "@/lib/supabase/client";
import { logger } from "@/lib/logger";
import { MAX_FILE_UPLOAD_SIZE, MAX_IMAGE_UPLOAD_SIZE, MAX_VIDEO_UPLOAD_SIZE } from "@/constants/limits";

/**
 * Error thrown by the upload pipeline. Carries two messages on purpose:
 * - `message` (Error): the *technical* detail (HTTP status, network cause)
 *   kept for console logs / diagnosis.
 * - `userMessage`: a short, friendly line safe to show in the editor UI.
 * Callers should render `userMessage` and log the error for the rest.
 */
export class UploadError extends Error {
  readonly userMessage: string;
  constructor(technicalMessage: string, userMessage: string) {
    super(technicalMessage);
    this.name = "UploadError";
    this.userMessage = userMessage;
  }
}

/**
 * The message to show a user for a failed upload: the friendly `userMessage`
 * from an {@link UploadError}, or a generic fallback for anything unexpected
 * (never the raw technical message — that stays in the logs). Every
 * `uploadImage`/`uploadVideo`/`uploadFile` failure is an `UploadError`, so the
 * fallback only applies to truly unforeseen errors.
 */
export function uploadErrorMessage(
  error: unknown,
  fallback = "Upload failed. Please try again.",
): string {
  return error instanceof UploadError ? error.userMessage : fallback;
}

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/svg+xml",
]);

const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
]);

// Exported so callers (e.g. DownloadsEditor's file-picker `accept` attribute,
// and the upload-allowlist parity test) derive from this single source
// instead of hand-typing a second/third list that can drift.
export const ALLOWED_FILE_TYPES = new Set([
  ...ALLOWED_IMAGE_TYPES,
  ...ALLOWED_VIDEO_TYPES,
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
  "audio/mpeg",
  "audio/wav",
  // Office documents
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  // Plain text / CSV
  "text/plain",
  "text/csv",
]);

function sanitizeFilename(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_{2,}/g, "_")
    .substring(0, 255);
}

export interface UploadResult {
  url: string;
  filename: string;
}

interface UploadUrlResponse {
  configured?: boolean;
  uploadUrl?: string;
  publicUrl?: string;
  key?: string;
}

/** Bulk uploads use stable unique names and can wait for a rate-limit window. */
export interface ImageUploadOptions {
  filename?: string;
  signal?: AbortSignal;
  retryRateLimit?: boolean;
}

/** Honor the server's cooldown without retrying an already successful R2 PUT. */
async function fetchUploadApi(
  url: string,
  init: RequestInit,
  retryRateLimit = false,
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, init);
    if (response.status !== 429 || !retryRateLimit || attempt === 3) return response;
    const header = response.headers.get("Retry-After");
    const seconds = header === null ? NaN : Number(header);
    const delay = Number.isFinite(seconds)
      ? seconds * 1000
      : header ? Date.parse(header) - Date.now() : NaN;
    const waitMs = Number.isFinite(delay) ? Math.max(1000, delay) : 60_000;
    await new Promise<void>((resolve, reject) => {
      const signal = init.signal;
      if (signal?.aborted) { reject(new DOMException("Upload cancelled", "AbortError")); return; }
      const timer = setTimeout(() => { signal?.removeEventListener("abort", abort); resolve(); }, waitMs);
      function abort() {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        reject(new DOMException("Upload cancelled", "AbortError"));
      }
      signal?.addEventListener("abort", abort, { once: true });
    });
  }
}

/**
 * Upload a file directly from the browser → Cloudflare R2 via a server-issued
 * presigned URL. This is the sole upload path — there is no Supabase Storage
 * fallback. Throws with a user-facing message on every failure (not signed in,
 * rate limited, R2 not configured, or the PUT itself failing) so callers can
 * surface it instead of silently doing nothing.
 */
async function uploadToR2(file: File, path: string, options: ImageUploadOptions = {}): Promise<UploadResult> {
  const supabase = getSupabaseClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new UploadError(
      "You must be signed in to upload files.",
      "Your session expired. Please sign in again and retry.",
    );
  }

  // Accept existing caller path shapes, but never create unowned/shared objects.
  const pageId = path.match(/^(?:pages\/)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i)?.[1];
  if (!pageId) throw new UploadError("Missing upload page identity", "Open a saved page before uploading files.");
  const safeName = sanitizeFilename(options.filename ?? file.name);

  if (file.type === "image/svg+xml") {
    if (file.size > 2 * 1024 * 1024) throw new UploadError("SVG exceeds 2 MB", "Please choose an SVG smaller than 2 MB.");
    const response = await fetchUploadApi("/api/v1/upload-svg", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ pageId, filename: safeName, svg: await file.text() }), signal: options.signal,
    }, options.retryRateLimit);
    if (!response.ok) throw new UploadError("SVG processing failed", "We couldn't safely upload this SVG. Please try another image.");
    const result = await response.json() as { publicUrl?: string };
    if (!result.publicUrl) throw new UploadError("Missing SVG URL", "SVG upload failed. Please retry.");
    return { url: result.publicUrl, filename: safeName };
  }

  const res = await fetchUploadApi("/api/v1/upload-url", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      pageId,
      filename: safeName,
      contentType: file.type,
    }),
    signal: options.signal,
  }, options.retryRateLimit);

  if (res.status === 429) {
    throw new UploadError(
      "Too many uploads right now — please wait a minute and try again.",
      "Too many uploads right now. Please wait a minute and try again.",
    );
  }
  if (!res.ok) {
    throw new UploadError(
      `Could not start upload (HTTP ${String(res.status)}). Please try again.`,
      "We couldn't start the upload. Please try again.",
    );
  }

  const result = (await res.json()) as UploadUrlResponse;
  if (!result.configured || !result.uploadUrl || !result.publicUrl) {
    throw new UploadError(
      "Media storage is not configured. Please contact support.",
      "Image uploads aren't available right now. Please contact support.",
    );
  }

  // A network/CORS failure rejects `fetch` before we can read `.ok`; wrap it so
  // the console keeps the technical cause (e.g. "Failed to fetch" → likely R2
  // bucket CORS) while the user sees a friendly line.
  let put: Response;
  try {
    put = await fetch(result.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
      signal: options.signal,
    });
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new UploadError(
      `Upload PUT to storage failed: ${detail}`,
      "We couldn't reach image storage. Check your connection and try again.",
    );
  }
  if (!put.ok) {
    throw new UploadError(
      `Upload failed (HTTP ${String(put.status)}). Please try again.`,
      "We couldn't upload your image. Please try again.",
    );
  }

  return {
    url: result.publicUrl,
    filename: safeName,
  };
}

function pageIdFromMediaUrl(url: string): string | undefined {
  try { return new URL(url).pathname.match(/\/pages\/([0-9a-f-]{36})\//i)?.[1]; }
  catch { return undefined; }
}

/**
 * Ask the server to re-encode a just-uploaded video to a web-safe form
 * (H.264 + faststart) so it plays on Android/iOS. Fire-and-forget: any failure
 * is swallowed — at worst the original bytes are served. Only meaningful for
 * R2-hosted uploads; the server no-ops other URLs.
 */
const TRANSCODE_ENQUEUE_TIMEOUT_MS = 15_000;

async function enqueueTranscode(url: string): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    await fetch("/api/v1/transcode-video", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ url, pageId: pageIdFromMediaUrl(url) }),
      signal: AbortSignal.timeout(TRANSCODE_ENQUEUE_TIMEOUT_MS),
    });
  } catch (error) {
    logger.warn("Transcode enqueue failed (non-fatal)", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Ask the server to generate resized WebP variants for just-uploaded images so
 * the public renderer can serve a precomputed `srcset` instead of Cloudflare
 * runtime transforms. Fire-and-forget and batched (one call per drop): any
 * failure is swallowed — at worst the renderer falls back to Cloudflare. Only
 * meaningful for R2-hosted raster uploads; the server drops other URLs.
 */
export async function enqueueImageVariants(urls: string[], signal?: AbortSignal): Promise<string[]> {
  if (urls.length === 0) return [];
  const pending = [...new Set(urls)];
  const failed: string[] = [];
  try {
    const supabase = getSupabaseClient();
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return pending;
    for (let offset = 0; offset < pending.length; offset += 200) {
      const batch = pending.slice(offset, offset + 200);
      try {
        const res = await fetchUploadApi("/api/v1/generate-image-variants", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ urls: batch, pageId: pageIdFromMediaUrl(batch[0] ?? "") }),
          signal,
        }, true);
        if (!res.ok) throw new Error(`Image processing request failed (HTTP ${String(res.status)})`);
        const body = await res.json() as { reason?: string };
        if (body.reason) throw new Error(body.reason);
      } catch (error) {
        failed.push(...batch);
        logger.warn("Image variant enqueue failed (non-fatal)", { error: String(error) });
        if (signal?.aborted) return [...failed, ...pending.slice(offset + 200)];
      }
    }
  } catch (error) {
    logger.warn("Image variant enqueue failed (non-fatal)", {
      error: error instanceof Error ? error.message : String(error),
    });
    return pending;
  }
  return failed;
}

export async function uploadImage(
  file: File,
  path: string,
  options?: ImageUploadOptions,
): Promise<UploadResult> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new UploadError(
      `Unsupported image type: ${file.type}`,
      "That file type isn't supported. Use a JPEG, PNG, WebP, GIF, or SVG image.",
    );
  }

  if (file.size > MAX_IMAGE_UPLOAD_SIZE) {
    throw new UploadError(
      `File too large: ${String(Math.round(file.size / 1024 / 1024))}MB (max ${String(MAX_IMAGE_UPLOAD_SIZE / 1024 / 1024)}MB)`,
      `That image is too large (max ${String(MAX_IMAGE_UPLOAD_SIZE / 1024 / 1024)}MB). Please choose a smaller file.`,
    );
  }

  return uploadToR2(file, path, options);
}

export async function uploadVideo(
  file: File,
  path: string,
): Promise<UploadResult> {
  if (!ALLOWED_VIDEO_TYPES.has(file.type)) {
    throw new UploadError(
      `Unsupported video type: ${file.type}`,
      "That video format isn't supported. Use an MP4 or WebM file.",
    );
  }

  if (file.size > MAX_VIDEO_UPLOAD_SIZE) {
    throw new UploadError(
      `File too large: ${String(Math.round(file.size / 1024 / 1024))}MB (max ${String(MAX_VIDEO_UPLOAD_SIZE / 1024 / 1024)}MB)`,
      `That video is too large (max ${String(MAX_VIDEO_UPLOAD_SIZE / 1024 / 1024)}MB). Please choose a smaller file.`,
    );
  }

  const result = await uploadToR2(file, path);
  // Optimize for cross-browser playback in the background (HEVC → H.264,
  // faststart). Non-blocking; the URL is already usable.
  void enqueueTranscode(result.url);
  return result;
}

export async function uploadFile(
  file: File,
  path: string,
): Promise<UploadResult> {
  if (!ALLOWED_FILE_TYPES.has(file.type)) {
    throw new UploadError(
      `Unsupported file type: ${file.type}`,
      "That file type isn't supported.",
    );
  }

  if (file.size > MAX_FILE_UPLOAD_SIZE) {
    throw new UploadError(
      `File too large: ${String(Math.round(file.size / 1024 / 1024))}MB (max ${String(MAX_FILE_UPLOAD_SIZE / 1024 / 1024)}MB)`,
      `That file is too large (max ${String(MAX_FILE_UPLOAD_SIZE / 1024 / 1024)}MB). Please choose a smaller file.`,
    );
  }

  return uploadToR2(file, path);
}

export function isAllowedFileType(type: string): boolean {
  return ALLOWED_FILE_TYPES.has(type);
}

export function isAllowedImageType(type: string): boolean {
  return ALLOWED_IMAGE_TYPES.has(type);
}
