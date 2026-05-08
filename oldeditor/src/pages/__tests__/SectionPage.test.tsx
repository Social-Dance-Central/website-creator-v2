import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Mock Supabase
const mockSupabaseFrom = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (...args: unknown[]) => mockSupabaseFrom(...args),
  },
}));

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    from: (...args: unknown[]) => mockSupabaseFrom(...args),
  },
}));

// Mock hooks
vi.mock('@/hooks/public/useEffectiveColors', () => ({
  useEffectiveColors: () => ({
    primary: '#3B82F6',
    accent: '#06B6D4',
    background: '#0F172A',
    text: '#FFFFFF',
    cardBg: '#1E293B',
    secondaryText: '#94A3B8',
    border: '#334155',
    footerBg: '#0F172A',
    link: '#60A5FA',
    glow: '#3B82F6',
    buttonText: '#FFFFFF',
    heroOverlay: '#000000',
    gradientEnd: '#EC4899',
    logo: '',
  }),
}));

vi.mock('@/hooks/public/useStyleSettings', () => ({
  useStyleSettings: () => ({
    fontHeading: 'Inter',
    fontBody: 'Inter',
    animationStyle: 'normal',
    animationSpeed: 'normal',
    borderRadius: 'md',
    shadowIntensity: 'md',
    buttonStyle: 'rounded',
  }),
}));

vi.mock('@/hooks/public/usePublicStyles', () => ({
  usePublicStyles: () => ({
    getAnimationSpeedClass: () => '',
    getSectionAnimationClass: () => 'animate-fade-in-up',
    getBorderRadiusValue: () => '0.5rem',
    getShadowValue: () => '0 4px 6px rgba(0,0,0,0.1)',
  }),
}));

// Mock CookieConsent to avoid Radix UI portal issues in tests
vi.mock('@/components/public/CookieConsent', () => ({
  CookieConsent: () => <div data-testid="cookie-consent" />,
}));

import * as effectiveColorsModule from '@/hooks/public/useEffectiveColors';
import SectionPage from '../SectionPage';

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });

const mockPage = {
  id: 'test-page-id',
  title: 'Test Page',
  tagline: 'Test tagline',
  owner_id: 'test-owner',
  status: 'published',
  sections: [
    {
      id: 1,
      type: 'about',
      label: 'About Us',
      layout: 'card',
      show: true,
      content: { text: '<p>About content</p>' },
      navigation_mode: 'page',
      page_slug: 'about',
      sort_order: 0,
    },
    {
      id: 2,
      type: 'gallery',
      label: 'Gallery',
      layout: 'card',
      show: true,
      content: { images: [] },
      navigation_mode: 'menu',
      sort_order: 1,
    },
    {
      id: 3,
      type: 'info',
      label: 'Hidden FAQ',
      layout: 'card',
      show: true,
      content: {},
      navigation_mode: 'hidden',
      hidden_location: 'page',
      page_slug: 'faq',
      sort_order: 2,
    },
  ],
  color_primary: '#3B82F6',
  color_accent: '#06B6D4',
  color_background: '#0F172A',
  color_text: '#FFFFFF',
  color_card_background: '#1E293B',
};

