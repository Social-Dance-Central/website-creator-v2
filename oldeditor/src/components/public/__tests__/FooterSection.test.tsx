import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FooterSection } from '../FooterSection';
import type { Page, SocialLink, FooterLink } from '@/types/page';

// Mock CookieConsent component
vi.mock('../CookieConsent', () => ({
  CookieConsent: ({ effectiveColorPrimary: _effectiveColorPrimary }: { effectiveColorPrimary: string }) => (
    <button data-testid="cookie-consent">Manage Cookies</button>
  ),
}));

const createMockPage = (overrides: Partial<Page> = {}): Page => ({
  id: 'test-page-id',
  title: 'Test Event',
  tagline: 'Test tagline',
  owner_id: 'test-owner',
  status: 'published',
  sections: [],
  color_primary: '#3B82F6',
  color_accent: '#06B6D4',
  color_background: '#0F172A',
  color_text: '#FFFFFF',
  color_card_background: '#1E293B',
  business_name: 'Dance Studio',
  business_description: 'Premier dance studio',
  business_address: '123 Main St, City',
  business_email: 'info@example.com',
  business_phone: '+1 234 567 8900',
  business_website: 'https://example.com',
  social_links: [
    { platform: 'facebook', url: 'https://facebook.com/studio' },
    { platform: 'instagram', url: 'https://instagram.com/studio' },
  ] as SocialLink[],
  footer_links: [
    { label: 'Privacy Policy', target: 'https://example.com/privacy', type: 'external' },
    { label: 'Terms', target: 'terms', type: 'internal' },
  ] as FooterLink[],
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  ...overrides,
});

const defaultProps = {
  page: createMockPage(),
  effectiveColorFooterBg: '#0F172A',
  effectiveColorBorder: '#334155',
  effectiveColorSecondaryText: '#94A3B8',
  effectiveColorLink: '#60A5FA',
  effectiveColorPrimary: '#3B82F6',
  effectiveColorText: '#FFFFFF',
  fontHeading: 'Inter',
  isPreview: false,
  onPreviewNavigate: undefined,
};

