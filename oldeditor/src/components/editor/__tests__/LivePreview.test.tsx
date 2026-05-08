import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/components/public/landing', () => ({
  PublicLanding: ({ page, isPreview, onPreviewNavigate, onBlogNavigate, onSectionClick, previewLanguage }: any) => (
    <div data-testid="public-landing" data-is-preview={isPreview} data-preview-language={previewLanguage || ''}>
      {page?.title}
      <button data-testid="navigate-section" onClick={() => onPreviewNavigate?.('about-us')}>Go to section page</button>
      <button data-testid="navigate-blog" onClick={() => onBlogNavigate?.('my-blog-post')}>Go to blog</button>
      {onSectionClick && <button data-testid="click-section" onClick={() => onSectionClick?.('42')}>Click section</button>}
    </div>
  ),
}));

vi.mock('@/pages/SectionPage', () => ({
  default: ({ previewSlug, onPreviewNavigate: _onPreviewNavigate, onBlogNavigate, previewLanguage, onSectionClick }: any) => (
    <div data-testid="section-page-preview" data-preview-language={previewLanguage || ''}>
      Section: {previewSlug}
      <button data-testid="section-navigate-blog" onClick={() => onBlogNavigate?.('blog-from-section')}>Blog from section</button>
      {onSectionClick && <button data-testid="section-click-section" onClick={() => onSectionClick?.('99')}>Click section in page</button>}
    </div>
  ),
}));

vi.mock('@/pages/BlogPost', () => ({
  default: ({ blogSlug }: any) => (
    <div data-testid="blog-post-preview">Blog: {blogSlug}</div>
  ),
}));

vi.mock('@/components/editor/PreviewIframe', () => ({
  PreviewIframe: ({ children }: any) => <div data-testid="preview-iframe">{children}</div>,
}));

vi.mock('@/contexts/EditorLanguageContext', () => ({
  useEditorLanguage: () => {
    const [lang, setLang] = React.useState('');
    return {
      currentLanguage: lang,
      setCurrentLanguage: (v: string) => setLang(v === 'auto' ? '' : v),
    };
  },
}));

vi.mock('@/components/ui/scroll-area', () => ({
  ScrollArea: React.forwardRef(({ children }: any, ref: any) => (
    <div ref={ref} data-testid="scroll-area">
      <div data-radix-scroll-area-viewport>
        {children}
      </div>
    </div>
  )),
}));

