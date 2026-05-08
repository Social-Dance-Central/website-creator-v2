import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { renderSectionContent } from '../sectionRenderer';

// Mock Supabase clients
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
    storage: {
      from: vi.fn(() => ({
        getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://test.com/img.jpg' } }),
      })),
    },
  },
}));

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
    storage: {
      from: vi.fn(() => ({
        getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://test.com/img.jpg' } }),
      })),
    },
  },
}));

const wrap = (node: React.ReactNode) => (
  <BrowserRouter>{node}</BrowserRouter>
);

const baseProps = {
  pageId: 'page-1',
  pageTitle: 'Test Page',
  effectiveColors: {},
  isPreview: false,
};

describe('sectionRenderer — additional types', () => {
  it('renders location section', () => {
    const section = {
      id: 1,
      type: 'location',
      content: { venueName: 'Dance Studio', address: '456 Oak Ave', city: 'LA', country: 'US' },
    };
    render(wrap(renderSectionContent({ section, ...baseProps })));
    expect(screen.getByText('Dance Studio')).toBeDefined();
    expect(screen.getByText(/456 Oak Ave/)).toBeDefined();
  });

  it('renders highlights section', () => {
    const section = {
      id: 2,
      type: 'highlights',
      content: { highlights: [{ text: 'Fast' }, { text: 'Reliable' }, { text: 'Fun' }] },
    };
    render(wrap(renderSectionContent({ section, ...baseProps })));
    expect(screen.getByText('Fast')).toBeDefined();
    expect(screen.getByText('Reliable')).toBeDefined();
    expect(screen.getByText('Fun')).toBeDefined();
  });

  it('renders button section', () => {
    const section = {
      id: 3,
      type: 'button',
      content: { buttonLabel: 'Register Now', buttonTarget: 'https://example.com', buttonType: 'url' },
    };
    render(wrap(renderSectionContent({ section, ...baseProps })));
    expect(screen.getByText('Register Now')).toBeDefined();
  });

  it('renders image section', () => {
    const section = {
      id: 4,
      type: 'image',
      content: { image: 'https://test.com/photo.jpg', altText: 'A photo', caption: 'Nice shot' },
    };
    render(wrap(renderSectionContent({ section, ...baseProps })));
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toBe('https://test.com/photo.jpg');
    expect(screen.getByText('Nice shot')).toBeDefined();
  });

  it('renders links section', () => {
    const section = {
      id: 5,
      type: 'links',
      content: { links: [{ label: 'Website', target: 'https://example.com', type: 'url' }] },
    };
    render(wrap(renderSectionContent({ section, ...baseProps })));
    expect(screen.getByText('Website')).toBeDefined();
  });

  it('renders downloads section', () => {
    const section = {
      id: 6,
      type: 'downloads',
      content: { files: [{ url: 'https://dl.com/f.pdf', name: 'Brochure', fileName: 'f.pdf', description: 'Our PDF' }] },
    };
    render(wrap(renderSectionContent({ section, ...baseProps })));
    expect(screen.getByText('Brochure')).toBeDefined();
  });

  it('renders unknown section type with fallback message', () => {
    const section = { id: 99, type: 'nonexistent_type', content: {} };
    render(wrap(renderSectionContent({ section, ...baseProps })));
    expect(screen.getByText(/Unknown section type: nonexistent_type/)).toBeDefined();
  });
});
