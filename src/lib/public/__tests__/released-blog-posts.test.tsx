import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import type { BlogPost } from "@/types";
import {
  RELEASED_BLOG_ENDPOINT,
  RELEASED_BLOG_SCRIPT_ID,
  loadReleasedBlogPosts,
  mergeBlogPosts,
  resetReleasedBlogPostsForTests,
  setReleasedBlogPosts,
  useSiteBlogPosts,
} from "@/lib/public/released-blog-posts";

const post = (slug: string, published_at: string): BlogPost =>
  ({ id: slug, slug, title: slug, published: true, published_at }) as BlogPost;

const OLD = post("old", "2026-01-01T00:00:00Z");
const NEW = post("new", "2026-11-01T00:00:00Z");
const BUNDLED = [OLD];

function Titles({ hasScheduled }: { hasScheduled: boolean }) {
  const posts = useSiteBlogPosts(BUNDLED, hasScheduled);
  return <p data-testid="titles">{posts.map((p) => p.slug).join(",")}</p>;
}

afterEach(() => {
  resetReleasedBlogPostsForTests();
  document.getElementById(RELEASED_BLOG_SCRIPT_ID)?.remove();
  vi.unstubAllGlobals();
});

describe("mergeBlogPosts", () => {
  it("adds new slugs only and orders newest first", () => {
    expect(mergeBlogPosts([OLD], [NEW, post("old", "2026-12-01T00:00:00Z")]).map((p) => p.slug)).toEqual(["new", "old"]);
  });
});

describe("useSiteBlogPosts", () => {
  it("returns the bundled posts untouched and fetches nothing without scheduled posts", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    render(<Titles hasScheduled={false} />);
    expect(screen.getByTestId("titles").textContent).toBe("old");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("merges the released posts fetched from server.js", async () => {
    const fetchSpy = vi.fn(() => Promise.resolve(new Response(JSON.stringify([NEW, { nope: true }]), { status: 200 })));
    vi.stubGlobal("fetch", fetchSpy);
    render(<Titles hasScheduled />);
    await waitFor(() => { expect(screen.getByTestId("titles").textContent).toBe("new,old"); });
    expect(fetchSpy).toHaveBeenCalledWith(RELEASED_BLOG_ENDPOINT, expect.objectContaining({ cache: "no-store" }));
  });

  it("reads a released post's page data before the first render (hydration match)", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const script = document.createElement("script");
    script.type = "application/json";
    script.id = RELEASED_BLOG_SCRIPT_ID;
    script.textContent = JSON.stringify([NEW]);
    document.head.appendChild(script);
    render(<Titles hasScheduled />);
    expect(screen.getByTestId("titles").textContent).toBe("new,old");
  });

  it("keeps the bundled posts when the request fails, and retries on the next load", async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", fetchSpy);
    await loadReleasedBlogPosts();
    await loadReleasedBlogPosts();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    render(<Titles hasScheduled={false} />);
    expect(screen.getByTestId("titles").textContent).toBe("old");
  });

  it("re-renders when the list is set (the prerender sets it per route)", () => {
    render(<Titles hasScheduled={false} />);
    act(() => { setReleasedBlogPosts([NEW]); });
    expect(screen.getByTestId("titles").textContent).toBe("new,old");
  });
});
