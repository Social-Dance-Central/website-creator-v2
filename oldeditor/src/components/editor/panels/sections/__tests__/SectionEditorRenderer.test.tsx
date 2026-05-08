import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { renderSectionEditor } from '../SectionEditorRenderer';

// Capture props for editors that need callback testing
let capturedAboutProps: any = {};
let capturedLocationProps: any = {};
let capturedScriptProps: any = {};
let capturedButtonProps: any = {};
let capturedBlogProps: any = {};
let capturedHighlightsProps: any = {};
let capturedDetailsProps: any = {};
let capturedGalleryProps: any = {};
let capturedImageProps: any = {};
let capturedLinksProps: any = {};
let capturedInfoProps: any = {};
let capturedAttributesProps: any = {};
let capturedHtmlBlockProps: any = {};
let capturedVideoProps: any = {};
let capturedTestimonialsProps: any = {};
let capturedPricingProps: any = {};
let capturedFormProps: any = {};
let capturedDownloadsProps: any = {};
let capturedTicketTailorProps: any = {};
let capturedCountdownProps: any = {};
let capturedShortcodeProps: any = {};

// Mock ALL editor components with simple stubs
vi.mock('../../../section-editors/AboutEditor', () => ({
  AboutEditor: (props: any) => {
    capturedAboutProps = props;
    return <div data-testid="about-editor" />;
  },
}));
vi.mock('../../../section-editors/LocationEditor', () => ({
  LocationEditor: (props: any) => {
    capturedLocationProps = props;
    return <div data-testid="location-editor" />;
  },
}));
vi.mock('../../../section-editors/HighlightsEditor', () => ({
  HighlightsEditor: (props: any) => {
    capturedHighlightsProps = props;
    return <div data-testid="highlights-editor" />;
  },
}));
vi.mock('../../../section-editors/DetailsEditor', () => ({
  DetailsEditor: (props: any) => {
    capturedDetailsProps = props;
    return <div data-testid="details-editor" />;
  },
}));
vi.mock('../../../section-editors/GalleryEditor', () => ({
  GalleryEditor: (props: any) => {
    capturedGalleryProps = props;
    return <div data-testid="gallery-editor" />;
  },
}));
vi.mock('../../../section-editors/ImageSectionEditor', () => ({
  ImageSectionEditor: (props: any) => {
    capturedImageProps = props;
    return <div data-testid="image-editor" />;
  },
}));
vi.mock('../../../section-editors/LinksEditor', () => ({
  LinksEditor: (props: any) => {
    capturedLinksProps = props;
    return <div data-testid="links-editor" />;
  },
}));
vi.mock('../../../section-editors/HtmlBlockEditor', () => ({
  HtmlBlockEditor: (props: any) => {
    capturedHtmlBlockProps = props;
    return <div data-testid="html-block-editor" />;
  },
}));
vi.mock('../../../section-editors/InfoEditor', () => ({
  InfoEditor: (props: any) => {
    capturedInfoProps = props;
    return <div data-testid="info-editor" />;
  },
}));
vi.mock('../../../section-editors/AttributesEditor', () => ({
  AttributesEditor: (props: any) => {
    capturedAttributesProps = props;
    return <div data-testid="attributes-editor" />;
  },
}));
vi.mock('../../../section-editors/ScriptEditor', () => ({
  ScriptEditor: (props: any) => {
    capturedScriptProps = props;
    return <div data-testid="script-editor" />;
  },
}));
vi.mock('../../../section-editors/VideoEditor', () => ({
  VideoEditor: (props: any) => {
    capturedVideoProps = props;
    return <div data-testid="video-editor" />;
  },
}));
vi.mock('../../../section-editors/TestimonialsEditor', () => ({
  TestimonialsEditor: (props: any) => {
    capturedTestimonialsProps = props;
    return <div data-testid="testimonials-editor" />;
  },
}));
vi.mock('../../../section-editors/PricingEditor', () => ({
  PricingEditor: (props: any) => {
    capturedPricingProps = props;
    return <div data-testid="pricing-editor" />;
  },
}));
vi.mock('../../../section-editors/FormEditor', () => ({
  FormEditor: (props: any) => {
    capturedFormProps = props;
    return <div data-testid="form-editor" />;
  },
}));
vi.mock('../../../section-editors/DownloadsEditor', () => ({
  DownloadsEditor: (props: any) => {
    capturedDownloadsProps = props;
    return <div data-testid="downloads-editor" />;
  },
}));
vi.mock('../../../section-editors/BlogSectionEditor', () => ({
  BlogSectionEditor: (props: any) => {
    capturedBlogProps = props;
    return <div data-testid="blog-editor" />;
  },
}));
vi.mock('../../../section-editors/ButtonEditor', () => ({
  ButtonEditor: (props: any) => {
    capturedButtonProps = props;
    return <div data-testid="button-editor" />;
  },
}));
vi.mock('../../../section-editors/TicketTailorEditor', () => ({
  TicketTailorEditor: (props: any) => {
    capturedTicketTailorProps = props;
    return <div data-testid="ticket-tailor-editor" />;
  },
}));
vi.mock('../../../section-editors/CountdownEditor', () => ({
  CountdownEditor: (props: any) => {
    capturedCountdownProps = props;
    return <div data-testid="countdown-editor" />;
  },
}));
vi.mock('../../../section-editors/ShortcodeEditor', () => ({
  ShortcodeEditor: (props: any) => {
    capturedShortcodeProps = props;
    return <div data-testid="shortcode-editor" />;
  },
}));

