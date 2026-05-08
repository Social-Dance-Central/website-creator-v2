import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';

// Mock navigate
const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

import Index from '../Index';

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });

const renderIndex = () => {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Index />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe('Index', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Landing Page Display', () => {
    it('renders the main heading', () => {
      renderIndex();
      expect(screen.getByText('SOCIAL')).toBeInTheDocument();
      expect(screen.getByText('DANCE')).toBeInTheDocument();
      expect(screen.getByText('CENTRAL')).toBeInTheDocument();
    });

    it('renders the tagline', () => {
      renderIndex();
      expect(screen.getByText('Digital tools for the social dance world.')).toBeInTheDocument();
    });

    it('renders the login CTA button', () => {
      renderIndex();
      expect(screen.getByRole('button', { name: /log in/i })).toBeInTheDocument();
    });

    it('renders the waitlist link', () => {
      renderIndex();
      const waitlistLink = screen.getByRole('link', { name: /join the waitlist/i });
      expect(waitlistLink).toBeInTheDocument();
      expect(waitlistLink).toHaveAttribute('href', 'https://socialdancecentral.com/');
    });

    it('renders the SDC logo', () => {
      renderIndex();
      const logos = screen.getAllByAltText(/SDC/i);
      expect(logos.length).toBeGreaterThan(0);
    });
  });

  describe('Navigation', () => {
    it('navigates to sign-in page when CTA button is clicked', async () => {
      const user = userEvent.setup();
      renderIndex();
      
      const ctaButton = screen.getByRole('button', { name: /log in/i });
      await user.click(ctaButton);
      
      expect(mockNavigate).toHaveBeenCalledWith('/sign-in');
    });
  });
});
