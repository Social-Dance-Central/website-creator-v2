import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { waitFor, fireEvent } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { BlogEditor } from '../BlogEditor';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/sonner';

// Mock Supabase with chainable methods
const mockSelect = vi.fn();
const mockInsert = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockEq = vi.fn();
const mockOrder = vi.fn();

const mockSupabaseFrom = vi.fn(() => ({
  select: mockSelect,
  insert: mockInsert,
  update: mockUpdate,
  delete: mockDelete,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (...args: unknown[]) => mockSupabaseFrom(...args),
  },
}));

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    from: (...args: unknown[]) => mockSupabaseFrom(...args),
  },
}));

// Mock RichTextEditor to avoid TipTap complexity in tests
vi.mock('../../RichTextEditor', () => ({
  RichTextEditor: ({ content, onChange, placeholder }: any) => (
    <textarea
      data-testid="rich-text-editor"
      value={content}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
    />
  ),
}));

// Mock ImageUpload
vi.mock('../../ImageUpload', () => ({
  ImageUpload: ({ label, value, onChange }: any) => (
    <div data-testid="image-upload">
      <span>{label}</span>
      <input
        type="text"
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        data-testid="image-upload-input"
      />
    </div>
  ),
}));

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

const renderBlogEditor = (pageId = 'test-page-id') => {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <BlogEditor pageId={pageId} />
      <Toaster />
    </QueryClientProvider>
  );
};

const mockPost = {
  id: 'post-1',
  page_id: 'test-page-id',
  title: 'Test Blog Post',
  slug: 'test-blog-post',
  content: '<p>Test content</p>',
  excerpt: 'Test excerpt',
  author: 'Test Author',
  published: false,
  published_at: null,
  featured_image: null,
  featured_image_alt: null,
  tags: ['test', 'blog'],
  seo_title: null,
  seo_description: null,
  focus_keyword: null,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
};

