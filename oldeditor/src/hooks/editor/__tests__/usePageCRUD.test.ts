import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// ── Mocks ───────────────────────────────────────────────────────────────────

const mockGetUser = vi.fn();
const mockFrom = vi.fn();

/**
 * Each supabase.from() call gets its own independent builder so that
 * per-call mockResolvedValue / mockReturnValue does not clash between
 * chained queries that run inside the same hook invocation.
 *
 * Tests configure behaviour by setting up mockFrom:
 *   mockFrom.mockImplementation((_table) => { ... })
 * or by chaining mockFrom.mockReturnValueOnce(builder).
 *
 * Convenience: `createBuilder(terminalResult)` returns a builder
 * whose last-in-chain method (.single / .eq / .order) resolves
 * to `terminalResult`.
 */
function createBuilder(terminalResult: unknown = { data: null, error: null }) {
  const builder: Record<string, any> = {};
  const terminal = vi.fn().mockResolvedValue(terminalResult);

  // Every chainable method returns the builder so order does not matter.
  builder.select = vi.fn(() => builder);
  builder.eq = vi.fn(() => builder);
  builder.order = vi.fn(() => builder);
  builder.insert = vi.fn(() => builder);
  builder.update = vi.fn(() => builder);
  builder.single = terminal;

  // When the chain ends without .single() the builder itself is awaited.
  // Supabase returns a thenable — simulate that so `await supabase.from(...).select().eq()`
  // resolves to the terminal result.
  builder.then = (
    resolve: (v: unknown) => void,
    reject: (e: unknown) => void,
  ) => terminal().then(resolve, reject);

  return builder;
}

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    auth: { getUser: (...args: unknown[]) => mockGetUser(...args) },
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock('@/lib/autoBackupStorage', () => ({
  clearBackups: vi.fn(),
}));

vi.mock('@/lib/pageFields', () => ({
  EDITOR_OWNED_FIELDS: ['title', 'sections'],
  normalizeForCompare: vi.fn(),
  buildPageUpdatePayload: vi.fn((page: Record<string, unknown>) => ({
    title: page.title,
    sections: page.sections,
  })),
}));

vi.mock('@/lib/errorUtils', () => ({
  getErrorMessage: vi.fn((err: unknown) =>
    err instanceof Error ? err.message : String(err),
  ),
}));

import { toast } from 'sonner';
import { clearBackups } from '@/lib/autoBackupStorage';
import { normalizeForCompare } from '@/lib/pageFields';
import { usePageCRUD } from '../usePageCRUD';
import type { Page } from '@/types/page';
import type { BackupEntry } from '@/lib/autoBackupStorage';

// ── Helpers ─────────────────────────────────────────────────────────────────

