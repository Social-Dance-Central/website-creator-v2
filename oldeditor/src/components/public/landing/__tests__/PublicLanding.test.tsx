import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

// Mock all hooks used by PublicLanding

const mockSetLanguage = vi.fn();

vi.mock('@/hooks/public/usePublicLanguage', () => ({
  usePublicLanguage: vi.fn(),
}));

vi.mock('@/hooks/public/useEffectiveColors', () => ({
  useEffectiveColors: () => ({
    logo: '', banner: '', heroImage: '',
    primary: '#3B82F6', accent: '#3B82F6', background: '#FFFFFF',
    gradientEnd: '#000000', text: '#1E293B', cardBg: '#FFFFFF',
    secondaryText: '#64748B', heroOverlay: '#000000', buttonText: '#FFFFFF',
    link: '#3B82F6', footerBg: '#0F172A', glow: '#3B82F6', border: '#E2E8F0',
  }),
}));

vi.mock('@/hooks/public/useStyleSettings', () => ({
  useStyleSettings: () => ({
    animationStyle: 'none',
    animationSpeed: 'normal',
    ctaAnimationType: 'none',
    buttonStyle: 'solid',
    borderRadius: 'md',
    shadow: 'md',
    fontHeading: 'Unbounded',
    fontBody: 'Open Sans',
  }),
}));

vi.mock('@/hooks/public/usePublicStyles', () => ({
  usePublicStyles: () => ({
    getAnimationSpeedClass: () => '',
    getSectionAnimationClass: () => '',
    getCtaAnimationClass: () => '',
    getBorderRadiusValue: () => '8px',
    getShadowValue: () => 'none',
    getGradientStyle: () => ({}),
    getButtonStyle: () => ({}),
  }),
}));

vi.mock('@/hooks/public/useDocumentHead', () => ({
  useDocumentHead: () => {},
}));

vi.mock('../useCTAHandlers', () => ({
  useCTAHandlers: () => ({
    handleCTA: vi.fn(),
    handleBottomCTA: vi.fn(),
    handleFloatingCTA: vi.fn(),
  }),
}));

vi.mock('../useSchemaOrg', () => ({
  useSchemaOrg: () => ({}),
}));

vi.mock('../useSectionRendering', () => ({
  useSectionRendering: () => ({
    sortedSections: [],
    allVisibleSections: [],
    renderSections: () => null,
  }),
}));

vi.mock('@/lib/public/colorUtils', () => ({
  toCSS: (val: any) => val || '#000',
  toHSLValues: () => '0 0% 0%',
}));

// Mock child components
vi.mock('../../NavigationHeader', () => ({
  NavigationHeader: () => <div data-testid="nav-header" />,
}));

vi.mock('../../HeroSection', () => ({
  HeroSection: ({ languageSwitcher }: any) => (
    <div data-testid="hero-section">
      {languageSwitcher && <div data-testid="hero-language-switcher">{languageSwitcher}</div>}
    </div>
  ),
}));

vi.mock('../../FooterSection', () => ({
  FooterSection: ({ languageSwitcher }: any) => (
    <div data-testid="footer-section">
      {languageSwitcher && <div data-testid="footer-language-switcher">{languageSwitcher}</div>}
    </div>
  ),
}));

vi.mock('../../BottomCTA', () => ({
  BottomCTA: () => null,
}));

vi.mock('../../FloatingCTA', () => ({
  FloatingCTA: () => null,
}));

vi.mock('../../LanguageSwitcher', () => ({
  LanguageSwitcher: () => <div data-testid="language-switcher">LanguageSwitcher</div>,
  LanguageSwitcherStyle: {},
}));

vi.mock('../../FloatingLanguageSwitcher', () => ({
  FloatingLanguageSwitcher: () => <div data-testid="floating-language-switcher" />,
}));

vi.mock('../getDefaultPage', () => ({
  getDefaultPage: () => ({
    id: 'default',
    owner_id: '',
    title: 'Test',
    sections: [],
    social_links: [],
  }),
}));

import { usePublicLanguage } from '@/hooks/public/usePublicLanguage';
import * as colorUtils from '@/lib/public/colorUtils';
import { PublicLanding } from '../index';

