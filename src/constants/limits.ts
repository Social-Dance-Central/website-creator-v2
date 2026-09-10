/**
 * @file limits.ts
 * @description Shared numeric limits for the editor, the export pipeline and the
 * server. Every constant here must have a consumer — an unused "limit" reads as
 * an enforced rule that isn't (MAX_SECTIONS, MAX_BLOG_POSTS, SAVE_DEBOUNCE_MS and
 * BACKUP_RECOVERY_THRESHOLD_MS were exactly that, and were removed).
 */

/** Undo/redo depth kept by the zundo temporal store (src/store/editor-store.ts). */
export const MAX_HISTORY = 30;
/** Backups retained per page in localStorage (src/lib/backup.ts). */
export const MAX_BACKUPS_PER_PAGE = 5;
export const MAX_FILE_UPLOAD_SIZE = 6 * 1024 * 1024; // 6MB
export const MAX_IMAGE_UPLOAD_SIZE = 10 * 1024 * 1024; // 10MB
export const MAX_VIDEO_UPLOAD_SIZE = 50 * 1024 * 1024; // 50MB
/** Quiet period before the auto-backup hook writes (src/hooks/editor/use-auto-backup.ts). */
export const BACKUP_DEBOUNCE_MS = 2000;
export const EXPORT_POLL_INTERVAL_MS = 2000;
export const MAX_EXPORT_MEDIA_SIZE = 200 * 1024 * 1024; // 200MB total media per export
export const JSON_BODY_LIMIT = "10mb";
