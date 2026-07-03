/**
 * BlogPanel tests.
 *
 * Mocks: fetchBlogPosts, deleteBlogPost, saveBlogPost, BlogPostEditor,
 * ImageUpload (used inside BlogPostEditor), RichTextEditor, sonner/toast.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BlogPanel } from "../BlogPanel";
import type { BlogPost } from "@/types";

// ── Mocks ──────────────────────────────────────────────────────────────────

const mockFetchBlogPosts = vi.fn();
const mockDeleteBlogPost = vi.fn();
const mockSaveBlogPost = vi.fn();

vi.mock("@/lib/supabase/queries", () => ({
  fetchBlogPosts: (...args: unknown[]) => mockFetchBlogPosts(...args),
  deleteBlogPost: (...args: unknown[]) => mockDeleteBlogPost(...args),
  saveBlogPost: (...args: unknown[]) => mockSaveBlogPost(...args),
  // other queries used elsewhere
  getPageOwnerEmail: vi.fn().mockResolvedValue("owner@example.com"),
  transferPageOwnership: vi.fn(),
}));

// Mock BlogPostEditor to avoid pulling in RichTextEditor / ImageUpload
vi.mock("../BlogPostEditor", () => ({
  BlogPostEditor: ({
    onBack,
    onSaved,
  }: {
    pageId: string;
    initialPost?: BlogPost;
    onBack: () => void;
    onSaved: (post: BlogPost) => void;
  }) => (
    <div data-testid="blog-post-editor">
      <button onClick={onBack}>Back</button>
      <button
        onClick={() => {
          onSaved({
            id: "saved-1",
            page_id: "page-1",
            title: "Saved Post",
            slug: "saved-post",
            content: "",
            excerpt: "",
            author: "",
            featured_image: null,
            featured_image_alt: null,
            tags: [],
            published: false,
            published_at: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            seo_title: null,
            seo_description: null,
            focus_keyword: null,
          });
        }}
      >
        Save Post
      </button>
    </div>
  ),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function makePost(overrides: Partial<BlogPost> = {}): BlogPost {
  return {
    id: "post-1",
    page_id: "page-1",
    title: "Hello World",
    slug: "hello-world",
    content: "<p>Content</p>",
    excerpt: "An excerpt",
    author: "Admin",
    featured_image: null,
    featured_image_alt: null,
    tags: ["news"],
    published: false,
    published_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    seo_title: null,
    seo_description: null,
    focus_keyword: null,
    ...overrides,
  };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("BlogPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchBlogPosts.mockResolvedValue([]);
  });

  describe("loading state", () => {
    it("shows a loading spinner while fetching posts", () => {
      // Never resolves during this test
      mockFetchBlogPosts.mockReturnValue(new Promise(() => undefined));
      render(<BlogPanel pageId="page-1" />);
      // Spinner uses animate-spin class; check via container
      expect(document.querySelector(".animate-spin")).toBeInTheDocument();
    });
  });

  describe("empty state", () => {
    it("shows 'No posts yet' message when there are no posts", async () => {
      mockFetchBlogPosts.mockResolvedValue([]);
      render(<BlogPanel pageId="page-1" />);
      expect(await screen.findByText(/No posts yet/i)).toBeInTheDocument();
    });

    it("shows the Blog Posts heading", async () => {
      render(<BlogPanel pageId="page-1" />);
      expect(await screen.findByText("Blog Posts")).toBeInTheDocument();
    });

    it("shows the New Post button", async () => {
      render(<BlogPanel pageId="page-1" />);
      expect(
        await screen.findByRole("button", { name: /New Post/i }),
      ).toBeInTheDocument();
    });
  });

  describe("posts list", () => {
    it("renders a card for each fetched post", async () => {
      mockFetchBlogPosts.mockResolvedValue([
        makePost({ id: "p1", title: "Post One" }),
        makePost({ id: "p2", title: "Post Two" }),
      ]);
      render(<BlogPanel pageId="page-1" />);
      expect(await screen.findByText("Post One")).toBeInTheDocument();
      expect(screen.getByText("Post Two")).toBeInTheDocument();
    });

    it("shows Draft badge for unpublished posts", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ published: false })]);
      render(<BlogPanel pageId="page-1" />);
      expect(await screen.findByText("Draft")).toBeInTheDocument();
    });

    it("shows Published badge for published posts", async () => {
      mockFetchBlogPosts.mockResolvedValue([
        makePost({ published: true, published_at: "2026-01-01T00:00:00Z" }),
      ]);
      render(<BlogPanel pageId="page-1" />);
      expect(await screen.findByText("Published")).toBeInTheDocument();
    });

    it("shows the slug with /blog/ prefix", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ slug: "my-post" })]);
      render(<BlogPanel pageId="page-1" />);
      expect(await screen.findByText("/blog/my-post")).toBeInTheDocument();
    });

    it("shows the excerpt when present", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ excerpt: "Short summary" })]);
      render(<BlogPanel pageId="page-1" />);
      expect(await screen.findByText("Short summary")).toBeInTheDocument();
    });
  });

  describe("opening post editor", () => {
    it("shows BlogPostEditor when New Post is clicked", async () => {
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByRole("button", { name: /New Post/i }));
      expect(screen.getByTestId("blog-post-editor")).toBeInTheDocument();
    });

    it("shows BlogPostEditor when Edit is clicked", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost()]);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByRole("button", { name: /Edit/i }));
      expect(screen.getByTestId("blog-post-editor")).toBeInTheDocument();
    });

    it("returns to post list when Back is clicked in editor", async () => {
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByRole("button", { name: /New Post/i }));
      await user.click(screen.getByRole("button", { name: /Back/i }));
      expect(await screen.findByText("Blog Posts")).toBeInTheDocument();
    });
  });

  describe("save post callback", () => {
    it("adds a new post to the list when onSaved is called with an unknown id", async () => {
      mockFetchBlogPosts.mockResolvedValue([]);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByRole("button", { name: /New Post/i }));
      await user.click(screen.getByRole("button", { name: /Save Post/i }));
      // Should navigate back to list showing the saved post
      expect(await screen.findByText("Saved Post")).toBeInTheDocument();
    });
  });

  describe("delete post", () => {
    it("shows a delete confirmation dialog when Delete is clicked", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ title: "My Post" })]);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByRole("button", { name: /Delete/i }));
      expect(await screen.findByText(/Delete Post\?/i)).toBeInTheDocument();
    });

    it("calls deleteBlogPost and removes post from list when confirmed", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ id: "post-1" })]);
      mockDeleteBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByRole("button", { name: /Delete/i }));
      await user.click(await screen.findByRole("button", { name: /^Delete$/ }));
      await waitFor(() => {
        expect(mockDeleteBlogPost).toHaveBeenCalledWith("post-1");
      });
      await waitFor(() => {
        expect(screen.queryByText("Hello World")).not.toBeInTheDocument();
      });
    });
  });

  describe("toggle publish", () => {
    it("calls saveBlogPost with published=true when Publish is clicked", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ published: false })]);
      mockSaveBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByRole("button", { name: /Publish/i }));
      await waitFor(() => {
        expect(mockSaveBlogPost).toHaveBeenCalledWith(
          expect.objectContaining({ published: true }),
        );
      });
    });

    it("calls saveBlogPost with published=false when Unpublish is clicked", async () => {
      mockFetchBlogPosts.mockResolvedValue([
        makePost({ published: true, published_at: "2026-01-01T00:00:00Z" }),
      ]);
      mockSaveBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByRole("button", { name: /Unpublish/i }));
      await waitFor(() => {
        expect(mockSaveBlogPost).toHaveBeenCalledWith(
          expect.objectContaining({ published: false }),
        );
      });
    });
  });
});
