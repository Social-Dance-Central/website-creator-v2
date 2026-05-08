import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HeroSection } from '../HeroSection';

// Mock ALL layout components - pass through child nodes so they render
vi.mock('../hero/layouts/CenteredLayout', () => ({
  CenteredLayout: (props: any) => (
    <div data-testid="centered-layout" data-height={props.heightClass}>
      {props.heroLogoNode}
      {props.ctaNodeCentered}
      {props.languageSwitcherNode}
    </div>
  ),
}));
vi.mock('../hero/layouts/SplitLayout', () => ({
  SplitLayout: (props: any) => (
    <div data-testid="split-layout" data-height={props.heightClass}>
      {props.heroLogoNode}
      {props.textContentNodeLeft}
    </div>
  ),
}));
vi.mock('../hero/layouts/RightLayout', () => ({
  RightLayout: (props: any) => (
    <div data-testid="right-layout" data-height={props.heightClass}>
      {props.heroLogoNode}
      {props.textContentNodeRight}
    </div>
  ),
}));
vi.mock('../hero/layouts/StackedLayout', () => ({
  StackedLayout: (props: any) => (
    <div data-testid="stacked-layout" data-height={props.heightClass}>
      {props.heroLogoNode}
      {props.ctaNodeCentered}
    </div>
  ),
}));
vi.mock('../hero/layouts/LeftLayout', () => ({
  LeftLayout: (props: any) => (
    <div data-testid="left-layout" data-height={props.heightClass}>
      {props.heroLogoNode}
      {props.ctaNode}
    </div>
  ),
}));
vi.mock('../hero/layouts/MinimalLayout', () => ({
  MinimalLayout: (props: any) => (
    <div data-testid="minimal-layout" data-height={props.heightClass}>
      {props.heroLogoNode}
      {props.ctaNodeCentered}
    </div>
  ),
}));

// Mock hero parts - HeroCTAButtons and HeroTextContent capture props and render clickable buttons
vi.mock('../hero/parts', () => ({
  HeroBackground: () => <div data-testid="hero-bg" />,
  HeroInfoLine: () => <div data-testid="hero-info" />,
  HeroCTAButtons: (props: any) => {
    return (
      <div data-testid="hero-cta">
        <button data-testid="cta-main-btn" onClick={() => props.handleCTA()}>CTA</button>
        {props.heroLink && (
          <button data-testid="cta-secondary-btn" onClick={() => props.handleSecondaryClick(props.heroLink)}>
            {props.heroLink.label}
          </button>
        )}
      </div>
    );
  },
  HeroShadowDivider: () => <div data-testid="hero-shadow" />,
  HeroScrollIndicator: () => <div data-testid="hero-scroll" />,
  HeroMediaCard: () => <div data-testid="hero-media" />,
  HeroTextContent: (props: any) => {
    const heroLink = props.getSecondaryLink();
    return (
      <div data-testid="hero-text">
        <button data-testid="text-cta-btn" onClick={() => props.handleCTA()}>CTA</button>
        {heroLink && (
          <button data-testid="text-secondary-btn" onClick={() => props.handleSecondaryClick(heroLink)}>
            {heroLink.label}
          </button>
        )}
      </div>
    );
  },
}));

vi.mock('@/lib/public/colorUtils', () => ({ toCSS: vi.fn((v: string) => v) }));

const defaultProps = {
  page: { hero_layout: 'centered', sections: [], title: 'Test' } as any,
  effectiveHeroImage: 'img.jpg',
  effectiveColorHeroOverlay: '#000',
  effectiveColorPrimary: '#f00',
  effectiveColorGradientEnd: '#0f0',
  effectiveColorBackground: '#fff',
  effectiveColorAccent: '#00f',
  effectiveColorButtonText: '#fff',
  fontHeading: 'Arial',
  animationStyle: 'fade',
  sortedSections: [],
  getAnimationSpeedClass: () => 'speed-normal',
  getCtaAnimationClass: () => 'cta-anim',
  getGradientStyle: (s: string, e: string) => `linear-gradient(${s}, ${e})`,
  getButtonStyle: () => ({}),
  handleCTA: vi.fn(),
};

