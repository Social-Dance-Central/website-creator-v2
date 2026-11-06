/**
 * @file limits.ts
 * @description Shared numeric limits for the editor, the export pipeline and the
 * server. Every constant here must have a consumer — an unused "limit" reads as
 * an enforced rule that isn't (MAX_BLOG_POSTS, SAVE_DEBOUNCE_MS and
 * BACKUP_RECOVERY_THRESHOLD_MS were exactly that, and were removed).
 */

/**
 * Backstop ceiling on sections per page. A page's editor state syncs as a single
 * collab Y.Doc frame (websocket cap, see server/collab/collab-server.ts) and the
 * collab projection writes it as one `save_full_page_service` payload; an unbounded
 * section list silently blows past those limits and the page stops syncing. The primary defence is import
 * de-duplication (dedupeImportedSections); this cap is a last-resort guard
 * enforced at the section-import boundary
 * (src/components/editor/panels/sections/use-section-list-actions.ts). Set well
 * above the largest legitimate page (the biggest real site aggregates ~1.9k
 * sections) so it only trips on genuine runaway duplication.
 */
export const MAX_SECTIONS = 5000;

/** Undo depth: the editor store caps its `Y.UndoManager` stack at this many steps (src/store/editor-store.yjs.ts). */
export const MAX_HISTORY = 30;
export const MAX_FILE_UPLOAD_SIZE = 6 * 1024 * 1024; // 6MB
export const MAX_IMAGE_UPLOAD_SIZE = 10 * 1024 * 1024; // 10MB
export const MAX_VIDEO_UPLOAD_SIZE = 50 * 1024 * 1024; // 50MB
