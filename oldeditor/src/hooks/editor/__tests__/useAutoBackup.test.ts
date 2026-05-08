import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAutoBackup, useBackupRecovery } from '../useAutoBackup';

// Mock autoBackupStorage
vi.mock('@/lib/autoBackupStorage', () => ({
  saveBackup: vi.fn(),
  getLatestBackup: vi.fn(),
}));

import { saveBackup, getLatestBackup } from '@/lib/autoBackupStorage';

const makeSections = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    type: 'about',
    label: `Section ${i + 1}`,
    show: true,
    sort_order: i,
    layout: 'card' as const,
    content: { text: `Content ${i + 1}` },
  }));

describe('useAutoBackup', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    (getLatestBackup as ReturnType<typeof vi.fn>).mockReturnValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns initial state', () => {
    const { result } = renderHook(() =>
      useAutoBackup(undefined, undefined)
    );
    expect(result.current.lastBackupTime).toBeNull();
    expect(result.current.isBackingUp).toBe(false);
    expect(result.current.latestBackup).toBeNull();
  });

  it('loads existing backup on mount', () => {
    const mockBackup = {
      id: 'backup-1',
      pageId: 'page-1',
      timestamp: '2024-01-01T00:00:00Z',
      sectionCount: 2,
      sections: makeSections(2),
    };
    (getLatestBackup as ReturnType<typeof vi.fn>).mockReturnValue(mockBackup);

    const { result } = renderHook(() =>
      useAutoBackup(makeSections(2), 'page-1')
    );
    expect(result.current.latestBackup).toBe(mockBackup);
    expect(result.current.lastBackupTime).not.toBeNull();
  });

  it('saves backup after debounce period', () => {
    const mockBackup = {
      id: 'backup-2',
      pageId: 'page-1',
      timestamp: new Date().toISOString(),
      sectionCount: 1,
      sections: makeSections(1),
    };
    (saveBackup as ReturnType<typeof vi.fn>).mockReturnValue(mockBackup);

    const sections = makeSections(1);
    const { result } = renderHook(() =>
      useAutoBackup(sections, 'page-1', { debounceMs: 1000 })
    );

    // Should be backing up (pending)
    expect(result.current.isBackingUp).toBe(true);

    // Advance timer past debounce
    act(() => {
      vi.advanceTimersByTime(1100);
    });

    expect(saveBackup).toHaveBeenCalledWith('page-1', sections);
    expect(result.current.isBackingUp).toBe(false);
    expect(result.current.latestBackup).toBe(mockBackup);
  });

  it('does not save when disabled', () => {
    const sections = makeSections(1);
    renderHook(() =>
      useAutoBackup(sections, 'page-1', { enabled: false })
    );

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(saveBackup).not.toHaveBeenCalled();
  });

  it('does not save when pageId is undefined', () => {
    renderHook(() => useAutoBackup(makeSections(1), undefined));
    act(() => { vi.advanceTimersByTime(5000); });
    expect(saveBackup).not.toHaveBeenCalled();
  });

  it('does not save when sections is undefined', () => {
    renderHook(() => useAutoBackup(undefined, 'page-1'));
    act(() => { vi.advanceTimersByTime(5000); });
    expect(saveBackup).not.toHaveBeenCalled();
  });

  it('handles saveBackup returning null (error)', () => {
    (saveBackup as ReturnType<typeof vi.fn>).mockReturnValue(null);
    const sections = makeSections(1);
    const { result } = renderHook(() =>
      useAutoBackup(sections, 'page-1', { debounceMs: 100 })
    );
    act(() => { vi.advanceTimersByTime(200); });
    expect(result.current.isBackingUp).toBe(false);
    expect(result.current.latestBackup).toBeNull();
  });

  it('does not re-save when sections have not changed', () => {
    const mockBackup = {
      id: 'backup-x',
      pageId: 'page-1',
      timestamp: new Date().toISOString(),
      sectionCount: 1,
      sections: makeSections(1),
    };
    (saveBackup as ReturnType<typeof vi.fn>).mockReturnValue(mockBackup);

    const sections = makeSections(1);
    const { rerender } = renderHook(
      ({ s }) => useAutoBackup(s, 'page-1', { debounceMs: 100 }),
      { initialProps: { s: sections } }
    );

    act(() => { vi.advanceTimersByTime(200); });
    expect(saveBackup).toHaveBeenCalledTimes(1);

    // Rerender with identical sections (same JSON)
    rerender({ s: sections });
    act(() => { vi.advanceTimersByTime(200); });

    // Should not save again because sections haven't changed
    expect(saveBackup).toHaveBeenCalledTimes(1);
  });

  it('skips backup when new array reference has same JSON content (line 55)', () => {
    const mockBackup = {
      id: 'backup-y',
      pageId: 'page-1',
      timestamp: new Date().toISOString(),
      sectionCount: 1,
      sections: makeSections(1),
    };
    (saveBackup as ReturnType<typeof vi.fn>).mockReturnValue(mockBackup);

    const sections1 = makeSections(1);
    const { rerender } = renderHook(
      ({ s }) => useAutoBackup(s, 'page-1', { debounceMs: 100 }),
      { initialProps: { s: sections1 } }
    );

    // Let first backup complete
    act(() => { vi.advanceTimersByTime(200); });
    expect(saveBackup).toHaveBeenCalledTimes(1);

    // Create a NEW array with the SAME content (different reference, same JSON)
    const sections2 = makeSections(1);
    expect(sections1).not.toBe(sections2); // different reference
    expect(JSON.stringify(sections1)).toBe(JSON.stringify(sections2)); // same content

    rerender({ s: sections2 });
    act(() => { vi.advanceTimersByTime(200); });

    // Should not save again because JSON is identical (line 55 guard)
    expect(saveBackup).toHaveBeenCalledTimes(1);
  });
});

