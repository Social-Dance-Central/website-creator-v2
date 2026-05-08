import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BlogSection } from '../BlogSection';
import type { Section } from '@/types/page';

// Mock supabase
const mockSelect = vi.fn();
const mockEq = vi.fn();
const mockOrder = vi.fn();
const mockLimit = vi.fn();

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: mockSelect,
    })),
  },
}));

// Mock blog post card components — calls formatDate so it gets exercised
vi.mock('@/components/public/blog/BlogPostCard', () => ({
  BlogPostCard: ({ post, featured, formatDate }: any) => (
    <div data-testid={`blog-card-${post.id}`} data-featured={featured}>
      {post.title}
      <span data-testid={`blog-card-date-${post.id}`}>{formatDate(post.published_at)}</span>
    </div>
  ),
  BlogPostListCard: ({ post, formatDate }: any) => (
    <div data-testid={`blog-list-card-${post.id}`}>
      {post.title}
      <span data-testid={`blog-list-date-${post.id}`}>{formatDate(post.published_at)}</span>
    </div>
  ),
}));

const makeSection = (content: any = {}): Section => ({
  id: 1,
  type: 'blog',
  label: 'Blog',
  show: true,
  sort_order: 0,
  layout: 'card',
  content: { title: 'Latest Posts', blogLayout: 'grid', postCount: 6, showViewAll: true, ...content },
});

const mockPosts = [
  { id: '1', title: 'Post 1', slug: 'post-1', excerpt: 'Excerpt 1', published_at: '2024-01-15', tags: [] },
  { id: '2', title: 'Post 2', slug: 'post-2', excerpt: 'Excerpt 2', published_at: '2024-01-14', tags: [] },
  { id: '3', title: 'Post 3', slug: 'post-3', excerpt: 'Excerpt 3', published_at: '2024-01-13', tags: [] },
];

describe('BlogSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelect.mockReturnValue({ eq: mockEq });
    mockEq.mockReturnValueOnce({ eq: mockEq }).mockReturnValue({ order: mockOrder });
    mockOrder.mockReturnValue({ limit: mockLimit });
  });

  it('shows loading skeleton initially', () => {
    mockLimit.mockReturnValue(new Promise(() => {})); // never resolves
    const { container } = render(
      <MemoryRouter>
        <BlogSection section={makeSection()} pageId="page-1" />
      </MemoryRouter>
    );
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
  });

  it('shows empty state when no posts', async () => {
    mockLimit.mockResolvedValue({ data: [] });
    render(
      <MemoryRouter>
        <BlogSection section={makeSection()} pageId="page-1" />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('No posts published yet.')).toBeDefined();
    });
  });

  it('renders posts in grid layout', async () => {
    mockLimit.mockResolvedValue({ data: mockPosts });
    render(
      <MemoryRouter>
        <BlogSection section={makeSection({ blogLayout: 'grid' })} pageId="page-1" />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByTestId('blog-card-1')).toBeDefined();
      expect(screen.getByTestId('blog-card-2')).toBeDefined();
    });
  });

  it('renders posts in list layout', async () => {
    mockLimit.mockResolvedValue({ data: mockPosts });
    render(
      <MemoryRouter>
        <BlogSection section={makeSection({ blogLayout: 'list' })} pageId="page-1" />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByTestId('blog-list-card-1')).toBeDefined();
    });
  });

  it('renders featured layout with 3+ posts', async () => {
    mockLimit.mockResolvedValue({ data: mockPosts });
    render(
      <MemoryRouter>
        <BlogSection section={makeSection({ blogLayout: 'featured' })} pageId="page-1" />
      </MemoryRouter>
    );
    await waitFor(() => {
      const featured = screen.getByTestId('blog-card-1');
      expect(featured.getAttribute('data-featured')).toBe('true');
    });
  });

  it('shows View All link when showViewAll is true and not preview', async () => {
    mockLimit.mockResolvedValue({ data: mockPosts });
    render(
      <MemoryRouter>
        <BlogSection section={makeSection()} pageId="page-1" />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('View All')).toBeDefined();
    });
  });

  it('hides View All link in preview mode', async () => {
    mockLimit.mockResolvedValue({ data: mockPosts });
    render(
      <MemoryRouter>
        <BlogSection section={makeSection()} pageId="page-1" isPreview={true} />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByTestId('blog-card-1')).toBeDefined();
    });
    expect(screen.queryByText('View All')).toBeNull();
  });

  it('displays custom title from section content', async () => {
    mockLimit.mockResolvedValue({ data: mockPosts });
    render(
      <MemoryRouter>
        <BlogSection section={makeSection({ title: 'Our Blog' })} pageId="page-1" />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('Our Blog')).toBeDefined();
    });
  });

  it('handles null data from supabase', async () => {
    mockLimit.mockResolvedValue({ data: null });
    render(
      <MemoryRouter>
        <BlogSection section={makeSection()} pageId="page-1" />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('No posts published yet.')).toBeDefined();
    });
  });

  it('applies effective colors to title', async () => {
    mockLimit.mockResolvedValue({ data: [] });
    render(
      <MemoryRouter>
        <BlogSection
          section={makeSection()}
          pageId="page-1"
          effectiveColors={{ text: '#FF0000' } as any}
        />
      </MemoryRouter>
    );
    await waitFor(() => {
      const heading = screen.getByText('Latest Posts');
      expect(heading.style.color).toBe('rgb(255, 0, 0)');
    });
  });

  it('formats null date as empty string', async () => {
    const postsWithNullDate = [
      { id: '1', title: 'No Date Post', slug: 'no-date', excerpt: '', published_at: null, tags: [] },
    ];
    mockLimit.mockResolvedValue({ data: postsWithNullDate });
    render(
      <MemoryRouter>
        <BlogSection section={makeSection({ blogLayout: 'grid' })} pageId="page-1" />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByTestId('blog-card-1')).toBeDefined();
    });
    // formatDate(null) should return "" — the date span should be empty
    const dateSpan = screen.getByTestId('blog-card-date-1');
    expect(dateSpan.textContent).toBe('');
  });

  it('uses default title, layout and postCount when content is undefined', async () => {
    mockLimit.mockResolvedValue({ data: mockPosts });
    const sectionNoContent: Section = {
      id: 1,
      type: 'blog',
      label: 'Blog',
      show: true,
      sort_order: 0,
      layout: 'card',
      content: undefined as any,
    };
    render(
      <MemoryRouter>
        <BlogSection section={sectionNoContent} pageId="page-1" />
      </MemoryRouter>
    );
    await waitFor(() => {
      // Default title "Latest Posts" should be used when content is undefined
      expect(screen.getByText('Latest Posts')).toBeDefined();
      // Posts should render in grid layout (default)
      expect(screen.getByTestId('blog-card-1')).toBeDefined();
    });
  });

  it('hides showViewAll link when showViewAll is false', async () => {
    mockLimit.mockResolvedValue({ data: mockPosts });
    render(
      <MemoryRouter>
        <BlogSection section={makeSection({ showViewAll: false })} pageId="page-1" />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByTestId('blog-card-1')).toBeDefined();
    });
    expect(screen.queryByText('View All')).toBeNull();
  });
});