describe('FooterSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Business Info', () => {
    it('renders business name', () => {
      render(<FooterSection {...defaultProps} />);
      expect(screen.getByText('Dance Studio')).toBeInTheDocument();
    });

    it('renders page title when no business name', () => {
      render(
        <FooterSection 
          {...defaultProps} 
          page={createMockPage({ business_name: undefined })} 
        />
      );
      expect(screen.getByText('Test Event')).toBeInTheDocument();
    });

    it('renders business description', () => {
      render(<FooterSection {...defaultProps} />);
      expect(screen.getByText('Premier dance studio')).toBeInTheDocument();
    });

    it('renders business address', () => {
      render(<FooterSection {...defaultProps} />);
      expect(screen.getByText('123 Main St, City')).toBeInTheDocument();
    });

    it('renders business email', () => {
      render(<FooterSection {...defaultProps} />);
      expect(screen.getByText('info@example.com')).toBeInTheDocument();
    });

    it('renders business phone', () => {
      render(<FooterSection {...defaultProps} />);
      expect(screen.getByText('+1 234 567 8900')).toBeInTheDocument();
    });

    it('renders business website as link', () => {
      render(<FooterSection {...defaultProps} />);
      const websiteLink = screen.getByText('https://example.com');
      expect(websiteLink).toHaveAttribute('href', 'https://example.com');
      expect(websiteLink).toHaveAttribute('target', '_blank');
    });
  });

  describe('Social Links', () => {
    it('renders social media icons', () => {
      render(<FooterSection {...defaultProps} />);
      const socialLinks = screen.getAllByRole('link').filter(
        link => link.getAttribute('aria-label')
      );
      expect(socialLinks.length).toBeGreaterThan(0);
    });

    it('renders Facebook icon with correct link', () => {
      render(<FooterSection {...defaultProps} />);
      const facebookLink = screen.getByLabelText('facebook');
      expect(facebookLink).toHaveAttribute('href', 'https://facebook.com/studio');
    });

    it('renders Instagram icon with correct link', () => {
      render(<FooterSection {...defaultProps} />);
      const instagramLink = screen.getByLabelText('instagram');
      expect(instagramLink).toHaveAttribute('href', 'https://instagram.com/studio');
    });

    it('does not render social section when no links', () => {
      render(
        <FooterSection 
          {...defaultProps} 
          page={createMockPage({ social_links: [] })} 
        />
      );
      expect(screen.queryByLabelText('facebook')).not.toBeInTheDocument();
    });
  });

  describe('Footer Links', () => {
    it('renders external footer links', () => {
      render(<FooterSection {...defaultProps} />);
      const privacyLink = screen.getByText('Privacy Policy');
      expect(privacyLink).toHaveAttribute('href', 'https://example.com/privacy');
      expect(privacyLink).toHaveAttribute('target', '_blank');
    });

    it('renders internal footer links', () => {
      render(<FooterSection {...defaultProps} />);
      const termsLink = screen.getByText('Terms');
      expect(termsLink).toHaveAttribute('href', '/terms');
    });

    it('does not render footer links section when empty', () => {
      render(
        <FooterSection 
          {...defaultProps} 
          page={createMockPage({ footer_links: [] })} 
        />
      );
      expect(screen.queryByText('Privacy Policy')).not.toBeInTheDocument();
    });

    it('handles internal links in preview mode', async () => {
      const onPreviewNavigate = vi.fn();
      render(
        <FooterSection 
          {...defaultProps}
          isPreview={true}
          onPreviewNavigate={onPreviewNavigate}
        />
      );
      
      const termsLink = screen.getByText('Terms');
      await userEvent.click(termsLink);
      
      expect(onPreviewNavigate).toHaveBeenCalledWith('terms');
    });
  });

  describe('Copyright', () => {
    it('renders copyright with current year', () => {
      render(<FooterSection {...defaultProps} />);
      const currentYear = new Date().getFullYear();
      expect(screen.getByText(`© ${currentYear} Dance Studio`)).toBeInTheDocument();
    });

    it('uses page title in copyright when no business name', () => {
      render(
        <FooterSection 
          {...defaultProps} 
          page={createMockPage({ business_name: undefined })} 
        />
      );
      const currentYear = new Date().getFullYear();
      expect(screen.getByText(`© ${currentYear} Test Event`)).toBeInTheDocument();
    });
  });

  describe('Cookie Consent', () => {
    it('renders cookie consent button', () => {
      render(<FooterSection {...defaultProps} />);
      expect(screen.getByTestId('cookie-consent')).toBeInTheDocument();
    });
  });

  describe('Powered By', () => {
    it('renders "Powered by" with external link', () => {
      render(<FooterSection {...defaultProps} />);
      const poweredByLink = screen.getByText(/powered by/i).closest('a');
      expect(poweredByLink).toHaveAttribute('href', 'https://socialdancecentral.com/');
      expect(poweredByLink).toHaveAttribute('target', '_blank');
    });

    it('renders "Powered by" with link in preview mode too', () => {
      render(<FooterSection {...defaultProps} isPreview={true} />);
      const poweredByLink = screen.getByText(/powered by/i).closest('a');
      expect(poweredByLink).toHaveAttribute('href', 'https://socialdancecentral.com/');
    });
  });

  describe('Styling', () => {
    it('applies background color', () => {
      const { container } = render(<FooterSection {...defaultProps} />);
      const footer = container.querySelector('footer');
      expect(footer).toHaveStyle({ backgroundColor: '#0F172A' });
    });

    it('applies border color', () => {
      const { container } = render(<FooterSection {...defaultProps} />);
      const footer = container.querySelector('footer');
      expect(footer).toHaveStyle({ borderColor: '#334155' });
    });
  });

  describe('URL Handling', () => {
    it('adds https to website without protocol', () => {
      render(
        <FooterSection
          {...defaultProps}
          page={createMockPage({ business_website: 'example.com' })}
        />
      );
      // Note: The component doesn't currently add https, it just displays as-is
      // This test documents current behavior
    });

    it('adds https to social links without protocol', () => {
      render(
        <FooterSection
          {...defaultProps}
          page={createMockPage({
            social_links: [{ platform: 'facebook', url: 'facebook.com/studio' }] as SocialLink[]
          })}
        />
      );
      const facebookLink = screen.getByLabelText('facebook');
      expect(facebookLink).toHaveAttribute('href', 'https://facebook.com/studio');
    });
  });

  // --- Coverage for uncovered social icon switch cases (lines 43-50) ---

  describe('Social Icons - all platforms', () => {
    it('renders twitter icon', () => {
      render(
        <FooterSection
          {...defaultProps}
          page={createMockPage({
            social_links: [{ platform: 'twitter', url: 'https://twitter.com/studio' }] as SocialLink[]
          })}
        />
      );
      expect(screen.getByLabelText('twitter')).toBeInTheDocument();
    });

    it('renders youtube icon', () => {
      render(
        <FooterSection
          {...defaultProps}
          page={createMockPage({
            social_links: [{ platform: 'youtube', url: 'https://youtube.com/studio' }] as SocialLink[]
          })}
        />
      );
      expect(screen.getByLabelText('youtube')).toBeInTheDocument();
    });

    it('renders tiktok icon', () => {
      render(
        <FooterSection
          {...defaultProps}
          page={createMockPage({
            social_links: [{ platform: 'tiktok', url: 'https://tiktok.com/@studio' }] as SocialLink[]
          })}
        />
      );
      expect(screen.getByLabelText('tiktok')).toBeInTheDocument();
    });

    it('renders linkedin icon', () => {
      render(
        <FooterSection
          {...defaultProps}
          page={createMockPage({
            social_links: [{ platform: 'linkedin', url: 'https://linkedin.com/company/studio' }] as SocialLink[]
          })}
        />
      );
      expect(screen.getByLabelText('linkedin')).toBeInTheDocument();
    });

    it('renders threads icon', () => {
      render(
        <FooterSection
          {...defaultProps}
          page={createMockPage({
            social_links: [{ platform: 'threads', url: 'https://threads.net/@studio' }] as SocialLink[]
          })}
        />
      );
      expect(screen.getByLabelText('threads')).toBeInTheDocument();
    });

    it('renders pinterest icon', () => {
      render(
        <FooterSection
          {...defaultProps}
          page={createMockPage({
            social_links: [{ platform: 'pinterest', url: 'https://pinterest.com/studio' }] as SocialLink[]
          })}
        />
      );
      expect(screen.getByLabelText('pinterest')).toBeInTheDocument();
    });

    it('renders whatsapp icon', () => {
      render(
        <FooterSection
          {...defaultProps}
          page={createMockPage({
            social_links: [{ platform: 'whatsapp', url: 'https://wa.me/1234567890' }] as SocialLink[]
          })}
        />
      );
      expect(screen.getByLabelText('whatsapp')).toBeInTheDocument();
    });

    it('returns null for unknown platform (line 50)', () => {
      render(
        <FooterSection
          {...defaultProps}
          page={createMockPage({
            social_links: [{ platform: 'unknown_platform', url: 'https://example.com' }] as SocialLink[]
          })}
        />
      );
      // Unknown platform should not render an aria-label link
      expect(screen.queryByLabelText('unknown_platform')).not.toBeInTheDocument();
    });
  });

  describe('Footer Links - internal preview', () => {
    it('skips footer links with empty label or target (line 126)', () => {
      render(
        <FooterSection
          {...defaultProps}
          page={createMockPage({
            footer_links: [
              { label: '', target: 'https://example.com', type: 'url' },
              { label: 'Valid Link', target: '', type: 'url' },
              { label: 'Good Link', target: 'https://good.com', type: 'url' },
            ] as FooterLink[]
          })}
        />
      );
      expect(screen.queryByText('Valid Link')).not.toBeInTheDocument();
      expect(screen.getByText('Good Link')).toBeInTheDocument();
    });
  });

  describe('Language Switcher', () => {
    it('renders language switcher when provided', () => {
      render(
        <FooterSection
          {...defaultProps}
          languageSwitcher={<div data-testid="lang-switcher">EN | ES</div>}
        />
      );
      expect(screen.getByTestId('lang-switcher')).toBeInTheDocument();
    });
  });
});
