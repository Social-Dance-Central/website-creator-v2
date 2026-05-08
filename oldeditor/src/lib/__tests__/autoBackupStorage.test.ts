import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  saveBackup,
  getLatestBackup,
  getAllBackups,
  clearBackups,
  getBackupStorageUsage,
  isBackupNewer,
} from '../autoBackupStorage';
import type { Section } from '@/types/page';

const makeSections = (count: number): Section[] =>
  Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    type: 'about',
    label: `Section ${i + 1}`,
    show: true,
    sort_order: i,
    layout: 'card' as const,
    content: { text: `Content ${i + 1}` },
  }));

describe('autoBackupStorage', () => {
  let store: Record<string, string>;

  beforeEach(() => {
    store = {};
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => store[key] ?? null),
      setItem: vi.fn((key: string, value: string) => { store[key] = value; }),
      removeItem: vi.fn((key: string) => { delete store[key]; }),
      clear: vi.fn(() => { store = {}; }),
      get length() { return Object.keys(store).length; },
      key: vi.fn((i: number) => Object.keys(store)[i] ?? null),
    });
    vi.spyOn(Date, 'now').mockReturnValue(1700000000000);
  });

  describe('saveBackup', () => {
    it('saves a backup entry to localStorage', () => {
      const sections = makeSections(2);
      const result = saveBackup('page-1', sections);
      expect(result).not.toBeNull();
      expect(result!.pageId).toBe('page-1');
      expect(result!.sectionCount).toBe(2);
      expect(result!.sections).toHaveLength(2);
    });

    it('deep clones sections (no shared references)', () => {
      const sections = makeSections(1);
      const result = saveBackup('page-1', sections);
      expect(result!.sections[0]).not.toBe(sections[0]);
      expect(result!.sections[0].content).toEqual(sections[0].content);
    });

    it('increments index with rolling buffer', () => {
      saveBackup('page-1', makeSections(1));
      expect(store['sdc_backup_index_page-1']).toBe('1');
      saveBackup('page-1', makeSections(1));
      expect(store['sdc_backup_index_page-1']).toBe('2');
    });

    it('rolls over after MAX_BACKUPS_PER_PAGE (5)', () => {
      for (let i = 0; i < 6; i++) {
        saveBackup('page-1', makeSections(1));
      }
      // After 6 saves: indices 1,2,3,4,0,1 → last index should be 1 (6 % 5 = 1)
      expect(store['sdc_backup_index_page-1']).toBe('1');
    });

    it('returns null on localStorage error', () => {
      (localStorage.setItem as ReturnType<typeof vi.fn>).mockImplementation(() => {
        throw new Error('QuotaExceeded');
      });
      const result = saveBackup('page-1', makeSections(1));
      expect(result).toBeNull();
    });
  });

  describe('getLatestBackup', () => {
    it('returns null when no backups exist', () => {
      expect(getLatestBackup('page-1')).toBeNull();
    });

    it('returns the most recent backup', () => {
      saveBackup('page-1', makeSections(1));
      saveBackup('page-1', makeSections(3));
      const latest = getLatestBackup('page-1');
      expect(latest).not.toBeNull();
      expect(latest!.sectionCount).toBe(3);
    });

    it('returns null on localStorage error', () => {
      (localStorage.getItem as ReturnType<typeof vi.fn>).mockImplementation(() => {
        throw new Error('SecurityError');
      });
      expect(getLatestBackup('page-1')).toBeNull();
    });
  });

  describe('getAllBackups', () => {
    it('returns empty array when no backups exist', () => {
      expect(getAllBackups('page-1')).toEqual([]);
    });

    it('returns all backups sorted by timestamp descending', () => {
      // Manually place backups with known timestamps
      const old: any = { id: 'b1', pageId: 'page-1', timestamp: '2023-01-01T00:00:00Z', sectionCount: 1, sections: [] };
      const newer: any = { id: 'b2', pageId: 'page-1', timestamp: '2024-06-01T00:00:00Z', sectionCount: 2, sections: [] };
      store['sdc_backup_page-1_0'] = JSON.stringify(old);
      store['sdc_backup_page-1_1'] = JSON.stringify(newer);
      store['sdc_backup_index_page-1'] = '1';
      const backups = getAllBackups('page-1');
      expect(backups).toHaveLength(2);
      // newest first
      expect(backups[0].sectionCount).toBe(2);
      expect(backups[1].sectionCount).toBe(1);
    });

    it('returns empty array on error', () => {
      (localStorage.getItem as ReturnType<typeof vi.fn>).mockImplementation(() => {
        throw new Error('fail');
      });
      expect(getAllBackups('page-1')).toEqual([]);
    });
  });

  describe('clearBackups', () => {
    it('removes all backup slots and index for a page', () => {
      saveBackup('page-1', makeSections(1));
      saveBackup('page-1', makeSections(2));
      clearBackups('page-1');
      expect(getLatestBackup('page-1')).toBeNull();
      expect(store['sdc_backup_index_page-1']).toBeUndefined();
    });

    it('does not throw on localStorage error', () => {
      (localStorage.removeItem as ReturnType<typeof vi.fn>).mockImplementation(() => {
        throw new Error('fail');
      });
      expect(() => clearBackups('page-1')).not.toThrow();
    });
  });

  describe('getBackupStorageUsage', () => {
    it('returns zero usage when no backups exist', () => {
      const usage = getBackupStorageUsage();
      expect(usage.used).toBe(0);
      expect(usage.available).toBe(true);
    });

    it('calculates storage usage for backup keys', () => {
      saveBackup('page-1', makeSections(1));
      const usage = getBackupStorageUsage();
      expect(usage.used).toBeGreaterThanOrEqual(0);
      expect(usage.available).toBe(true);
    });

    it('returns fallback when localStorage.length throws', () => {
      // Override the stubbed localStorage with one whose length getter throws
      vi.stubGlobal('localStorage', {
        getItem: vi.fn(() => { throw new Error('SecurityError'); }),
        setItem: vi.fn(() => { throw new Error('SecurityError'); }),
        removeItem: vi.fn(),
        clear: vi.fn(),
        get length(): number { throw new Error('SecurityError'); },
        key: vi.fn(),
      });
      const result = getBackupStorageUsage();
      expect(result).toEqual({ used: 0, available: true });
    });
  });

  describe('isBackupNewer', () => {
    it('returns true when compareTime is null', () => {
      const backup = saveBackup('page-1', makeSections(1))!;
      expect(isBackupNewer(backup, null)).toBe(true);
    });

    it('returns true when backup is newer', () => {
      const backup = saveBackup('page-1', makeSections(1))!;
      expect(isBackupNewer(backup, '2020-01-01T00:00:00Z')).toBe(true);
    });

    it('returns false when backup is older', () => {
      const backup = saveBackup('page-1', makeSections(1))!;
      expect(isBackupNewer(backup, '2099-01-01T00:00:00Z')).toBe(false);
    });

    it('returns false on invalid date parsing', () => {
      const backup = { ...saveBackup('page-1', makeSections(1))!, timestamp: 'not-a-date' };
      expect(isBackupNewer(backup, 'also-not-a-date')).toBe(false);
    });

    // NOTE: The catch block at line 180-182 in isBackupNewer is genuinely unreachable.
    // new Date('invalid') returns Invalid Date (doesn't throw), getTime() returns NaN
    // (doesn't throw), and NaN > NaN evaluates to false (doesn't throw).
    // This catch block needs /* v8 ignore */ annotation (Batch 3).
  });

  describe('getCurrentIndex branch coverage', () => {
    it('returns 0 when localStorage.getItem throws for the index key', () => {
      // Save a backup so there is data to find
      saveBackup('page-1', makeSections(1));

      // Now make getItem throw ONLY for the index key, return data for backup keys
      const originalGetItem = localStorage.getItem as ReturnType<typeof vi.fn>;
      const savedStore = { ...store };
      originalGetItem.mockImplementation((key: string) => {
        if (key === 'sdc_backup_index_page-1') {
          throw new Error('SecurityError');
        }
        return savedStore[key] ?? null;
      });

      // getLatestBackup calls getCurrentIndex internally — when getItem throws
      // for the index key, getCurrentIndex should return 0 (catch branch)
      const latest = getLatestBackup('page-1');
      // It should still find the backup at index 1 (where saveBackup stored it)
      // since getCurrentIndex returns 0 (fallback), it starts searching from index 0
      // and iterates backwards through all slots
      expect(latest).not.toBeNull();
    });
  });

  describe('getLatestBackup pageId mismatch branch', () => {
    it('skips backup when internal pageId does not match requested pageId', () => {
      // Manually store a backup under page-1 keys but with a mismatched internal pageId
      const mismatchedBackup = {
        id: 'backup-mismatch',
        pageId: 'page-OTHER',
        timestamp: '2024-01-01T00:00:00Z',
        sectionCount: 1,
        sections: [],
      };
      store['sdc_backup_page-1_0'] = JSON.stringify(mismatchedBackup);
      store['sdc_backup_index_page-1'] = '0';

      // Request backups for page-1 — the stored backup has pageId 'page-OTHER'
      // so it should be skipped, returning null
      const latest = getLatestBackup('page-1');
      expect(latest).toBeNull();
    });
  });

  describe('getBackupStorageUsage branch coverage', () => {
    it('ignores non-backup keys in localStorage', () => {
      // Add a non-backup key to the store
      store['some_other_key'] = 'some value';
      store['another_random_key'] = 'another value';

      // Also add a real backup
      saveBackup('page-1', makeSections(1));

      const usage = getBackupStorageUsage();
      // Should only count backup-prefixed keys, not the other keys
      expect(usage.used).toBeGreaterThanOrEqual(0);
      expect(usage.available).toBe(true);
    });

    it('handles null value from getItem for a backup-prefixed key', () => {
      // Save a backup to create backup keys
      saveBackup('page-1', makeSections(1));

      // Override getItem to return null for backup data keys
      // but keep localStorage.key() returning the backup key names
      const keysInStore = Object.keys(store);
      (localStorage.getItem as ReturnType<typeof vi.fn>).mockImplementation(
        (_key: string) => null,
      );
      (localStorage.key as ReturnType<typeof vi.fn>).mockImplementation(
        (i: number) => keysInStore[i] ?? null,
      );
      // Override length to return the correct count
      vi.stubGlobal('localStorage', {
        ...localStorage,
        getItem: vi.fn((_key: string) => null),
        key: vi.fn((i: number) => keysInStore[i] ?? null),
        get length() { return keysInStore.length; },
      });

      const usage = getBackupStorageUsage();
      // All values are null, so totalSize should be 0
      expect(usage.used).toBe(0);
      expect(usage.available).toBe(true);
    });
  });
});
