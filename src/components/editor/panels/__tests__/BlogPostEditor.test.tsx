/**
 * BlogPostEditor tests.
 *
 * Mocks: RichTextEditor, ImageUpload, saveBlogPost, sonner/toast.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BlogPostEditor } from "../BlogPostEditor";
import type { BlogPost } from "@/types";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/RichTextEditor", () => ({
  RichTextEditor: ({ onChange }: { content: string; onChange: (v: string) => void; placeholder?: string; minHeight?: string; pageId?: string }) => (
    <textarea data-testid="rich-text-editor" onChange={(e) => { onChange(e.target.value); }} />
  ),
}));

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ label }: { label?: string; value?: string; onChange: (url: string) => void; pageId?: string }) => (
    <div data-testid={`image-upload-${label ?? "image"}`} />
  ),
}));

const mockSaveBlogPost = vi.fn();
vi.mock("@/lib/supabase/queries", () => ({
  saveBlogPost: (...args: unknown[]) => mockSaveBlogPost(...args),
  fetchBlogPosts: vi.fn().mockResolvedValue([]),
  deleteBlogPost: vi.fn().mockResolvedValue(true),
  getPageOwnerEmail: vi.fn().mockResolvedValue("owner@example.com"),
  transferPageOwnership: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function makePost(overrides: Partial<BlogPost> = {}): BlogPost {
  return {
    id: "post-1",
    page_id: "page-1",
    title: "Existing Post",
    slug: "existing-post",
    content: "<p>Hello</p>",
    excerpt: "An excerpt",
    author: "Admin",
    featured_image: null,
    featured_image_alt: null,
    tags: ["dance", "salsa"],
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

function setup(initialPost?: BlogPost) {
  const onSaved = vi.fn();
  const onBack = vi.fn();
  render(
    <BlogPostEditor
      pageId="page-1"
      initialPost={initialPost}
      onSaved={onSaved}
      onBack={onBack}
    />,
  );
  return { onSaved, onBack };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("BlogPostEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("new post mode", () => {
    it("renders 'New Post' heading when no initialPost provided", () => {
      setup();
      expect(screen.getByText("New Post")).toBeInTheDocument();
    });

    it("renders the Title input empty", () => {
      setup();
      expect(screen.getByPlaceholderText("Post title")).toBeInTheDocument();
    });

    it("disables Save button when title is empty", () => {
      setup();
      expect(screen.getByRole("button", { name: /Save/i })).toBeDisabled();
    });

    it("enables Save button when title is typed", async () => {
      const user = userEvent.setup();
      setup();
      await user.type(screen.getByPlaceholderText("Post title"), "My New Post");
      expect(screen.getByRole("button", { name: /Save/i })).not.toBeDisabled();
    });

    it("calls onBack when back arrow is clicked", async () => {
      const user = userEvent.setup();
      const { onBack } = setup();
      await user.click(screen.getByRole("button", { name: "" })); // ArrowLeft icon button
      expect(onBack).toHaveBeenCalled();
    });
  });

  describe("edit post mode", () => {
    it("renders 'Edit Post' heading when initialPost provided", () => {
      setup(makePost());
      expect(screen.getByText("Edit Post")).toBeInTheDocument();
    });

    it("pre-fills the title input with the existing post title", () => {
      setup(makePost({ title: "My Dance Post" }));
      expect(screen.getByDisplayValue("My Dance Post")).toBeInTheDocument();
    });

    it("pre-fills the slug input", () => {
      setup(makePost({ slug: "my-dance-post" }));
      expect(screen.getByDisplayValue("my-dance-post")).toBeInTheDocument();
    });

    it("pre-fills tags as comma-separated string", () => {
      setup(makePost({ tags: ["dance", "salsa"] }));
      expect(screen.getByDisplayValue("dance, salsa")).toBeInTheDocument();
    });
  });

  describe("form fields", () => {
    it("renders the Featured Image upload widget", () => {
      setup();
      expect(
        screen.getByTestId("image-upload-Featured Image"),
      ).toBeInTheDocument();
    });

    it("renders the Excerpt textarea", () => {
      setup();
      expect(
        screen.getByPlaceholderText(/Brief description for previews/i),
      ).toBeInTheDocument();
    });

    it("renders the Author input", () => {
      setup();
      expect(screen.getByPlaceholderText("Author name")).toBeInTheDocument();
    });

    it("renders the Published toggle switch", () => {
      setup();
      expect(screen.getByRole("switch")).toBeInTheDocument();
    });

    it("renders the SEO Settings section", () => {
      setup();
      expect(screen.getByText("SEO Settings")).toBeInTheDocument();
    });

    it("renders the SEO Title input", () => {
      setup();
      expect(
        screen.getByPlaceholderText(/Custom title for search results/i),
      ).toBeInTheDocument();
    });
  });

  describe("save behaviour", () => {
    it("calls saveBlogPost and then onSaved when Save succeeds", async () => {
      mockSaveBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      const { onSaved } = setup(makePost());
      await user.click(screen.getByRole("button", { name: /Save/i }));
      await waitFor(() => {
        expect(mockSaveBlogPost).toHaveBeenCalled();
        expect(onSaved).toHaveBeenCalled();
      });
    });

    it("does not call onSaved when saveBlogPost returns false", async () => {
      mockSaveBlogPost.mockResolvedValue(false);
      const user = userEvent.setup();
      const { onSaved } = setup(makePost());
      await user.click(screen.getByRole("button", { name: /Save/i }));
      await waitFor(() => {
        expect(mockSaveBlogPost).toHaveBeenCalled();
      });
      expect(onSaved).not.toHaveBeenCalled();
    });

    it("auto-generates a slug from the title when slug is blank", async () => {
      mockSaveBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      const { onSaved } = setup();
      await user.type(screen.getByPlaceholderText("Post title"), "Hello World");
      await user.click(screen.getByRole("button", { name: /Save/i }));
      await waitFor(() => {
        const saved = (onSaved.mock.calls[0] as [BlogPost])[0];
        expect(saved.slug).toBe("hello-world");
      });
    });
  });
});
