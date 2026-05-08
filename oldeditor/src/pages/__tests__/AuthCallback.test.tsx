import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// Must use vi.hoisted() so the mock is available when vi.mock factory runs (hoisted to top)
const { mockOnAuthStateChange } = vi.hoisted(() => ({
  mockOnAuthStateChange: vi.fn().mockReturnValue({
    data: { subscription: { unsubscribe: vi.fn() } },
  }),
}));

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    auth: {
      onAuthStateChange: mockOnAuthStateChange,
    },
  },
}));

// Mock sonner
vi.mock('sonner', () => ({
  toast: { error: vi.fn() },
}));

// Mock useNavigate
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

import { toast } from 'sonner';
import AuthCallback from '../AuthCallback';

describe('AuthCallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset location hash
    Object.defineProperty(window, 'location', {
      writable: true,
      value: { ...window.location, hash: '' },
    });
  });

  it('renders loading spinner', () => {
    render(
      <MemoryRouter>
        <AuthCallback />
      </MemoryRouter>
    );
    expect(screen.getByText('Processing authentication...')).toBeDefined();
  });

  it('subscribes to auth state changes', () => {
    render(
      <MemoryRouter>
        <AuthCallback />
      </MemoryRouter>
    );
    expect(mockOnAuthStateChange).toHaveBeenCalled();
  });

  it('unsubscribes on cleanup', () => {
    const unsubscribe = vi.fn();
    mockOnAuthStateChange.mockReturnValueOnce({
      data: { subscription: { unsubscribe } },
    });

    const { unmount } = render(
      <MemoryRouter>
        <AuthCallback />
      </MemoryRouter>
    );
    unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('navigates to /edit on SIGNED_IN event', () => {
    // Capture the callback passed to onAuthStateChange
    let authCallback: (...args: unknown[]) => unknown = () => {};
    mockOnAuthStateChange.mockImplementation((cb: (...args: unknown[]) => unknown) => {
      authCallback = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });

    render(
      <MemoryRouter>
        <AuthCallback />
      </MemoryRouter>
    );

    // Simulate SIGNED_IN event
    authCallback('SIGNED_IN', { access_token: 'test-token' });

    expect(mockNavigate).toHaveBeenCalledWith('/edit', { replace: true });
  });

  it('does NOT navigate when event is not SIGNED_IN', () => {
    let authCallback: (...args: unknown[]) => unknown = () => {};
    mockOnAuthStateChange.mockImplementation((cb: (...args: unknown[]) => unknown) => {
      authCallback = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });

    render(
      <MemoryRouter>
        <AuthCallback />
      </MemoryRouter>
    );

    // Simulate a non-SIGNED_IN event (e.g., TOKEN_REFRESHED) with a session
    authCallback('TOKEN_REFRESHED', { access_token: 'test-token' });

    // Should NOT navigate to /edit
    expect(mockNavigate).not.toHaveBeenCalledWith('/edit', { replace: true });
  });

  it('does NOT navigate when event is SIGNED_IN but session is null', () => {
    let authCallback: (...args: unknown[]) => unknown = () => {};
    mockOnAuthStateChange.mockImplementation((cb: (...args: unknown[]) => unknown) => {
      authCallback = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });

    render(
      <MemoryRouter>
        <AuthCallback />
      </MemoryRouter>
    );

    // Simulate SIGNED_IN event but with null session
    authCallback('SIGNED_IN', null);

    // Should NOT navigate to /edit because session is falsy
    expect(mockNavigate).not.toHaveBeenCalledWith('/edit', { replace: true });
  });

  it('does not show toast when URL hash has no error', () => {
    // hash is empty by default from beforeEach
    render(
      <MemoryRouter>
        <AuthCallback />
      </MemoryRouter>
    );

    expect(toast.error).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalledWith('/sign-in', { replace: true });
  });

  it('shows error toast and navigates to /sign-in when URL has error', () => {
    // Set error in URL hash
    Object.defineProperty(window, 'location', {
      writable: true,
      value: { ...window.location, hash: '#error_description=Access%20denied' },
    });

    render(
      <MemoryRouter>
        <AuthCallback />
      </MemoryRouter>
    );

    expect(toast.error).toHaveBeenCalledWith('Access denied');
    expect(mockNavigate).toHaveBeenCalledWith('/sign-in', { replace: true });
  });
});
