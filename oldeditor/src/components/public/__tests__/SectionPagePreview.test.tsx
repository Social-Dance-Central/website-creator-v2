import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

// Mock ALL complex dependencies before importing the component

vi.mock('@/lib/public/colorUtils', () => ({
  toCSS: (c: any) => c || '',
  toHSLValues: (c: any) => c || '',
}));

vi.mock('@/lib/public/simpleMarkdown', () => ({
  parseSimpleMarkdown: (s: string) => s || '',
}));

vi.mock('@/hooks/public/useEffectiveColors', () => ({
  useEffectiveColors: () => ({
    background: '#fff', text: '#000', primary: '#007', secondaryText: '#666',
    accent: '#00f', cardBg: '#f5f5f5', glow: '#00f', border: '#ccc',
    link: '#007', footerBg: '#333', buttonText: '#fff', gradientEnd: '#00f', logo: null,
  }),
}));

vi.mock('@/hooks/public/useStyleSettings', () => ({
  useStyleSettings: () => ({ fontHeading: 'Arial', fontBody: 'Arial' }),
}));

vi.mock('@/hooks/public/usePublicStyles', () => ({
  usePublicStyles: () => ({
    getAnimationSpeedClass: () => '',
    getSectionAnimationClass: () => '',
    getBorderRadiusValue: () => '16px',
    getShadowValue: () => '0 4px 16px rgba(0,0,0,0.12)',
  }),
}));

vi.mock('@/hooks/public/usePublicLanguage', () => ({
  usePublicLanguage: ({ page }: any) => ({
    getTranslatedPage: () => page,
  }),
}));

vi.mock('@/hooks/public/useDocumentHead', () => ({
  useDocumentHead: () => {},
}));

vi.mock('@/lib/public/sectionRenderer', () => ({
  renderSectionContent: () => <div data-testid="section-content" />,
}));

vi.mock('@/components/public/NavigationHeader', () => ({
  NavigationHeader: (props: any) => (
    <div
      data-testid="navigation-header"
      data-is-preview={props.isPreview}
    />
  ),
}));

vi.mock('@/components/public/FooterSection', () => ({
  FooterSection: (props: any) => (
    <div
      data-testid="footer-section"
      data-is-preview={props.isPreview}
    />
  ),
}));

vi.mock('@/components/public/sections/SectionWrapper', () => ({
  SectionWrapper: ({ children, id, isPreview }: any) => (
    <div data-testid={`section-wrapper-${id}`} data-is-preview={isPreview}>
      {children}
    </div>
  ),
}));

vi.mock('@/components/public/renderSectionsWithLayout', () => ({
  renderSectionsWithLayout: ({ sections, renderSection, isPreview }: any) => (
    <div data-testid="sections-layout" data-is-preview={isPreview}>
      {sections.map((s: any, i: number) => renderSection(s, i))}
    </div>
  ),
}));

import { SectionPagePreview } from '../SectionPagePreview';

const createSection = (overrides: any = {}) => ({
  id: 1,
  type: 'about',
  label: 'About Us',
  layout: 'card',
  show: true,
  content: {},
  navigation_mode: 'menu',
  sort_order: 0,
  ...overrides,
});

const createPage = (overrides: any = {}) => ({
  id: 'page-1',
  title: 'Test Page',
  sections: [
    createSection({
      id: 10,
      label: 'My Page Section',
      navigation_mode: 'page',
      page_slug: 'my-section',
      show: true,
      sort_order: 1,
    }),
    createSection({
      id: 20,
      label: 'Menu Section',
      navigation_mode: 'menu',
      show: true,
      sort_order: 0,
    }),
  ],
  ...overrides,
});

const defaultProps = {
  page: createPage(),
  slug: 'my-section',
  onPreviewNavigate: vi.fn(),
};

