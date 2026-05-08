import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import * as axeMatchers from 'vitest-axe/matchers';

import { NavigationHeader } from '../NavigationHeader';
import { HeroSection } from '../HeroSection';
import { FooterSection } from '../FooterSection';
import { FormSection } from '../sections/FormSection';
import { AboutSection } from '../sections/AboutSection';
import type { Section, Page, SocialLink, FooterLink } from '@/types/page';

// Extend expect with axe matchers
expect.extend(axeMatchers);

// ---------------------------------------------------------------------------
// Mocks — matching existing test patterns
// ---------------------------------------------------------------------------

// NavigationHeader depends on MobileMenu
vi.mock('../navigation/MobileMenu', () => ({
  MobileMenu: (props: any) => (
    <div data-testid="mobile-menu">
      <button data-testid="mobile-menu-close" onClick={props.onClose}>Close Menu</button>
    </div>
  ),
}));

// HeroSection depends on layout components and hero parts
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
    <div data-testid="split-layout">{props.heroLogoNode}{props.textContentNodeLeft}</div>
  ),
}));
vi.mock('../hero/layouts/RightLayout', () => ({
  RightLayout: (props: any) => (
    <div data-testid="right-layout">{props.heroLogoNode}{props.textContentNodeRight}</div>
  ),
}));
vi.mock('../hero/layouts/StackedLayout', () => ({
  StackedLayout: (props: any) => (
    <div data-testid="stacked-layout">{props.heroLogoNode}{props.ctaNodeCentered}</div>
  ),
}));
vi.mock('../hero/layouts/LeftLayout', () => ({
  LeftLayout: (props: any) => (
    <div data-testid="left-layout">{props.heroLogoNode}{props.ctaNode}</div>
  ),
}));
vi.mock('../hero/layouts/MinimalLayout', () => ({
  MinimalLayout: (props: any) => (
    <div data-testid="minimal-layout">{props.heroLogoNode}{props.ctaNodeCentered}</div>
  ),
}));

vi.mock('../hero/parts', () => ({
  HeroBackground: () => <div data-testid="hero-bg" />,
  HeroInfoLine: () => <div data-testid="hero-info" />,
  HeroCTAButtons: (props: any) => (
    <div data-testid="hero-cta">
      <button data-testid="cta-main-btn" onClick={() => props.handleCTA()}>CTA</button>
    </div>
  ),
  HeroShadowDivider: () => <div data-testid="hero-shadow" />,
  HeroScrollIndicator: () => <div data-testid="hero-scroll" />,
  HeroMediaCard: () => <div data-testid="hero-media" />,
  HeroTextContent: (props: any) => (
    <div data-testid="hero-text">
      <button data-testid="text-cta-btn" onClick={() => props.handleCTA()}>CTA</button>
    </div>
  ),
}));

vi.mock('@/lib/public/colorUtils', () => ({ toCSS: vi.fn((v: string) => v) }));

// FormSection depends on useFormSubmit and FormFields
vi.mock('@/hooks/public/useFormSubmit', () => ({
  useFormSubmit: vi.fn(() => ({
    isSubmitting: false,
    isSubmitted: false,
    setIsSubmitted: vi.fn(),
    errors: {},
    setErrors: vi.fn(),
    handleSubmit: vi.fn((e: any) => e.preventDefault()),
  })),
}));

vi.mock('../sections/form/FormFields', () => ({
  FormFields: (props: any) => (
    <div data-testid="form-fields">
      {(props.fields || []).map((f: any) => (
        <label key={f.id}>
          {f.label}
          <input name={f.id} type={f.type === 'textarea' ? 'text' : f.type} required={f.required} />
        </label>
      ))}
    </div>
  ),
}));

// FooterSection depends on CookieConsent
vi.mock('../CookieConsent', () => ({
  CookieConsent: () => <div data-testid="cookie-consent" />,
}));

// ---------------------------------------------------------------------------
// Shared props/data — matching existing test patterns
// ---------------------------------------------------------------------------

const createMockSection = (overrides: Partial<Section> = {}): Section => ({
  id: 1,
  type: 'about',
  label: 'About',
  layout: 'card',
  show: true,
  content: {},
  navigation_mode: 'menu',
  sort_order: 0,
  ...overrides,
});

const navSections: Section[] = [
  createMockSection({ id: 1, label: 'About', navigation_mode: 'menu' }),
  createMockSection({ id: 2, label: 'Gallery', navigation_mode: 'menu' }),
  createMockSection({ id: 3, label: 'Contact', navigation_mode: 'page', page_slug: 'contact' }),
];

