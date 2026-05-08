// @vitest-environment node
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { storeExport, getExport, deleteExport, getCacheStats } from '../export-cache';
import type { DiskFile } from '../../types';

/** Create a real temp file on disk and return a DiskFile referencing it */
function makeDiskFile(exportId: string, filename: string, content: string): DiskFile {
  const mediaDir = `/tmp/sdc-exports/${exportId}/media`;
  mkdirSync(mediaDir, { recursive: true });
  const diskPath = join(mediaDir, filename);
  writeFileSync(diskPath, content, 'utf8');
  return {
    path: `media/${filename}`,
    diskPath,
    encoding: 'binary',
    size: Buffer.byteLength(content),
  };
}

describe('export-cache', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Clear cache by deleting any existing exports
    const stats = getCacheStats();
    for (const id of stats.exports) {
      deleteExport(id);
    }
  });

  afterEach(() => {
    // Clean up any test export dirs that may have been created
    const stats = getCacheStats();
    for (const id of stats.exports) {
      deleteExport(id);
    }
    vi.useRealTimers();
  });

  it('stores and retrieves an export', () => {
    storeExport('test-1', { files: [{ path: 'a.ts', content: 'code', encoding: 'utf8' }], mediaFiles: [] });
    const result = getExport('test-1');
    expect(result).toBeDefined();
    expect(result!.files).toHaveLength(1);
    expect(result!.files[0].path).toBe('a.ts');
  });

  it('returns undefined for non-existent export', () => {
    expect(getExport('nonexistent')).toBeUndefined();
  });

  it('deletes an export', () => {
    storeExport('test-2', { files: [], mediaFiles: [] });
    expect(getExport('test-2')).toBeDefined();
    deleteExport('test-2');
    expect(getExport('test-2')).toBeUndefined();
  });

  it('returns correct cache stats', () => {
    storeExport('a', { files: [], mediaFiles: [] });
    storeExport('b', { files: [], mediaFiles: [] });
    const stats = getCacheStats();
    expect(stats.size).toBe(2);
    expect(stats.exports).toContain('a');
    expect(stats.exports).toContain('b');
  });

  it('stores mediaFiles alongside files', () => {
    const diskFile = makeDiskFile('test-3', 'img.png', 'base64data');
    storeExport('test-3', {
      files: [{ path: 'index.html', content: '<html>', encoding: 'utf8' }],
      mediaFiles: [diskFile],
    });
    const result = getExport('test-3');
    expect(result!.mediaFiles).toHaveLength(1);
  });

  it('overwrites existing export with same id', () => {
    storeExport('same', { files: [{ path: 'a.ts', content: 'v1', encoding: 'utf8' }], mediaFiles: [] });
    storeExport('same', { files: [{ path: 'b.ts', content: 'v2', encoding: 'utf8' }], mediaFiles: [] });
    const result = getExport('same');
    expect(result!.files[0].path).toBe('b.ts');
  });

  it('delete removes export so getExport returns undefined', () => {
    storeExport('old', { files: [], mediaFiles: [] });
    expect(getExport('old')).toBeDefined();

    deleteExport('old');
    expect(getExport('old')).toBeUndefined();
  });

  it('keeps non-expired entries on store', () => {
    storeExport('fresh', { files: [], mediaFiles: [] });

    // Advance time less than TTL (5 minutes)
    vi.advanceTimersByTime(2 * 60 * 1000);

    storeExport('newer', { files: [], mediaFiles: [] });

    expect(getExport('fresh')).toBeDefined();
    expect(getExport('newer')).toBeDefined();
  });

  it('empty cache stats', () => {
    const stats = getCacheStats();
    expect(stats.size).toBe(0);
    expect(stats.exports).toEqual([]);
  });
});