const fakePage: Page = {
  id: 'page-1',
  title: 'Test Page',
  sections: [{ id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card' as const, content: {} }],
  owner_id: 'user-1',
} as unknown as Page;

const fakeBackup: BackupEntry = {
  id: 'backup-1',
  pageId: 'page-1',
  timestamp: '2024-06-01T00:00:00Z',
  sectionCount: 2,
  sections: [
    { id: 10, type: 'gallery', label: 'Gallery', show: true, sort_order: 0, layout: 'card' as const, content: {} },
    { id: 11, type: 'about', label: 'About', show: true, sort_order: 1, layout: 'card' as const, content: {} },
  ] as unknown as BackupEntry['sections'],
};

function defaultProps(overrides: Partial<Parameters<typeof usePageCRUD>[0]> = {}) {
  return {
    userId: 'user-1',
    setPage: vi.fn(),
    setPageFromServer: vi.fn(),
    page: null as Page | null,
    recoverableBackup: null as BackupEntry | null,
    dismissRecovery: vi.fn(),
    ...overrides,
  };
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe('usePageCRUD', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: getUser hangs (override in individual tests)
    mockGetUser.mockReturnValue(new Promise(() => {}));
    // Default: from returns a generic builder
    mockFrom.mockReturnValue(createBuilder());
  });

  // 1
  it('returns isLoading true initially', () => {
    const props = defaultProps();
    const { result } = renderHook(() => usePageCRUD(props));
    expect(result.current.isLoading).toBe(true);
  });

  // 2
  it('loadPage - calls getUser on mount', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1', email: 'a@b.com' } } });
    // owned pages check → has pages
    mockFrom
      .mockReturnValueOnce(createBuilder({ data: [{ id: 'page-1' }], error: null }))
      // all pages load
      .mockReturnValueOnce(createBuilder({ data: [{ ...fakePage }], error: null }));

    const props = defaultProps();
    renderHook(() => usePageCRUD(props));

    await waitFor(() => {
      expect(mockGetUser).toHaveBeenCalled();
    });
  });

  // 3
  it('loadPage - creates page when no owned pages exist', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1', email: 'test@example.com' } } });
    // owned pages check → empty
    mockFrom
      .mockReturnValueOnce(createBuilder({ data: [], error: null }))
      // insert new page
      .mockReturnValueOnce(createBuilder({ data: { id: 'new-page', title: 'test Website', sections: [] }, error: null }));

    const props = defaultProps();
    renderHook(() => usePageCRUD(props));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Welcome! Your new page has been created.');
      expect(props.setPageFromServer).toHaveBeenCalled();
    });
  });

  // 4
  it('loadPage - loads existing page when owned pages exist', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1', email: 'a@b.com' } } });
    // owned pages check → has pages
    mockFrom
      .mockReturnValueOnce(createBuilder({ data: [{ id: 'page-1' }], error: null }))
      // all pages load
      .mockReturnValueOnce(createBuilder({ data: [{ ...fakePage, owner_id: 'user-1' }], error: null }));

    const props = defaultProps();
    renderHook(() => usePageCRUD(props));

    await waitFor(() => {
      expect(props.setPageFromServer).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'page-1' }),
      );
    });
  });

  // 5
  it('loadPage - shows error toast when getUser returns no user', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const props = defaultProps();
    renderHook(() => usePageCRUD(props));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Authentication required');
    });
  });

  // 6
  it('loadPage - shows error toast on supabase error', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1', email: 'a@b.com' } } });
    // owned pages check → error
    mockFrom.mockReturnValueOnce(createBuilder({ data: null, error: { message: 'db error' } }));

    const props = defaultProps();
    renderHook(() => usePageCRUD(props));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Failed to load page'));
    });
  });

  // 7
  it('loadPageById - loads page by ID successfully', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const props = defaultProps();
    const { result } = renderHook(() => usePageCRUD(props));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Set up the builder for loadPageById
    mockFrom.mockReturnValueOnce(createBuilder({ data: { ...fakePage }, error: null }));

    let success: boolean | undefined;
    await act(async () => {
      success = await result.current.loadPageById('page-1');
    });

    expect(success).toBe(true);
    expect(props.setPageFromServer).toHaveBeenCalledWith(expect.objectContaining({ id: 'page-1' }));
  });

  // 8
  it('loadPageById - returns false on error', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const props = defaultProps();
    const { result } = renderHook(() => usePageCRUD(props));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Set up the builder for loadPageById → error
    mockFrom.mockReturnValueOnce(createBuilder({ data: null, error: { message: 'not found' } }));

    let success: boolean | undefined;
    await act(async () => {
      success = await result.current.loadPageById('nonexistent');
    });

    expect(success).toBe(false);
    expect(toast.error).toHaveBeenCalledWith("You don't have access to this page");
  });

  // 9
  it('savePage - does nothing when page is null', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const props = defaultProps({ page: null });
    const { result } = renderHook(() => usePageCRUD(props));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.savePage();
    });

    // from() should not have been called for update
    // (it was only called during loadPage if at all; but getUser returned null so from was not called)
    expect(mockFrom).not.toHaveBeenCalledWith('pages');
  });

  // 10
  it('savePage - calls supabase update with page data', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const props = defaultProps({ page: fakePage });
    const { result } = renderHook(() => usePageCRUD(props));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // update → eq → select → single
    const updateBuilder = createBuilder({ data: { ...fakePage }, error: null });
    mockFrom.mockReturnValueOnce(updateBuilder);
    // DEV integrity check refetch
    mockFrom.mockReturnValueOnce(createBuilder({ data: { ...fakePage }, error: null }));

    await act(async () => {
      await result.current.savePage();
    });

    expect(updateBuilder.update).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Changes saved!');
  });

  // 11
  it('savePage - shows error toast on save failure', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const props = defaultProps({ page: fakePage });
    const { result } = renderHook(() => usePageCRUD(props));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    mockFrom.mockReturnValueOnce(createBuilder({ data: null, error: { message: 'save error' } }));

    await act(async () => {
      await result.current.savePage();
    });

    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Failed to save'));
  });

  // 12
  it('savePage - shows success toast on save success', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const props = defaultProps({ page: fakePage });
    const { result } = renderHook(() => usePageCRUD(props));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    mockFrom.mockReturnValueOnce(createBuilder({ data: { ...fakePage }, error: null }));
    // DEV integrity check refetch
    mockFrom.mockReturnValueOnce(createBuilder({ data: { ...fakePage }, error: null }));

    await act(async () => {
      await result.current.savePage();
    });

    expect(toast.success).toHaveBeenCalledWith('Changes saved!');
    expect(props.setPageFromServer).toHaveBeenCalled();
  });

  // 13
  it('handleRestoreBackup - restores sections from backup', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const props = defaultProps({ page: fakePage, recoverableBackup: fakeBackup });
    const { result } = renderHook(() => usePageCRUD(props));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => {
      result.current.handleRestoreBackup();
    });

    expect(props.setPage).toHaveBeenCalledWith(
      expect.objectContaining({
        sections: fakeBackup.sections,
      }),
    );
    expect(toast.success).toHaveBeenCalledWith(
      expect.stringContaining('Restored 2 sections'),
    );
    expect(props.dismissRecovery).toHaveBeenCalled();
  });

  // 14
  it('handleRestoreBackup - does nothing without backup or page', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const props = defaultProps({ page: null, recoverableBackup: null });
    const { result } = renderHook(() => usePageCRUD(props));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => {
      result.current.handleRestoreBackup();
    });

    expect(props.setPage).not.toHaveBeenCalled();
    expect(props.dismissRecovery).not.toHaveBeenCalled();
  });

  // 15
  it('handleDiscardBackup - clears backups and dismisses', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const props = defaultProps({ page: fakePage });
    const { result } = renderHook(() => usePageCRUD(props));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => {
      result.current.handleDiscardBackup();
    });

    expect(clearBackups).toHaveBeenCalledWith('page-1');
    expect(props.dismissRecovery).toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith('Backup discarded');
  });

  // 16 — createError path: page creation fails
  it('loadPage - shows error toast when page creation fails', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1', email: 'test@example.com' } } });
    // owned pages check → empty array (triggers page creation)
    mockFrom
      .mockReturnValueOnce(createBuilder({ data: [], error: null }))
      // insert → returns error
      .mockReturnValueOnce(createBuilder({ data: null, error: { message: 'insert failed' } }));

    const props = defaultProps();
    renderHook(() => usePageCRUD(props));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Failed to create your page'));
    });
    // setPageFromServer should NOT have been called
    expect(props.setPageFromServer).not.toHaveBeenCalled();
  });

  // 17 — pages load error throws and gets caught
  it('loadPage - shows error toast when pages load query throws', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1', email: 'a@b.com' } } });
    // owned pages check → has pages
    mockFrom
      .mockReturnValueOnce(createBuilder({ data: [{ id: 'page-1' }], error: null }))
      // all pages load → error (triggers throw error on line 84)
      .mockReturnValueOnce(createBuilder({ data: null, error: { message: 'query failed' } }));

    const props = defaultProps();
    renderHook(() => usePageCRUD(props));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Failed to load page'));
    });
  });

  // 18 — empty pages array after load (lines 86-90)
  it('loadPage - shows error toast when pages array is empty after load', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1', email: 'a@b.com' } } });
    // owned pages check → has pages
    mockFrom
      .mockReturnValueOnce(createBuilder({ data: [{ id: 'page-1' }], error: null }))
      // all pages load → empty array
      .mockReturnValueOnce(createBuilder({ data: [], error: null }));

    const props = defaultProps();
    renderHook(() => usePageCRUD(props));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('No pages found');
    });
  });

  // 19 — loadPageById catch path (exception thrown during query)
  it('loadPageById - returns false and shows toast when exception is thrown', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const props = defaultProps();
    const { result } = renderHook(() => usePageCRUD(props));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Set up a builder whose single() rejects (throws)
    const failBuilder: Record<string, any> = {};
    failBuilder.select = vi.fn(() => failBuilder);
    failBuilder.eq = vi.fn(() => failBuilder);
    failBuilder.single = vi.fn().mockRejectedValue(new Error('network failure'));
    failBuilder.then = (
      resolve: (v: unknown) => void,
      reject: (e: unknown) => void,
    ) => failBuilder.single().then(resolve, reject);

    mockFrom.mockReturnValueOnce(failBuilder);

    let success: boolean | undefined;
    await act(async () => {
      success = await result.current.loadPageById('page-x');
    });

    expect(success).toBe(false);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Failed to load page'));
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('network failure'));
  });

  // 20-22 — savePage DEV integrity check paths
  describe('savePage DEV integrity check', () => {
    // 20 — keys dropped (key in sent data but not in fresh data)
    it('warns when keys are dropped after save', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      const pageWithTitle = { ...fakePage, title: 'My Title', sections: [] };
      const props = defaultProps({ page: pageWithTitle as unknown as Page });
      const { result } = renderHook(() => usePageCRUD(props));
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      // update succeeds
      mockFrom.mockReturnValueOnce(createBuilder({ data: { ...pageWithTitle }, error: null }));
      // DEV integrity refetch: fresh data is missing 'title' key
      const freshData: Record<string, unknown> = { id: 'page-1', sections: [] };
      // fresh data does NOT have 'title' key at all
      mockFrom.mockReturnValueOnce(createBuilder({ data: freshData, error: null }));

      // Mock normalizeForCompare for the sections key comparison
      const mockNormalize = normalizeForCompare as ReturnType<typeof vi.fn>;
      mockNormalize.mockImplementation((_key: string, val: unknown) => JSON.stringify(val));

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      await act(async () => {
        await result.current.savePage();
      });

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PERSISTENCE]'),
        expect.arrayContaining(['title']),
      );
      expect(toast.success).toHaveBeenCalledWith('Changes saved!');

      warnSpy.mockRestore();
      logSpy.mockRestore();
    });

    // 21 — keys changed (value differs between sent and fresh)
    it('warns when values changed after save', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      const pageWithTitle = { ...fakePage, title: 'Original', sections: [] };
      const props = defaultProps({ page: pageWithTitle as unknown as Page });
      const { result } = renderHook(() => usePageCRUD(props));
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      // update succeeds
      mockFrom.mockReturnValueOnce(createBuilder({ data: { ...pageWithTitle }, error: null }));
      // DEV integrity refetch: fresh data has different title
      const freshData = { ...pageWithTitle, title: 'Changed By Trigger' };
      mockFrom.mockReturnValueOnce(createBuilder({ data: freshData, error: null }));

      // normalizeForCompare returns different strings for sent vs fresh title
      const mockNormalize = normalizeForCompare as ReturnType<typeof vi.fn>;
      mockNormalize.mockImplementation((_key: string, val: unknown) => JSON.stringify(val));

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      await act(async () => {
        await result.current.savePage();
      });

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PERSISTENCE]'),
        expect.arrayContaining(['title']),
      );
      // The detailed log for each changed key
      expect(logSpy).toHaveBeenCalledWith(
        expect.stringContaining('title'),
        expect.objectContaining({
          sent: 'Original',
          fresh: 'Changed By Trigger',
        }),
      );
      expect(toast.success).toHaveBeenCalledWith('Changes saved!');

      warnSpy.mockRestore();
      logSpy.mockRestore();
    });

    // 22 — all keys match (no drops, no changes)
    it('logs success when all fields persisted correctly', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      const pageWithTitle = { ...fakePage, title: 'Same', sections: [] };
      const props = defaultProps({ page: pageWithTitle as unknown as Page });
      const { result } = renderHook(() => usePageCRUD(props));
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      // update succeeds
      mockFrom.mockReturnValueOnce(createBuilder({ data: { ...pageWithTitle }, error: null }));
      // DEV integrity refetch: fresh data matches exactly
      mockFrom.mockReturnValueOnce(createBuilder({ data: { ...pageWithTitle }, error: null }));

      // normalizeForCompare returns same strings for both
      const mockNormalize = normalizeForCompare as ReturnType<typeof vi.fn>;
      mockNormalize.mockImplementation((_key: string, val: unknown) => JSON.stringify(val));

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      await act(async () => {
        await result.current.savePage();
      });

      expect(logSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PERSISTENCE]'),
      );
      // No warn calls about persistence issues
      const persistenceWarns = warnSpy.mock.calls.filter(
        (args) => typeof args[0] === 'string' && args[0].includes('[PERSISTENCE]'),
      );
      expect(persistenceWarns).toHaveLength(0);

      warnSpy.mockRestore();
      logSpy.mockRestore();
    });

    // 23 — refetch error during integrity check
    it('warns when refetch fails during integrity check', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      const props = defaultProps({ page: fakePage });
      const { result } = renderHook(() => usePageCRUD(props));
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      // update succeeds
      mockFrom.mockReturnValueOnce(createBuilder({ data: { ...fakePage }, error: null }));
      // DEV integrity refetch → error
      mockFrom.mockReturnValueOnce(createBuilder({ data: null, error: { message: 'refetch error' } }));

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      await act(async () => {
        await result.current.savePage();
      });

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PERSISTENCE] Failed to refetch'),
        expect.objectContaining({ message: 'refetch error' }),
      );
      expect(toast.success).toHaveBeenCalledWith('Changes saved!');

      warnSpy.mockRestore();
      logSpy.mockRestore();
    });
  });

  // 24 — handleDiscardBackup when page is null (page?.id is falsy)
  it('handleDiscardBackup - skips clearBackups when page is null but still dismisses', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const props = defaultProps({ page: null });
    const { result } = renderHook(() => usePageCRUD(props));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => {
      result.current.handleDiscardBackup();
    });

    // clearBackups should NOT have been called because page is null (page?.id is falsy)
    expect(clearBackups).not.toHaveBeenCalled();
    // dismissRecovery should still be called
    expect(props.dismissRecovery).toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith('Backup discarded');
  });

  // 25 — loadPage with user email undefined → defaults to "My"
  it('loadPage - defaults to "My Website" when user email is undefined', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1', email: undefined } } });
    // owned pages check → empty (triggers page creation)
    mockFrom
      .mockReturnValueOnce(createBuilder({ data: [], error: null }))
      // insert new page
      .mockReturnValueOnce(createBuilder({ data: { id: 'new-page', title: 'My Website', sections: [] }, error: null }));

    const props = defaultProps();
    renderHook(() => usePageCRUD(props));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Welcome! Your new page has been created.');
      expect(props.setPageFromServer).toHaveBeenCalled();
    });

    // Verify the insert was called — the builder's insert should have been invoked
    // with a title that defaults to "My Website" (since email is undefined)
    const insertBuilder = mockFrom.mock.results[1].value;
    expect(insertBuilder.insert).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'My Website' }),
    );
  });

  // 26 — loadPage where ownedPage is undefined so uses pages[0]
  it('loadPage - uses first page when user does not own any loaded pages', async () => {
    const otherUserPage = { ...fakePage, id: 'other-page', owner_id: 'other-user' };
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1', email: 'a@b.com' } } });
    // owned pages check → has pages (so we skip page creation)
    mockFrom
      .mockReturnValueOnce(createBuilder({ data: [{ id: 'other-page' }], error: null }))
      // all pages load → returns pages, but none owned by user-1
      .mockReturnValueOnce(createBuilder({ data: [otherUserPage], error: null }));

    const props = defaultProps();
    renderHook(() => usePageCRUD(props));

    await waitFor(() => {
      // Since no page has owner_id === 'user-1', ownedPage is undefined
      // and defaultPage falls back to pages[0] which is otherUserPage
      expect(props.setPageFromServer).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'other-page', owner_id: 'other-user' }),
      );
    });
  });

  // 27 — savePage DEV integrity check: sentVal === undefined for an EDITOR_OWNED_FIELD
  describe('savePage DEV integrity check — undefined field', () => {
    it('skips fields with undefined value in the page during integrity check', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      // Page with title defined but sections explicitly undefined
      const pageWithUndefinedField = { ...fakePage, title: 'My Page', sections: undefined };
      const props = defaultProps({ page: pageWithUndefinedField as unknown as Page });
      const { result } = renderHook(() => usePageCRUD(props));
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      // update succeeds
      mockFrom.mockReturnValueOnce(createBuilder({ data: { ...fakePage, title: 'My Page' }, error: null }));
      // DEV integrity refetch: fresh data has both fields
      const freshData = { ...fakePage, title: 'My Page', sections: [] };
      mockFrom.mockReturnValueOnce(createBuilder({ data: freshData, error: null }));

      // normalizeForCompare returns same strings
      const mockNormalize = normalizeForCompare as ReturnType<typeof vi.fn>;
      mockNormalize.mockImplementation((_key: string, val: unknown) => JSON.stringify(val));

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      await act(async () => {
        await result.current.savePage();
      });

      // The 'sections' field is undefined in the page, so it should be skipped
      // (the `if (sentVal === undefined) continue;` branch at line 191).
      // Only 'title' should be checked, and it matches — so we expect the success log.
      expect(logSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PERSISTENCE]'),
      );
      // No persistence warnings for dropped/changed keys
      const persistenceWarns = warnSpy.mock.calls.filter(
        (args) => typeof args[0] === 'string' && args[0].includes('[PERSISTENCE]') && args[0].includes('⚠️'),
      );
      expect(persistenceWarns).toHaveLength(0);

      expect(toast.success).toHaveBeenCalledWith('Changes saved!');

      warnSpy.mockRestore();
      logSpy.mockRestore();
    });
  });

  // 28 — savePage DEV error logging when Supabase returns an error
  describe('savePage DEV error logging', () => {
    it('logs Supabase error details to console.error in DEV mode', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      const props = defaultProps({ page: fakePage });
      const { result } = renderHook(() => usePageCRUD(props));
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      // update returns a Supabase-style error with details, hint, and code
      const supabaseError = {
        message: 'permission denied for table pages',
        details: 'User does not have UPDATE permission',
        hint: 'Check RLS policies',
        code: '42501',
      };
      mockFrom.mockReturnValueOnce(createBuilder({ data: null, error: supabaseError }));

      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      await act(async () => {
        await result.current.savePage();
      });

      // Should have logged the error details with [SAVE] prefix (DEV-only branch, lines 153-160)
      expect(errorSpy).toHaveBeenCalledWith(
        '[SAVE] Supabase error:',
        expect.objectContaining({
          message: 'permission denied for table pages',
          details: 'User does not have UPDATE permission',
          hint: 'Check RLS policies',
          code: '42501',
        }),
      );
      // Should also show the error toast
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Failed to save'));

      errorSpy.mockRestore();
      logSpy.mockRestore();
    });
  });
});
