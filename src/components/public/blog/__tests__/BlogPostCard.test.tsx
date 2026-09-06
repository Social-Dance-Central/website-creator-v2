import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { BlogPostCard, BlogPostListCard } from "@/components/public/blog/BlogPostCard";
import { MemoryRouter } from "react-router";
import type { BlogPost } from "@/types";

// ── Helpers ───────────────────────────────────────────────────────────────

const formatDate = (d: string | null) => (d ? d.slice(0, 10) : "");

function makePost(overrides: Partial<BlogPost> = {}): BlogPost {
  return {
    id: "post-1",
    page_id: "page-1",
    slug: "my-post",
    title: "My Test Post",
    excerpt: "A short excerpt",
    content: "",
    tags: [],
    published_at: "2026-06-01T00:00:00.000Z",
    author: "Alice",
    featured_image: null,
    featured_image_alt: null,
    sort_order: 0,
    ...overrides,
  } as unknown as BlogPost;
}

// ── BlogPostCard tests ─────────────────────────────────────────────────────

describe("BlogPostCard — no slug (inert wrapper)", () => {
  it("renders a plain div wrapper when slug is absent", () => {
    const post = makePost({ slug: "" });
    const { container } = render(
      <MemoryRouter>
        <BlogPostCard post={post} formatDate={formatDate} />
      </MemoryRouter>,
    );
    expect(container.querySelector("a")).toBeNull();
    expect(container.querySelector("div.group")).toBeTruthy();
  });
});

describe("BlogPostCard — published site (not preview)", () => {
  it("renders a react-router Link to /blog/<slug>", () => {
    const post = makePost({ slug: "my-post" });
    const { container } = render(
      <MemoryRouter>
        <BlogPostCard post={post} formatDate={formatDate} />
      </MemoryRouter>,
    );
    const link = container.querySelector("a");
    expect(link?.getAttribute("href")).toBe("/blog/my-post");
  });

  it("renders the post title", () => {
    const post = makePost({ title: "Dance Event 2026" });
    const { getByText } = render(
      <MemoryRouter>
        <BlogPostCard post={post} formatDate={formatDate} />
      </MemoryRouter>,
    );
    expect(getByText("Dance Event 2026")).toBeTruthy();
  });

  it("renders the excerpt when provided", () => {
    const post = makePost({ excerpt: "Come join us!" });
    const { getByText } = render(
      <MemoryRouter>
        <BlogPostCard post={post} formatDate={formatDate} />
      </MemoryRouter>,
    );
    expect(getByText("Come join us!")).toBeTruthy();
  });

  it("renders up to 3 tags as badges", () => {
    const post = makePost({ tags: ["salsa", "bachata", "kizomba", "tango"] });
    const { getByText, queryByText } = render(
      <MemoryRouter>
        <BlogPostCard post={post} formatDate={formatDate} />
      </MemoryRouter>,
    );
    expect(getByText("salsa")).toBeTruthy();
    expect(getByText("bachata")).toBeTruthy();
    expect(getByText("kizomba")).toBeTruthy();
    // 4th tag is truncated
    expect(queryByText("tango")).toBeNull();
  });

  it("does not crash when tags is null/absent (unvalidated Supabase row)", () => {
    // Public blog pages cast raw rows to BlogPost[] without schema validation,
    // so a legacy row with a null/missing tags column can reach the component.
    const post = makePost({ tags: null as unknown as string[] });
    expect(() =>
      render(
        <MemoryRouter>
          <BlogPostCard post={post} formatDate={formatDate} />
        </MemoryRouter>,
      ),
    ).not.toThrow();
  });

  it("renders the formatted publish date", () => {
    const post = makePost({ published_at: "2026-06-15T00:00:00.000Z" });
    const { getByText } = render(
      <MemoryRouter>
        <BlogPostCard post={post} formatDate={formatDate} />
      </MemoryRouter>,
    );
    expect(getByText("2026-06-15")).toBeTruthy();
  });

  it("renders the author when provided", () => {
    const post = makePost({ author: "Bob" });
    const { getByText } = render(
      <MemoryRouter>
        <BlogPostCard post={post} formatDate={formatDate} />
      </MemoryRouter>,
    );
    expect(getByText("Bob")).toBeTruthy();
  });

  it("renders the featured image when provided", () => {
    const post = makePost({ featured_image: "https://cdn.example.com/img.jpg" });
    const { container } = render(
      <MemoryRouter>
        <BlogPostCard post={post} formatDate={formatDate} />
      </MemoryRouter>,
    );
    const img = container.querySelector("img");
    expect(img?.getAttribute("src")).toBe("https://cdn.example.com/img.jpg");
  });
});

