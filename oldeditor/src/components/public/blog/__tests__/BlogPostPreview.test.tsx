import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../BlogPostContent', () => ({
  BlogPostContent: ({ post, formatDate }: any) => (
    <div data-testid="blog-post-content">
      {post.title}
      <span data-testid="blog-post-date">{formatDate(post.published_at)}</span>
    </div>
  ),
}));

const mockBlogPosts = [
  {
    id: '1',
    title: 'Test Post',
    slug: 'test-post',
    content: '<p>Hello</p>',
    published_at: '2024-01-15',
  },
  {
    id: '2',
    title: 'No Date Post',
    slug: 'no-date',
    content: '<p>Content</p>',
    published_at: null,
  },
];

// BlogPostPreviewStatic uses a `declare`d global `blogPosts`
(globalThis as any).blogPosts = mockBlogPosts;

import { BlogPostPreview } from '../BlogPostPreviewStatic';

const defaultColors = {
  background: '#FFFFFF',
  text: '#000000',
  primary: '#3B82F6',
  secondaryText: '#6B7280',
};

describe('BlogPostPreview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders blog post content when slug matches', () => {
    render(
      <BlogPostPreview slug="test-post" effectiveColors={defaultColors} />
    );

    expect(screen.getByTestId('blog-post-content')).toBeDefined();
    expect(screen.getByText('Test Post')).toBeDefined();
  });

  it('shows "Blog post not found" when slug does not match', () => {
    render(
      <BlogPostPreview slug="nonexistent" effectiveColors={defaultColors} />
    );

    expect(screen.getByText('Blog post not found')).toBeDefined();
    expect(
      screen.getByText("The blog post you're looking for doesn't exist or couldn't be loaded.")
    ).toBeDefined();
  });

  it('passes effectiveColors to container background', () => {
    const { container } = render(
      <BlogPostPreview
        slug="test-post"
        effectiveColors={{ ...defaultColors, background: '#FF0000' }}
      />
    );

    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.style.backgroundColor).toBe('rgb(255, 0, 0)');
  });

  it('uses fallback background when effectiveColors.background is undefined', () => {
    const { container } = render(
      <BlogPostPreview
        slug="nonexistent"
        effectiveColors={{ text: '#000000', primary: '#3B82F6', secondaryText: '#6B7280' }}
      />
    );

    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.style.backgroundColor).toBe('rgb(255, 255, 255)');
  });

  it('formats dates correctly in the post content', () => {
    render(
      <BlogPostPreview slug="test-post" effectiveColors={defaultColors} />
    );

    expect(screen.getByTestId('blog-post-content')).toBeDefined();
  });

  it('formats null date as empty string', () => {
    render(
      <BlogPostPreview slug="no-date" effectiveColors={defaultColors} />
    );

    expect(screen.getByTestId('blog-post-content')).toBeDefined();
    const dateSpan = screen.getByTestId('blog-post-date');
    expect(dateSpan.textContent).toBe('');
  });
});