const createSection = (type: string, content: Record<string, any> = {}, id = 1) => ({
  id,
  type,
  label: 'Test',
  show: true,
  sort_order: 0,
  layout: 'card' as const,
  content,
});

const createPage = (sections: any[] = [], translations?: Record<string, any>) => ({
  id: 'p1',
  owner_id: 'u1',
  title: 'Test Page',
  sections,
  ...(translations ? { translations } : {}),
});

const renderEditor = (
  type: string,
  content: Record<string, any> = {},
  overrides: Partial<{
    updateSectionContent: ReturnType<typeof vi.fn>;
    setPage: ReturnType<typeof vi.fn>;
    page: any;
    currentLanguage: string;
    isDefaultLanguage: boolean;
    sections: any[];
    index: number;
    sectionId: number;
  }> = {}
) => {
  const section = createSection(type, content, overrides.sectionId ?? 1);
  const sections = overrides.sections ?? [section];
  const page = overrides.page ?? createPage(sections);
  const updateSectionContent = overrides.updateSectionContent ?? vi.fn();
  const setPage = overrides.setPage ?? vi.fn();

  const result = renderSectionEditor({
    section: section as any,
    index: overrides.index ?? 0,
    sections: sections as any,
    updateSectionContent,
    page: page as any,
    setPage,
    currentLanguage: overrides.currentLanguage ?? 'en',
    isDefaultLanguage: overrides.isDefaultLanguage ?? true,
  });

  return { ...render(<>{result}</>), updateSectionContent, setPage };
};

beforeEach(() => {
  capturedAboutProps = {};
  capturedLocationProps = {};
  capturedScriptProps = {};
  capturedButtonProps = {};
  capturedBlogProps = {};
  capturedHighlightsProps = {};
  capturedDetailsProps = {};
  capturedGalleryProps = {};
  capturedImageProps = {};
  capturedLinksProps = {};
  capturedInfoProps = {};
  capturedAttributesProps = {};
  capturedHtmlBlockProps = {};
  capturedVideoProps = {};
  capturedTestimonialsProps = {};
  capturedPricingProps = {};
  capturedFormProps = {};
  capturedDownloadsProps = {};
  capturedTicketTailorProps = {};
  capturedCountdownProps = {};
  capturedShortcodeProps = {};
});

