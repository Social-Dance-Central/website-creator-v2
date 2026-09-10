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

const ALLOWED_FILE_TYPES = new Set([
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

/**
 * Guard the pageId every upload endpoint now requires.
 *
 * The server derives the R2 key prefix from the page and authorizes the caller
 * against it, so an upload with no page has nowhere to go. Callers used to fall
 * back to a shared `"uploads"` / `"shared"` prefix; that prefix belonged to
 * nobody and was writable by everyone.
 */
function requirePageId(pageId: string | undefined): string {
  if (!pageId) {
    throw new UploadError(
      "Upload attempted without a page id.",
      "Open a page before uploading media.",
    );
  }
  return pageId;
}

/**
 * Upload a file directly from the browser → Cloudflare R2 via a server-issued
 * presigned URL. This is the sole upload path — there is no Supabase Storage
 * fallback. Throws with a user-facing message on every failure (not signed in,
 * rate limited, R2 not configured, or the PUT itself failing) so callers can
 * surface it instead of silently doing nothing.
 */
async function uploadToR2(file: File, pageId: string | undefined): Promise<UploadResult> {
  const page = requirePageId(pageId);
  const supabase = getSupabaseClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new UploadError(
      "You must be signed in to upload files.",
      "Your session expired. Please sign in again and retry.",
    );
  }

  const safeName = sanitizeFilename(file.name);

  const res = await fetch("/api/v1/upload-url", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      pageId: page,
      filename: safeName,
      contentType: file.type,
    }),
  });

  if (res.status === 403) {
    throw new UploadError(
      "Upload rejected: no permission to add media to this page.",
      "You don't have permission to add media to this page.",
    );
  }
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

/**
 * Ask the server to re-encode a just-uploaded video to a web-safe form
 * (H.264 + faststart) so it plays on Android/iOS. Fire-and-forget: any failure
 * is swallowed — at worst the original bytes are served. Only meaningful for
 * R2-hosted uploads; the server no-ops other URLs.
 */
async function enqueueTranscode(pageId: string, url: string): Promise<void> {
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
      body: JSON.stringify({ pageId, url }),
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
export async function enqueueImageVariants(
  pageId: string | undefined,
  urls: string[],
): Promise<void> {
  if (!pageId || urls.length === 0) return;
  try {
    const supabase = getSupabaseClient();
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    await fetch("/api/v1/generate-image-variants", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ pageId, urls }),
    });
  } catch (error) {
    logger.warn("Image variant enqueue failed (non-fatal)", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function uploadImage(
  file: File,
  pageId: string | undefined,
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

  return uploadToR2(file, pageId);
}

export async function uploadVideo(
  file: File,
  pageId: string | undefined,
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

  const result = await uploadToR2(file, pageId);
  // Optimize for cross-browser playback in the background (HEVC → H.264,
  // faststart). Non-blocking; the URL is already usable. `uploadToR2` has
  // already proven pageId is present.
  void enqueueTranscode(requirePageId(pageId), result.url);
  return result;
}

export async function uploadFile(
  file: File,
  pageId: string | undefined,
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

  return uploadToR2(file, pageId);
}

export function isAllowedFileType(type: string): boolean {
  return ALLOWED_FILE_TYPES.has(type);
}

export function isAllowedImageType(type: string): boolean {
  return ALLOWED_IMAGE_TYPES.has(type);
}
