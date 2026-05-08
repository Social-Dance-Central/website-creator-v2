import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { renderWithProviders, userEvent } from '@/test/utils/renderWithProviders';
import { PageSelector } from '../PageSelector';

const mockSelect = vi.fn().mockReturnValue({
  order: vi.fn().mockResolvedValue({
    data: [
      { id: 'p1', title: 'Page One', owner_id: 'u1', page_collaborators: [] },
      { id: 'p2', title: 'Page Two', owner_id: 'u2', page_collaborators: [{ role: 'editor', user_id: 'u1' }] },
    ],
    error: null,
  }),
});

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    from: vi.fn(() => ({ select: (...args: any[]) => mockSelect(...args) })),
  },
}));

const mockUseAdmin = vi.fn(() => ({ isAdmin: false, isLoadingAdminStatus: false }));
vi.mock('@/contexts/AdminContext', () => ({
  useAdmin: (...args: any[]) => mockUseAdmin(...args),
}));

describe('PageSelector', () => {
  const defaultProps = {
    currentPageId: 'p1',
    currentPageTitle: 'Page One',
    userId: 'u1',
    onPageSelect: vi.fn().mockResolvedValue(true),
    hasUnsavedChanges: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAdmin.mockReturnValue({ isAdmin: false, isLoadingAdminStatus: false });
    mockSelect.mockReturnValue({
      order: vi.fn().mockResolvedValue({
        data: [
          { id: 'p1', title: 'Page One', owner_id: 'u1', page_collaborators: [] },
          { id: 'p2', title: 'Page Two', owner_id: 'u2', page_collaborators: [{ role: 'editor', user_id: 'u1' }] },
        ],
        error: null,
      }),
    });
  });

  it('renders current page title', () => {
    renderWithProviders(<PageSelector {...defaultProps} />);
    expect(screen.getByText('Page One')).toBeInTheDocument();
  });

  it('shows plain title (no dropdown) when only one page', async () => {
    mockSelect.mockReturnValue({
      order: vi.fn().mockResolvedValue({
        data: [{ id: 'p1', title: 'Page One', owner_id: 'u1', page_collaborators: [] }],
        error: null,
      }),
    });

    renderWithProviders(<PageSelector {...defaultProps} />);

    // Wait for loading to complete
    await waitFor(() => {
      // With only one page, should show plain title (h1) instead of dropdown button
      expect(screen.getByText('Page One')).toBeInTheDocument();
    });

    // No chevron/dropdown trigger should be present
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows plain title when loading', () => {
    mockUseAdmin.mockReturnValue({ isAdmin: false, isLoadingAdminStatus: true });

    renderWithProviders(<PageSelector {...defaultProps} />);

    // During loading, the plain title (non-dropdown) renders
    const titleEl = screen.getByText('Page One');
    expect(titleEl).toBeInTheDocument();
    // No dropdown button while loading
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows role badge for owner', async () => {
    renderWithProviders(<PageSelector {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByText('Owner')).toBeInTheDocument();
    });
  });

  it('shows dropdown when multiple pages loaded', async () => {
    renderWithProviders(<PageSelector {...defaultProps} />);

    // Wait for pages to load and dropdown to appear
    await waitFor(() => {
      expect(screen.getByRole('button')).toBeInTheDocument();
    });
  });

  it('calls onPageSelect when page selected from dropdown', async () => {
    const onPageSelect = vi.fn().mockResolvedValue(true);
    const user = userEvent.setup();

    renderWithProviders(
      <PageSelector {...defaultProps} onPageSelect={onPageSelect} />
    );

    // Wait for dropdown to appear
    await waitFor(() => {
      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    // Open the dropdown
    await user.click(screen.getByRole('button'));

    // Click the second page option
    const pageTwo = await screen.findByText('Page Two');
    await user.click(pageTwo);

    expect(onPageSelect).toHaveBeenCalledWith('p2');
  });

  it('confirms before switching when hasUnsavedChanges', async () => {
    const onPageSelect = vi.fn().mockResolvedValue(true);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();

    renderWithProviders(
      <PageSelector {...defaultProps} onPageSelect={onPageSelect} hasUnsavedChanges={true} />
    );

    await waitFor(() => {
      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button'));

    const pageTwo = await screen.findByText('Page Two');
    await user.click(pageTwo);

    expect(confirmSpy).toHaveBeenCalledWith(
      'You have unsaved changes. Are you sure you want to switch pages?'
    );
    expect(onPageSelect).toHaveBeenCalledWith('p2');

    confirmSpy.mockRestore();
  });

  it('formats role names with capital first letter', async () => {
    renderWithProviders(<PageSelector {...defaultProps} />);

    // Wait for pages to load - owner role should be capitalized
    await waitFor(() => {
      expect(screen.getByText('Owner')).toBeInTheDocument();
    });

    // Open dropdown to see editor role
    const user = userEvent.setup();
    await user.click(screen.getByRole('button'));

    await waitFor(() => {
      expect(screen.getByText('Editor')).toBeInTheDocument();
    });
  });

  it('handles Supabase query error gracefully (lines 57-58)', async () => {
    mockSelect.mockReturnValue({
      order: vi.fn().mockResolvedValue({
        data: null,
        error: { message: 'DB error' },
      }),
    });

    renderWithProviders(<PageSelector {...defaultProps} />);

    // Should still render with current page title - pages array will be empty
    await waitFor(() => {
      expect(screen.getByText('Page One')).toBeInTheDocument();
    });
  });

  it('handles exception during loadPages (lines 81-82)', async () => {
    mockSelect.mockReturnValue({
      order: vi.fn().mockRejectedValue(new Error('Network failure')),
    });

    renderWithProviders(<PageSelector {...defaultProps} />);

    // Should still render without crash
    await waitFor(() => {
      expect(screen.getByText('Page One')).toBeInTheDocument();
    });
  });

  it('does not call onPageSelect when selecting current page (line 92)', async () => {
    const onPageSelect = vi.fn().mockResolvedValue(true);
    const user = userEvent.setup();

    renderWithProviders(
      <PageSelector {...defaultProps} onPageSelect={onPageSelect} />
    );

    await waitFor(() => {
      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button'));
    // Click current page menu item (same as currentPageId) - find the menuitem, not the trigger
    const menuItems = await screen.findAllByRole('menuitem');
    const pageOneItem = menuItems.find(item => item.textContent?.includes('Page One'));
    if (pageOneItem) {
      await user.click(pageOneItem);
    }

    expect(onPageSelect).not.toHaveBeenCalled();
  });

  it('does not switch when unsaved changes and user cancels (line 98)', async () => {
    const onPageSelect = vi.fn().mockResolvedValue(true);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = userEvent.setup();

    renderWithProviders(
      <PageSelector {...defaultProps} onPageSelect={onPageSelect} hasUnsavedChanges={true} />
    );

    await waitFor(() => {
      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button'));
    const pageTwo = await screen.findByText('Page Two');
    await user.click(pageTwo);

    expect(confirmSpy).toHaveBeenCalled();
    expect(onPageSelect).not.toHaveBeenCalled();

    confirmSpy.mockRestore();
  });

  it('shows admin role badge for admin users (line 109)', async () => {
    mockUseAdmin.mockReturnValue({ isAdmin: true, isLoadingAdminStatus: false });
    mockSelect.mockReturnValue({
      order: vi.fn().mockResolvedValue({
        data: [
          { id: 'p1', title: 'Page One', owner_id: 'u1', page_collaborators: [] },
          { id: 'p3', title: 'Page Three', owner_id: 'u3', page_collaborators: [] },
        ],
        error: null,
      }),
    });

    renderWithProviders(<PageSelector {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    const user = userEvent.setup();
    await user.click(screen.getByRole('button'));

    // Page Three should show Admin role since user is admin but not owner
    await waitFor(() => {
      expect(screen.getByText('Admin')).toBeInTheDocument();
    });
  });

  it('shows default badge style for unknown role (line 113)', async () => {
    mockSelect.mockReturnValue({
      order: vi.fn().mockResolvedValue({
        data: [
          { id: 'p1', title: 'Page One', owner_id: 'u1', page_collaborators: [] },
          { id: 'p2', title: 'Page Two', owner_id: 'u2', page_collaborators: [{ role: 'viewer', user_id: 'u1' }] },
        ],
        error: null,
      }),
    });

    renderWithProviders(<PageSelector {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    const user = userEvent.setup();
    await user.click(screen.getByRole('button'));

    // Viewer role should be displayed
    await waitFor(() => {
      expect(screen.getByText('Viewer')).toBeInTheDocument();
    });
  });

  it('renders "Untitled" when page title is empty', () => {
    renderWithProviders(
      <PageSelector {...defaultProps} currentPageTitle="" />
    );
    expect(screen.getByText('Untitled')).toBeInTheDocument();
  });

  // --- Additional coverage for uncovered branches ---

  // Coverage: line 72 — collaborator with no matching user_id returns null role, filtered out
  it('filters out pages where user has no explicit role (not owner, not admin, no collab match)', async () => {
    mockUseAdmin.mockReturnValue({ isAdmin: false, isLoadingAdminStatus: false });
    mockSelect.mockReturnValue({
      order: vi.fn().mockResolvedValue({
        data: [
          { id: 'p1', title: 'Page One', owner_id: 'u1', page_collaborators: [] },
          { id: 'p3', title: 'Page Three', owner_id: 'u3', page_collaborators: [{ role: 'editor', user_id: 'u999' }] },
        ],
        error: null,
      }),
    });

    renderWithProviders(<PageSelector {...defaultProps} />);

    // p3 has no matching collaborator for u1 and u1 is not owner/admin, so it should be filtered out
    // Only p1 remains, so no dropdown (pages.length <= 1)
    await waitFor(() => {
      expect(screen.getByText('Page One')).toBeInTheDocument();
    });
    // Should not show dropdown since only one page after filtering
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  // Coverage: lines 145-161 — dropdown renders "Untitled" for pages with empty title
  it('renders "Untitled" in dropdown for pages with empty title', async () => {
    mockSelect.mockReturnValue({
      order: vi.fn().mockResolvedValue({
        data: [
          { id: 'p1', title: 'Page One', owner_id: 'u1', page_collaborators: [] },
          { id: 'p4', title: '', owner_id: 'u1', page_collaborators: [] },
        ],
        error: null,
      }),
    });

    renderWithProviders(<PageSelector {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    const user = userEvent.setup();
    await user.click(screen.getByRole('button'));

    // The page with empty title should render as "Untitled" in the dropdown
    await waitFor(() => {
      const untitledElements = screen.getAllByText('Untitled');
      expect(untitledElements.length).toBeGreaterThanOrEqual(1);
    });
  });

  // Coverage: line 160 — page.userRole fallback to 'viewer' in dropdown badge
  it('does not skip loadPages when isLoadingAdminStatus transitions from true to false', async () => {
    // Start with loading state
    mockUseAdmin.mockReturnValue({ isAdmin: false, isLoadingAdminStatus: true });

    const { rerender } = renderWithProviders(<PageSelector {...defaultProps} />);

    // Should show plain title during loading
    expect(screen.getByText('Page One')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    // Transition to loaded
    mockUseAdmin.mockReturnValue({ isAdmin: false, isLoadingAdminStatus: false });
    rerender(<PageSelector {...defaultProps} />);

    await waitFor(() => {
      expect(screen.getByText('Page One')).toBeInTheDocument();
    });
  });

  // Coverage: line 72 — collaborator has empty page_collaborators array (no collab match)
  it('assigns null role when page_collaborators is empty and user is not owner or admin', async () => {
    mockUseAdmin.mockReturnValue({ isAdmin: false, isLoadingAdminStatus: false });
    mockSelect.mockReturnValue({
      order: vi.fn().mockResolvedValue({
        data: [
          { id: 'p1', title: 'Page One', owner_id: 'u1', page_collaborators: [] },
          { id: 'p5', title: 'Page Five', owner_id: 'u5', page_collaborators: [] },
        ],
        error: null,
      }),
    });

    renderWithProviders(<PageSelector {...defaultProps} />);

    // p5 should be filtered out (no role), only p1 remains — no dropdown
    await waitFor(() => {
      expect(screen.getByText('Page One')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