describe('renderSectionEditor', () => {
  // === Section type rendering tests ===

  it('renders AboutEditor for "about" type', () => {
    renderEditor('about');
    expect(screen.getByTestId('about-editor')).toBeInTheDocument();
  });

  it('renders LocationEditor for "location" type', () => {
    renderEditor('location');
    expect(screen.getByTestId('location-editor')).toBeInTheDocument();
  });

  it('renders HighlightsEditor for "highlights" type', () => {
    renderEditor('highlights');
    expect(screen.getByTestId('highlights-editor')).toBeInTheDocument();
  });

  it('renders DetailsEditor for "details" type', () => {
    renderEditor('details');
    expect(screen.getByTestId('details-editor')).toBeInTheDocument();
  });

  it('renders GalleryEditor for "gallery" type', () => {
    renderEditor('gallery');
    expect(screen.getByTestId('gallery-editor')).toBeInTheDocument();
  });

  it('renders ImageSectionEditor for "image" type', () => {
    renderEditor('image');
    expect(screen.getByTestId('image-editor')).toBeInTheDocument();
  });

  it('renders LinksEditor for "links" type', () => {
    renderEditor('links');
    expect(screen.getByTestId('links-editor')).toBeInTheDocument();
  });

  it('renders InfoEditor for "info" type', () => {
    renderEditor('info');
    expect(screen.getByTestId('info-editor')).toBeInTheDocument();
  });

  it('renders AttributesEditor for "attributes" type', () => {
    renderEditor('attributes');
    expect(screen.getByTestId('attributes-editor')).toBeInTheDocument();
  });

  it('renders HtmlBlockEditor for "html_block" type', () => {
    renderEditor('html_block');
    expect(screen.getByTestId('html-block-editor')).toBeInTheDocument();
  });

  it('renders ScriptEditor for "script" type', () => {
    renderEditor('script');
    expect(screen.getByTestId('script-editor')).toBeInTheDocument();
  });

  it('renders VideoEditor for "video" type', () => {
    renderEditor('video');
    expect(screen.getByTestId('video-editor')).toBeInTheDocument();
  });

  it('renders TestimonialsEditor for "testimonials" type', () => {
    renderEditor('testimonials');
    expect(screen.getByTestId('testimonials-editor')).toBeInTheDocument();
  });

  it('renders PricingEditor for "pricing" type', () => {
    renderEditor('pricing');
    expect(screen.getByTestId('pricing-editor')).toBeInTheDocument();
  });

  it('renders FormEditor for "form" type', () => {
    renderEditor('form');
    expect(screen.getByTestId('form-editor')).toBeInTheDocument();
  });

  it('renders DownloadsEditor for "downloads" type', () => {
    renderEditor('downloads');
    expect(screen.getByTestId('downloads-editor')).toBeInTheDocument();
  });

  it('renders BlogSectionEditor for "blog" type', () => {
    renderEditor('blog');
    expect(screen.getByTestId('blog-editor')).toBeInTheDocument();
  });

  it('renders ButtonEditor for "button" type', () => {
    renderEditor('button');
    expect(screen.getByTestId('button-editor')).toBeInTheDocument();
  });

  it('renders TicketTailorEditor for "ticket_tailor" type', () => {
    renderEditor('ticket_tailor');
    expect(screen.getByTestId('ticket-tailor-editor')).toBeInTheDocument();
  });

  it('renders CountdownEditor for "countdown" type', () => {
    renderEditor('countdown');
    expect(screen.getByTestId('countdown-editor')).toBeInTheDocument();
  });

  it('renders ShortcodeEditor for "shortcode" type', () => {
    renderEditor('shortcode');
    expect(screen.getByTestId('shortcode-editor')).toBeInTheDocument();
  });

  it('renders "Unknown section type" for unknown type', () => {
    renderEditor('nonexistent_type');
    expect(screen.getByText('Unknown section type')).toBeInTheDocument();
  });

  // === getEffectiveContent tests ===

  it('passes default content when isDefaultLanguage is true', () => {
    renderEditor('about', { text: 'Default text' }, { isDefaultLanguage: true });
    expect(capturedAboutProps.content).toBe('Default text');
  });

  it('returns empty object content when section has no content and isDefaultLanguage is true', () => {
    renderEditor('about', {}, { isDefaultLanguage: true });
    expect(capturedAboutProps.content).toBeUndefined();
  });

  it('merges translated content over defaults when isDefaultLanguage is false', () => {
    const section = createSection('location', {
      venueName: 'Main Hall',
      address: '123 Main St',
      city: 'NYC',
      country: 'USA',
    });
    const page = createPage([section], {
      es: {
        sections: {
          '1': { venueName: 'Salon Principal', city: 'Nueva York' },
        },
      },
    });

    renderEditor(
      'location',
      { venueName: 'Main Hall', address: '123 Main St', city: 'NYC', country: 'USA' },
      {
        page,
        currentLanguage: 'es',
        isDefaultLanguage: false,
      }
    );

    // Translated fields override defaults
    expect(capturedLocationProps.venueName).toBe('Salon Principal');
    expect(capturedLocationProps.city).toBe('Nueva York');
    // Non-translated fields fall back to defaults
    expect(capturedLocationProps.address).toBe('123 Main St');
    expect(capturedLocationProps.country).toBe('USA');
  });

  it('uses default content when language has no translations', () => {
    const section = createSection('about', { text: 'Hello' });
    const page = createPage([section], {}); // empty translations

    renderEditor('about', { text: 'Hello' }, {
      page,
      currentLanguage: 'fr',
      isDefaultLanguage: false,
    });

    // Should fall back to default since no 'fr' translations exist
    expect(capturedAboutProps.content).toBe('Hello');
  });

  it('uses default content when translations exist but section is not translated', () => {
    const section = createSection('about', { text: 'Hello' }, 1);
    const page = createPage([section], {
      es: {
        sections: {
          '99': { text: 'Other section translated' },
        },
      },
    });

    renderEditor('about', { text: 'Hello' }, {
      page,
      currentLanguage: 'es',
      isDefaultLanguage: false,
    });

    expect(capturedAboutProps.content).toBe('Hello');
  });

  // === updateSectionContent callback tests ===

  it('calls updateSectionContent with text when AboutEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('about', { text: 'Hello' }, { updateSectionContent, index: 2 });

    // Simulate the onChange callback
    capturedAboutProps.onChange('Updated text');
    expect(updateSectionContent).toHaveBeenCalledWith(2, { text: 'Updated text' });
  });

  it('calls updateSectionContent with merged field when LocationEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor(
      'location',
      { venueName: 'Hall', address: '123 St', city: 'NYC', country: 'USA' },
      { updateSectionContent, index: 0 }
    );

    capturedLocationProps.onChange('address', '456 Broadway');
    expect(updateSectionContent).toHaveBeenCalledWith(0, {
      venueName: 'Hall',
      address: '456 Broadway',
      city: 'NYC',
      country: 'USA',
    });
  });

  it('calls updateSectionContent with scriptContent when ScriptEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('script', { scriptContent: 'console.log("hi")' }, { updateSectionContent, index: 3 });

    capturedScriptProps.onChange('console.log("bye")');
    expect(updateSectionContent).toHaveBeenCalledWith(3, { scriptContent: 'console.log("bye")' });
  });

  it('calls updateSectionContent with merged field when ButtonEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor(
      'button',
      { buttonLabel: 'Click', buttonType: 'url', buttonTarget: 'https://example.com' },
      { updateSectionContent, index: 1 }
    );

    capturedButtonProps.onChange('buttonLabel', 'Press me');
    expect(updateSectionContent).toHaveBeenCalledWith(1, {
      buttonLabel: 'Press me',
      buttonType: 'url',
      buttonTarget: 'https://example.com',
    });
  });

  it('calls setPage when BlogSectionEditor onChange fires', () => {
    const setPage = vi.fn();
    const section = createSection('blog', { blogLayout: 'grid' });
    const sections = [section];
    const page = createPage(sections);

    renderEditor('blog', { blogLayout: 'grid' }, { setPage, page, sections: sections as any[] });

    const updatedSection = { ...section, content: { blogLayout: 'list' } };
    capturedBlogProps.onChange(updatedSection);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({
        sections: [updatedSection],
      })
    );
  });

  it('calls updateSectionContent with alignment when ScriptEditor onAlignmentChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('script', { scriptContent: 'code', scriptAlignment: 'left' }, { updateSectionContent, index: 0 });

    capturedScriptProps.onAlignmentChange('center');
    expect(updateSectionContent).toHaveBeenCalledWith(0, { scriptAlignment: 'center' });
  });

  // === Additional callback tests for uncovered section types ===

  it('calls updateSectionContent with highlights when HighlightsEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('highlights', { highlights: ['a'] }, { updateSectionContent, index: 0 });

    capturedHighlightsProps.onChange(['a', 'b']);
    expect(updateSectionContent).toHaveBeenCalledWith(0, { highlights: ['a', 'b'] });
  });

  it('calls updateSectionContent with displayMode when HighlightsEditor onDisplayModeChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('highlights', { highlights: [], highlightsDisplayMode: 'grid' }, { updateSectionContent, index: 0 });

    capturedHighlightsProps.onDisplayModeChange('list');
    expect(updateSectionContent).toHaveBeenCalledWith(0, { highlightsDisplayMode: 'list' });
  });

  it('calls updateSectionContent with alignment when HighlightsEditor onAlignmentChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('highlights', { highlights: [], highlightsAlignment: 'left' }, { updateSectionContent, index: 0 });

    capturedHighlightsProps.onAlignmentChange('center');
    expect(updateSectionContent).toHaveBeenCalledWith(0, { highlightsAlignment: 'center' });
  });

  it('calls updateSectionContent with merged field when DetailsEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('details', { danceStyles: 'Salsa', instructors: 'Bob' }, { updateSectionContent, index: 0 });

    capturedDetailsProps.onChange('dressCode', 'Casual');
    expect(updateSectionContent).toHaveBeenCalledWith(0, {
      danceStyles: 'Salsa',
      instructors: 'Bob',
      dressCode: 'Casual',
    });
  });

  it('calls updateSectionContent with images when GalleryEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('gallery', { images: ['img1.jpg'] }, { updateSectionContent, index: 0 });

    capturedGalleryProps.onChange(['img1.jpg', 'img2.jpg']);
    expect(updateSectionContent).toHaveBeenCalledWith(0, { images: ['img1.jpg', 'img2.jpg'] });
  });

  it('calls updateSectionContent with merged field when ImageSectionEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('image', { image: 'pic.jpg', caption: 'A picture', altText: 'alt' }, { updateSectionContent, index: 0 });

    capturedImageProps.onChange('caption', 'Updated caption');
    expect(updateSectionContent).toHaveBeenCalledWith(0, {
      image: 'pic.jpg',
      caption: 'Updated caption',
      altText: 'alt',
    });
  });

  it('calls updateSectionContent with links when LinksEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('links', { links: [{ label: 'Link1', url: 'http://a.com' }] }, { updateSectionContent, index: 0 });

    const newLinks = [{ label: 'Link2', url: 'http://b.com' }];
    capturedLinksProps.onChange(newLinks);
    expect(updateSectionContent).toHaveBeenCalledWith(0, { links: newLinks });
  });

  it('calls updateSectionContent with items when InfoEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('info', { items: [{ title: 'Info1' }] }, { updateSectionContent, index: 0 });

    const newItems = [{ title: 'Info1' }, { title: 'Info2' }];
    capturedInfoProps.onChange(newItems);
    expect(updateSectionContent).toHaveBeenCalledWith(0, { items: newItems });
  });

  it('calls updateSectionContent with attributes when AttributesEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('attributes', { attributes: [{ key: 'a' }], alignment: 'left' }, { updateSectionContent, index: 0 });

    capturedAttributesProps.onChange([{ key: 'a' }, { key: 'b' }]);
    expect(updateSectionContent).toHaveBeenCalledWith(0, { attributes: [{ key: 'a' }, { key: 'b' }] });
  });

  it('calls updateSectionContent with alignment when AttributesEditor onAlignmentChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('attributes', { attributes: [], alignment: 'left' }, { updateSectionContent, index: 0 });

    capturedAttributesProps.onAlignmentChange('center');
    expect(updateSectionContent).toHaveBeenCalledWith(0, { alignment: 'center' });
  });

  it('calls updateSectionContent with merged field when HtmlBlockEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('html_block', { title: 'Block', htmlContent: '<p>Hi</p>', htmlBlockAlignment: 'left' }, { updateSectionContent, index: 0 });

    capturedHtmlBlockProps.onChange('htmlContent', '<p>Updated</p>');
    expect(updateSectionContent).toHaveBeenCalledWith(0, {
      title: 'Block',
      htmlContent: '<p>Updated</p>',
      htmlBlockAlignment: 'left',
    });
  });

  it('calls updateSectionContent with alignment when HtmlBlockEditor onAlignmentChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('html_block', { title: 'Block', htmlContent: '<p>Hi</p>' }, { updateSectionContent, index: 0 });

    capturedHtmlBlockProps.onAlignmentChange('center');
    expect(updateSectionContent).toHaveBeenCalledWith(0, { htmlBlockAlignment: 'center' });
  });

  it('calls updateSectionContent with merged field when VideoEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('video', { videoType: 'youtube', videoUrl: 'https://youtube.com/v1', caption: 'vid' }, { updateSectionContent, index: 0 });

    capturedVideoProps.onChange('videoUrl', 'https://youtube.com/v2');
    expect(updateSectionContent).toHaveBeenCalledWith(0, {
      videoType: 'youtube',
      videoUrl: 'https://youtube.com/v2',
      caption: 'vid',
    });
  });

  it('calls updateSectionContent with testimonials when TestimonialsEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('testimonials', { testimonials: [{ text: 'Great!' }] }, { updateSectionContent, index: 0 });

    const newTestimonials = [{ text: 'Great!' }, { text: 'Amazing!' }];
    capturedTestimonialsProps.onChange(newTestimonials);
    expect(updateSectionContent).toHaveBeenCalledWith(0, { testimonials: newTestimonials });
  });

  it('calls updateSectionContent with tiers when PricingEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('pricing', { tiers: [{ name: 'Basic', price: 10 }] }, { updateSectionContent, index: 0 });

    const newTiers = [{ name: 'Pro', price: 20 }];
    capturedPricingProps.onChange(newTiers);
    expect(updateSectionContent).toHaveBeenCalledWith(0, { tiers: newTiers });
  });

  it('calls updateSectionContent with merged field when FormEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('form', {
      formTitle: 'Contact',
      formDescription: 'Reach us',
      fields: [],
      submitLabel: 'Send',
      successMessage: 'Sent!',
      notificationEmail: 'a@b.com',
      emailSubject: 'Contact',
      spamProtection: true,
    }, { updateSectionContent, index: 0 });

    capturedFormProps.onChange('formTitle', 'Updated Contact');
    expect(updateSectionContent).toHaveBeenCalledWith(0, expect.objectContaining({
      formTitle: 'Updated Contact',
      formDescription: 'Reach us',
    }));
  });

  it('calls updateSectionContent with files when DownloadsEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('downloads', { files: [{ name: 'file1.pdf' }] }, { updateSectionContent, index: 0 });

    const newFiles = [{ name: 'file1.pdf' }, { name: 'file2.pdf' }];
    capturedDownloadsProps.onChange(newFiles);
    expect(updateSectionContent).toHaveBeenCalledWith(0, { files: newFiles });
  });

  it('calls updateSectionContent when TicketTailorEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('ticket_tailor', { ticketTailorShortcode: 'abc', ticketTailorAlignment: 'left' }, { updateSectionContent, index: 0 });

    capturedTicketTailorProps.onChange('xyz');
    expect(updateSectionContent).toHaveBeenCalledWith(0, { ticketTailorShortcode: 'xyz' });
  });

  it('calls updateSectionContent when TicketTailorEditor onAlignmentChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('ticket_tailor', { ticketTailorShortcode: 'abc', ticketTailorAlignment: 'left' }, { updateSectionContent, index: 0 });

    capturedTicketTailorProps.onAlignmentChange('center');
    expect(updateSectionContent).toHaveBeenCalledWith(0, { ticketTailorAlignment: 'center' });
  });

  it('calls updateSectionContent with merged field when CountdownEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('countdown', {
      countdownTargetDate: '2026-12-31',
      countdownTargetTime: '23:59',
      countdownExpiredText: 'Done',
      countdownStyle: 'flip',
      countdownAlignment: 'center',
    }, { updateSectionContent, index: 0 });

    capturedCountdownProps.onChange('countdownTargetDate', '2027-01-01');
    expect(updateSectionContent).toHaveBeenCalledWith(0, expect.objectContaining({
      countdownTargetDate: '2027-01-01',
      countdownTargetTime: '23:59',
    }));
  });

  it('calls updateSectionContent when ShortcodeEditor onChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('shortcode', { shortcodeContent: '<div>old</div>', shortcodeAlignment: 'left' }, { updateSectionContent, index: 0 });

    capturedShortcodeProps.onChange('<div>new</div>');
    expect(updateSectionContent).toHaveBeenCalledWith(0, { shortcodeContent: '<div>new</div>' });
  });

  it('calls updateSectionContent when ShortcodeEditor onAlignmentChange fires', () => {
    const updateSectionContent = vi.fn();
    renderEditor('shortcode', { shortcodeContent: '<div/>', shortcodeAlignment: 'left' }, { updateSectionContent, index: 0 });

    capturedShortcodeProps.onAlignmentChange('right');
    expect(updateSectionContent).toHaveBeenCalledWith(0, { shortcodeAlignment: 'right' });
  });

  // === getEffectiveContent merge for non-default language with translations ===

  it('merges translated content for details section in non-default language', () => {
    const section = createSection('details', {
      danceStyles: 'Salsa',
      instructors: 'John',
      djs: 'DJ Cool',
      dressCode: 'Smart',
    });
    const page = createPage([section], {
      fr: {
        sections: {
          '1': { danceStyles: 'Salsa (traduit)', dressCode: 'Elegante' },
        },
      },
    });

    renderEditor('details', {
      danceStyles: 'Salsa',
      instructors: 'John',
      djs: 'DJ Cool',
      dressCode: 'Smart',
    }, {
      page,
      currentLanguage: 'fr',
      isDefaultLanguage: false,
    });

    expect(capturedDetailsProps.danceStyles).toBe('Salsa (traduit)');
    expect(capturedDetailsProps.dressCode).toBe('Elegante');
    expect(capturedDetailsProps.instructors).toBe('John');
    expect(capturedDetailsProps.djs).toBe('DJ Cool');
  });
});