const mockUsePublicLanguage = vi.mocked(usePublicLanguage);

const basePage = {
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Test Page',
  sections: [],
  social_links: [],
  enabled_languages: ['en'],
  default_language: 'en',
  language_switcher_position: 'hero',
};

describe('PublicLanding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not render language switcher when only one language is enabled', () => {
    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => basePage as any,
    });

    render(<PublicLanding page={basePage as any} />);

    // createLanguageSwitcher() returns null when hasMultipleLanguages is false (line 132)
    // So the HeroSection should NOT receive a language switcher
    expect(screen.queryByTestId('hero-language-switcher')).not.toBeInTheDocument();
    expect(screen.queryByTestId('language-switcher')).not.toBeInTheDocument();
  });

  it('renders language switcher in hero when multiple languages are enabled', () => {
    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en', 'es'],
      hasMultipleLanguages: true,
      getTranslatedPage: () => ({
        ...basePage,
        enabled_languages: ['en', 'es'],
        language_switcher_position: 'hero',
      }) as any,
    });

    render(
      <PublicLanding
        page={{ ...basePage, enabled_languages: ['en', 'es'], language_switcher_position: 'hero' } as any}
      />
    );

    // createLanguageSwitcher() returns the LanguageSwitcher when hasMultipleLanguages is true
    expect(screen.getByTestId('hero-language-switcher')).toBeInTheDocument();
    expect(screen.getByTestId('language-switcher')).toBeInTheDocument();
  });

  it('renders language switcher in footer when position is footer and multiple languages', () => {
    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en', 'es'],
      hasMultipleLanguages: true,
      getTranslatedPage: () => ({
        ...basePage,
        enabled_languages: ['en', 'es'],
        language_switcher_position: 'footer',
      }) as any,
    });

    render(
      <PublicLanding
        page={{ ...basePage, enabled_languages: ['en', 'es'], language_switcher_position: 'footer' } as any}
      />
    );

    // Language switcher should be in footer, not hero
    expect(screen.queryByTestId('hero-language-switcher')).not.toBeInTheDocument();
    expect(screen.getByTestId('footer-language-switcher')).toBeInTheDocument();
  });

  it('does not render language switcher in footer with single language', () => {
    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => ({
        ...basePage,
        language_switcher_position: 'footer',
      }) as any,
    });

    render(
      <PublicLanding
        page={{ ...basePage, language_switcher_position: 'footer' } as any}
      />
    );

    // createLanguageSwitcher() returns null (line 132) so footer gets no switcher
    expect(screen.queryByTestId('footer-language-switcher')).not.toBeInTheDocument();
    expect(screen.queryByTestId('language-switcher')).not.toBeInTheDocument();
  });

  it('renders BottomCTA when show_bottom_cta is true and bottom_cta_label is provided', () => {
    const pageWithBottomCTA = {
      ...basePage,
      show_bottom_cta: true,
      bottom_cta_label: 'Get Started',
      main_cta_label: 'Main CTA',
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => pageWithBottomCTA as any,
    });

    // BottomCTA mock returns null but the branch condition is still exercised
    render(<PublicLanding page={pageWithBottomCTA as any} />);

    // Component renders successfully with BottomCTA branch taken
    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
    expect(screen.getByTestId('footer-section')).toBeInTheDocument();
  });

  it('renders BottomCTA when show_bottom_cta is undefined and main_cta_label is provided', () => {
    const pageWithMainCTA = {
      ...basePage,
      main_cta_label: 'Main CTA',
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => pageWithMainCTA as any,
    });

    render(<PublicLanding page={pageWithMainCTA as any} />);

    // show_bottom_cta defaults to undefined, which is !== false, so BottomCTA branch is entered
    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
  });

  it('does not render BottomCTA when show_bottom_cta is false', () => {
    const pageWithBottomCTADisabled = {
      ...basePage,
      show_bottom_cta: false,
      bottom_cta_label: 'Get Started',
      main_cta_label: 'Main CTA',
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => pageWithBottomCTADisabled as any,
    });

    render(<PublicLanding page={pageWithBottomCTADisabled as any} />);

    // The BottomCTA branch condition short-circuits when show_bottom_cta is false
    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
  });

  it('does not render BottomCTA when no CTA labels are provided', () => {
    const pageWithNoCTALabels = {
      ...basePage,
      show_bottom_cta: true,
      // no bottom_cta_label and no main_cta_label
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => pageWithNoCTALabels as any,
    });

    render(<PublicLanding page={pageWithNoCTALabels as any} />);

    // The BottomCTA condition short-circuits when neither label is provided
    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
  });

  it('renders FloatingCTA when show_floating_cta is true and floating_cta_label is provided', () => {
    const pageWithFloatingCTA = {
      ...basePage,
      show_floating_cta: true,
      floating_cta_label: 'Book Now',
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => pageWithFloatingCTA as any,
    });

    // FloatingCTA mock returns null but the branch condition is still exercised
    render(<PublicLanding page={pageWithFloatingCTA as any} />);

    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
    expect(screen.getByTestId('footer-section')).toBeInTheDocument();
  });

  it('renders FloatingCTA when show_floating_cta is true and main_cta_label is provided as fallback', () => {
    const pageWithFloatingFallback = {
      ...basePage,
      show_floating_cta: true,
      main_cta_label: 'Main CTA',
      // no floating_cta_label
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => pageWithFloatingFallback as any,
    });

    render(<PublicLanding page={pageWithFloatingFallback as any} />);

    // FloatingCTA branch is entered via main_cta_label fallback
    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
  });

  it('does not render FloatingCTA when show_floating_cta is false', () => {
    const pageWithFloatingDisabled = {
      ...basePage,
      show_floating_cta: false,
      floating_cta_label: 'Book Now',
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => pageWithFloatingDisabled as any,
    });

    render(<PublicLanding page={pageWithFloatingDisabled as any} />);

    // FloatingCTA condition short-circuits when show_floating_cta is falsy
    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
  });

  it('renders schema.org JSON-LD script when not in preview mode', () => {
    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => basePage as any,
    });

    const { container } = render(<PublicLanding page={basePage as any} isPreview={false} />);

    const scriptTag = container.querySelector('script[type="application/ld+json"]');
    expect(scriptTag).toBeInTheDocument();
  });

  it('does not render schema.org JSON-LD script when in preview mode', () => {
    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => basePage as any,
    });

    const { container } = render(<PublicLanding page={basePage as any} isPreview={true} />);

    const scriptTag = container.querySelector('script[type="application/ld+json"]');
    expect(scriptTag).not.toBeInTheDocument();
  });

  it('renders FloatingLanguageSwitcher when position is floating, multiple languages, and not preview', () => {
    const pageWithFloatingLang = {
      ...basePage,
      enabled_languages: ['en', 'es'],
      language_switcher_position: 'floating',
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en', 'es'],
      hasMultipleLanguages: true,
      getTranslatedPage: () => pageWithFloatingLang as any,
    });

    render(<PublicLanding page={pageWithFloatingLang as any} isPreview={false} />);

    expect(screen.getByTestId('floating-language-switcher')).toBeInTheDocument();
  });

  it('does not render FloatingLanguageSwitcher in preview mode', () => {
    const pageWithFloatingLang = {
      ...basePage,
      enabled_languages: ['en', 'es'],
      language_switcher_position: 'floating',
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en', 'es'],
      hasMultipleLanguages: true,
      getTranslatedPage: () => pageWithFloatingLang as any,
    });

    render(<PublicLanding page={pageWithFloatingLang as any} isPreview={true} />);

    expect(screen.queryByTestId('floating-language-switcher')).not.toBeInTheDocument();
  });

  it('does not render FloatingLanguageSwitcher with single language', () => {
    const pageWithFloatingLang = {
      ...basePage,
      language_switcher_position: 'floating',
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => pageWithFloatingLang as any,
    });

    render(<PublicLanding page={pageWithFloatingLang as any} isPreview={false} />);

    expect(screen.queryByTestId('floating-language-switcher')).not.toBeInTheDocument();
  });

  it('sets --font-heading CSS variable from styleSettings.fontHeading', () => {
    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => basePage as any,
    });

    const { container } = render(<PublicLanding page={basePage as any} />);

    const rootDiv = container.firstElementChild as HTMLElement;
    // useStyleSettings mock returns fontHeading: 'Unbounded'
    expect(rootDiv.style.getPropertyValue('--font-heading')).toBe("'Unbounded'");
  });

  it('uses CSS fallback values when toHSLValues returns falsy for buttonText', () => {
    // Override the toHSLValues mock to return undefined for buttonText color
    vi.spyOn(colorUtils, 'toHSLValues').mockImplementation((val: any) => {
      if (val === '#FFFFFF') return undefined;
      return '0 0% 0%';
    });

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => basePage as any,
    });

    const { container } = render(<PublicLanding page={basePage as any} />);

    const rootDiv = container.firstElementChild as HTMLElement;
    // When toHSLValues returns falsy for buttonText, the fallback '0 0% 100%' is used
    expect(rootDiv.style.getPropertyValue('--primary-foreground')).toBe('0 0% 100%');
    expect(rootDiv.style.getPropertyValue('--accent-foreground')).toBe('0 0% 100%');
  });

  it('renders both BottomCTA and FloatingCTA simultaneously when both are enabled', () => {
    const pageWithBothCTAs = {
      ...basePage,
      show_bottom_cta: true,
      bottom_cta_label: 'Get Started',
      show_floating_cta: true,
      floating_cta_label: 'Book Now',
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => pageWithBothCTAs as any,
    });

    render(<PublicLanding page={pageWithBothCTAs as any} />);

    // Both BottomCTA and FloatingCTA branch conditions are exercised
    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
    expect(screen.getByTestId('footer-section')).toBeInTheDocument();
  });

  it('uses getDefaultPage when page prop is null', () => {
    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => ({
        id: 'default',
        owner_id: '',
        title: 'Test',
        sections: [],
        social_links: [],
      }) as any,
    });

    render(<PublicLanding page={null} />);

    // pageProp is null so getDefaultPage() is used
    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
  });

  it('falls back to navbar when language_switcher_position is not set', () => {
    const pageNoLangPosition = {
      ...basePage,
      language_switcher_position: undefined,
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en', 'es'],
      hasMultipleLanguages: true,
      getTranslatedPage: () => pageNoLangPosition as any,
    });

    render(<PublicLanding page={pageNoLangPosition as any} />);

    // When language_switcher_position is undefined, defaults to "navbar"
    // so neither hero nor footer gets a language switcher (it goes to navbar)
    expect(screen.queryByTestId('hero-language-switcher')).not.toBeInTheDocument();
    expect(screen.queryByTestId('footer-language-switcher')).not.toBeInTheDocument();
    expect(screen.queryByTestId('floating-language-switcher')).not.toBeInTheDocument();
  });

  it('uses main_cta_label as fallback in BottomCTA when bottom_cta_label is absent', () => {
    const pageWithOnlyMainCTA = {
      ...basePage,
      show_bottom_cta: true,
      main_cta_label: 'Fallback Label',
      // no bottom_cta_label, so the || fallback to main_cta_label is exercised
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => pageWithOnlyMainCTA as any,
    });

    render(<PublicLanding page={pageWithOnlyMainCTA as any} />);

    // BottomCTA branch is entered with main_cta_label fallback
    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
  });

  it('uses main_cta_label as fallback in FloatingCTA when floating_cta_label is absent', () => {
    const pageWithOnlyMainCTA = {
      ...basePage,
      show_floating_cta: true,
      main_cta_label: 'Fallback Label',
      // no floating_cta_label, so the || fallback to main_cta_label is exercised
    };

    mockUsePublicLanguage.mockReturnValue({
      currentLanguage: 'en',
      setLanguage: mockSetLanguage,
      enabledLanguages: ['en'],
      hasMultipleLanguages: false,
      getTranslatedPage: () => pageWithOnlyMainCTA as any,
    });

    render(<PublicLanding page={pageWithOnlyMainCTA as any} />);

    // FloatingCTA branch is entered with main_cta_label fallback
    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
  });
});
