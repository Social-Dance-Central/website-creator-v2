/**
 * @file server/worker/services/local-fs-sink.ts
 * @description Local-filesystem export sink — a drop-in MOCK for the R2 upload and
 * GitHub push steps. When `EXPORT_LOCAL_DIR` is set, the worker writes the generated
 * site (and the "pushed" repo) to that directory instead of calling Cloudflare R2 or
 * the GitHub API, so the whole publish pipeline can be exercised end-to-end locally
 * and the output inspected on disk. No external credentials required.
 */
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { dirname, join, resolve, relative, isAbsolute } from "node:path";
import type { InMemoryFile, DiskFile } from "../../shared/types.js";
import type { ExportFile } from "./export-file.js";

/**
 * Resolved absolute path of the local export sink, or null when disabled.
 * Read from `process.env` directly (like the R2 public-url helpers) so this module
 * has no dependency on the parsed worker env — it stays usable from any entrypoint.
 */
export function getLocalSinkDir(): string | null {
  const dir = process.env.EXPORT_LOCAL_DIR?.trim();
  return dir ? resolve(dir) : null;
}

/** True when the local-filesystem sink is enabled (mocks R2 + GitHub). */
export function isLocalSinkEnabled(): boolean {
  return getLocalSinkDir() !== null;
}

/**
 * Join `relPath` under `destDir`, refusing to escape it. Generated file paths are
 * internally controlled, but a traversal guard keeps a malformed path from writing
 * outside the sink directory.
 */
function safeJoin(destDir: string, relPath: string): string {
  const abs = join(destDir, relPath);
  const rel = relative(destDir, abs);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(`Refusing to write outside sink dir: ${relPath}`);
  }
  return abs;
}

function writeOne(destDir: string, relPath: string, content: string, base64: boolean): void {
  const abs = safeJoin(destDir, relPath);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, Buffer.from(content, base64 ? "base64" : "utf8"));
}

/**
 * Write a generated webapp (in-memory text files + disk-backed media) to `destDir`.
 * Mirrors the file set uploaded to R2 by the export job. Returns the file count written.
 */
export function writeGeneratedFilesToLocalDir(
  destDir: string,
  files: InMemoryFile[],
  mediaFiles: DiskFile[] = [],
): number {
  let count = 0;
  for (const f of files) {
    writeOne(destDir, f.path, f.content, f.encoding === "base64");
    count++;
  }
  for (const m of mediaFiles) {
    const abs = safeJoin(destDir, m.path);
    mkdirSync(dirname(abs), { recursive: true });
    copyFileSync(m.diskPath, abs);
    count++;
  }
  return count;
}

/**
 * Write the `ExportFile[]` that the GitHub push would commit to `destDir` instead.
 * Returns the file count written.
 */
export function writeExportFilesToLocalDir(destDir: string, files: ExportFile[]): number {
  let count = 0;
  for (const f of files) {
    writeOne(destDir, f.path, f.content, f.encoding === "base64");
    count++;
  }
  return count;
}
