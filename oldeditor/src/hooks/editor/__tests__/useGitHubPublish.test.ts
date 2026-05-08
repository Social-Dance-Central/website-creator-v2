import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const mockUpdate = vi.fn();
const mockEq = vi.fn();
vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    from: vi.fn(() => ({
      update: (...args: any[]) => {
        mockUpdate(...args);
        return {
          eq: (...eqArgs: any[]) => {
            mockEq(...eqArgs);
            return { error: null };
          },
        };
      },
    })),
  },
}));

vi.mock('@/lib/githubExporter', () => ({
  exportToGitHub: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/pageFields', () => ({
  buildPageUpdatePayload: vi.fn((page: any) => ({ title: page.title })),
}));

vi.mock('@/lib/errorUtils', () => ({
  getErrorMessage: vi.fn((e: any) => e?.message || 'Unknown'),
}));

import { useGitHubPublish } from '../useGitHubPublish';
import { exportToGitHub } from '@/lib/githubExporter';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase/externalClient';

const defaultPage = { id: 'p1', owner_id: 'u1', title: 'Test', sections: [] } as any;

describe('useGitHubPublish', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: exportToGitHub resolves with success
    (exportToGitHub as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true });
  });

  it('returns initial state with isPublishingToGitHub false', () => {
    const setPage = vi.fn();
    const setIsSaving = vi.fn();

    const { result } = renderHook(() =>
      useGitHubPublish({ page: defaultPage, setPage, setIsSaving })
    );

    expect(result.current.isPublishingToGitHub).toBe(false);
    expect(typeof result.current.publishChanges).toBe('function');
  });

  it('publishChanges does nothing when page is null', async () => {
    const setPage = vi.fn();
    const setIsSaving = vi.fn();

    const { result } = renderHook(() =>
      useGitHubPublish({ page: null, setPage, setIsSaving })
    );

    await act(async () => {
      await result.current.publishChanges();
    });

    expect(supabase.from).not.toHaveBeenCalled();
    expect(setIsSaving).not.toHaveBeenCalled();
    expect(setPage).not.toHaveBeenCalled();
  });

  it('publishChanges saves to database and sets status to published', async () => {
    const setPage = vi.fn();
    const setIsSaving = vi.fn();

    const { result } = renderHook(() =>
      useGitHubPublish({ page: defaultPage, setPage, setIsSaving })
    );

    await act(async () => {
      await result.current.publishChanges();
    });

    expect(supabase.from).toHaveBeenCalledWith('pages');
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Test', status: 'published' })
    );
    expect(mockEq).toHaveBeenCalledWith('id', 'p1');
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ ...defaultPage, status: 'published' })
    );
    expect(toast.success).toHaveBeenCalledWith('Changes saved to database!');
  });

  it('publishChanges calls exportToGitHub when github_repo_name is set', async () => {
    const setPage = vi.fn();
    const setIsSaving = vi.fn();
    const pageWithRepo = { ...defaultPage, github_repo_name: 'my-repo' };

    const { result } = renderHook(() =>
      useGitHubPublish({ page: pageWithRepo, setPage, setIsSaving })
    );

    await act(async () => {
      await result.current.publishChanges();
    });

    expect(exportToGitHub).toHaveBeenCalledWith(
      expect.objectContaining({
        pageId: 'p1',
        repoName: 'my-repo',
      })
    );
    // Success toast for GitHub publish (JSX element, so check it was called twice: db + github)
    expect(toast.success).toHaveBeenCalledTimes(2);
  });

  it('publishChanges does not call exportToGitHub when github_repo_name is empty', async () => {
    const setPage = vi.fn();
    const setIsSaving = vi.fn();
    const pageNoRepo = { ...defaultPage, github_repo_name: '' };

    const { result } = renderHook(() =>
      useGitHubPublish({ page: pageNoRepo, setPage, setIsSaving })
    );

    await act(async () => {
      await result.current.publishChanges();
    });

    expect(exportToGitHub).not.toHaveBeenCalled();
    // Only the database success toast
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Changes saved to database!');
  });

  it('publishChanges shows error toast on database error', async () => {
    const setPage = vi.fn();
    const setIsSaving = vi.fn();

    // Override eq to return an error
    (supabase.from as ReturnType<typeof vi.fn>).mockReturnValueOnce({
      update: (...args: any[]) => {
        mockUpdate(...args);
        return {
          eq: (...eqArgs: any[]) => {
            mockEq(...eqArgs);
            return { error: { message: 'DB Error' } };
          },
        };
      },
    });

    const { result } = renderHook(() =>
      useGitHubPublish({ page: defaultPage, setPage, setIsSaving })
    );

    await act(async () => {
      await result.current.publishChanges();
    });

    expect(toast.error).toHaveBeenCalledWith('Failed to publish: DB Error');
    expect(setPage).not.toHaveBeenCalled();
    expect(exportToGitHub).not.toHaveBeenCalled();
  });

  it('publishChanges shows error toast on GitHub publish failure', async () => {
    const setPage = vi.fn();
    const setIsSaving = vi.fn();
    const pageWithRepo = { ...defaultPage, github_repo_name: 'my-repo' };

    (exportToGitHub as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      error: 'Push failed',
    });

    const { result } = renderHook(() =>
      useGitHubPublish({ page: pageWithRepo, setPage, setIsSaving })
    );

    await act(async () => {
      await result.current.publishChanges();
    });

    // DB save should still succeed
    expect(toast.success).toHaveBeenCalledWith('Changes saved to database!');
    // GitHub failure toast (with extended duration)
    expect(toast.error).toHaveBeenCalledWith('GitHub publish failed: Push failed', { duration: 10000 });
  });

  it('publishChanges sets isSaving to true then false', async () => {
    const setPage = vi.fn();
    const isSavingCalls: boolean[] = [];
    const setIsSaving = vi.fn((val: boolean) => {
      isSavingCalls.push(val);
    });

    const { result } = renderHook(() =>
      useGitHubPublish({ page: defaultPage, setPage, setIsSaving })
    );

    await act(async () => {
      await result.current.publishChanges();
    });

    expect(isSavingCalls[0]).toBe(true);
    expect(isSavingCalls[isSavingCalls.length - 1]).toBe(false);
    expect(setIsSaving).toHaveBeenCalledWith(true);
    expect(setIsSaving).toHaveBeenCalledWith(false);
  });
});
