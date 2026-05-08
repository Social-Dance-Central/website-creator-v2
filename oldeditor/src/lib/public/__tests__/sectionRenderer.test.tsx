import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { renderSectionContent } from '../sectionRenderer';
import { SECTION_TYPES } from '../sectionTypeKeys';

vi.mock('@/components/public/sections/AboutSection', () => ({
  AboutSection: ({ content }: any) => <div data-testid="about-section">{content}</div>,
}));
vi.mock('@/components/public/sections/LocationSection', () => ({
  LocationSection: (props: any) => <div data-testid="location-section">{props.venueName}</div>,
}));
vi.mock('@/components/public/sections/HighlightsSection', () => ({
  HighlightsSection: (props: any) => <div data-testid="highlights-section">{JSON.stringify(props.highlights)}</div>,
}));
vi.mock('@/components/public/sections/DetailsSection', () => ({
  DetailsSection: (_props: any) => <div data-testid="details-section" />,
}));
vi.mock('@/components/public/sections/GallerySection', () => ({
  GallerySection: (_props: any) => <div data-testid="gallery-section" />,
}));
vi.mock('@/components/public/sections/ImageSection', () => ({
  ImageSection: (_props: any) => <div data-testid="image-section" />,
}));
vi.mock('@/components/public/sections/LinksSection', () => ({
  LinksSection: (_props: any) => <div data-testid="links-section" />,
}));
vi.mock('@/components/public/sections/InfoSection', () => ({
  InfoSection: (_props: any) => <div data-testid="info-section" />,
}));
vi.mock('@/components/public/sections/AttributesSection', () => ({
  AttributesSection: (_props: any) => <div data-testid="attributes-section" />,
}));
vi.mock('@/components/public/sections/HtmlBlockSection', () => ({
  HtmlBlockSection: (_props: any) => <div data-testid="html-block-section" />,
}));
vi.mock('@/components/public/sections/ScriptSection', () => ({
  ScriptSection: (_props: any) => <div data-testid="script-section" />,
}));
vi.mock('@/components/public/sections/VideoSection', () => ({
  VideoSection: (_props: any) => <div data-testid="video-section" />,
}));
vi.mock('@/components/public/sections/TestimonialsSection', () => ({
  TestimonialsSection: (_props: any) => <div data-testid="testimonials-section" />,
}));
vi.mock('@/components/public/sections/PricingSection', () => ({
  PricingSection: (_props: any) => <div data-testid="pricing-section" />,
}));
vi.mock('@/components/public/sections/FormSection', () => ({
  FormSection: (_props: any) => <div data-testid="form-section" />,
}));
vi.mock('@/components/public/sections/DownloadsSection', () => ({
  DownloadsSection: (_props: any) => <div data-testid="downloads-section" />,
}));
vi.mock('@/components/public/sections/BlogSection', () => ({
  BlogSection: (_props: any) => <div data-testid="blog-section" />,
}));
vi.mock('@/components/public/sections/ButtonSection', () => ({
  ButtonSection: (_props: any) => <div data-testid="button-section" />,
}));
vi.mock('@/components/public/sections/TicketTailorSection', () => ({
  TicketTailorSection: (_props: any) => <div data-testid="ticket-tailor-section" />,
}));
vi.mock('@/components/public/sections/CountdownSection', () => ({
  CountdownSection: (_props: any) => <div data-testid="countdown-section" />,
}));
vi.mock('@/components/public/sections/ShortcodeSection', () => ({
  ShortcodeSection: (_props: any) => <div data-testid="shortcode-section" />,
}));

// Helper to render the result
const renderSection = (section: any, extraProps = {}) => {
  const result = renderSectionContent({ section, ...extraProps });
  return render(<>{result}</>);
};

