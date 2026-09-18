import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Page } from "@/types";

// ---------------------------------------------------------------------------
// Supabase + queries mocks
// ---------------------------------------------------------------------------
const { mockFrom, mockFetchPage } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockFetchPage: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: vi.fn(() => ({ from: mockFrom })),
}));

vi.mock("@/lib/supabase/queries", () => ({
  fetchPage: mockFetchPage,
}));

// PublicLanding + child components touch many hooks; mock heavy sub-trees
vi.mock("@/components/public/PublicLanding", () => ({
  PublicLanding: ({ page }: { page: Page | null }) => (
    <div data-testid="public-landing">{page?.title ?? "no-title"}</div>
  ),
}));

import PagePreview from "@/pages/PagePreview";

function makeQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function wrapWithSlug(slug: string) {
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <MemoryRouter initialEntries={[`/p/${slug}`]}>
        <Routes>
          <Route path="/p/:slug" element={<PagePreview />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const MINIMAL_PAGE: Page = {
  id: "page-abc",
  owner_id: "owner-1",
  title: "My Test Event",
  sections: [],
} as unknown as Page;

describe("PagePreview — loading state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Never resolves — stays in loading
    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      resolves: new Promise(() => { /* pending */ }),
    });
  });

  it("renders without crashing while loading", () => {
    const { container } = wrapWithSlug("my-test-event");
    expect(container.firstChild).not.toBeNull();
  });
});

describe("PagePreview — not found", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // pages_v2 select → empty array → no slug match → notFound=true
    mockFrom.mockReturnValue({
      select: vi.fn().mockResolvedValue({ data: [], error: null }),
    });
  });

  it("renders NotFound when no page matches the slug", async () => {
    const { findByText } = wrapWithSlug("nonexistent-slug");
    // NotFound renders "404"
    const el = await findByText("404");
    expect(el).toBeTruthy();
  });
});

describe("PagePreview — successful render", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFrom.mockReturnValue({
      select: vi.fn().mockResolvedValue({
        data: [{ id: "page-abc", title: "My Test Event" }],
        error: null,
      }),
    });
    mockFetchPage.mockResolvedValue(MINIMAL_PAGE);
  });

  it("renders PublicLanding with the fetched page", async () => {
    const { findByTestId } = wrapWithSlug("my-test-event");
    const landing = await findByTestId("public-landing");
    expect(landing).toBeTruthy();
    expect(landing.textContent).toContain("My Test Event");
  });

  // Flag OFF (the default in the test env): the preview must NEVER attempt a
  // collab session — it stays on the last-saved pages_v2 render.
  it("does not attempt a collab session when the collab flag is off", async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchSpy);
    try {
      const { findByTestId } = wrapWithSlug("my-test-event");
      const landing = await findByTestId("public-landing");
      expect(landing.textContent).toContain("My Test Event");
      // No /api/session call means no live upgrade was attempted.
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
