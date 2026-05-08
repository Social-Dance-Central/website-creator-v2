import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { AdminProvider, useAdmin } from '../AdminContext';

// Mock supabase
const mockMaybeSingle = vi.fn();
const mockEqRole = vi.fn(() => ({ maybeSingle: mockMaybeSingle }));
const mockEqUserId = vi.fn(() => ({ eq: mockEqRole }));
const mockSelect = vi.fn(() => ({ eq: mockEqUserId }));
const mockFrom = vi.fn(() => ({ select: mockSelect }));

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    from: (...args: any[]) => mockFrom(...args),
  },
}));

function TestConsumer() {
  const { isAdmin, isLoadingAdminStatus } = useAdmin();
  return (
    <div>
      <span data-testid="loading">{String(isLoadingAdminStatus)}</span>
      <span data-testid="admin">{String(isAdmin)}</span>
    </div>
  );
}

describe('AdminContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMaybeSingle.mockResolvedValue({ data: null });
  });

  it('sets isAdmin to true when user has admin role', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { role: 'admin' } });

    render(
      <AdminProvider userId="user-123">
        <TestConsumer />
      </AdminProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('false');
    });
    expect(screen.getByTestId('admin').textContent).toBe('true');
  });

  it('sets isAdmin to false when user does not have admin role', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null });

    render(
      <AdminProvider userId="user-456">
        <TestConsumer />
      </AdminProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('false');
    });
    expect(screen.getByTestId('admin').textContent).toBe('false');
  });

  it('sets isAdmin to false and stops loading when userId is empty', async () => {
    render(
      <AdminProvider userId="">
        <TestConsumer />
      </AdminProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('false');
    });
    expect(screen.getByTestId('admin').textContent).toBe('false');
    // Should not have called supabase at all
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('handles supabase error by setting isAdmin to false', async () => {
    mockMaybeSingle.mockRejectedValue(new Error('Network error'));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <AdminProvider userId="user-789">
        <TestConsumer />
      </AdminProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('false');
    });
    expect(screen.getByTestId('admin').textContent).toBe('false');
    expect(consoleSpy).toHaveBeenCalledWith(
      '[AdminContext] Failed to check admin status:',
      expect.any(Error)
    );
    consoleSpy.mockRestore();
  });

  it('useAdmin returns default values when used outside provider', () => {
    render(<TestConsumer />);
    expect(screen.getByTestId('admin').textContent).toBe('false');
    expect(screen.getByTestId('loading').textContent).toBe('true');
  });
});
