import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import BlogSection from "../BlogSection";
import { BlogPostsProvider } from "../../blog/BlogPostsContext";
import { PublicLanguageProvider } from "../../PublicLanguageContext";
import type { Section, BlogPost } from "@/types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function makeSection(contentOverrides: Record<string, unknown> = {}): Section {
  return {
    id: "blog-1",
    type: "blog",
    label: "Blog",
    show: true,
    sort_order: 0,
    layout: "default",
    navigation_mode: "menu",
    background_type: "default",
    content: { ...contentOverrides },
  } as unknown as Section;
}

function makePost(overrides: Partial<BlogPost> = {}): BlogPost {
  return {
    id: overrides.id ?? "post-1",
    slug: overrides.slug ?? "my-post",
    title: overrides.title ?? "My Post",
    excerpt: overrides.excerpt,
    author: overrides.author ?? "Alice",
    published_at: overrides.published_at ?? "2026-07-01T00:00:00Z",
    featured_image: overrides.featured_image,
    featured_image_alt: overrides.featured_image_alt,
    content: overrides.content ?? "",
    published: overrides.published ?? true,
    status: "published",
  } as unknown as BlogPost;
}

const POSTS: BlogPost[] = [
  makePost({ id: "p1", slug: "first", title: "First Post", excerpt: "Excerpt one", author: "Alice" }),
  makePost({ id: "p2", slug: "second", title: "Second Post", author: "Bob" }),
  makePost({ id: "p3", slug: "third", title: "Third Post", author: "Carol" }),
];