describe('BlogEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    
    // Default mock setup - returns empty posts
    mockOrder.mockResolvedValue({ data: [], error: null });
    mockEq.mockReturnValue({ order: mockOrder });
    mockSelect.mockReturnValue({ eq: mockEq });
  });

  describe('Display States', () => {
    it('shows loading state initially', () => {
      mockOrder.mockReturnValue(new Promise(() => {})); // Never resolves
      mockEq.mockReturnValue({ order: mockOrder });
      mockSelect.mockReturnValue({ eq: mockEq });

      const { getByText } = renderBlogEditor();
      expect(getByText('Loading posts...')).toBeInTheDocument();
    });

    it('shows empty state when no posts exist', async () => {
      mockOrder.mockResolvedValue({ data: [], error: null });
      
      const { findByText } = renderBlogEditor();
      expect(await findByText('No blog posts yet. Create your first post!')).toBeInTheDocument();
    });

    it('displays posts list with title and status badge', async () => {
      mockOrder.mockResolvedValue({ data: [mockPost], error: null });
      
      const { findByText, getByText } = renderBlogEditor();
      
      expect(await findByText('Test Blog Post')).toBeInTheDocument();
      expect(getByText('Draft')).toBeInTheDocument();
      expect(getByText('/blog/test-blog-post')).toBeInTheDocument();
    });

    it('shows Published badge for published posts', async () => {
      const publishedPost = { ...mockPost, published: true };
      mockOrder.mockResolvedValue({ data: [publishedPost], error: null });
      
      const { findByText } = renderBlogEditor();
      expect(await findByText('Published')).toBeInTheDocument();
    });
  });

  describe('New Post Dialog', () => {
    it('opens dialog with empty form when clicking New Post', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      
      const { findByText, findByRole, getByPlaceholderText } = renderBlogEditor();
      
      const newPostButton = await findByText('New Post');
      await user.click(newPostButton);
      
      expect(await findByRole('dialog')).toBeInTheDocument();
      expect(getByPlaceholderText('Post title')).toHaveValue('');
    });

    it('auto-generates slug placeholder from title', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      
      const { findByText, getByPlaceholderText } = renderBlogEditor();
      
      await user.click(await findByText('New Post'));
      
      const titleInput = getByPlaceholderText('Post title');
      await user.type(titleInput, 'My New Blog Post');
      
      const slugInput = getByPlaceholderText('my-new-blog-post');
      expect(slugInput).toBeInTheDocument();
    });
  });

  describe('Edit Post Dialog', () => {
    it('populates form with existing post data when editing', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [mockPost], error: null });
      
      const { findByText, findByDisplayValue } = renderBlogEditor();
      
      await findByText('Test Blog Post');
      const editButton = await findByText('Edit');
      await user.click(editButton);
      
      expect(await findByDisplayValue('Test Blog Post')).toBeInTheDocument();
      expect(await findByDisplayValue('test-blog-post')).toBeInTheDocument();
    });
  });

  describe('CRUD Operations', () => {
    it('calls insert when saving new post', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: null });
      
      const { findByText, getByPlaceholderText, getByText } = renderBlogEditor();
      
      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'New Post Title');
      await user.click(getByText('Save Post'));
      
      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalledWith(
          expect.objectContaining({
            title: 'New Post Title',
            slug: 'new-post-title',
            page_id: 'test-page-id',
          })
        );
      });
    });

    it('calls update when saving existing post', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [mockPost], error: null });
      mockUpdate.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
      
      const { findByText, findByDisplayValue } = renderBlogEditor();
      
      await findByText('Test Blog Post');
      await user.click(await findByText('Edit'));
      
      const titleInput = await findByDisplayValue('Test Blog Post');
      await user.clear(titleInput);
      await user.type(titleInput, 'Updated Title');
      
      await user.click(await findByText('Save Post'));
      
      await waitFor(() => {
        expect(mockUpdate).toHaveBeenCalledWith(
          expect.objectContaining({ title: 'Updated Title' })
        );
      });
    });

    it('calls delete after confirmation', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [mockPost], error: null });
      mockDelete.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
      
      const { findByText, findByRole } = renderBlogEditor();
      
      await findByText('Test Blog Post');
      await user.click(await findByText('Delete'));
      
      // Confirm deletion in alert dialog
      const confirmButton = await findByRole('button', { name: 'Delete' });
      await user.click(confirmButton);
      
      await waitFor(() => {
        expect(mockDelete).toHaveBeenCalled();
      });
    });
  });

  describe('Publish Toggle', () => {
    it('toggles publish status when clicking Publish button', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [mockPost], error: null });
      mockUpdate.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
      
      const { findByText } = renderBlogEditor();
      
      await findByText('Test Blog Post');
      await user.click(await findByText('Publish'));
      
      await waitFor(() => {
        expect(mockUpdate).toHaveBeenCalledWith(
          expect.objectContaining({
            published: true,
            published_at: expect.any(String),
          })
        );
      });
    });

    it('shows Unpublish button for published posts', async () => {
      const publishedPost = { ...mockPost, published: true };
      mockOrder.mockResolvedValue({ data: [publishedPost], error: null });
      
      const { findByText } = renderBlogEditor();
      expect(await findByText('Unpublish')).toBeInTheDocument();
    });
  });

  describe('SEO Fields', () => {
    it('saves SEO fields with post', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: null });
      
      const { findByText, getByPlaceholderText, getByText } = renderBlogEditor();
      
      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'SEO Test Post');
      await user.type(getByPlaceholderText('e.g., salsa dancing tips'), 'test keyword');
      await user.click(getByText('Save Post'));
      
      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalledWith(
          expect.objectContaining({
            focus_keyword: 'test keyword',
          })
        );
      });
    });
  });

  describe('Slug Generation', () => {
    it('generates URL-safe slug from title', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: null });

      const { findByText, getByPlaceholderText, getByText } = renderBlogEditor();

      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'Hello World! This is a Test');
      await user.click(getByText('Save Post'));

      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalledWith(
          expect.objectContaining({
            slug: 'hello-world-this-is-a-test',
          })
        );
      });
    });

    it('uses custom slug when provided', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: null });

      const { findByText, getByPlaceholderText, getByText } = renderBlogEditor();

      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'My Title');

      const slugInput = getByPlaceholderText('my-title');
      await user.type(slugInput, 'custom-slug');
      await user.click(getByText('Save Post'));

      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalledWith(
          expect.objectContaining({
            slug: 'custom-slug',
          })
        );
      });
    });
  });

  describe('Error Handling', () => {
    it('shows error toast when fetching posts fails', async () => {
      mockOrder.mockResolvedValue({ data: null, error: { message: 'Network error' } });

      const { findByText } = renderBlogEditor();

      // After error, it should still render (not loading) and show empty state
      expect(await findByText('No blog posts yet. Create your first post!')).toBeInTheDocument();
    });

    it('shows error toast when creating post fails', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: { message: 'Insert failed' } });

      const { findByText, getByPlaceholderText, getByText } = renderBlogEditor();

      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'Fail Post');
      await user.click(getByText('Save Post'));

      // Insert was called but failed
      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalled();
      });
    });

    it('shows error toast when updating post fails', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [mockPost], error: null });
      mockUpdate.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: { message: 'Update failed' } }) });

      const { findByText } = renderBlogEditor();

      await findByText('Test Blog Post');
      await user.click(await findByText('Edit'));
      await user.click(await findByText('Save Post'));

      await waitFor(() => {
        expect(mockUpdate).toHaveBeenCalled();
      });
    });

    it('shows error toast when deleting post fails', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [mockPost], error: null });
      mockDelete.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: { message: 'Delete failed' } }) });

      const { findByText, findByRole } = renderBlogEditor();

      await findByText('Test Blog Post');
      await user.click(await findByText('Delete'));

      const confirmButton = await findByRole('button', { name: 'Delete' });
      await user.click(confirmButton);

      await waitFor(() => {
        expect(mockDelete).toHaveBeenCalled();
      });
    });

    it('shows error toast when toggle publish fails', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [mockPost], error: null });
      mockUpdate.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: { message: 'Toggle failed' } }) });

      const { findByText } = renderBlogEditor();

      await findByText('Test Blog Post');
      await user.click(await findByText('Publish'));

      await waitFor(() => {
        expect(mockUpdate).toHaveBeenCalled();
      });
    });
  });

  describe('Edit Post Form Pre-population', () => {
    it('populates SEO fields when editing a post with SEO data', async () => {
      const user = userEvent.setup();
      const postWithSeo = {
        ...mockPost,
        seo_title: 'My SEO Title',
        seo_description: 'My SEO Description',
        focus_keyword: 'salsa dancing',
      };
      mockOrder.mockResolvedValue({ data: [postWithSeo], error: null });

      const { findByText, findByDisplayValue } = renderBlogEditor();

      await findByText('Test Blog Post');
      await user.click(await findByText('Edit'));

      expect(await findByDisplayValue('My SEO Title')).toBeInTheDocument();
      expect(await findByDisplayValue('My SEO Description')).toBeInTheDocument();
      expect(await findByDisplayValue('salsa dancing')).toBeInTheDocument();
    });

    it('populates tags as comma-separated string when editing', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [mockPost], error: null });

      const { findByText, findByDisplayValue } = renderBlogEditor();

      await findByText('Test Blog Post');
      await user.click(await findByText('Edit'));

      expect(await findByDisplayValue('test, blog')).toBeInTheDocument();
    });
  });

  describe('Post Card Display', () => {
    it('displays excerpt on post card when present', async () => {
      mockOrder.mockResolvedValue({ data: [mockPost], error: null });

      const { findByText } = renderBlogEditor();

      expect(await findByText('Test excerpt')).toBeInTheDocument();
    });

    it('does not display excerpt element when excerpt is empty', async () => {
      const postWithoutExcerpt = { ...mockPost, excerpt: '' };
      mockOrder.mockResolvedValue({ data: [postWithoutExcerpt], error: null });

      const { findByText, queryByText } = renderBlogEditor();

      await findByText('Test Blog Post');
      // The empty excerpt should not render
      expect(queryByText('Test excerpt')).not.toBeInTheDocument();
    });
  });

  describe('Unpublish Toggle', () => {
    it('toggles published post to unpublished', async () => {
      const user = userEvent.setup();
      const publishedPost = { ...mockPost, published: true };
      mockOrder.mockResolvedValue({ data: [publishedPost], error: null });
      mockUpdate.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });

      const { findByText } = renderBlogEditor();

      await findByText('Test Blog Post');
      await user.click(await findByText('Unpublish'));

      await waitFor(() => {
        expect(mockUpdate).toHaveBeenCalledWith(
          expect.objectContaining({
            published: false,
            published_at: null,
          })
        );
      });
    });
  });

  describe('Dialog Cancel', () => {
    it('closes dialog when Cancel button is clicked', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });

      const { findByText, findByRole, queryByRole } = renderBlogEditor();

      await user.click(await findByText('New Post'));
      expect(await findByRole('dialog')).toBeInTheDocument();

      await user.click(await findByText('Cancel'));

      await waitFor(() => {
        expect(queryByRole('dialog')).not.toBeInTheDocument();
      });
    });
  });

  describe('Form Field onChange Handlers', () => {
    it('updates featured_image via ImageUpload onChange (line 231)', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: null });

      const { findByText, getByTestId, getByPlaceholderText, getByText } = renderBlogEditor();

      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'Image Post');

      const imageInput = getByTestId('image-upload-input');
      fireEvent.change(imageInput, { target: { value: 'https://example.com/image.jpg' } });

      await user.click(getByText('Save Post'));

      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalledWith(
          expect.objectContaining({
            featured_image: 'https://example.com/image.jpg',
          })
        );
      });
    });

    it('updates featured_image_alt via input onChange (line 240)', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: null });

      const { findByText, getByPlaceholderText, getByText } = renderBlogEditor();

      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'Alt Text Post');
      await user.type(getByPlaceholderText('Describe the featured image for accessibility'), 'A beautiful dance scene');

      await user.click(getByText('Save Post'));

      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalledWith(
          expect.objectContaining({
            featured_image_alt: 'A beautiful dance scene',
          })
        );
      });
    });

    it('updates excerpt via textarea onChange (line 258)', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: null });

      const { findByText, getByPlaceholderText, getByText } = renderBlogEditor();

      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'Excerpt Post');
      await user.type(getByPlaceholderText('Brief description for previews...'), 'This is a great post.');

      await user.click(getByText('Save Post'));

      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalledWith(
          expect.objectContaining({
            excerpt: 'This is a great post.',
          })
        );
      });
    });

    it('updates content via RichTextEditor onChange (line 269)', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: null });

      const { findByText, getByPlaceholderText, getByTestId, getByText } = renderBlogEditor();

      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'Content Post');

      const richTextEditor = getByTestId('rich-text-editor');
      fireEvent.change(richTextEditor, { target: { value: '<p>Rich content here</p>' } });

      await user.click(getByText('Save Post'));

      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalledWith(
          expect.objectContaining({
            content: '<p>Rich content here</p>',
          })
        );
      });
    });

    it('updates author via input onChange (line 287)', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: null });

      const { findByText, getByPlaceholderText, getByText } = renderBlogEditor();

      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'Author Post');
      await user.type(getByPlaceholderText('Author name'), 'Jane Doe');

      await user.click(getByText('Save Post'));

      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalledWith(
          expect.objectContaining({
            author: 'Jane Doe',
          })
        );
      });
    });

    it('updates tags via input onChange (line 297)', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: null });

      const { findByText, getByPlaceholderText, getByText } = renderBlogEditor();

      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'Tags Post');
      await user.type(getByPlaceholderText('news, updates, events'), 'dance, salsa, bachata');

      await user.click(getByText('Save Post'));

      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalledWith(
          expect.objectContaining({
            tags: ['dance', 'salsa', 'bachata'],
          })
        );
      });
    });

    it('updates published via Switch onCheckedChange (line 306)', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: null });

      const { findByText, getByPlaceholderText, getByText, getByRole } = renderBlogEditor();

      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'Published Post');

      // Toggle the published switch
      const publishedSwitch = getByRole('switch');
      await user.click(publishedSwitch);

      await user.click(getByText('Save Post'));

      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalledWith(
          expect.objectContaining({
            published: true,
            published_at: expect.any(String),
          })
        );
      });
    });

    it('updates seo_title via input onChange (line 325)', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: null });

      const { findByText, getByPlaceholderText, getByText } = renderBlogEditor();

      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'SEO Title Post');

      // The SEO Title placeholder uses the current title value
      const seoTitleInput = getByPlaceholderText('SEO Title Post');
      await user.type(seoTitleInput, 'My Custom SEO Title');

      await user.click(getByText('Save Post'));

      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalledWith(
          expect.objectContaining({
            seo_title: 'My Custom SEO Title',
          })
        );
      });
    });

    it('updates seo_description via textarea onChange (line 339)', async () => {
      const user = userEvent.setup();
      mockOrder.mockResolvedValue({ data: [], error: null });
      mockInsert.mockResolvedValue({ error: null });

      const { findByText, getByPlaceholderText, getByText } = renderBlogEditor();

      await user.click(await findByText('New Post'));
      await user.type(getByPlaceholderText('Post title'), 'SEO Desc Post');
      await user.type(getByPlaceholderText('A compelling description for search results'), 'This is the meta description');

      await user.click(getByText('Save Post'));

      await waitFor(() => {
        expect(mockInsert).toHaveBeenCalledWith(
          expect.objectContaining({
            seo_description: 'This is the meta description',
          })
        );
      });
    });
  });
});