// Mock Select as native HTML
vi.mock('@/components/ui/select', () => ({
  Select: ({ children, onValueChange, value }: any) => (
    <select data-testid="lang-select" value={value} onChange={(e: any) => onValueChange?.(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: ({ children }: any) => <>{children}</>,
  SelectValue: () => null,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
}));

vi.mock('@/hooks/public/useEffectiveColors', () => ({
  useEffectiveColors: () => ({
    background: '#fff',
    text: '#000',
    primary: '#007',
    secondaryText: '#666',
    accent: '#00f',
    cardBg: '#f5f5f5',
    glow: '#00f',
    border: '#ccc',
    link: '#007',
    footerBg: '#333',
    buttonText: '#fff',
    gradientEnd: '#00f',
    logo: null,
  }),
}));

vi.mock('@/lib/public/languages', () => ({
  getLanguageDisplay: (code: string) => `Lang: ${code}`,
  getLanguageByCode: (code: string) => ({ code, name: code, nativeName: code.toUpperCase(), flag: '🏳' }),
}));

vi.mock('@/lib/public/LanguageFlag', () => ({
  LanguageFlag: ({ language }: any) => <span data-testid="lang-flag">{language?.flag || ''}</span>,
}));

vi.mock('lucide-react', async () => {
  const actual = await vi.importActual('lucide-react');
  const mockIcon = (name: string) => (props: any) => <span data-testid={`icon-${name}`} {...props} />;
  return {
    ...actual,
    ArrowLeft: mockIcon('arrow-left'),
    Focus: mockIcon('focus'),
    Globe: mockIcon('globe'),
  };
});

import { LivePreview } from '../LivePreview';
import type { Page } from '@/types/page';

const makePage = (overrides: Partial<Page> = {}): Page => ({
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Test Page',
  sections: [
    { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card' as const },
    { id: 2, type: 'gallery', label: 'Gallery', show: true, sort_order: 1, layout: 'card' as const },
  ],
  enabled_languages: ['en'],
  ...overrides,
} as Page);

describe('LivePreview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows loading message when page is null', () => {
    render(<LivePreview page={null} />);
    expect(screen.getByText('Loading preview...')).toBeInTheDocument();
  });

  it('renders PublicLanding when page provided', () => {
    render(<LivePreview page={makePage()} />);
    expect(screen.getByTestId('public-landing')).toBeInTheDocument();
  });

  it('shows "Live Preview" header when not fullscreen', () => {
    render(<LivePreview page={makePage()} isFullScreen={false} />);
    expect(screen.getByText('Live Preview')).toBeInTheDocument();
  });

  it('hides header when fullscreen', () => {
    render(<LivePreview page={makePage()} isFullScreen={true} />);
    expect(screen.queryByText('Live Preview')).not.toBeInTheDocument();
  });

  it('shows language selector when multiple languages', () => {
    const page = makePage({ enabled_languages: ['en', 'es', 'fr'] });
    render(<LivePreview page={page} />);
    expect(screen.getByTestId('lang-select')).toBeInTheDocument();
  });

  it('does not show language selector with single language', () => {
    const page = makePage({ enabled_languages: ['en'] });
    render(<LivePreview page={page} />);
    expect(screen.queryByTestId('lang-select')).not.toBeInTheDocument();
  });

  it('shows scroll-to button when active section exists', () => {
    const page = makePage();
    render(<LivePreview page={page} activeSectionId={1} onSectionClick={vi.fn()} />);
    expect(screen.getByText(/Scroll to: About/)).toBeInTheDocument();
  });

  it('renders page title via PublicLanding', () => {
    const page = makePage({ title: 'My Dance Studio' });
    render(<LivePreview page={page} />);
    expect(screen.getByTestId('public-landing')).toHaveTextContent('My Dance Studio');
  });

  it('has fullscreen class when isFullScreen', () => {
    const { container } = render(<LivePreview page={makePage()} isFullScreen={true} />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('h-screen');
  });

  it('passes isPreview=true to PublicLanding', () => {
    render(<LivePreview page={makePage()} />);
    const landing = screen.getByTestId('public-landing');
    expect(landing.getAttribute('data-is-preview')).toBe('true');
  });

  it('switches to SectionPagePreview when onPreviewNavigate is called', async () => {
    const user = userEvent.setup();
    render(<LivePreview page={makePage()} />);

    // Initially shows PublicLanding
    expect(screen.getByTestId('public-landing')).toBeInTheDocument();

    // Click the button that triggers onPreviewNavigate
    await user.click(screen.getByTestId('navigate-section'));

    // Now should show SectionPagePreview
    expect(screen.getByTestId('section-page-preview')).toBeInTheDocument();
    expect(screen.getByText('Section: about-us')).toBeInTheDocument();
    // PublicLanding should be gone
    expect(screen.queryByTestId('public-landing')).not.toBeInTheDocument();
  });

  it('switches to BlogPostPreview when onBlogNavigate is called', async () => {
    const user = userEvent.setup();
    render(<LivePreview page={makePage()} />);

    // Click the button that triggers onBlogNavigate
    await user.click(screen.getByTestId('navigate-blog'));

    // Now should show BlogPostPreview
    expect(screen.getByTestId('blog-post-preview')).toBeInTheDocument();
    expect(screen.getByText('Blog: my-blog-post')).toBeInTheDocument();
    expect(screen.queryByTestId('public-landing')).not.toBeInTheDocument();
  });

  it('shows back-to-main button and slug when in section page view', async () => {
    const user = userEvent.setup();
    render(<LivePreview page={makePage()} />);

    // Navigate to section page
    await user.click(screen.getByTestId('navigate-section'));

    // Should show back button and slug indicator
    expect(screen.getByText('Back to main')).toBeInTheDocument();
    expect(screen.getByText('/about-us')).toBeInTheDocument();
  });

  it('shows back-to-main button and blog slug when in blog view', async () => {
    const user = userEvent.setup();
    render(<LivePreview page={makePage()} />);

    // Navigate to blog post
    await user.click(screen.getByTestId('navigate-blog'));

    // Should show back button and blog slug
    expect(screen.getByText('Back to main')).toBeInTheDocument();
    expect(screen.getByText('/blog/my-blog-post')).toBeInTheDocument();
  });

  it('returns to PublicLanding when back-to-main is clicked from section page', async () => {
    const user = userEvent.setup();
    render(<LivePreview page={makePage()} />);

    // Navigate to section page
    await user.click(screen.getByTestId('navigate-section'));
    expect(screen.getByTestId('section-page-preview')).toBeInTheDocument();

    // Click back to main
    await user.click(screen.getByText('Back to main'));

    // Should be back to PublicLanding
    expect(screen.getByTestId('public-landing')).toBeInTheDocument();
    expect(screen.queryByTestId('section-page-preview')).not.toBeInTheDocument();
  });

  it('returns to PublicLanding when back-to-main is clicked from blog view', async () => {
    const user = userEvent.setup();
    render(<LivePreview page={makePage()} />);

    // Navigate to blog post
    await user.click(screen.getByTestId('navigate-blog'));
    expect(screen.getByTestId('blog-post-preview')).toBeInTheDocument();

    // Click back to main
    await user.click(screen.getByText('Back to main'));

    // Should be back to PublicLanding
    expect(screen.getByTestId('public-landing')).toBeInTheDocument();
    expect(screen.queryByTestId('blog-post-preview')).not.toBeInTheDocument();
  });

  it('changes language when selector value changes', async () => {
    const _user = userEvent.setup();
    void _user;
    const page = makePage({ enabled_languages: ['en', 'es', 'fr'] });
    render(<LivePreview page={page} />);

    const select = screen.getByTestId('lang-select');

    // Change to Spanish
    fireEvent.change(select, { target: { value: 'es' } });

    // The PublicLanding should receive the updated previewLanguage
    expect(screen.getByTestId('public-landing').getAttribute('data-preview-language')).toBe('es');
  });

  it('resets language to auto-detect when "auto" is selected', async () => {
    const page = makePage({ enabled_languages: ['en', 'es'] });
    render(<LivePreview page={page} />);

    const select = screen.getByTestId('lang-select');

    // First set to Spanish
    fireEvent.change(select, { target: { value: 'es' } });
    expect(screen.getByTestId('public-landing').getAttribute('data-preview-language')).toBe('es');

    // Then reset to auto
    fireEvent.change(select, { target: { value: 'auto' } });
    expect(screen.getByTestId('public-landing').getAttribute('data-preview-language')).toBe('');
  });

  it('calls onSectionClick with numeric ID when section is clicked', async () => {
    const user = userEvent.setup();
    const onSectionClick = vi.fn();
    render(<LivePreview page={makePage()} onSectionClick={onSectionClick} />);

    // Click the section button (which passes string '42' to handleSectionClick)
    await user.click(screen.getByTestId('click-section'));

    // Should have been called with numeric 42
    expect(onSectionClick).toHaveBeenCalledWith(42);
  });

  it('does not show scroll-to button when no activeSectionId', () => {
    const page = makePage();
    render(<LivePreview page={page} onSectionClick={vi.fn()} />);
    expect(screen.queryByText(/Scroll to:/)).not.toBeInTheDocument();
  });

  it('hides scroll-to button when in section page or blog view', async () => {
    const user = userEvent.setup();
    const page = makePage();
    render(<LivePreview page={page} activeSectionId={1} onSectionClick={vi.fn()} />);

    // Initially the scroll button should be visible
    expect(screen.getByText(/Scroll to: About/)).toBeInTheDocument();

    // Navigate to section page
    await user.click(screen.getByTestId('navigate-section'));

    // Scroll-to button should be hidden when in section page view
    expect(screen.queryByText(/Scroll to: About/)).not.toBeInTheDocument();
  });

  // --- New tests for uncovered scrollToSection lines ---

  it('scrollToSection scrolls to the active section element', async () => {
    const user = userEvent.setup();
    const page = makePage();
    render(
      <LivePreview page={page} activeSectionId={1} onSectionClick={vi.fn()} />
    );

    // Inject a mock section element; scrollToSection falls back to document.getElementById
    // when no iframe contentDocument is available (jsdom preview-iframe bypass).
    const sectionEl = document.createElement('div');
    sectionEl.id = 'section-1';
    sectionEl.scrollIntoView = vi.fn();
    document.body.appendChild(sectionEl);

    try {
      // Click the "Scroll to: About" button
      const scrollButton = screen.getByText(/Scroll to: About/);
      await user.click(scrollButton);

      expect(sectionEl.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    } finally {
      sectionEl.remove();
    }
  });

  it('scrollToSection does nothing when no activeSectionId', async () => {
    const page = makePage();
    render(<LivePreview page={page} onSectionClick={vi.fn()} />);

    // No scroll button should exist
    expect(screen.queryByText(/Scroll to:/)).not.toBeInTheDocument();
  });

  it('scrollToSection does nothing when section element is not found', async () => {
    const user = userEvent.setup();
    const page = makePage();
    render(
      <LivePreview page={page} activeSectionId={1} onSectionClick={vi.fn()} />
    );

    // The viewport exists but there's no element with id="section-1"
    // Clicking should not throw
    const scrollButton = screen.getByText(/Scroll to: About/);
    await user.click(scrollButton);

    // If we get here without error, the missing element case is handled
    expect(scrollButton).toBeInTheDocument();
  });

  it('shows section label fallback as "Section" when label is empty', () => {
    const page = makePage({
      sections: [
        { id: 1, type: 'about', label: '', show: true, sort_order: 0, layout: 'card' as const },
      ],
    });
    render(<LivePreview page={page} activeSectionId={1} onSectionClick={vi.fn()} />);
    expect(screen.getByText(/Scroll to: Section/)).toBeInTheDocument();
  });

  it('navigates to blog from section page preview', async () => {
    const user = userEvent.setup();
    render(<LivePreview page={makePage()} />);

    // First navigate to a section page
    await user.click(screen.getByTestId('navigate-section'));
    expect(screen.getByTestId('section-page-preview')).toBeInTheDocument();

    // Then navigate to a blog from the section page
    await user.click(screen.getByTestId('section-navigate-blog'));
    expect(screen.getByTestId('blog-post-preview')).toBeInTheDocument();
    expect(screen.getByText('Blog: blog-from-section')).toBeInTheDocument();
  });

  it('calls onSectionClick from section page preview', async () => {
    const user = userEvent.setup();
    const onSectionClick = vi.fn();
    render(<LivePreview page={makePage()} onSectionClick={onSectionClick} />);

    // Navigate to section page
    await user.click(screen.getByTestId('navigate-section'));

    // Click section within the section page
    await user.click(screen.getByTestId('section-click-section'));

    expect(onSectionClick).toHaveBeenCalledWith(99);
  });

  // --- External previewSlug prop tests ---

  it('renders SectionPagePreview when external previewSlug is provided', () => {
    render(<LivePreview page={makePage()} previewSlug="about-us" />);

    // Should immediately show section page preview without needing to navigate
    expect(screen.getByTestId('section-page-preview')).toBeInTheDocument();
    expect(screen.getByText('Section: about-us')).toBeInTheDocument();
    expect(screen.queryByTestId('public-landing')).not.toBeInTheDocument();
  });

  it('renders PublicLanding when external previewSlug is null', () => {
    render(<LivePreview page={makePage()} previewSlug={null} />);

    expect(screen.getByTestId('public-landing')).toBeInTheDocument();
    expect(screen.queryByTestId('section-page-preview')).not.toBeInTheDocument();
  });

  it('calls onPreviewSlugChange with null when back-to-main is clicked', async () => {
    const user = userEvent.setup();
    const onPreviewSlugChange = vi.fn();
    render(
      <LivePreview
        page={makePage()}
        previewSlug="about-us"
        onPreviewSlugChange={onPreviewSlugChange}
      />
    );

    // Should show section page with back button
    expect(screen.getByTestId('section-page-preview')).toBeInTheDocument();
    expect(screen.getByText('Back to main')).toBeInTheDocument();

    // Click back to main
    await user.click(screen.getByText('Back to main'));

    // Should call the external callback with null
    expect(onPreviewSlugChange).toHaveBeenCalledWith(null);
  });
});
