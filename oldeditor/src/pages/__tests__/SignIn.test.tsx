import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Mock Supabase
const mockSignInWithOtp = vi.fn();
const mockGetSession = vi.fn();

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    auth: {
      signInWithOtp: (...args: unknown[]) => mockSignInWithOtp(...args),
      getSession: () => mockGetSession(),
    },
  },
}));

// Mock react-router-dom navigate
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// Mock sonner
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

import SignIn from '../SignIn';
import { toast } from 'sonner';

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });

const renderSignIn = () => {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <SignIn />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe('SignIn', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
  });

  describe('Rendering', () => {
    it('renders the sign in form', () => {
      renderSignIn();
      expect(screen.getByText('Owner Access')).toBeInTheDocument();
      expect(screen.getByText('Sign in to manage your website')).toBeInTheDocument();
    });

    it('renders email input', () => {
      renderSignIn();
      expect(screen.getByLabelText('Email')).toBeInTheDocument();
    });

    it('renders send magic link button', () => {
      renderSignIn();
      expect(screen.getByRole('button', { name: /send magic link/i })).toBeInTheDocument();
    });

    it('renders back button', () => {
      renderSignIn();
      expect(screen.getByRole('button', { name: /back/i })).toBeInTheDocument();
    });

    it('renders logo', () => {
      renderSignIn();
      expect(screen.getByAltText('Social Dance Central')).toBeInTheDocument();
    });

    it('does not render password input (magic link only)', () => {
      renderSignIn();
      expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    });
  });

  describe('Form Validation', () => {
    it('requires email field', () => {
      renderSignIn();
      const emailInput = screen.getByLabelText('Email');
      expect(emailInput).toHaveAttribute('required');
    });

    it('has email type on email input', () => {
      renderSignIn();
      const emailInput = screen.getByLabelText('Email');
      expect(emailInput).toHaveAttribute('type', 'email');
    });
  });

  describe('Form Submission', () => {
    it('calls signInWithOtp on submit', async () => {
      mockSignInWithOtp.mockResolvedValue({ error: null });
      renderSignIn();
      
      await userEvent.type(screen.getByLabelText('Email'), 'test@example.com');
      await userEvent.click(screen.getByRole('button', { name: /send magic link/i }));
      
      await waitFor(() => {
        expect(mockSignInWithOtp).toHaveBeenCalledWith({
          email: 'test@example.com',
          options: {
            emailRedirectTo: expect.stringContaining('/auth/callback'),
          },
        });
      });
    });

    it('shows loading state during submission', async () => {
      mockSignInWithOtp.mockImplementation(() => new Promise(() => {})); // Never resolves
      renderSignIn();
      
      await userEvent.type(screen.getByLabelText('Email'), 'test@example.com');
      await userEvent.click(screen.getByRole('button', { name: /send magic link/i }));
      
      await waitFor(() => {
        expect(screen.getByText('Sending...')).toBeInTheDocument();
      });
    });

    it('disables email input during submission', async () => {
      mockSignInWithOtp.mockImplementation(() => new Promise(() => {}));
      renderSignIn();
      
      await userEvent.type(screen.getByLabelText('Email'), 'test@example.com');
      await userEvent.click(screen.getByRole('button', { name: /send magic link/i }));
      
      await waitFor(() => {
        expect(screen.getByLabelText('Email')).toBeDisabled();
      });
    });
  });

  describe('Success Flow', () => {
    it('shows email sent confirmation on success', async () => {
      mockSignInWithOtp.mockResolvedValue({ error: null });
      renderSignIn();
      
      await userEvent.type(screen.getByLabelText('Email'), 'test@example.com');
      await userEvent.click(screen.getByRole('button', { name: /send magic link/i }));
      
      await waitFor(() => {
        expect(screen.getByText('Check your email')).toBeInTheDocument();
        expect(screen.getByText(/test@example.com/)).toBeInTheDocument();
      });
    });

    it('shows success toast on magic link sent', async () => {
      mockSignInWithOtp.mockResolvedValue({ error: null });
      renderSignIn();
      
      await userEvent.type(screen.getByLabelText('Email'), 'test@example.com');
      await userEvent.click(screen.getByRole('button', { name: /send magic link/i }));
      
      await waitFor(() => {
        expect(toast.success).toHaveBeenCalledWith('Check your email for the sign-in link');
      });
    });

    it('shows button to use different email after success', async () => {
      mockSignInWithOtp.mockResolvedValue({ error: null });
      renderSignIn();
      
      await userEvent.type(screen.getByLabelText('Email'), 'test@example.com');
      await userEvent.click(screen.getByRole('button', { name: /send magic link/i }));
      
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /use different email/i })).toBeInTheDocument();
      });
    });

    it('returns to form when clicking use different email', async () => {
      mockSignInWithOtp.mockResolvedValue({ error: null });
      renderSignIn();
      
      await userEvent.type(screen.getByLabelText('Email'), 'test@example.com');
      await userEvent.click(screen.getByRole('button', { name: /send magic link/i }));
      
      await waitFor(() => {
        expect(screen.getByText('Check your email')).toBeInTheDocument();
      });
      
      await userEvent.click(screen.getByRole('button', { name: /use different email/i }));
      
      await waitFor(() => {
        expect(screen.getByLabelText('Email')).toBeInTheDocument();
        expect(screen.getByLabelText('Email')).toHaveValue('');
      });
    });
  });

  describe('Error Handling', () => {
    it('shows error toast on failed magic link send', async () => {
      mockSignInWithOtp.mockResolvedValue({ 
        error: { message: 'Rate limit exceeded' } 
      });
      renderSignIn();
      
      await userEvent.type(screen.getByLabelText('Email'), 'test@example.com');
      await userEvent.click(screen.getByRole('button', { name: /send magic link/i }));
      
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalled();
      });
    });
  });

  describe('Redirect if Logged In', () => {
    it('redirects to /edit if already logged in', async () => {
      mockGetSession.mockResolvedValue({ 
        data: { session: { user: { id: 'test-id' } } }, 
        error: null 
      });
      
      renderSignIn();
      
      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/edit');
      });
    });
  });

  describe('No Password Fields', () => {
    it('does not show password input', () => {
      renderSignIn();
      expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    });

    it('does not show forgot password link', () => {
      renderSignIn();
      expect(screen.queryByText(/forgot/i)).not.toBeInTheDocument();
    });

    it('does not show sign up option', () => {
      renderSignIn();
      expect(screen.queryByText(/sign up/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/register/i)).not.toBeInTheDocument();
    });
  });

  describe('Back Button', () => {
    it('navigates to home when back is clicked', async () => {
      renderSignIn();
      
      const backButton = screen.getByRole('button', { name: /back/i });
      await userEvent.click(backButton);
      
      expect(mockNavigate).toHaveBeenCalledWith('/');
    });
  });
});
