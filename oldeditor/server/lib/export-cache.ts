/**
 * @file server/lib/export-cache.ts
 * @description Disk-backed cache for passing export files between
 * the generate-webapp and github-push/export-files endpoints.
 *
 * Text files (small, <2MB total) are stored in a manifest.json on disk.
 * Media files (large) are written directly to /tmp/sdc-exports/{exportId}/media/
 * by the media-embedder and referenced via DiskFile entries in the manifest.
 *
 * This replaces the previous in-memory Map approach which held all media as
 * base64 strings in the V8 heap, causing OOM on gallery-heavy pages.
 */

import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { InMemoryFile, DiskFile } from "../types.js";

// ── Constants ──────────────────────────────────────────────────────────────

const EXPORTS_BASE_DIR = "/tmp/sdc-exports";

/** Auto-cleanup exports older than 5 minutes */
const CACHE_TTL_MS = 5 * 60 * 1000;

/** Cleanup sweep interval */
const CLEANUP_INTERVAL_MS = 60 * 1000;

/** Maximum concurrent exports (prevents disk exhaustion) */
const MAX_CONCURRENT_EXPORTS = 5;

/** Maximum total disk usage across all exports (1GB) */
const MAX_TOTAL_DISK_BYTES = 1024 * 1024 * 1024;

// ── Types ──────────────────────────────────────────────────────────────────

interface ExportManifest {
  exportId: string;
  createdAt: number;
  textFiles: InMemoryFile[];
  mediaRefs: DiskFile[];
  totalSizeBytes: number;
}

export interface CachedExport {
  files: InMemoryFile[];
  mediaFiles: DiskFile[];
}

// ── In-memory index (lightweight — only metadata, no file content) ─────────

const index = new Map<string, { manifest: ExportManifest; createdAt: number }>();

// ── Directory helpers ──────────────────────────────────────────────────────

function getExportDir(exportId: string): string {
  return join(EXPORTS_BASE_DIR, exportId);
}

function getManifestPath(exportId: string): string {
  return join(getExportDir(exportId), "manifest.json");
}

/**
 * Ensure the base exports directory exists.
 * Called on module load and after cleanup.
 */
function ensureBaseDir(): void {
  if (!existsSync(EXPORTS_BASE_DIR)) {
    mkdirSync(EXPORTS_BASE_DIR, { recursive: true });
  }
}

/**
 * Get the media directory for an export.
 * Media-embedder writes files here directly.
 */
export function getExportMediaDir(exportId: string): string {
  return join(getExportDir(exportId), "media");
}

/**
 * Create the export directory structure.
 * Called before media download begins.
 */