describe('useBackupRecovery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (getLatestBackup as ReturnType<typeof vi.fn>).mockReturnValue(null);
  });

  it('returns no recoverable backup when none exists', () => {
    const { result } = renderHook(() =>
      useBackupRecovery('page-1', '2024-01-01T00:00:00Z')
    );
    expect(result.current.hasRecoverableBackup).toBe(false);
    expect(result.current.recoverableBackup).toBeNull();
  });

  it('returns recoverable backup when significantly newer', () => {
    const mockBackup = {
      id: 'backup-1',
      pageId: 'page-1',
      timestamp: '2024-06-01T00:00:00Z',
      sectionCount: 2,
      sections: [],
    };
    (getLatestBackup as ReturnType<typeof vi.fn>).mockReturnValue(mockBackup);

    const { result } = renderHook(() =>
      useBackupRecovery('page-1', '2024-01-01T00:00:00Z')
    );
    expect(result.current.hasRecoverableBackup).toBe(true);
    expect(result.current.recoverableBackup).toBe(mockBackup);
  });

  it('does not show recovery for backup within 30s buffer', () => {
    const dbTime = '2024-06-01T00:00:00Z';
    const backupTime = new Date(new Date(dbTime).getTime() + 10000).toISOString(); // +10s
    const mockBackup = {
      id: 'backup-1',
      pageId: 'page-1',
      timestamp: backupTime,
      sectionCount: 2,
      sections: [],
    };
    (getLatestBackup as ReturnType<typeof vi.fn>).mockReturnValue(mockBackup);

    const { result } = renderHook(() =>
      useBackupRecovery('page-1', dbTime)
    );
    expect(result.current.hasRecoverableBackup).toBe(false);
  });

  it('dismisses recovery on dismissRecovery call', () => {
    const mockBackup = {
      id: 'backup-1',
      pageId: 'page-1',
      timestamp: '2024-06-01T00:00:00Z',
      sectionCount: 2,
      sections: [],
    };
    (getLatestBackup as ReturnType<typeof vi.fn>).mockReturnValue(mockBackup);

    const { result } = renderHook(() =>
      useBackupRecovery('page-1', '2024-01-01T00:00:00Z')
    );
    expect(result.current.hasRecoverableBackup).toBe(true);
    act(() => { result.current.dismissRecovery(); });
    expect(result.current.hasRecoverableBackup).toBe(false);
  });
});