describe('renderSectionContent', () => {
  it('renders AboutSection for type "about"', () => {
    renderSection({ type: SECTION_TYPES.ABOUT, content: { text: 'Hello' } });
    expect(screen.getByTestId('about-section')).toBeInTheDocument();
  });

  it('renders LocationSection for type "location"', () => {
    renderSection({ type: SECTION_TYPES.LOCATION, content: { venueName: 'Studio A' } });
    expect(screen.getByTestId('location-section')).toBeInTheDocument();
    expect(screen.getByText('Studio A')).toBeInTheDocument();
  });

  it('renders HighlightsSection for type "highlights"', () => {
    const highlights = [{ text: 'Fast' }];
    renderSection({ type: SECTION_TYPES.HIGHLIGHTS, content: { highlights } });
    expect(screen.getByTestId('highlights-section')).toBeInTheDocument();
  });

  it('renders DetailsSection for type "details"', () => {
    renderSection({ type: SECTION_TYPES.DETAILS, content: {} });
    expect(screen.getByTestId('details-section')).toBeInTheDocument();
  });

  it('renders GallerySection for type "gallery"', () => {
    renderSection({ type: SECTION_TYPES.GALLERY, content: { images: [] } });
    expect(screen.getByTestId('gallery-section')).toBeInTheDocument();
  });

  it('renders ImageSection for type "image"', () => {
    renderSection({ type: SECTION_TYPES.IMAGE, content: { image: 'https://example.com/img.jpg' } });
    expect(screen.getByTestId('image-section')).toBeInTheDocument();
  });

  it('renders LinksSection for type "links"', () => {
    renderSection({ type: SECTION_TYPES.LINKS, content: { links: [] } });
    expect(screen.getByTestId('links-section')).toBeInTheDocument();
  });

  it('renders InfoSection for type "info"', () => {
    renderSection({ type: SECTION_TYPES.INFO, content: { items: [] } });
    expect(screen.getByTestId('info-section')).toBeInTheDocument();
  });

  it('renders AttributesSection for type "attributes"', () => {
    renderSection({ type: SECTION_TYPES.ATTRIBUTES, content: { attributes: [] } });
    expect(screen.getByTestId('attributes-section')).toBeInTheDocument();
  });

  it('renders HtmlBlockSection for type "html_block"', () => {
    renderSection({ type: SECTION_TYPES.HTML_BLOCK, content: { htmlContent: '<p>Hi</p>' } });
    expect(screen.getByTestId('html-block-section')).toBeInTheDocument();
  });

  it('renders ScriptSection for type "script"', () => {
    renderSection({ type: SECTION_TYPES.SCRIPT, content: { scriptContent: 'console.log(1)' } });
    expect(screen.getByTestId('script-section')).toBeInTheDocument();
  });

  it('renders VideoSection for type "video"', () => {
    renderSection({ type: SECTION_TYPES.VIDEO, content: { videoUrl: 'https://youtube.com/watch?v=123' } });
    expect(screen.getByTestId('video-section')).toBeInTheDocument();
  });

  it('renders TestimonialsSection for type "testimonials"', () => {
    renderSection({ type: SECTION_TYPES.TESTIMONIALS, content: { testimonials: [] } });
    expect(screen.getByTestId('testimonials-section')).toBeInTheDocument();
  });

  it('renders PricingSection for type "pricing"', () => {
    renderSection({ type: SECTION_TYPES.PRICING, content: { tiers: [] } });
    expect(screen.getByTestId('pricing-section')).toBeInTheDocument();
  });

  it('renders FormSection for type "form"', () => {
    renderSection({ type: SECTION_TYPES.FORM, id: 'form-1', content: { formTitle: 'Contact Us' } });
    expect(screen.getByTestId('form-section')).toBeInTheDocument();
  });

  it('renders DownloadsSection for type "downloads"', () => {
    renderSection({ type: SECTION_TYPES.DOWNLOADS, content: { files: [] } });
    expect(screen.getByTestId('downloads-section')).toBeInTheDocument();
  });

  it('renders BlogSection for type "blog"', () => {
    const section = { type: SECTION_TYPES.BLOG, content: {} };
    renderSection(section, { pageId: 'page-1' });
    expect(screen.getByTestId('blog-section')).toBeInTheDocument();
  });

  it('renders ButtonSection for type "button"', () => {
    renderSection({ type: SECTION_TYPES.BUTTON, content: { buttonLabel: 'Click me' } });
    expect(screen.getByTestId('button-section')).toBeInTheDocument();
  });

  it('renders TicketTailorSection for type "ticket_tailor"', () => {
    renderSection({ type: SECTION_TYPES.TICKET_TAILOR, content: { ticketTailorShortcode: 'abc' } });
    expect(screen.getByTestId('ticket-tailor-section')).toBeInTheDocument();
  });

  it('renders CountdownSection for type "countdown"', () => {
    renderSection({ type: SECTION_TYPES.COUNTDOWN, content: { countdownTargetDate: '2026-12-31' } });
    expect(screen.getByTestId('countdown-section')).toBeInTheDocument();
  });

  it('renders ShortcodeSection for type "shortcode"', () => {
    renderSection({ type: SECTION_TYPES.SHORTCODE, content: { shortcodeContent: '<div />' } });
    expect(screen.getByTestId('shortcode-section')).toBeInTheDocument();
  });

  it('renders unknown section type message', () => {
    renderSection({ type: 'nonexistent_type', content: {} });
    expect(screen.getByText(/Unknown section type: nonexistent_type/)).toBeInTheDocument();
  });
});
