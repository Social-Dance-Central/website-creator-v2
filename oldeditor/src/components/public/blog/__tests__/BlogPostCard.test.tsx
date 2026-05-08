import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { BlogPostCard, BlogPostListCard } from '../BlogPostCard';
import type { BlogPost } from '@/types/blog';

const makePost = (overrides: Partial<BlogPost> = {}): BlogPost => ({
  id: 'post-1',
  page_id: 'page-1',
  slug: 'test-post',
  title: 'Test Blog Post',
  content: '<p>Content here</p>',
  featured_image: null,
  featured_image_alt: '',
  excerpt: 'A test blog excerpt',
  author: 'Jane Doe',
  tags: ['dance', 'salsa'],
  published: true,
  published_at: '2025-06-15T10:00:00Z',
  created_at: '2025-06-01T08:00:00Z',
  updated_at: '2025-06-15T10:00:00Z',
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
  text: '#FFFFFF',
  cardBackground: '#1E293B',
  primary: '#3B82F6',
  secondaryText: '#94A3B8',
  border: '#334155',
};

describe('BlogPostCard', () => {
  it('renders post title', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost()}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('Test Blog Post')).toBeDefined();
  });

  it('renders post excerpt', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost()}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('A test blog excerpt')).toBeDefined();
  });

  it('renders formatted date', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost()}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('Jun 15, 2025')).toBeDefined();
  });

  it('renders author name', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost()}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('Jane Doe')).toBeDefined();
  });

  it('renders tags', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost()}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('dance')).toBeDefined();
    expect(screen.getByText('salsa')).toBeDefined();
  });

  it('limits tags to 3', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost({ tags: ['tag1', 'tag2', 'tag3', 'tag4'] })}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('tag1')).toBeDefined();
    expect(screen.getByText('tag2')).toBeDefined();
    expect(screen.getByText('tag3')).toBeDefined();
    expect(screen.queryByText('tag4')).toBeNull();
  });

  it('renders featured image when provided', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost({ featured_image: 'https://example.com/image.jpg', featured_image_alt: 'Alt text' })}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toBe('https://example.com/image.jpg');
    expect(img.getAttribute('alt')).toBe('Alt text');
  });

  it('uses post title as alt text fallback when no alt text provided', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost({ featured_image: 'https://example.com/image.jpg', featured_image_alt: '' })}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    const img = screen.getByRole('img');
    expect(img.getAttribute('alt')).toBe('Test Blog Post');
  });

  it('does not render image when not provided', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost({ featured_image: null })}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('does not render date when published_at is null', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost({ published_at: null })}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    // No date should render - check that Jun 15 is not present
    expect(screen.queryByText(/Jun/)).toBeNull();
  });

  it('does not render author when author is empty', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost({ author: '' })}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.queryByText('Jane Doe')).toBeNull();
  });

  it('does not render excerpt when empty', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost({ excerpt: '' })}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.queryByText('A test blog excerpt')).toBeNull();
  });

  it('does not render tags section when tags array is empty', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost({ tags: [] })}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.queryByText('dance')).toBeNull();
  });

  it('renders as Link in public (non-preview) mode', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost()}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/blog/test-post');
  });

  it('renders featured card with larger title class', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost()}
          effectiveColors={defaultColors}
          featured={true}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    const title = screen.getByText('Test Blog Post');
    expect(title.className).toContain('text-xl');
  });

  it('renders non-featured card with text-lg title', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost()}
          effectiveColors={defaultColors}
          featured={false}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    const title = screen.getByText('Test Blog Post');
    expect(title.className).toContain('text-lg');
  });

  // --- Preview mode tests ---

  it('renders as anchor with target _blank in preview mode without callback', () => {
    render(
      <BlogPostCard
        post={makePost()}
        effectiveColors={defaultColors}
        isPreview={true}
        formatDate={formatDate}
      />
    );
    const anchor = screen.getByRole('link');
    expect(anchor.getAttribute('target')).toBe('_blank');
    expect(anchor.getAttribute('href')).toBe('/blog/test-post');
  });

  it('renders as div with onClick in preview mode with callback', async () => {
    const user = userEvent.setup();
    const onBlogNavigate = vi.fn();
    render(
      <BlogPostCard
        post={makePost()}
        effectiveColors={defaultColors}
        isPreview={true}
        formatDate={formatDate}
        onBlogNavigate={onBlogNavigate}
      />
    );

    const wrapper = screen.getByRole('button');
    await user.click(wrapper);
    expect(onBlogNavigate).toHaveBeenCalledWith('test-post');
  });

  it('renders non-clickable div when slug is empty', () => {
    render(
      <BlogPostCard
        post={makePost({ slug: '' })}
        effectiveColors={defaultColors}
        formatDate={formatDate}
      />
    );
    // Should not have a link role
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('applies card background color from effectiveColors', () => {
    const { container } = render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost()}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    const card = container.querySelector('[class*="overflow-hidden"]');
    // jsdom converts hex to rgb
    expect(card?.getAttribute('style')).toContain('rgb(30, 41, 59)');
  });

  it('applies tag color styling from primary color', () => {
    render(
      <MemoryRouter>
        <BlogPostCard
          post={makePost()}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    const tag = screen.getByText('dance');
    // jsdom converts hex to rgb
    expect(tag.getAttribute('style')).toContain('rgb(59, 130, 246)');
  });
});