describe("BlogSection — site articles", () => {
  it.each(["grid", "list", "featured"])("uses published articles, ordering and count in %s layout", (blogLayout) => {
    const posts = Array.from({ length: 7 }, (_, i) => makePost({
      id: `p${String(i)}`, slug: `article-${String(i)}`, title: `Article ${String(i)}`, published: i !== 6,
      published_at: `2026-07-0${String(i + 1)}T00:00:00Z`,
    }));
    const { getAllByRole, queryByText } = render(<BlogPostsProvider value={posts}>
      <BlogSection section={makeSection({ posts: POSTS, blogLayout, postCount: 5, showViewAll: false })} pageId="page-1" />
    </BlogPostsProvider>);
    expect(getAllByRole("heading", { level: 3 }).map((h) => h.textContent))
      .toEqual(["Article 5", "Article 4", "Article 3", "Article 2", "Article 1"]);
    expect(queryByText("Article 6")).toBeNull();
    expect(queryByText("First Post")).toBeNull();
    expect(getAllByRole("link")[0]).toHaveAttribute("href", "/blog/article-5");
  });

  it("an empty live source overrides stale inline articles", () => {
    const { queryByText, getByText } = render(<BlogPostsProvider value={[]}>
      <BlogSection section={makeSection({ posts: POSTS })} pageId="page-1" />
    </BlogPostsProvider>);
    expect(queryByText("First Post")).toBeNull();
    expect(getByText("No posts published yet.")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Tests — empty state
// ---------------------------------------------------------------------------
describe("BlogSection — empty state", () => {
  it("renders the empty state when posts array is absent", () => {
    const { getByText } = render(
      <BlogSection section={makeSection()} pageId="page-1" />,
    );
    expect(getByText("No posts published yet.")).toBeTruthy();
  });

  it("renders the empty state when posts is an empty array", () => {
    const { getByText } = render(
      <BlogSection section={makeSection({ posts: [] })} pageId="page-1" />,
    );
    expect(getByText("No posts published yet.")).toBeTruthy();
  });

  it("renders the section title in the empty state", () => {
    const { getByText } = render(
      <BlogSection
        section={makeSection({ title: "News", posts: [] })}
        pageId="page-1"
      />,
    );
    expect(getByText("News")).toBeTruthy();
  });

  it("falls back to 'Latest Posts' as the title when none is set", () => {
    const { getByText } = render(
      <BlogSection section={makeSection({ posts: [] })} pageId="page-1" />,
    );
    expect(getByText("Latest Posts")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — grid layout (default)
// ---------------------------------------------------------------------------
describe("BlogSection — grid layout", () => {
  it("renders a card for each post in the default grid layout", () => {
    const { getAllByRole } = render(
      <BlogSection
        section={makeSection({ posts: POSTS, blogLayout: "grid" })}
        pageId="page-1"
      />,
    );
    const headings = getAllByRole("heading", { level: 3 });
    expect(headings).toHaveLength(3);
  });

  it("renders the post title in each card", () => {
    const { getByText } = render(
      <BlogSection
        section={makeSection({ posts: POSTS, blogLayout: "grid" })}
        pageId="page-1"
      />,
    );
    expect(getByText("First Post")).toBeTruthy();
  });

  it("renders the author name on each post card", () => {
    const { getByText } = render(
      <BlogSection
        section={makeSection({ posts: POSTS, blogLayout: "grid" })}
        pageId="page-1"
      />,
    );
    expect(getByText(/Alice/)).toBeTruthy();
  });

  it("renders the post excerpt when provided", () => {
    const { getByText } = render(
      <BlogSection
        section={makeSection({ posts: POSTS, blogLayout: "grid" })}
        pageId="page-1"
      />,
    );
    expect(getByText("Excerpt one")).toBeTruthy();
  });

  it("renders a featured image when the post has one", () => {
    const posts = [makePost({ featured_image: "https://example.com/img.jpg", featured_image_alt: "My img" })];
    const { getByRole } = render(
      <BlogSection
        section={makeSection({ posts, blogLayout: "grid" })}
        pageId="page-1"
      />,
    );
    expect(getByRole("img", { name: "My img" })).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — list layout
// ---------------------------------------------------------------------------
describe("BlogSection — list layout", () => {
  it("renders all posts in list layout", () => {
    const { getAllByRole } = render(
      <BlogSection
        section={makeSection({ posts: POSTS, blogLayout: "list" })}
        pageId="page-1"
      />,
    );
    const headings = getAllByRole("heading", { level: 3 });
    expect(headings).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// Tests — featured layout
// ---------------------------------------------------------------------------
describe("BlogSection — featured layout", () => {
  it("renders all posts in featured layout when there are 3 or more posts", () => {
    const { getAllByRole } = render(
      <BlogSection
        section={makeSection({ posts: POSTS, blogLayout: "featured" })}
        pageId="page-1"
      />,
    );
    // Featured layout: first card + 2 sidebar cards = 3 headings
    const headings = getAllByRole("heading", { level: 3 });
    expect(headings).toHaveLength(3);
  });

  it("falls back to grid layout when fewer than 3 posts in featured mode", () => {
    const twoPosts = POSTS.slice(0, 2);
    const { getAllByRole } = render(
      <BlogSection
        section={makeSection({ posts: twoPosts, blogLayout: "featured" })}
        pageId="page-1"
      />,
    );
    const headings = getAllByRole("heading", { level: 3 });
    expect(headings).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Tests — View All button
// ---------------------------------------------------------------------------
describe("BlogSection — View All button", () => {
  it("renders the View All button in non-preview mode when showViewAll is true", () => {
    const { getByRole } = render(
      <BlogSection
        section={makeSection({ posts: POSTS, showViewAll: true })}
        pageId="page-1"
        isPreview={false}
      />,
    );
    expect(getByRole("link", { name: /view all/i })).toBeTruthy();
  });

  it("does NOT render the View All button in preview mode", () => {
    const { queryByRole } = render(
      <BlogSection
        section={makeSection({ posts: POSTS, showViewAll: true })}
        pageId="page-1"
        isPreview={true}
      />,
    );
    expect(queryByRole("link", { name: /view all/i })).toBeNull();
  });

  it("does NOT render the View All button when showViewAll is false", () => {
    const { queryByRole } = render(
      <BlogSection
        section={makeSection({ posts: POSTS, showViewAll: false })}
        pageId="page-1"
        isPreview={false}
      />,
    );
    expect(queryByRole("link", { name: /view all/i })).toBeNull();
  });

  it("calls onBlogNavigate with 'blog' when View All is clicked", () => {
    const onBlogNavigate = vi.fn();
    const { getByRole } = render(
      <BlogSection
        section={makeSection({ posts: POSTS, showViewAll: true })}
        pageId="page-1"
        isPreview={false}
        onBlogNavigate={onBlogNavigate}
      />,
    );
    fireEvent.click(getByRole("link", { name: /view all/i }));
    expect(onBlogNavigate).toHaveBeenCalledWith("blog");
  });
});

// ---------------------------------------------------------------------------
// Tests — non-preview click navigation
// ---------------------------------------------------------------------------
describe("BlogSection — post navigation", () => {
  it("calls onBlogNavigate with the post slug when a card is clicked in non-preview mode", () => {
    const onBlogNavigate = vi.fn();
    const { getAllByRole } = render(
      <BlogSection
        section={makeSection({ posts: POSTS, blogLayout: "grid" })}
        pageId="page-1"
        isPreview={false}
        onBlogNavigate={onBlogNavigate}
      />,
    );
    // Click the first card heading's parent Card element
    const headings = getAllByRole("heading", { level: 3 });
    fireEvent.click(headings[0]!.closest("[class*='overflow-hidden']")!);
    expect(onBlogNavigate).toHaveBeenCalledWith("first");
  });

  it("does NOT call onBlogNavigate when a card is clicked in preview mode", () => {
    const onBlogNavigate = vi.fn();
    const { getAllByRole } = render(
      <BlogSection
        section={makeSection({ posts: POSTS, blogLayout: "grid" })}
        pageId="page-1"
        isPreview={true}
        onBlogNavigate={onBlogNavigate}
      />,
    );
    const headings = getAllByRole("heading", { level: 3 });
    fireEvent.click(headings[0]!.closest("[class*='overflow-hidden']")!);
    expect(onBlogNavigate).not.toHaveBeenCalled();
  });
});

describe("BlogSection — order + language", () => {
  it("orders by publish date", () => {
    const posts = [
      makePost({ id: "a", slug: "older", title: "Older", published_at: "2026-05-25T00:00:00Z" }),
      makePost({ id: "c", slug: "newer", title: "Newer", published_at: "2026-09-26T00:00:00Z" }),
    ];
    const { getAllByRole } = render(
      <BlogPostsProvider value={posts}>
        <BlogSection section={makeSection({ blogLayout: "list" })} pageId="p" />
      </BlogPostsProvider>,
    );
    const hrefs = getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs.indexOf("/blog/newer")).toBeLessThan(hrefs.indexOf("/blog/older"));
  });

  it("formats post dates in the site language", () => {
    const { getByText } = render(
      <PublicLanguageProvider value="es">
        <BlogPostsProvider value={[makePost({ published_at: "2026-09-26T00:00:00Z" })]}>
          <BlogSection section={makeSection({ blogLayout: "list" })} pageId="p" />
        </BlogPostsProvider>
      </PublicLanguageProvider>,
    );
    expect(getByText(/26 sept 2026/)).toBeInTheDocument();
  });
});

describe("BlogSection — heading + UI strings", () => {
  it("renders no heading at all when the title is deliberately blank", () => {
    const { container } = render(
      <BlogPostsProvider value={[makePost()]}>
        <BlogSection section={makeSection({ title: "" })} pageId="p" />
      </BlogPostsProvider>,
    );
    expect(container.querySelector("h2")).toBeNull();
  });

  it("translates the default title and the View All link to the site language", () => {
    const { getByText, getByRole } = render(
      <PublicLanguageProvider value="es">
        <BlogPostsProvider value={[makePost()]}>
          <BlogSection section={makeSection()} pageId="p" />
        </BlogPostsProvider>
      </PublicLanguageProvider>,
    );
    expect(getByRole("heading", { level: 2 }).textContent).toBe("Últimas entradas");
    expect(getByText("Ver todo")).toBeInTheDocument();
  });

  it("translates the empty state", () => {
    const { getByText } = render(
      <PublicLanguageProvider value="es">
        <BlogPostsProvider value={[]}>
          <BlogSection section={makeSection()} pageId="p" />
        </BlogPostsProvider>
      </PublicLanguageProvider>,
    );
    expect(getByText("Todavía no hay entradas publicadas.")).toBeInTheDocument();
  });

  it("keeps a custom title as written", () => {
    const { getByRole } = render(
      <BlogPostsProvider value={[makePost()]}>
        <BlogSection section={makeSection({ title: "Del blog" })} pageId="p" />
      </BlogPostsProvider>,
    );
    expect(getByRole("heading", { level: 2 }).textContent).toBe("Del blog");
  });
});