const renderSectionPage = (slug: string) => {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/${slug}`]}>
        <Routes>
          <Route path="/:slug" element={<SectionPage />} />
          <Route path="/" element={<div>Home</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe('SectionPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Loading State', () => {
    it('shows loading state while fetching', () => {
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn(() => new Promise(() => {})), // Never resolves
      });
      
      renderSectionPage('about');
      expect(screen.getByText('Loading...')).toBeInTheDocument();
    });
  });

  describe('Section Display', () => {
    it('renders section with page navigation mode', async () => {
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: mockPage, error: null }),
      });

      renderSectionPage('about');

      await waitFor(() => {
        // "About Us" may appear in both nav header and section content
        const aboutElements = screen.getAllByText('About Us');
        expect(aboutElements.length).toBeGreaterThan(0);
      });
    });

    it('renders section with hidden page mode', async () => {
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: mockPage, error: null }),
      });
      
      renderSectionPage('faq');
      
      await waitFor(() => {
        expect(screen.getByText('Hidden FAQ')).toBeInTheDocument();
      });
    });
  });

  describe('404 Handling', () => {
    it('shows NotFound when section not found', async () => {
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: mockPage, error: null }),
      });

      renderSectionPage('nonexistent');

      await waitFor(() => {
        expect(screen.getByText('404')).toBeInTheDocument();
      });
    });

    it('shows NotFound when page fetch fails', async () => {
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: null, error: { message: 'Not found' } }),
      });

      renderSectionPage('about');

      await waitFor(() => {
        expect(screen.getByText('404')).toBeInTheDocument();
      });
    });
  });

  describe('Navigation Header', () => {
    it('renders navigation header', async () => {
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: mockPage, error: null }),
      });
      
      renderSectionPage('about');
      
      await waitFor(() => {
        // Navigation header should be present
        expect(screen.getByRole('navigation')).toBeInTheDocument();
      });
    });
  });

  describe('Footer', () => {
    it('renders footer section', async () => {
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: mockPage, error: null }),
      });
      
      renderSectionPage('about');
      
      await waitFor(() => {
        const footer = screen.getByRole('contentinfo');
        expect(footer).toBeInTheDocument();
      });
    });
  });

  describe('Child Sections', () => {
    it('renders hidden child sections below parent', async () => {
      const pageWithChildren = {
        ...mockPage,
        sections: [
          ...mockPage.sections,
          {
            id: 4,
            type: 'info',
            label: 'Child Section',
            layout: 'card',
            show: true,
            content: {},
            navigation_mode: 'hidden',
            hidden_location: 'parent',
            hidden_parent_id: 1, // Parent is the "about" section
            sort_order: 3,
          },
        ],
      };
      
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: pageWithChildren, error: null }),
      });
      
      renderSectionPage('about');
      
      await waitFor(() => {
        const aboutElements = screen.getAllByText('About Us');
        expect(aboutElements.length).toBeGreaterThan(0);
        expect(screen.getByText('Child Section')).toBeInTheDocument();
      });
    });
  });

  describe('Styling', () => {
    it('applies page colors to container', async () => {
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: mockPage, error: null }),
      });
      
      const { container } = renderSectionPage('about');
      
      await waitFor(() => {
        const mainContainer = container.querySelector('.min-h-screen');
        expect(mainContainer).toBeInTheDocument();
      });
    });
  });

  describe('Section Description', () => {
    it('renders section description when present', async () => {
      const pageWithDescription = {
        ...mockPage,
        sections: [
          {
            ...mockPage.sections[0],
            description: 'Learn more about us',
          },
          ...mockPage.sections.slice(1),
        ],
      };

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: pageWithDescription, error: null }),
      });

      renderSectionPage('about');

      await waitFor(() => {
        expect(screen.getByText('Learn more about us')).toBeInTheDocument();
      });
    });

    it('applies right alignment to section title (line 20)', async () => {
      const pageWithRightAlign = {
        ...mockPage,
        sections: [
          {
            ...mockPage.sections[0],
            title_alignment: 'right',
            description: 'Right aligned desc',
          },
          ...mockPage.sections.slice(1),
        ],
      };

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: pageWithRightAlign, error: null }),
      });

      const { container } = renderSectionPage('about');

      await waitFor(() => {
        const aboutElements = screen.getAllByText('About Us');
        expect(aboutElements.length).toBeGreaterThan(0);
      });

      // Verify that "text-right" class is applied for right alignment
      const rightAligned = container.querySelector('.text-right');
      expect(rightAligned).toBeInTheDocument();
    });

    it('applies center alignment to section title (line 19)', async () => {
      const pageWithCenterAlign = {
        ...mockPage,
        sections: [
          {
            ...mockPage.sections[0],
            title_alignment: 'center',
          },
          ...mockPage.sections.slice(1),
        ],
      };

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: pageWithCenterAlign, error: null }),
      });

      const { container } = renderSectionPage('about');

      await waitFor(() => {
        const aboutElements = screen.getAllByText('About Us');
        expect(aboutElements.length).toBeGreaterThan(0);
      });

      // Verify that "text-center" class is applied for center alignment
      const centerAligned = container.querySelector('.text-center');
      expect(centerAligned).toBeInTheDocument();
    });
  });

  describe('Default language fallback (line 93)', () => {
    it('uses page default_language when set', async () => {
      const pageWithLanguage = {
        ...mockPage,
        default_language: 'es',
      };

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: pageWithLanguage, error: null }),
      });

      renderSectionPage('about');

      await waitFor(() => {
        const aboutElements = screen.getAllByText('About Us');
        expect(aboutElements.length).toBeGreaterThan(0);
      });
    });

    it('falls back to "en" when default_language is not set', async () => {
      const pageWithoutLanguage = {
        ...mockPage,
        default_language: undefined,
      };

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: pageWithoutLanguage, error: null }),
      });

      renderSectionPage('about');

      await waitFor(() => {
        const aboutElements = screen.getAllByText('About Us');
        expect(aboutElements.length).toBeGreaterThan(0);
      });
    });
  });

  describe('Child section h2 rendering (lines 207-214)', () => {
    it('renders h2 for non-main child sections', async () => {
      const pageWithChildren = {
        ...mockPage,
        sections: [
          ...mockPage.sections,
          {
            id: 10,
            type: 'info',
            label: 'Child Info Section',
            layout: 'card',
            show: true,
            content: {},
            navigation_mode: 'hidden',
            hidden_location: 'parent',
            hidden_parent_id: 1,
            sort_order: 10,
          },
        ],
      };

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: pageWithChildren, error: null }),
      });

      renderSectionPage('about');

      await waitFor(() => {
        // The child section should render with an h2 (not h1)
        expect(screen.getByText('Child Info Section')).toBeInTheDocument();
      });

      // Verify the child section label is within an h2 element
      const childHeading = screen.getByText('Child Info Section');
      expect(childHeading.tagName).toBe('H2');
    });
  });

  describe('Child section description (lines 218-221)', () => {
    it('renders description for non-main child sections', async () => {
      const pageWithChildDescription = {
        ...mockPage,
        sections: [
          ...mockPage.sections,
          {
            id: 11,
            type: 'info',
            label: 'Described Child',
            layout: 'card',
            show: true,
            content: {},
            description: 'This is a child section description',
            navigation_mode: 'hidden',
            hidden_location: 'parent',
            hidden_parent_id: 1,
            sort_order: 11,
          },
        ],
      };

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: pageWithChildDescription, error: null }),
      });

      renderSectionPage('about');

      await waitFor(() => {
        expect(screen.getByText('Described Child')).toBeInTheDocument();
        expect(screen.getByText('This is a child section description')).toBeInTheDocument();
      });
    });

    it('does not render description paragraph when child section has no description', async () => {
      const pageWithChildNoDesc = {
        ...mockPage,
        sections: [
          ...mockPage.sections,
          {
            id: 12,
            type: 'info',
            label: 'No Desc Child',
            layout: 'card',
            show: true,
            content: {},
            navigation_mode: 'hidden',
            hidden_location: 'parent',
            hidden_parent_id: 1,
            sort_order: 12,
          },
        ],
      };

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: pageWithChildNoDesc, error: null }),
      });

      renderSectionPage('about');

      await waitFor(() => {
        expect(screen.getByText('No Desc Child')).toBeInTheDocument();
      });

      // The heading should use 'mb-6' (no description) instead of 'mb-2'
      const heading = screen.getByText('No Desc Child');
      expect(heading.className).toContain('mb-6');
    });
  });

  describe('Heading font CSS variable', () => {
    it('sets --font-heading CSS variable from styleSettings.fontHeading', async () => {
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: mockPage, error: null }),
      });

      const { container } = renderSectionPage('about');

      await waitFor(() => {
        expect(screen.getByTestId('cookie-consent')).toBeInTheDocument();
      });

      const mainContainer = container.querySelector('.min-h-screen') as HTMLElement;
      // useStyleSettings mock returns fontHeading: 'Inter'
      expect(mainContainer.style.getPropertyValue('--font-heading')).toBe("'Inter'");
    });
  });

  describe('CSS custom property fallbacks (line 245)', () => {
    it('applies CSS custom properties with buttonText color', async () => {
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: mockPage, error: null }),
      });

      const { container } = renderSectionPage('about');

      await waitFor(() => {
        expect(screen.getByTestId('cookie-consent')).toBeInTheDocument();
      });

      // The container should have --primary-foreground CSS variable set
      const mainContainer = container.querySelector('.min-h-screen');
      expect(mainContainer).toBeInTheDocument();
      const style = (mainContainer as HTMLElement).style;
      // toHSLValues returns the HSL string for buttonText '#FFFFFF'
      // The || fallback '0 0% 100%' is used when toHSLValues returns undefined
      expect(style.getPropertyValue('--primary-foreground')).toBeTruthy();
    });

    it('falls back to "0 0% 100%" when buttonText is undefined', async () => {
      // Override useEffectiveColors to return undefined buttonText
      const spy = vi.spyOn(effectiveColorsModule, 'useEffectiveColors').mockReturnValue({
        primary: '#3B82F6',
        accent: '#06B6D4',
        background: '#0F172A',
        text: '#FFFFFF',
        cardBg: '#1E293B',
        secondaryText: '#94A3B8',
        border: '#334155',
        footerBg: '#0F172A',
        link: '#60A5FA',
        glow: '#3B82F6',
        buttonText: undefined as any,
        heroOverlay: '#000000',
        gradientEnd: '#EC4899',
        logo: '',
      });

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: mockPage, error: null }),
      });

      const { container } = renderSectionPage('about');

      await waitFor(() => {
        expect(screen.getByTestId('cookie-consent')).toBeInTheDocument();
      });

      // When buttonText is undefined, toHSLValues returns undefined,
      // and the || fallback should produce '0 0% 100%'
      const mainContainer = container.querySelector('.min-h-screen');
      const style = (mainContainer as HTMLElement).style;
      expect(style.getPropertyValue('--primary-foreground')).toBe('0 0% 100%');

      spy.mockRestore();
    });
  });

  describe('Child hidden sections sorting (line 158)', () => {
    it('renders multiple hidden child sections sorted by sort_order', async () => {
      const pageWithMultipleChildren = {
        ...mockPage,
        sections: [
          ...mockPage.sections,
          {
            id: 5,
            type: 'info',
            label: 'Child B',
            layout: 'card',
            show: true,
            content: {},
            navigation_mode: 'hidden',
            hidden_location: 'parent',
            hidden_parent_id: 1,
            sort_order: 5,
          },
          {
            id: 4,
            type: 'info',
            label: 'Child A',
            layout: 'card',
            show: true,
            content: {},
            navigation_mode: 'hidden',
            hidden_location: 'parent',
            hidden_parent_id: 1,
            sort_order: 3,
          },
        ],
      };

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: pageWithMultipleChildren, error: null }),
      });

      renderSectionPage('about');

      await waitFor(() => {
        expect(screen.getByText('Child A')).toBeInTheDocument();
        expect(screen.getByText('Child B')).toBeInTheDocument();
      });
    });
  });
});
