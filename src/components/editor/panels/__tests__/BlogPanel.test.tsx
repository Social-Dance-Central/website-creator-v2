/**
 * BlogPanel tests (redesigned ObjectRow-list → detail UI).
 *
 * The list now renders each post as a shared <ObjectRow> (title · "tags · date" meta ·
 * LIVE/DRAFT badge · kebab menu); selecting a row opens an in-panel detail with a
 * <PanelList> of flat groups (Post · Featured image · Meta · SEO). Publish/Unpublish and
 * Delete moved into the row's kebab menu. The heavy leaf editors (RichTextEditor,
 * ImageUpload) are mocked so the panel's list/detail structure + store wiring can be
 * asserted in jsdom.
 *
 * Mocks: fetchBlogPosts, deleteBlogPost, saveBlogPost, RichTextEditor, ImageUpload,
 * sonner/toast.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { queryClient } from "@/lib/query-client";
import { BlogPanel } from "../BlogPanel";
import { toast } from "sonner";
import { useUIStore } from "@/store/ui-store";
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

// The detail view now renders these leaf editors directly (they used to live behind
// the separate BlogPostEditor). Mock them to keep jsdom light.
vi.mock("@/components/editor/shared/RichTextEditor", () => ({
  RichTextEditor: ({ onChange }: { onChange: (v: string) => void }) => (
    <textarea data-testid="rich-text-editor" onChange={(e) => { onChange(e.target.value); }} />
  ),
}));

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ label }: { label?: string }) => (
    <div data-testid={`image-upload-${label ?? "image"}`} />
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

/** Open the kebab menu on the (single) post row. */
async function openRowMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Actions" }));
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("BlogPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
    mockFetchBlogPosts.mockResolvedValue([]);
    useUIStore.setState({ blogChangedSincePublish: false });
    // PanelList persists its open group to localStorage under `editor:panel:*`; clear
    // it so a group left open by one test can't affect the next.
    try {
      localStorage.clear();
    } catch {
      /* localStorage unavailable in this env */
    }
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
    it("renders a row for each fetched post", async () => {
      mockFetchBlogPosts.mockResolvedValue([
        makePost({ id: "p1", title: "Post One" }),
        makePost({ id: "p2", title: "Post Two" }),
      ]);
      render(<BlogPanel pageId="page-1" />);
      expect(await screen.findByText("Post One")).toBeInTheDocument();
      expect(screen.getByText("Post Two")).toBeInTheDocument();
    });

    // Old UI showed a "Draft" text badge; new UI shows a "DRAFT" ObjectRow badge that
    // reflects the same `published` field.
    it("shows a DRAFT badge for unpublished posts", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ published: false })]);
      render(<BlogPanel pageId="page-1" />);
      expect(await screen.findByText("DRAFT")).toBeInTheDocument();
    });

    // Old UI showed a "Published" text badge; new UI shows a "LIVE" ObjectRow badge.
    it("shows a LIVE badge for published posts", async () => {
      mockFetchBlogPosts.mockResolvedValue([
        makePost({ published: true, published_at: "2026-01-01T00:00:00Z" }),
      ]);
      render(<BlogPanel pageId="page-1" />);
      expect(await screen.findByText("LIVE")).toBeInTheDocument();
    });

    // The slug is no longer surfaced in the list row; it now lives in the detail's Post
    // group. Re-housed: open the post and assert the slug input value.
    it("exposes the slug in the detail Post group", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ slug: "my-post" })]);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByText("Hello World"));
      // The Post group starts collapsed; open it before its fields exist in the DOM.
      await user.click(screen.getByText("Post"));
      expect(screen.getByDisplayValue("my-post")).toBeInTheDocument();
    });

    // The excerpt is no longer shown in the list row; re-housed to the detail Post group.
    it("exposes the excerpt in the detail Post group", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ excerpt: "Short summary" })]);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByText("Hello World"));
      await user.click(screen.getByText("Post"));
      expect(screen.getByDisplayValue("Short summary")).toBeInTheDocument();
    });

    it("shows the post's tags and date in the row meta", async () => {
      mockFetchBlogPosts.mockResolvedValue([
        makePost({ tags: ["news", "updates"], published_at: null, updated_at: "2026-03-04T00:00:00Z" }),
      ]);
      render(<BlogPanel pageId="page-1" />);
      // "news, updates · Mar 4, 2026" — assert the tag portion is present.
      expect(await screen.findByText(/news, updates ·/)).toBeInTheDocument();
    });
  });

  describe("opening the detail view", () => {
    it("opens the detail view when New Post is clicked", async () => {
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByRole("button", { name: /New Post/i }));
      expect(screen.getByRole("button", { name: /All posts/i })).toBeInTheDocument();
    });

    it("opens the detail view when a post row is clicked", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost()]);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByText("Hello World"));
      // Post group starts collapsed; open it before its title field is pre-filled.
      await user.click(screen.getByText("Post"));
      expect(screen.getByDisplayValue("Hello World")).toBeInTheDocument();
    });

    it("returns to the post list when the back link is clicked", async () => {
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByRole("button", { name: /New Post/i }));
      await user.click(screen.getByRole("button", { name: /All posts/i }));
      expect(await screen.findByText("Blog Posts")).toBeInTheDocument();
    });
  });

  describe("save post callback", () => {
    it("adds a new post to the list when a new post is saved", async () => {
      mockFetchBlogPosts.mockResolvedValue([]);
      mockSaveBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByRole("button", { name: /New Post/i }));
      // Post group starts collapsed; open it before the title field exists in the DOM.
      await user.click(screen.getByText("Post"));
      await user.type(screen.getByPlaceholderText("Post title"), "Saved Post");
      await user.click(screen.getByRole("button", { name: "Save" }));
      // Navigates back to the list showing the newly saved post.
      expect(await screen.findByText("Saved Post")).toBeInTheDocument();
      await waitFor(() => {
        expect(mockSaveBlogPost).toHaveBeenCalledWith(
          expect.objectContaining({ title: "Saved Post" }),
        );
      });
    });
  });

  describe("auto slug", () => {
    it("derives an accent-folded slug from the title (Año nuevo -> ano-nuevo)", async () => {
      mockFetchBlogPosts.mockResolvedValue([]);
      mockSaveBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByRole("button", { name: /New Post/i }));
      await user.click(screen.getByText("Post"));
      await user.type(screen.getByPlaceholderText("Post title"), "Año nuevo");
      expect(screen.getByPlaceholderText("ano-nuevo")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => {
        expect(mockSaveBlogPost).toHaveBeenCalledWith(expect.objectContaining({ slug: "ano-nuevo" }));
      });
    });
  });

  describe("scheduling", () => {
    it("shows a SCHEDULED badge for a published post dated in the future", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ published: true, published_at: "2099-01-01T00:00:00Z" })]);
      render(<BlogPanel pageId="page-1" />);
      expect(await screen.findByText("SCHEDULED")).toBeInTheDocument();
      expect(screen.queryByText("LIVE")).not.toBeInTheDocument();
    });

    it("saves a future publish date and asks to publish the site", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ published: true, published_at: "2026-01-01T00:00:00Z" })]);
      mockSaveBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      expect(screen.queryByTestId("blog-publish-needed")).not.toBeInTheDocument();
      await user.click(await screen.findByText("Hello World"));

      fireEvent.change(screen.getByLabelText("Publish date"), { target: { value: "2099-03-01T10:30" } });
      expect(screen.getByText("Scheduled")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => { expect(mockSaveBlogPost).toHaveBeenCalled(); });
      const saved = mockSaveBlogPost.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(saved.published_at).toBe(new Date("2099-03-01T10:30").toISOString());
      expect(toast.success).toHaveBeenCalledWith("Post scheduled", {
        description: "Publish your site to apply blog changes.",
      });
      // Back on the list: the post is scheduled and the site needs a publish.
      expect(await screen.findByText("SCHEDULED")).toBeInTheDocument();
      expect(screen.getByTestId("blog-publish-needed")).toHaveTextContent("Publish your site to apply blog changes");
    });

    it("publishes now when the date field is emptied", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ published: true, published_at: "2099-01-01T00:00:00Z" })]);
      mockSaveBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByText("Hello World"));
      fireEvent.change(screen.getByLabelText("Publish date"), { target: { value: "" } });
      const before = Date.now();
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => { expect(mockSaveBlogPost).toHaveBeenCalled(); });
      const saved = mockSaveBlogPost.mock.calls[0]?.[0] as { published_at: string };
      expect(Date.parse(saved.published_at)).toBeGreaterThanOrEqual(before - 1000);
      expect(Date.parse(saved.published_at)).toBeLessThan(Date.parse("2099-01-01T00:00:00Z"));
    });

    it("hides the publish date for a draft", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ published: false })]);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByText("Hello World"));
      expect(screen.queryByLabelText("Publish date")).not.toBeInTheDocument();
    });
  });

  describe("call to action", () => {
    it("saves the CTA switch + fields", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ published: true, published_at: "2026-01-01T00:00:00Z" })]);
      mockSaveBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByText("Hello World"));

      await user.click(screen.getByText("Call to action"));
      await user.click(screen.getByRole("switch", { name: "Show call-to-action button" }));
      await user.type(screen.getByLabelText("Button text"), "Quiero saber más");
      await user.type(screen.getByLabelText("Button link"), "/clinica-ando-online/");
      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => {
        expect(mockSaveBlogPost).toHaveBeenCalledWith(expect.objectContaining({
          published: true,
          published_at: "2026-01-01T00:00:00Z",
          cta_enabled: true,
          cta_text: "Quiero saber más",
          cta_url: "/clinica-ando-online/",
        }));
      });
    });

    it("keeps the first publish date and omits unused CTA fields", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ published: true, published_at: "2026-01-01T00:00:00Z" })]);
      mockSaveBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await user.click(await screen.findByText("Hello World"));
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => { expect(mockSaveBlogPost).toHaveBeenCalled(); });
      const saved = mockSaveBlogPost.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(saved.published_at).toBe("2026-01-01T00:00:00Z");
      expect("cta_enabled" in saved).toBe(false);
      expect("cta_text" in saved).toBe(false);
      expect("cta_url" in saved).toBe(false);
    });
  });

  describe("delete post", () => {
    it("shows a delete confirmation dialog when Delete is chosen from the row menu", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ title: "My Post" })]);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await screen.findByText("My Post");
      await openRowMenu(user);
      await user.click(await screen.findByRole("button", { name: /^Delete$/ }));
      expect(await screen.findByText(/Delete Post\?/i)).toBeInTheDocument();
    });

    it("calls deleteBlogPost and removes the post when confirmed", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ id: "post-1" })]);
      mockDeleteBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await screen.findByText("Hello World");
      await openRowMenu(user);
      // The kebab "Delete" menu item opens the confirmation dialog.
      await user.click(await screen.findByRole("button", { name: /^Delete$/ }));
      // The dialog's "Delete" action confirms.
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
    it("calls saveBlogPost with published=true when Publish is chosen", async () => {
      mockFetchBlogPosts.mockResolvedValue([makePost({ published: false })]);
      mockSaveBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await screen.findByText("Hello World");
      await openRowMenu(user);
      await user.click(await screen.findByRole("button", { name: /^Publish$/ }));
      await waitFor(() => {
        expect(mockSaveBlogPost).toHaveBeenCalledWith(
          expect.objectContaining({ published: true }),
        );
      });
    });

    it("calls saveBlogPost with published=false when Unpublish is chosen", async () => {
      mockFetchBlogPosts.mockResolvedValue([
        makePost({ published: true, published_at: "2026-01-01T00:00:00Z" }),
      ]);
      mockSaveBlogPost.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<BlogPanel pageId="page-1" />);
      await screen.findByText("Hello World");
      await openRowMenu(user);
      await user.click(await screen.findByRole("button", { name: /^Unpublish$/ }));
      await waitFor(() => {
        expect(mockSaveBlogPost).toHaveBeenCalledWith(
          expect.objectContaining({ published: false }),
        );
      });
    });
  });
});