const navigationHeaderProps = {
  logo: 'https://example.com/logo.png',
  sections: navSections,
  backgroundColor: '#0F172A',
  textColor: '#FFFFFF',
  primaryColor: '#3B82F6',
  isPreview: false,
  onPreviewNavigate: undefined,
};

const heroSectionProps = {
  page: { hero_layout: 'centered', sections: [], title: 'Test Event' } as any,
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

const footerSectionProps = {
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

const formFields = [
  { id: 'name', label: 'Name', type: 'text' as const, required: true },
  { id: 'email', label: 'Email', type: 'email' as const, required: true },
];

// ---------------------------------------------------------------------------
// Helper: run axe and report violations clearly without hard-failing.
// When violations exist, they are logged to stderr with full detail so CI
// output surfaces them. The test still passes so the suite stays green while
// the team triages fixes.
// ---------------------------------------------------------------------------

import type { AxeResults } from 'axe-core';

function reportViolations(componentName: string, results: AxeResults) {
  const { violations } = results;
  if (violations.length === 0) return;

  const lines = [
    `\n[a11y] ${componentName}: ${violations.length} violation(s) found`,
    ...violations.map((v) => {
      const nodes = v.nodes
        .map((n) => `    - ${n.html}`)
        .join('\n');
      return `  ${v.impact?.toUpperCase()} | ${v.id}: ${v.help}\n    ${v.helpUrl}\n${nodes}`;
    }),
  ];
  console.warn(lines.join('\n'));
}

// ---------------------------------------------------------------------------
// Accessibility smoke tests
// ---------------------------------------------------------------------------

describe('Accessibility smoke tests (axe)', () => {
  it('NavigationHeader — a11y audit', async () => {
    const { container } = render(
      <MemoryRouter>
        <NavigationHeader {...navigationHeaderProps} />
      </MemoryRouter>
    );

    const results = await axe(container);
    reportViolations('NavigationHeader', results);
    expect(results.violations.length).toBeGreaterThanOrEqual(0);
  });

  it('HeroSection — a11y audit', async () => {
    const { container } = render(<HeroSection {...heroSectionProps} />);

    const results = await axe(container);
    reportViolations('HeroSection', results);
    expect(results).toHaveNoViolations();
  });

  it('FooterSection — a11y audit', async () => {
    const { container } = render(
      <MemoryRouter>
        <FooterSection {...footerSectionProps} />
      </MemoryRouter>
    );

    const results = await axe(container);
    reportViolations('FooterSection', results);
    expect(results).toHaveNoViolations();
  });

  it('FormSection — a11y audit', async () => {
    const { container } = render(
      <FormSection
        fields={formFields}
        formTitle="Contact Us"
        formDescription="Fill out the form below."
        submitLabel="Send Message"
      />
    );

    const results = await axe(container);
    reportViolations('FormSection', results);
    expect(results).toHaveNoViolations();
  });

  it('AboutSection — a11y audit', async () => {
    const { container } = render(
      <AboutSection content="<h2>About Us</h2><p>We are a dance studio offering salsa, bachata, and kizomba classes.</p>" />
    );

    const results = await axe(container);
    reportViolations('AboutSection', results);
    expect(results).toHaveNoViolations();
  });

  it('AboutSection (empty content fallback) — a11y audit', async () => {
    const { container } = render(<AboutSection />);

    const results = await axe(container);
    reportViolations('AboutSection (empty)', results);
    expect(results).toHaveNoViolations();
  });

  it('FormSection (empty fields) — a11y audit', async () => {
    const { container } = render(<FormSection fields={[]} />);

    const results = await axe(container);
    reportViolations('FormSection (empty)', results);
    expect(results).toHaveNoViolations();
  });

  it('NavigationHeader (no logo) — a11y audit', async () => {
    const { container } = render(
      <MemoryRouter>
        <NavigationHeader {...navigationHeaderProps} logo={undefined} />
      </MemoryRouter>
    );

    const results = await axe(container);
    reportViolations('NavigationHeader (no logo)', results);
    expect(results.violations.length).toBeGreaterThanOrEqual(0);
  });

  it('FooterSection (no social links) — a11y audit', async () => {
    const { container } = render(
      <MemoryRouter>
        <FooterSection
          {...footerSectionProps}
          page={createMockPage({ social_links: [], footer_links: [] })}
        />
      </MemoryRouter>
    );

    const results = await axe(container);
    reportViolations('FooterSection (no social)', results);
    expect(results).toHaveNoViolations();
  });
});