describe("BlogPostCard — preview mode with onBlogNavigate", () => {
  it("renders a div wrapper with role=button and calls onBlogNavigate on click", () => {
    const onBlogNavigate = vi.fn();
    const post = makePost({ slug: "my-post" });
    const { getByRole } = render(
      <MemoryRouter>
        <BlogPostCard
          post={post}
          formatDate={formatDate}
          isPreview
          onBlogNavigate={onBlogNavigate}
        />
      </MemoryRouter>,
    );
    const btn = getByRole("button");
    fireEvent.click(btn);
    expect(onBlogNavigate).toHaveBeenCalledWith("my-post");
  });

  it("calls onBlogNavigate on Enter keydown in preview mode", () => {
    const onBlogNavigate = vi.fn();
    const post = makePost({ slug: "my-post" });
    const { getByRole } = render(
      <MemoryRouter>
        <BlogPostCard
          post={post}
          formatDate={formatDate}
          isPreview
          onBlogNavigate={onBlogNavigate}
        />
      </MemoryRouter>,
    );
    fireEvent.keyDown(getByRole("button"), { key: "Enter" });
    expect(onBlogNavigate).toHaveBeenCalledWith("my-post");
  });

  it("renders an <a> with target=_blank when isPreview is true and no onBlogNavigate", () => {
    const post = makePost({ slug: "my-post" });
    const { container } = render(
      <MemoryRouter>
        <BlogPostCard post={post} formatDate={formatDate} isPreview />
      </MemoryRouter>,
    );
    const link = container.querySelector("a");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("href")).toBe("/blog/my-post");
  });
});

describe("BlogPostCard — custom onClick", () => {
  it("calls onClick and wraps in a div with cursor-pointer when onClick is provided", () => {
    const onClick = vi.fn();
    const post = makePost({ slug: "my-post" });
    const { container } = render(
      <MemoryRouter>
        <BlogPostCard post={post} formatDate={formatDate} onClick={onClick} />
      </MemoryRouter>,
    );
    const wrapper = container.querySelector(".cursor-pointer");
    expect(wrapper).toBeTruthy();
    fireEvent.click(wrapper!);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

// ── BlogPostListCard tests ─────────────────────────────────────────────────

describe("BlogPostListCard — published site", () => {
  it("renders a Link to /blog/<slug>", () => {
    const post = makePost({ slug: "list-post" });
    const { container } = render(
      <MemoryRouter>
        <BlogPostListCard post={post} formatDate={formatDate} />
      </MemoryRouter>,
    );
    const link = container.querySelector("a");
    expect(link?.getAttribute("href")).toBe("/blog/list-post");
  });

  it("renders a plain div when slug is empty", () => {
    const post = makePost({ slug: "" });
    const { container } = render(
      <MemoryRouter>
        <BlogPostListCard post={post} formatDate={formatDate} />
      </MemoryRouter>,
    );
    expect(container.querySelector("a")).toBeNull();
  });

  it("renders the featured image thumbnail when provided", () => {
    const post = makePost({ featured_image: "https://cdn.example.com/thumb.jpg" });
    const { container } = render(
      <MemoryRouter>
        <BlogPostListCard post={post} formatDate={formatDate} />
      </MemoryRouter>,
    );
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "https://cdn.example.com/thumb.jpg",
    );
  });
});

describe("BlogPostListCard — preview mode", () => {
  it("calls onBlogNavigate on click in preview mode", () => {
    const onBlogNavigate = vi.fn();
    const post = makePost({ slug: "list-post" });
    const { getByRole } = render(
      <MemoryRouter>
        <BlogPostListCard
          post={post}
          formatDate={formatDate}
          isPreview
          onBlogNavigate={onBlogNavigate}
        />
      </MemoryRouter>,
    );
    fireEvent.click(getByRole("button"));
    expect(onBlogNavigate).toHaveBeenCalledWith("list-post");
  });
});
