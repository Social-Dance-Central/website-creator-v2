import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import type { BlogPost as BlogPostType } from "@/types";

// ---------------------------------------------------------------------------
// Supabase mock
// ---------------------------------------------------------------------------
const { mockFrom } = vi.hoisted(() => ({ mockFrom: vi.fn() }));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: vi.fn(() => ({ from: mockFrom })),
}));

import BlogPost from "@/pages/BlogPost";

function makeChainable(resolvedValue: unknown) {
  const b = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue(resolvedValue),
  };
  return b;
}

function wrapWithSlug(slug: string) {
  return render(
    <MemoryRouter initialEntries={[`/blog/${slug}`]}>
      <Routes>
        <Route path="/blog/:slug" element={<BlogPost />} />
      </Routes>
    </MemoryRouter>,
  );
}

const FAKE_POST: BlogPostType = {
  id: "post-1",
  page_id: "page-1",
  title: "Test Blog Post",
  slug: "test-blog-post",
  content: "<p>Hello world</p>",
  excerpt: "A great post",
  published: true,
  published_at: "2024-01-15T00:00:00Z",
  created_at: "2024-01-15T00:00:00Z",
  updated_at: "2024-01-15T00:00:00Z",
  featured_image: null,
  featured_image_alt: null,
  seo_title: null,
  seo_description: null,
  author_name: null,
  author_avatar: null,
  tags: [],
  read_time: null,
} as unknown as BlogPostType;

describe("BlogPost page — loading state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Delay resolution to observe loading state
    mockFrom.mockReturnValue(makeChainable(new Promise(() => { /* never resolves */ })));
  });

  it("renders without crashing while loading", () => {
    const { container } = wrapWithSlug("test-blog-post");
    expect(container.firstChild).not.toBeNull();
  });
});

describe("BlogPost page — post not found", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // pages_v2 query → null page; blog_posts query → null post
    mockFrom.mockReturnValue(makeChainable({ data: null, error: null }));
  });

  it("renders the Post Not Found heading after loading completes", async () => {
    const { findByText } = wrapWithSlug("non-existent");
    const heading = await findByText(/post not found/i);
    expect(heading).toBeTruthy();
  });

  it("renders the Back to Blog button when post is not found", async () => {
    const { findByRole } = wrapWithSlug("non-existent");
    const btn = await findByRole("button", { name: /back to blog/i });
    expect(btn).toBeTruthy();
  });
});

describe("BlogPost page — with page prop (preview mode)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // With pageProp provided, only blog_posts query fires
    mockFrom.mockReturnValue(makeChainable({ data: FAKE_POST as unknown as Record<string, unknown>, error: null }));
  });

  it("renders the post title when a post is found", async () => {
    const { findByText } = render(
      <MemoryRouter initialEntries={["/blog/test-blog-post"]}>
        <Routes>
          <Route
            path="/blog/:slug"
            element={<BlogPost isPreview blogSlug="test-blog-post" />}
          />
        </Routes>
      </MemoryRouter>,
    );
    const title = await findByText(/test blog post/i);
    expect(title).toBeTruthy();
  });
});

describe("BlogPost page — language", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("formats the date in the raw pages_v2 row's default_locale", async () => {
    mockFrom.mockImplementation((table: string) => makeChainable(
      table === "pages_v2"
        ? { data: { id: "page-1", default_locale: "es" }, error: null }
        : { data: { ...FAKE_POST, published_at: "2026-09-26T00:00:00Z" }, error: null },
    ));
    const { findByText } = wrapWithSlug("test-blog-post");
    expect(await findByText("26 de septiembre de 2026")).toBeTruthy();
  });
});
