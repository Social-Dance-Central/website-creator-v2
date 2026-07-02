import { getSupabaseClient } from "@/lib/supabase/client";
import { logger } from "@/lib/logger";
import { MAX_FILE_UPLOAD_SIZE, MAX_IMAGE_UPLOAD_SIZE, MAX_VIDEO_UPLOAD_SIZE } from "@/constants/limits";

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
 * Attempt a direct browser → Cloudflare R2 upload via a server-issued presigned
 * URL. Returns the resulting `UploadResult`, or `null` to signal the caller to
 * fall back to Supabase Storage (no auth token, R2 not configured, or any
 * non-fatal failure obtaining the presigned URL).
 */
async function tryR2Upload(
  file: File,
  path: string,
): Promise<UploadResult | null> {
  const supabase = getSupabaseClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;

  const safeName = sanitizeFilename(file.name);

  const res = await fetch("/api/v1/upload-url", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      path,
      filename: safeName,
      contentType: file.type,
    }),
  });

  if (!res.ok) return null;

  const result = (await res.json()) as UploadUrlResponse;
  if (!result.configured || !result.uploadUrl || !result.publicUrl) return null;

  const put = await fetch(result.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });
  if (!put.ok) {
    throw new Error(`R2 upload failed: HTTP ${String(put.status)}`);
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
      body: JSON.stringify({ url }),
    });
  } catch (error) {
    logger.warn("Transcode enqueue failed (non-fatal)", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function uploadImage(
  file: File,
  path: string,
): Promise<UploadResult> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error(`Unsupported image type: ${file.type}`);
  }

  if (file.size > MAX_IMAGE_UPLOAD_SIZE) {
    throw new Error(`File too large: ${String(Math.round(file.size / 1024 / 1024))}MB (max ${String(MAX_IMAGE_UPLOAD_SIZE / 1024 / 1024)}MB)`);
  }

  const r2 = await tryR2Upload(file, path).catch(() => null);
  if (r2) return r2;
  logger.info("R2 upload unavailable, falling back to Supabase", { path });

  const safeName = sanitizeFilename(file.name);
  const fullPath = `${path}/${safeName}`;

  const supabase = getSupabaseClient();
  const { error } = await supabase.storage
    .from("media")
    .upload(fullPath, file, {
      contentType: file.type,
      upsert: true,
    });

  if (error) {
    logger.error("Upload failed", { path: fullPath, error: error.message });
    throw new Error(`Upload failed: ${error.message}`);
  }

  const { data: urlData } = supabase.storage
    .from("media")
    .getPublicUrl(fullPath);

  return {
    url: urlData.publicUrl,
    filename: safeName,
  };
}

export async function uploadVideo(
  file: File,
  path: string,
): Promise<UploadResult> {
  if (!ALLOWED_VIDEO_TYPES.has(file.type)) {
    throw new Error(`Unsupported video type: ${file.type}`);
  }

  if (file.size > MAX_VIDEO_UPLOAD_SIZE) {
    throw new Error(`File too large: ${String(Math.round(file.size / 1024 / 1024))}MB (max ${String(MAX_VIDEO_UPLOAD_SIZE / 1024 / 1024)}MB)`);
  }

  const r2 = await tryR2Upload(file, path).catch(() => null);
  if (r2) {
    // Optimize for cross-browser playback in the background (HEVC → H.264,
    // faststart). Non-blocking; the URL is already usable.
    void enqueueTranscode(r2.url);
    return r2;
  }
  logger.info("R2 upload unavailable, falling back to Supabase", { path });

  const safeName = sanitizeFilename(file.name);
  const fullPath = `${path}/${safeName}`;

  const supabase = getSupabaseClient();
  const { error } = await supabase.storage
    .from("media")
    .upload(fullPath, file, {
      contentType: file.type,
      upsert: true,
    });

  if (error) {
    logger.error("Video upload failed", { path: fullPath, error: error.message });
    throw new Error(`Upload failed: ${error.message}`);
  }

  const { data: urlData } = supabase.storage
    .from("media")
    .getPublicUrl(fullPath);

  return {
    url: urlData.publicUrl,
    filename: safeName,
  };
}

export async function uploadFile(
  file: File,
  path: string,
): Promise<UploadResult> {
  if (!ALLOWED_FILE_TYPES.has(file.type)) {
    throw new Error(`Unsupported file type: ${file.type}`);
  }

  if (file.size > MAX_FILE_UPLOAD_SIZE) {
    throw new Error(`File too large: ${String(Math.round(file.size / 1024 / 1024))}MB (max ${String(MAX_FILE_UPLOAD_SIZE / 1024 / 1024)}MB)`);
  }

  const r2 = await tryR2Upload(file, path).catch(() => null);
  if (r2) return r2;
  logger.info("R2 upload unavailable, falling back to Supabase", { path });

  const safeName = sanitizeFilename(file.name);
  const fullPath = `${path}/${safeName}`;

  const supabase = getSupabaseClient();
  const { error } = await supabase.storage
    .from("media")
    .upload(fullPath, file, {
      contentType: file.type,
      upsert: true,
    });

  if (error) {
    logger.error("File upload failed", { path: fullPath, error: error.message });
    throw new Error(`Upload failed: ${error.message}`);
  }

  const { data: urlData } = supabase.storage
    .from("media")
    .getPublicUrl(fullPath);

  return {
    url: urlData.publicUrl,
    filename: safeName,
  };
}

export function isAllowedFileType(type: string): boolean {
  return ALLOWED_FILE_TYPES.has(type);
}

export function isAllowedImageType(type: string): boolean {
  return ALLOWED_IMAGE_TYPES.has(type);
}