export function createExportDir(exportId: string): string {
  const exportDir = getExportDir(exportId);
  mkdirSync(join(exportDir, "media", "t"), { recursive: true });
  return exportDir;
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Store an export. Text files are written to the manifest.
 * Media files should already be on disk (written by media-embedder).
 *
 * @throws Error if max concurrent exports reached
 */
export function storeExport(
  exportId: string,
  data: { files: InMemoryFile[]; mediaFiles: DiskFile[] }
): void {
  ensureBaseDir();

  // Enforce concurrent export limit
  if (index.size >= MAX_CONCURRENT_EXPORTS && !index.has(exportId)) {
    // Try evicting expired entries first
    cleanupExpired();
    if (index.size >= MAX_CONCURRENT_EXPORTS) {
      throw new Error(
        `Maximum concurrent exports (${MAX_CONCURRENT_EXPORTS}) reached. Please try again later.`
      );
    }
  }

  // Calculate total size
  const textSize = data.files.reduce((sum, f) => sum + f.content.length, 0);
  const mediaSize = data.mediaFiles.reduce((sum, f) => sum + f.size, 0);
  const totalSize = textSize + mediaSize;

  // Enforce total disk cap
  let currentTotal = 0;
  for (const entry of index.values()) {
    currentTotal += entry.manifest.totalSizeBytes;
  }
  if (currentTotal + totalSize > MAX_TOTAL_DISK_BYTES) {
    // Evict oldest until we fit
    const sorted = [...index.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt);
    for (const [id] of sorted) {
      if (currentTotal + totalSize <= MAX_TOTAL_DISK_BYTES) break;
      const evicted = index.get(id);
      if (evicted) {
        currentTotal -= evicted.manifest.totalSizeBytes;
        deleteExport(id);
        console.log(`[export-cache] Evicted ${id} to stay under disk cap`);
      }
    }
  }

  const exportDir = getExportDir(exportId);
  if (!existsSync(exportDir)) {
    mkdirSync(exportDir, { recursive: true });
  }

  const manifest: ExportManifest = {
    exportId,
    createdAt: Date.now(),
    textFiles: data.files,
    mediaRefs: data.mediaFiles,
    totalSizeBytes: totalSize,
  };

  // Write manifest (text files are embedded in the JSON — they're small)
  writeFileSync(getManifestPath(exportId), JSON.stringify(manifest), "utf8");

  // Add to in-memory index
  index.set(exportId, { manifest, createdAt: manifest.createdAt });

  console.log(
    `[export-cache] Stored ${exportId}: ${data.files.length} text files (${(textSize / 1024).toFixed(1)}KB), ` +
    `${data.mediaFiles.length} media files (${(mediaSize / 1024 / 1024).toFixed(1)}MB)`
  );
}

/**
 * Retrieve a cached export.
 * Returns text files from manifest and DiskFile references for media.
 */
export function getExport(exportId: string): CachedExport | undefined {
  // Check in-memory index first
  let entry = index.get(exportId);

  // Fallback: try reading manifest from disk (e.g. after restart)
  if (!entry) {
    const manifestPath = getManifestPath(exportId);
    if (existsSync(manifestPath)) {
      try {
        const raw = readFileSync(manifestPath, "utf8");
        const manifest = JSON.parse(raw) as ExportManifest;
        entry = { manifest, createdAt: manifest.createdAt };
        index.set(exportId, entry);
        console.log(`[export-cache] Recovered ${exportId} from disk manifest`);
      } catch {
        console.warn(`[export-cache] Failed to read manifest for ${exportId}`);
        return undefined;
      }
    }
  }

  if (!entry) {
    console.warn(
      `[export-cache] MISS for ${exportId}. Cache has ${index.size} entries: [${Array.from(index.keys()).join(", ")}]`
    );
    return undefined;
  }

  // Verify media files still exist on disk
  const validMediaRefs = entry.manifest.mediaRefs.filter((ref) => {
    if (!existsSync(ref.diskPath)) {
      console.warn(`[export-cache] Media file missing: ${ref.diskPath}`);
      return false;
    }
    return true;
  });

  return {
    files: entry.manifest.textFiles,
    mediaFiles: validMediaRefs,
  };
}

/**
 * Delete a cached export and its disk directory.
 */
export function deleteExport(exportId: string): void {
  index.delete(exportId);

  const exportDir = getExportDir(exportId);
  try {
    rmSync(exportDir, { recursive: true, force: true });
    console.log(`[export-cache] Deleted export: ${exportId}`);
  } catch (err) {
    console.warn(`[export-cache] Failed to delete ${exportDir}:`, err);
  }
}

/**
 * Get cache statistics for health endpoint.
 */
export function getCacheStats(): {
  size: number;
  exports: string[];
  totalDiskBytes: number;
} {
  let totalDiskBytes = 0;
  for (const entry of index.values()) {
    totalDiskBytes += entry.manifest.totalSizeBytes;
  }
  return {
    size: index.size,
    exports: Array.from(index.keys()),
    totalDiskBytes,
  };
}

// ── Cleanup ────────────────────────────────────────────────────────────────

function cleanupExpired(): void {
  const now = Date.now();
  for (const [id, entry] of index.entries()) {
    if (now - entry.createdAt > CACHE_TTL_MS) {
      deleteExport(id);
      console.log(`[export-cache] Cleaned up expired export: ${id}`);
    }
  }
}

/**
 * Cleanup orphaned export directories on disk that aren't in the index.
 * Handles crash recovery — stale dirs from previous process.
 */
function cleanupOrphans(): void {
  if (!existsSync(EXPORTS_BASE_DIR)) return;

  try {
    const dirs = readdirSync(EXPORTS_BASE_DIR);
    for (const dir of dirs) {
      if (!index.has(dir)) {
        const dirPath = join(EXPORTS_BASE_DIR, dir);
        const stat = statSync(dirPath);
        if (stat.isDirectory()) {
          // Only clean up dirs older than TTL
          const age = Date.now() - stat.mtimeMs;
          if (age > CACHE_TTL_MS) {
            rmSync(dirPath, { recursive: true, force: true });
            console.log(`[export-cache] Cleaned up orphaned dir: ${dir}`);
          }
        }
      }
    }
  } catch (err) {
    console.warn("[export-cache] Orphan cleanup error:", err);
  }
}

// ── Startup & interval cleanup ─────────────────────────────────────────────

// Ensure base directory exists
ensureBaseDir();

// Clean up orphans from previous runs on startup
cleanupOrphans();

// Periodic cleanup: TTL expiry + orphan scan
const cleanupTimer = setInterval(() => {
  cleanupExpired();
  cleanupOrphans();
}, CLEANUP_INTERVAL_MS);

// Don't block process exit
cleanupTimer.unref();

// Best-effort cleanup on process exit
function handleExit(): void {
  try {
    rmSync(EXPORTS_BASE_DIR, { recursive: true, force: true });
  } catch {
    // Best effort — process is exiting
  }
}

process.on("exit", handleExit);
process.on("SIGTERM", () => {
  handleExit();
  process.exit(0);
});
process.on("SIGINT", () => {
  handleExit();
  process.exit(0);
});