describe('BlogPostListCard', () => {
  it('renders post title', () => {
    render(
      <MemoryRouter>
        <BlogPostListCard
          post={makePost()}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('Test Blog Post')).toBeDefined();
  });

  it('renders post excerpt', () => {
    render(
      <MemoryRouter>
        <BlogPostListCard
          post={makePost()}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('A test blog excerpt')).toBeDefined();
  });

  it('renders formatted date', () => {
    render(
      <MemoryRouter>
        <BlogPostListCard
          post={makePost()}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('Jun 15, 2025')).toBeDefined();
  });

  it('renders author with bullet separator', () => {
    render(
      <MemoryRouter>
        <BlogPostListCard
          post={makePost()}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    expect(screen.getByText(/Jane Doe/)).toBeDefined();
  });

  it('renders featured image in list card', () => {
    render(
      <MemoryRouter>
        <BlogPostListCard
          post={makePost({ featured_image: 'https://example.com/list.jpg' })}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toBe('https://example.com/list.jpg');
  });

  it('renders as Link in non-preview mode', () => {
    render(
      <MemoryRouter>
        <BlogPostListCard
          post={makePost()}
          effectiveColors={defaultColors}
          formatDate={formatDate}
        />
      </MemoryRouter>
    );
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/blog/test-post');
  });

  it('uses onBlogNavigate callback in preview mode', async () => {
    const user = userEvent.setup();
    const onBlogNavigate = vi.fn();
    render(
      <BlogPostListCard
        post={makePost()}
        effectiveColors={defaultColors}
        isPreview={true}
        formatDate={formatDate}
        onBlogNavigate={onBlogNavigate}
      />
    );

    const wrapper = screen.getByRole('button');
    await user.click(wrapper);
    expect(onBlogNavigate).toHaveBeenCalledWith('test-post');
  });
});

describe('BlogPostCard keyboard interactions', () => {
  it('triggers onBlogNavigate on Enter key in preview mode', async () => {
    const user = userEvent.setup();
    const onBlogNavigate = vi.fn();
    render(
      <BlogPostCard
        post={makePost()}
        effectiveColors={defaultColors}
        isPreview={true}
        formatDate={formatDate}
        onBlogNavigate={onBlogNavigate}
      />
    );

    const wrapper = screen.getByRole('button');
    wrapper.focus();
    await user.keyboard('{Enter}');
    expect(onBlogNavigate).toHaveBeenCalledWith('test-post');
  });

  it('triggers onBlogNavigate on Space key in preview mode', async () => {
    const user = userEvent.setup();
    const onBlogNavigate = vi.fn();
    render(
      <BlogPostCard
        post={makePost()}
        effectiveColors={defaultColors}
        isPreview={true}
        formatDate={formatDate}
        onBlogNavigate={onBlogNavigate}
      />
    );

    const wrapper = screen.getByRole('button');
    wrapper.focus();
    await user.keyboard(' ');
    expect(onBlogNavigate).toHaveBeenCalledWith('test-post');
  });
});
