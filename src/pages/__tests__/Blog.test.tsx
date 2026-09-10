import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { BlogPost, Page, Section } from "@/types";

const { mockFrom, mockFetchPage, mockFetchPosts } = vi.hoisted(() => ({
  mockFrom: vi.fn(), mockFetchPage: vi.fn(), mockFetchPosts: vi.fn(),
}));
vi.mock("@/lib/supabase/client", () => ({ getSupabaseClient: () => ({ from: mockFrom }) }));
vi.mock("@/lib/supabase/queries", () => ({ fetchPage: mockFetchPage, fetchBlogPosts: mockFetchPosts }));
import Blog from "@/pages/Blog";

const page = (sections: Section[] = []): Page => ({
  id: "site", title: "Our clinic", canonical_url: "https://clinic.test", sections,
  cookie_consent_enabled: false, show_bottom_cta: false,
}) as Page;
const landing = (overrides: Partial<Section> = {}): Section => ({
  id: "blog", type: "metadata", label: "Health journal", page_slug: "blog",
  navigation_mode: "page", show: true, sort_order: 0, layout: "full-width",
  content: { advanced_seo: true, seo_title: "Clinic articles", seo_description: "Our expert advice" },
  ...overrides,
}) as Section;
const posts = [
  { id: "published", slug: "advice", title: "Published advice", published: true },
  { id: "draft", slug: "draft", title: "Private draft", published: false },
] as BlogPost[];

beforeEach(() => {
  vi.clearAllMocks();
  document.head.innerHTML = "";
  mockFrom.mockReturnValue({ select: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { id: "site" }, error: null }),
  });
  mockFetchPage.mockResolvedValue(page());
  mockFetchPosts.mockResolvedValue(posts);
});

function renderBlog() { return render(<MemoryRouter initialEntries={["/blog"]}><Blog /></MemoryRouter>); }

describe("Blog page", () => {
  it("loads the full page and preserves the native listing without a custom landing", async () => {
    renderBlog();
    expect(await screen.findByRole("heading", { name: "Blog", level: 1 })).toBeInTheDocument();
    expect(mockFetchPage).toHaveBeenCalledWith("site");
    expect(screen.getByRole("link", { name: /Published advice/ })).toHaveAttribute("href", "/blog/advice");
    expect(screen.queryByText("Private draft")).not.toBeInTheDocument();
  });

  it("renders the editable landing and SEO with a default published-article list", async () => {
    mockFetchPage.mockResolvedValue(page([landing()]));
    renderBlog();
    expect(await screen.findByRole("heading", { level: 1, name: "Health journal" })).toBeInTheDocument();
    await waitFor(() => { expect(document.title).toBe("Clinic articles"); });
    expect(document.querySelector('meta[name="description"]')).toHaveAttribute("content", "Our expert advice");
    expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute("href", "https://clinic.test/blog");
    expect(screen.getAllByRole("link", { name: /Published advice/ })).toHaveLength(1);
    expect(screen.queryByText("Private draft")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "Blog" })).not.toBeInTheDocument();
  });

  it("does not restore a listing deliberately hidden on the editable landing", async () => {
    mockFetchPage.mockResolvedValue(page([landing(), {
      id: "list", type: "blog", show: false, sort_order: 1, label: "Articles", layout: "full-width",
      navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "blog", content: {},
    } as Section]));
    renderBlog();
    await screen.findByRole("heading", { name: "Health journal" });
    expect(screen.queryByText("Published advice")).not.toBeInTheDocument();
  });

  it("shows the empty state when the site has no posts", async () => {
    mockFetchPosts.mockResolvedValue([]);
    renderBlog();
    expect(await screen.findByText("No blog posts published yet.")).toBeInTheDocument();
  });

  it("reports loading failures instead of showing an apparently empty blog", async () => {
    mockFetchPage.mockRejectedValue(new Error("unavailable"));
    renderBlog();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the blog");
  });
});
