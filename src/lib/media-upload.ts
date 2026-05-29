import { getSupabaseClient } from "@/lib/supabase/client";
import { logger } from "@/lib/logger";
import { MAX_IMAGE_UPLOAD_SIZE, MAX_VIDEO_UPLOAD_SIZE } from "@/constants/limits";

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
  "audio/mpeg",
  "audio/wav",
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

export function isAllowedFileType(type: string): boolean {
  return ALLOWED_FILE_TYPES.has(type);
}

export function isAllowedImageType(type: string): boolean {
  return ALLOWED_IMAGE_TYPES.has(type);
}
