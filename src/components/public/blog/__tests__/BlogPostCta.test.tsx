import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { BlogPostContent } from "@/components/public/blog/BlogPostContent";
import { track } from "@/lib/public/analytics";
import type { BlogPost, Page } from "@/types";

vi.mock("@/lib/public/analytics", () => ({ track: vi.fn() }));

function makePost(overrides: Partial<BlogPost> = {}): BlogPost {
  return {
    id: "p1", page_id: "page", slug: "suelo-pelvico-entrenamiento-online-desde-casa",
    title: "Suelo pélvico", content: "Texto", excerpt: "", author: "", featured_image: null,
    tags: [], published: true, published_at: "2026-09-26T00:00:00Z",
    created_at: "2026-09-26T00:00:00Z", updated_at: "2026-09-26T00:00:00Z",
    ...overrides,
  } as BlogPost;
}

const PAGE = { sections: [] } as unknown as Partial<Page>;
const COLORS = {};
const fmt = () => "";

describe("BlogPostContent — end-of-article CTA", () => {
  beforeEach(() => { vi.mocked(track).mockClear(); });

  it("renders the CTA button linking to the configured URL and reports a cta_click event", () => {
    const { getByRole } = render(
      <BlogPostContent
        post={makePost({ cta_enabled: true, cta_text: "Quiero saber más", cta_url: "/clinica-ando-online/" })}
        effectiveColors={COLORS}
        formatDate={fmt}
        page={PAGE}
      />,
    );
    const link = getByRole("link", { name: "Quiero saber más" });
    expect(link.getAttribute("href")).toBe("/clinica-ando-online/");
    // jsdom cannot navigate: stop the link's default action (it would log "Not implemented: navigation").
    link.addEventListener("click", (event) => { event.preventDefault(); });
    fireEvent.click(link);
    expect(track).toHaveBeenCalledWith({
      name: "cta_click",
      source: "blog_post",
      postSlug: "suelo-pelvico-entrenamiento-online-desde-casa",
    });
  });

  it("renders no button when switched off, without text, without a URL, or without the page", () => {
    const { queryByRole, rerender } = render(
      <BlogPostContent post={makePost({ cta_enabled: true, cta_text: "", cta_url: "/x" })} effectiveColors={COLORS} formatDate={fmt} page={PAGE} />,
    );
    expect(queryByRole("link")).toBeNull();
    rerender(<BlogPostContent post={makePost({ cta_enabled: true, cta_text: "Go", cta_url: "" })} effectiveColors={COLORS} formatDate={fmt} page={PAGE} />);
    expect(queryByRole("link")).toBeNull();
    rerender(<BlogPostContent post={makePost({ cta_enabled: true, cta_text: "Go", cta_url: "/x" })} effectiveColors={COLORS} formatDate={fmt} />);
    expect(queryByRole("link")).toBeNull();
    // Switched off: text + URL are kept but no button renders.
    rerender(<BlogPostContent post={makePost({ cta_enabled: false, cta_text: "Go", cta_url: "/x" })} effectiveColors={COLORS} formatDate={fmt} page={PAGE} />);
    expect(queryByRole("link")).toBeNull();
  });
});

describe("BlogPostContent — body rendering", () => {
  it("renders editor HTML as markup (not escaped tags)", () => {
    const { container } = render(
      <BlogPostContent post={makePost({ content: "<p>Hola <strong>mundo</strong></p>" })} effectiveColors={COLORS} formatDate={fmt} />,
    );
    expect(container.textContent).not.toContain("<p>");
    expect(container.innerHTML).toContain("<strong>mundo</strong>");
  });

  it("still upgrades legacy markdown", () => {
    const { container } = render(
      <BlogPostContent post={makePost({ content: "Hola **mundo**" })} effectiveColors={COLORS} formatDate={fmt} />,
    );
    expect(container.innerHTML).toContain("<strong>mundo</strong>");
  });
});
