import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BlogPostContent } from '../BlogPostContent';
import type { BlogPost } from '@/types/blog';

// Mock the markdownParser to avoid testing markdown parsing in component tests
vi.mock('@/lib/public/markdownParser', () => ({
  parseMarkdown: (content: string) => content,
}));

const makePost = (overrides: Partial<BlogPost> = {}): BlogPost => ({
  id: 'post-1',
  page_id: 'page-1',
  slug: 'test-post',
  title: 'Understanding Dance Styles',
  content: '<p>Dance is a beautiful art form.</p>',
  featured_image: null,
  featured_image_alt: '',
  excerpt: 'An overview of dance styles',
  author: 'John Smith',
  tags: ['bachata', 'kizomba'],
  published: true,
  published_at: '2025-07-20T14:00:00Z',
  created_at: '2025-07-01T08:00:00Z',
  updated_at: '2025-07-20T14:00:00Z',
  ...overrides,
});

const formatDate = (dateString: string | null) => {
  if (!dateString) return '';
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const defaultColors = {
  background: '#0F172A',
  text: '#FFFFFF',
  primary: '#3B82F6',
  secondaryText: '#94A3B8',
};

describe('BlogPostContent', () => {
  it('renders the post title as h1', () => {
    render(
      <BlogPostContent
        post={makePost()}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toBe('Understanding Dance Styles');
  });

  it('renders formatted published date', () => {
    render(
      <BlogPostContent
        post={makePost()}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    expect(screen.getByText('Jul 20, 2025')).toBeDefined();
  });

  it('renders author name', () => {
    render(
      <BlogPostContent
        post={makePost()}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    expect(screen.getByText('John Smith')).toBeDefined();
  });

  it('renders tags as badges', () => {
    render(
      <BlogPostContent
        post={makePost()}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    expect(screen.getByText('bachata')).toBeDefined();
    expect(screen.getByText('kizomba')).toBeDefined();
  });

  it('renders all tags (no limit)', () => {
    render(
      <BlogPostContent
        post={makePost({ tags: ['tag1', 'tag2', 'tag3', 'tag4', 'tag5'] })}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    expect(screen.getByText('tag1')).toBeDefined();
    expect(screen.getByText('tag5')).toBeDefined();
  });

  it('renders featured image when provided', () => {
    render(
      <BlogPostContent
        post={makePost({ featured_image: 'https://example.com/hero.jpg', featured_image_alt: 'Hero image' })}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toBe('https://example.com/hero.jpg');
    expect(img.getAttribute('alt')).toBe('Hero image');
  });

  it('uses post title as alt text fallback for featured image', () => {
    render(
      <BlogPostContent
        post={makePost({ featured_image: 'https://example.com/hero.jpg', featured_image_alt: '' })}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    const img = screen.getByRole('img');
    expect(img.getAttribute('alt')).toBe('Understanding Dance Styles');
  });

  it('does not render image when featured_image is null', () => {
    render(
      <BlogPostContent
        post={makePost({ featured_image: null })}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('does not render date when published_at is null', () => {
    render(
      <BlogPostContent
        post={makePost({ published_at: null })}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    expect(screen.queryByText(/Jul/)).toBeNull();
  });

  it('does not render author when author is empty', () => {
    render(
      <BlogPostContent
        post={makePost({ author: '' })}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    expect(screen.queryByText('John Smith')).toBeNull();
  });

  it('does not render tags section when tags array is empty', () => {
    render(
      <BlogPostContent
        post={makePost({ tags: [] })}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    expect(screen.queryByText('bachata')).toBeNull();
    expect(screen.queryByText('kizomba')).toBeNull();
  });

  it('renders post content via dangerouslySetInnerHTML', () => {
    render(
      <BlogPostContent
        post={makePost({ content: '<p>Dance is a beautiful art form.</p>' })}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    expect(screen.getByText('Dance is a beautiful art form.')).toBeDefined();
  });

  it('handles empty content gracefully', () => {
    render(
      <BlogPostContent
        post={makePost({ content: '' })}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    // Should render without error - article still present
    expect(screen.getByRole('article')).toBeDefined();
  });

  it('applies text color from effectiveColors', () => {
    render(
      <BlogPostContent
        post={makePost()}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    const heading = screen.getByRole('heading', { level: 1 });
    // jsdom converts hex to rgb
    expect(heading.getAttribute('style')).toContain('rgb(255, 255, 255)');
  });

  it('applies secondary text color to metadata', () => {
    render(
      <BlogPostContent
        post={makePost()}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    const authorText = screen.getByText('John Smith').closest('div[style]');
    // jsdom converts hex to rgb
    expect(authorText?.getAttribute('style')).toContain('rgb(148, 163, 184)');
  });

  it('applies primary color to tag badges', () => {
    render(
      <BlogPostContent
        post={makePost()}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    const tag = screen.getByText('bachata');
    // jsdom converts hex to rgb
    expect(tag.getAttribute('style')).toContain('rgb(59, 130, 246)');
  });

  it('renders within an article element', () => {
    render(
      <BlogPostContent
        post={makePost()}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    expect(screen.getByRole('article')).toBeDefined();
  });

  it('renders prose class on content container', () => {
    const { container } = render(
      <BlogPostContent
        post={makePost()}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    const proseDiv = container.querySelector('.prose');
    expect(proseDiv).not.toBeNull();
  });
});