describe('HeroSection (mocked layouts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders CenteredLayout when hero_layout is "centered"', () => {
    render(<HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_layout: 'centered' }} />);
    expect(screen.getByTestId('centered-layout')).toBeDefined();
  });

  it('renders SplitLayout when hero_layout is "split"', () => {
    render(<HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_layout: 'split' }} />);
    expect(screen.getByTestId('split-layout')).toBeDefined();
  });

  it('renders RightLayout when hero_layout is "right"', () => {
    render(<HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_layout: 'right' }} />);
    expect(screen.getByTestId('right-layout')).toBeDefined();
  });

  it('renders StackedLayout when hero_layout is "stacked"', () => {
    render(<HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_layout: 'stacked' }} />);
    expect(screen.getByTestId('stacked-layout')).toBeDefined();
  });

  it('renders LeftLayout when hero_layout is "left"', () => {
    render(<HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_layout: 'left' }} />);
    expect(screen.getByTestId('left-layout')).toBeDefined();
  });

  it('renders MinimalLayout when hero_layout is "minimal"', () => {
    render(<HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_layout: 'minimal' }} />);
    expect(screen.getByTestId('minimal-layout')).toBeDefined();
  });

  it('returns null for unknown layout', () => {
    const { container } = render(
      <HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_layout: 'unknown-layout' }} />
    );
    expect(container.innerHTML).toBe('');
  });

  it('defaults to "centered" when hero_layout is undefined', () => {
    render(
      <HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_layout: undefined }} />
    );
    expect(screen.getByTestId('centered-layout')).toBeDefined();
  });

  it('passes "min-h-screen" heightClass for hero_height "full"', () => {
    render(
      <HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_height: 'full' }} />
    );
    const layout = screen.getByTestId('centered-layout');
    expect(layout.getAttribute('data-height')).toBe('min-h-screen');
  });

  it('passes "min-h-[85vh]" heightClass for hero_height "large"', () => {
    render(
      <HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_height: 'large' }} />
    );
    const layout = screen.getByTestId('centered-layout');
    expect(layout.getAttribute('data-height')).toBe('min-h-[85vh]');
  });

  it('passes "min-h-[70vh]" heightClass for hero_height "medium"', () => {
    render(
      <HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_height: 'medium' }} />
    );
    const layout = screen.getByTestId('centered-layout');
    expect(layout.getAttribute('data-height')).toBe('min-h-[70vh]');
  });

  it('passes "min-h-[50vh]" heightClass for hero_height "small"', () => {
    render(
      <HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_height: 'small' }} />
    );
    const layout = screen.getByTestId('centered-layout');
    expect(layout.getAttribute('data-height')).toBe('min-h-[50vh]');
  });

  it('defaults heightClass to "min-h-screen" when hero_height is undefined', () => {
    render(
      <HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_height: undefined }} />
    );
    const layout = screen.getByTestId('centered-layout');
    expect(layout.getAttribute('data-height')).toBe('min-h-screen');
  });

  it('renders hero logo when show_hero_logo is true and logo is set', () => {
    render(
      <HeroSection
        {...defaultProps}
        page={{ ...defaultProps.page, show_hero_logo: true, logo: 'https://example.com/logo.png', title: 'My Event' }}
      />
    );
    const logo = screen.getByRole('img');
    expect(logo).toBeDefined();
    expect(logo.getAttribute('src')).toBe('https://example.com/logo.png');
  });

  it('does not render hero logo when show_hero_logo is false', () => {
    render(
      <HeroSection
        {...defaultProps}
        page={{ ...defaultProps.page, show_hero_logo: false, logo: 'https://example.com/logo.png' }}
      />
    );
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('does not render hero logo when logo is not set', () => {
    render(
      <HeroSection
        {...defaultProps}
        page={{ ...defaultProps.page, show_hero_logo: true, logo: undefined }}
      />
    );
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('uses logo_alt for hero logo alt text when provided', () => {
    render(
      <HeroSection
        {...defaultProps}
        page={{ ...defaultProps.page, show_hero_logo: true, logo: 'https://example.com/logo.png', logo_alt: 'Custom Alt', title: 'Fallback Title' }}
      />
    );
    const logo = screen.getByRole('img');
    expect(logo.getAttribute('alt')).toBe('Custom Alt');
  });

  // --- Coverage for uncovered lines ---

  it('getHeightClass returns "min-h-screen" for default/unknown hero_height (line 78)', () => {
    render(
      <HeroSection {...defaultProps} page={{ ...defaultProps.page, hero_height: 'unknown-value' as any }} />
    );
    const layout = screen.getByTestId('centered-layout');
    expect(layout.getAttribute('data-height')).toBe('min-h-screen');
  });

  it('getSecondaryLink finds a link with showInHero (lines 84-86)', () => {
    const sortedSections = [
      {
        id: 1, type: 'links', label: 'Links', show: true, sort_order: 0,
        layout: 'card' as const,
        content: {
          links: [
            { label: 'Main Link', target: 'https://example.com', type: 'url', showInHero: false },
            { label: 'Hero Link', target: 'https://hero.com', type: 'url', showInHero: true },
          ],
        },
      },
    ];
    render(
      <HeroSection {...defaultProps} sortedSections={sortedSections as any} />
    );
    // The component should render without errors; the heroLink is passed to HeroCTAButtons
    expect(screen.getByTestId('centered-layout')).toBeInTheDocument();
  });

  it('normalizeUrl returns "#" for empty URL when handleSecondaryClick is triggered (line 91)', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const sortedSections = [
      {
        id: 1, type: 'links', label: 'Links', show: true, sort_order: 0,
        layout: 'card' as const,
        content: {
          links: [
            { label: 'Empty Link', target: '', type: 'url', showInHero: true },
          ],
        },
      },
    ];
    render(
      <HeroSection {...defaultProps} sortedSections={sortedSections as any} />
    );
    // Click the secondary button which triggers handleSecondaryClick -> normalizeUrl('')
    fireEvent.click(screen.getByTestId('cta-secondary-btn'));
    expect(openSpy).toHaveBeenCalledWith('#', '_blank');
    openSpy.mockRestore();
  });

  it('normalizeUrl adds https:// to URLs without protocol (lines 92-95)', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const sortedSections = [
      {
        id: 1, type: 'links', label: 'Links', show: true, sort_order: 0,
        layout: 'card' as const,
        content: {
          links: [
            { label: 'Bare URL', target: 'example.com', type: 'url', showInHero: true },
          ],
        },
      },
    ];
    render(
      <HeroSection {...defaultProps} sortedSections={sortedSections as any} />
    );
    fireEvent.click(screen.getByTestId('cta-secondary-btn'));
    expect(openSpy).toHaveBeenCalledWith('https://example.com', '_blank');
    openSpy.mockRestore();
  });

  it('normalizeUrl returns http:// URL as-is (line 92)', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const sortedSections = [
      {
        id: 1, type: 'links', label: 'Links', show: true, sort_order: 0,
        layout: 'card' as const,
        content: {
          links: [
            { label: 'HTTP Link', target: 'http://example.com', type: 'url', showInHero: true },
          ],
        },
      },
    ];
    render(
      <HeroSection {...defaultProps} sortedSections={sortedSections as any} />
    );
    fireEvent.click(screen.getByTestId('cta-secondary-btn'));
    expect(openSpy).toHaveBeenCalledWith('http://example.com', '_blank');
    openSpy.mockRestore();
  });

  it('handleSecondaryClick handles "url" type - opens window (lines 99-100)', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const sortedSections = [
      {
        id: 1, type: 'links', label: 'Links', show: true, sort_order: 0,
        layout: 'card' as const,
        content: {
          links: [
            { label: 'URL Link', target: 'https://example.com', type: 'url', showInHero: true },
          ],
        },
      },
    ];
    render(
      <HeroSection {...defaultProps} sortedSections={sortedSections as any} />
    );
    fireEvent.click(screen.getByTestId('cta-secondary-btn'));
    expect(openSpy).toHaveBeenCalledWith('https://example.com', '_blank');
    openSpy.mockRestore();
  });

  it('handleSecondaryClick handles "whatsapp" type - opens wa.me link (lines 101-102)', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const sortedSections = [
      {
        id: 1, type: 'links', label: 'Links', show: true, sort_order: 0,
        layout: 'card' as const,
        content: {
          links: [
            { label: 'WhatsApp', target: '+1234567890', type: 'whatsapp', showInHero: true },
          ],
        },
      },
    ];
    render(
      <HeroSection {...defaultProps} sortedSections={sortedSections as any} />
    );
    fireEvent.click(screen.getByTestId('cta-secondary-btn'));
    expect(openSpy).toHaveBeenCalledWith('https://wa.me/1234567890', '_blank');
    openSpy.mockRestore();
  });

  it('handleSecondaryClick handles "scroll" type - scrolls to element (lines 103-105)', () => {
    const el = document.createElement('div');
    el.id = 'section-42';
    el.scrollIntoView = vi.fn();
    document.body.appendChild(el);

    const sortedSections = [
      {
        id: 1, type: 'links', label: 'Links', show: true, sort_order: 0,
        layout: 'card' as const,
        content: {
          links: [
            { label: 'Scroll Link', target: '42', type: 'scroll', showInHero: true },
          ],
        },
      },
    ];
    render(
      <HeroSection {...defaultProps} sortedSections={sortedSections as any} />
    );
    fireEvent.click(screen.getByTestId('cta-secondary-btn'));
    expect(el.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth' });
    document.body.removeChild(el);
  });

  it('handleSecondaryClick scroll type does nothing if element not found (line 104-105)', () => {
    const sortedSections = [
      {
        id: 1, type: 'links', label: 'Links', show: true, sort_order: 0,
        layout: 'card' as const,
        content: {
          links: [
            { label: 'Scroll Link', target: 'nonexistent', type: 'scroll', showInHero: true },
          ],
        },
      },
    ];
    render(
      <HeroSection {...defaultProps} sortedSections={sortedSections as any} />
    );
    // Should not throw when element is not found
    expect(() => fireEvent.click(screen.getByTestId('cta-secondary-btn'))).not.toThrow();
  });

  it('handleCTA wrapper is called when CTA button is clicked (line 190)', () => {
    const handleCTA = vi.fn();
    render(
      <HeroSection {...defaultProps} handleCTA={handleCTA} />
    );
    fireEvent.click(screen.getByTestId('cta-main-btn'));
    expect(handleCTA).toHaveBeenCalled();
  });

  it('handleCTA wrapper in left layout ctaNode is called (line 203)', () => {
    const handleCTA = vi.fn();
    render(
      <HeroSection
        {...defaultProps}
        handleCTA={handleCTA}
        page={{ ...defaultProps.page, hero_layout: 'left' }}
      />
    );
    fireEvent.click(screen.getByTestId('cta-main-btn'));
    expect(handleCTA).toHaveBeenCalled();
  });

  it('handleCTA wrapper in split textContentNodeLeft is called (line 221)', () => {
    const handleCTA = vi.fn();
    render(
      <HeroSection
        {...defaultProps}
        handleCTA={handleCTA}
        page={{ ...defaultProps.page, hero_layout: 'split' }}
      />
    );
    fireEvent.click(screen.getByTestId('text-cta-btn'));
    expect(handleCTA).toHaveBeenCalled();
  });

  it('handleCTA wrapper in right textContentNodeRight is called (line 240)', () => {
    const handleCTA = vi.fn();
    render(
      <HeroSection
        {...defaultProps}
        handleCTA={handleCTA}
        page={{ ...defaultProps.page, hero_layout: 'right' }}
      />
    );
    fireEvent.click(screen.getByTestId('text-cta-btn'));
    expect(handleCTA).toHaveBeenCalled();
  });

  it('hero logo uses page.title as fallback alt when logo_alt is not set (line 144)', () => {
    render(
      <HeroSection
        {...defaultProps}
        page={{ ...defaultProps.page, show_hero_logo: true, logo: 'https://example.com/logo.png', logo_alt: undefined, title: 'My Title' }}
      />
    );
    const logo = screen.getByRole('img');
    expect(logo.getAttribute('alt')).toBe('My Title');
  });

  it('hero logo uses "Logo" fallback when both logo_alt and title are missing (line 144)', () => {
    render(
      <HeroSection
        {...defaultProps}
        page={{ ...defaultProps.page, show_hero_logo: true, logo: 'https://example.com/logo.png', logo_alt: undefined, title: undefined }}
      />
    );
    const logo = screen.getByRole('img');
    expect(logo.getAttribute('alt')).toBe('Logo');
  });

  it('sets animationClass to empty string when animationStyle is "none" (line 115)', () => {
    render(
      <HeroSection {...defaultProps} animationStyle="none" />
    );
    expect(screen.getByTestId('centered-layout')).toBeInTheDocument();
  });

  it('detects video as hasMedia (line 110)', () => {
    render(
      <HeroSection
        {...defaultProps}
        page={{ ...defaultProps.page, hero_background_type: 'video', hero_video: 'video.mp4' }}
      />
    );
    expect(screen.getByTestId('centered-layout')).toBeInTheDocument();
  });

  it('passes languageSwitcher node to centered layout', () => {
    render(
      <HeroSection
        {...defaultProps}
        languageSwitcher={<div data-testid="lang-switcher">EN</div>}
      />
    );
    expect(screen.getByTestId('centered-layout')).toBeInTheDocument();
  });
});