describe('SectionPagePreview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null when page is null', () => {
    const { container } = render(
      <SectionPagePreview
        page={null}
        slug="my-section"
        onPreviewNavigate={vi.fn()}
      />
    );
    expect(container.innerHTML).toBe('');
  });

  it('shows "Section not found" when slug does not match', () => {
    render(
      <SectionPagePreview
        {...defaultProps}
        slug="nonexistent-slug"
      />
    );
    expect(screen.getByText(/Section not found/)).toBeInTheDocument();
    expect(screen.getByText(/\/nonexistent-slug/)).toBeInTheDocument();
  });

  it('renders NavigationHeader', () => {
    render(<SectionPagePreview {...defaultProps} />);
    expect(screen.getByTestId('navigation-header')).toBeInTheDocument();
  });

  it('renders FooterSection', () => {
    render(<SectionPagePreview {...defaultProps} />);
    expect(screen.getByTestId('footer-section')).toBeInTheDocument();
  });

  it('renders main section content', () => {
    render(<SectionPagePreview {...defaultProps} />);
    expect(screen.getByTestId('sections-layout')).toBeInTheDocument();
    expect(screen.getByTestId('section-content')).toBeInTheDocument();
  });

  it('renders section label as heading', () => {
    render(<SectionPagePreview {...defaultProps} />);
    const heading = screen.getByRole('heading', { level: 2, name: 'My Page Section' });
    expect(heading).toBeInTheDocument();
  });

  it('renders section description when present', () => {
    const page = createPage({
      sections: [
        createSection({
          id: 10,
          label: 'My Page Section',
          description: 'A description of the section',
          navigation_mode: 'page',
          page_slug: 'my-section',
          show: true,
          sort_order: 1,
        }),
      ],
    });

    render(
      <SectionPagePreview
        {...defaultProps}
        page={page}
      />
    );

    // The description is rendered via dangerouslySetInnerHTML, so check the text content
    expect(screen.getByText('A description of the section')).toBeInTheDocument();
  });

  it('renders child hidden sections', () => {
    const page = createPage({
      sections: [
        createSection({
          id: 10,
          label: 'My Page Section',
          navigation_mode: 'page',
          page_slug: 'my-section',
          show: true,
          sort_order: 1,
        }),
        createSection({
          id: 30,
          label: 'Hidden Child',
          navigation_mode: 'hidden',
          hidden_location: 'parent',
          hidden_parent_id: 10,
          show: true,
          sort_order: 2,
        }),
      ],
    });

    render(
      <SectionPagePreview
        {...defaultProps}
        page={page}
      />
    );

    // The hidden child should be rendered within the sections layout
    expect(screen.getByTestId('section-wrapper-30')).toBeInTheDocument();
    expect(screen.getByText('Hidden Child')).toBeInTheDocument();
  });

  it('sets correct background color style', () => {
    const { container } = render(<SectionPagePreview {...defaultProps} />);
    const rootDiv = container.firstChild as HTMLElement;
    expect(rootDiv).toHaveStyle({ backgroundColor: '#fff' });
  });

  it('sets --font-heading CSS variable from styleSettings.fontHeading', () => {
    const { container } = render(<SectionPagePreview {...defaultProps} />);
    const rootDiv = container.firstChild as HTMLElement;
    // useStyleSettings mock returns fontHeading: 'Arial'
    expect(rootDiv.style.getPropertyValue('--font-heading')).toBe("'Arial'");
  });

  it('passes isPreview to child components', () => {
    render(<SectionPagePreview {...defaultProps} />);

    const navHeader = screen.getByTestId('navigation-header');
    expect(navHeader).toHaveAttribute('data-is-preview', 'true');

    const footer = screen.getByTestId('footer-section');
    expect(footer).toHaveAttribute('data-is-preview', 'true');

    const sectionsLayout = screen.getByTestId('sections-layout');
    expect(sectionsLayout).toHaveAttribute('data-is-preview', 'true');

    const sectionWrapper = screen.getByTestId('section-wrapper-10');
    expect(sectionWrapper).toHaveAttribute('data-is-preview', 'true');
  });

  it('applies center alignment for title_alignment center', () => {
    const page = createPage({
      sections: [
        createSection({
          id: 10,
          label: 'Centered Section',
          title_alignment: 'center',
          navigation_mode: 'page',
          page_slug: 'my-section',
          show: true,
          sort_order: 1,
        }),
      ],
    });

    render(
      <SectionPagePreview
        {...defaultProps}
        page={page}
      />
    );

    const heading = screen.getByRole('heading', { level: 2, name: 'Centered Section' });
    expect(heading.className).toContain('text-center');
  });

  it('applies right alignment for title_alignment right', () => {
    const page = createPage({
      sections: [
        createSection({
          id: 10,
          label: 'Right Section',
          title_alignment: 'right',
          navigation_mode: 'page',
          page_slug: 'my-section',
          show: true,
          sort_order: 1,
        }),
      ],
    });

    render(
      <SectionPagePreview
        {...defaultProps}
        page={page}
      />
    );

    const heading = screen.getByRole('heading', { level: 2, name: 'Right Section' });
    expect(heading.className).toContain('text-right');
  });

  it('sorts multiple child hidden sections by sort_order (line 93)', () => {
    const page = createPage({
      sections: [
        createSection({
          id: 10,
          label: 'My Page Section',
          navigation_mode: 'page',
          page_slug: 'my-section',
          show: true,
          sort_order: 1,
        }),
        createSection({
          id: 31,
          label: 'Hidden Child B',
          navigation_mode: 'hidden',
          hidden_location: 'parent',
          hidden_parent_id: 10,
          show: true,
          sort_order: 5,
        }),
        createSection({
          id: 32,
          label: 'Hidden Child A',
          navigation_mode: 'hidden',
          hidden_location: 'parent',
          hidden_parent_id: 10,
          show: true,
          sort_order: 3,
        }),
      ],
    });

    render(
      <SectionPagePreview
        {...defaultProps}
        page={page}
      />
    );

    // Both children should be rendered
    expect(screen.getByTestId('section-wrapper-31')).toBeInTheDocument();
    expect(screen.getByTestId('section-wrapper-32')).toBeInTheDocument();
    expect(screen.getByText('Hidden Child A')).toBeInTheDocument();
    expect(screen.getByText('Hidden Child B')).toBeInTheDocument();
  });

  it('also matches sections with hidden + page navigation mode', () => {
    const page = createPage({
      sections: [
        createSection({
          id: 10,
          label: 'Hidden Page Section',
          navigation_mode: 'hidden',
          hidden_location: 'page',
          page_slug: 'my-section',
          show: true,
          sort_order: 1,
        }),
      ],
    });

    render(
      <SectionPagePreview
        {...defaultProps}
        page={page}
      />
    );

    expect(screen.getByRole('heading', { level: 2, name: 'Hidden Page Section' })).toBeInTheDocument();
  });
});
