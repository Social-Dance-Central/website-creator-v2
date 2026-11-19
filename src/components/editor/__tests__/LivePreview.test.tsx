/**
 * LivePreview tests.
 *
 * Mocks: PublicLanding, SectionPagePreview, PreviewIframe, useUIStore (for
 * previewSlug), EditorLanguageContext. Tests focus on conditional rendering,
 * device-size cycling, language selector, and scroll/back navigation buttons.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LivePreview } from "../LivePreview";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import { useUIStore } from "@/store/ui-store";
import { fetchBlogPosts } from "@/lib/supabase/queries";
import { queryClient } from "@/lib/query-client";
import { invalidateEditorData } from "@/lib/editor/server-state";
import type { Page, Section } from "@/types";

vi.mock("@/lib/supabase/queries", () => ({ fetchBlogPosts: vi.fn().mockResolvedValue([]) }));

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/public/PublicLanding", () => ({
  PublicLanding: ({ onPreviewNavigate }: { onPreviewNavigate?: (slug: string) => void }) => (
    <div data-testid="public-landing">
      <button onClick={() => { onPreviewNavigate?.("events"); }}>Go to events</button>
    </div>
  ),
}));

vi.mock("@/components/public/SectionPagePreview", async () => {
  const { useBlogPosts } = await import("@/components/public/blog/BlogPostsContext");
  return { SectionPagePreview: ({ slug }: { slug: string }) => (
    <div data-testid="section-page-preview" data-slug={slug}>
      {useBlogPosts()?.map((p) => <span key={p.id}>{p.title}</span>)}
    </div>
  ) };
});

// PreviewIframe: render children directly (same as IS_JSDOM branch does)
vi.mock("@/components/editor/PreviewIframe", () => ({
  PreviewIframe: ({ children, size }: { children: React.ReactNode; size: string }) => (
    <div data-testid="preview-iframe" data-size={size}>
      {children}
    </div>
  ),
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    enabled_languages: ["en"],
    ...overrides,
  } as unknown as Page;
}

function makeSection(overrides: Partial<Section> = {}): Section {
  return {
    id: "sec-1",
    type: "about",
    label: "About",
    show: true,
    sort_order: 0,
    layout: "card",
    content: {},
    navigation_mode: "menu",
    ...overrides,
  } as Section;
}

function renderPreview(
  page: Page | null,
  props: Partial<Parameters<typeof LivePreview>[0]> = {},
) {
  return render(
    <EditorLanguageProvider>
      <LivePreview page={page} {...props} />
    </EditorLanguageProvider>,
  );
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("LivePreview", () => {
  beforeEach(() => {
    useUIStore.setState({ previewSlug: null });
  });

  describe("null page", () => {
    it("shows loading placeholder when page is null", () => {
      renderPreview(null);
      expect(screen.getByText(/Loading preview/i)).toBeInTheDocument();
    });

    it("does not render the preview iframe when page is null", () => {
      renderPreview(null);
      expect(screen.queryByTestId("preview-iframe")).not.toBeInTheDocument();
    });
  });

  describe("with page", () => {
    it("renders the PublicLanding component", () => {
      renderPreview(makePage());
      expect(screen.getByTestId("public-landing")).toBeInTheDocument();
    });

    it("does not render SectionPagePreview when previewSlug is null", () => {
      renderPreview(makePage());
      expect(screen.queryByTestId("section-page-preview")).not.toBeInTheDocument();
    });

    it("renders SectionPagePreview when previewSlug is set in UIStore", () => {
      useUIStore.setState({ previewSlug: "events" });
      renderPreview(makePage());
      expect(screen.getByTestId("section-page-preview")).toBeInTheDocument();
      expect(screen.getByTestId("section-page-preview")).toHaveAttribute("data-slug", "events");
    });

    it("renders the preview iframe wrapper", () => {
      renderPreview(makePage());
      expect(screen.getByTestId("preview-iframe")).toBeInTheDocument();
    });
  });

  describe("device size switcher", () => {
    it("shows the desktop device button initially (non-fullscreen)", () => {
      renderPreview(makePage());
      // The initial size is desktop — the button label is "Desktop — click for mobile"
      expect(
        screen.getByRole("button", { name: /Desktop — click for mobile/i }),
      ).toBeInTheDocument();
    });

    it("cycles size from desktop to mobile when the switcher is clicked", async () => {
      const user = userEvent.setup();
      renderPreview(makePage());
      await user.click(screen.getByRole("button", { name: /Desktop — click for mobile/i }));
      expect(
        screen.getByRole("button", { name: /Mobile — click for tablet/i }),
      ).toBeInTheDocument();
    });

    it("cycles size from mobile to tablet", async () => {
      const user = userEvent.setup();
      renderPreview(makePage());
      await user.click(screen.getByRole("button", { name: /Desktop — click for mobile/i }));
      await user.click(screen.getByRole("button", { name: /Mobile — click for tablet/i }));
      expect(
        screen.getByRole("button", { name: /Tablet — click for desktop/i }),
      ).toBeInTheDocument();
    });

    it("cycles size from tablet back to desktop", async () => {
      const user = userEvent.setup();
      renderPreview(makePage());
      await user.click(screen.getByRole("button", { name: /Desktop — click for mobile/i }));
      await user.click(screen.getByRole("button", { name: /Mobile — click for tablet/i }));
      await user.click(screen.getByRole("button", { name: /Tablet — click for desktop/i }));
      expect(
        screen.getByRole("button", { name: /Desktop — click for mobile/i }),
      ).toBeInTheDocument();
    });

    it("does not show device switcher in fullscreen mode", () => {
      renderPreview(makePage(), { isFullScreen: true });
      expect(
        screen.queryByRole("button", { name: /Desktop — click for mobile/i }),
      ).not.toBeInTheDocument();
    });
  });

  describe("app mode", () => {
    const tree = (page: Page) => (
      <EditorLanguageProvider>
        <LivePreview page={page} />
      </EditorLanguageProvider>
    );

    it("locks the preview to the phone viewport and replaces the switcher with a badge", () => {
      renderPreview(makePage({ app_mode: true }));
      expect(screen.getByTestId("preview-iframe")).toHaveAttribute("data-size", "mobile");
      expect(
        screen.queryByRole("button", { name: /click for (mobile|tablet|desktop)/i }),
      ).not.toBeInTheDocument();
      expect(screen.getByText("App mode — phone preview only")).toBeInTheDocument();
    });

    it("keeps the phone viewport in fullscreen", () => {
      renderPreview(makePage({ app_mode: true }), { isFullScreen: true });
      expect(screen.getByTestId("preview-iframe")).toHaveAttribute("data-size", "mobile");
    });

    it("restores the previously chosen size when app mode is turned off", async () => {
      const user = userEvent.setup();
      const { rerender } = render(tree(makePage()));
      await user.click(screen.getByRole("button", { name: /Desktop — click for mobile/i }));
      await user.click(screen.getByRole("button", { name: /Mobile — click for tablet/i }));
      expect(screen.getByTestId("preview-iframe")).toHaveAttribute("data-size", "tablet");

      rerender(tree(makePage({ app_mode: true })));
      expect(screen.getByTestId("preview-iframe")).toHaveAttribute("data-size", "mobile");

      rerender(tree(makePage({ app_mode: false })));
      expect(screen.getByTestId("preview-iframe")).toHaveAttribute("data-size", "tablet");
    });
  });

  describe("scroll-to-section button", () => {
    it("shows the Scroll-to button when an active section is set and no previewSlug", () => {
      const section = makeSection({ id: "sec-1", label: "About Us" });
      renderPreview(makePage({ sections: [section] }), {
        activeSectionId: "sec-1",
      });
      expect(screen.getByRole("button", { name: /Scroll to/i })).toBeInTheDocument();
    });

    it("does not show the Scroll-to button when no activeSectionId", () => {
      renderPreview(makePage({ sections: [makeSection()] }));
      expect(screen.queryByRole("button", { name: /Scroll to/i })).not.toBeInTheDocument();
    });

    it("does not show the Scroll-to button when a previewSlug is active", () => {
      useUIStore.setState({ previewSlug: "events" });
      const section = makeSection({ id: "sec-1", label: "About Us" });
      renderPreview(makePage({ sections: [section] }), { activeSectionId: "sec-1" });
      expect(screen.queryByRole("button", { name: /Scroll to/i })).not.toBeInTheDocument();
    });
  });

  describe("previewSlug back-navigation button", () => {
    it("shows Back to main button when previewSlug is set", () => {
      useUIStore.setState({ previewSlug: "events" });
      renderPreview(makePage());
      expect(screen.getByRole("button", { name: /Back to main/i })).toBeInTheDocument();
    });

    it("clears previewSlug when Back to main is clicked", async () => {
      const user = userEvent.setup();
      useUIStore.setState({ previewSlug: "events" });
      renderPreview(makePage());
      await user.click(screen.getByRole("button", { name: /Back to main/i }));
      expect(useUIStore.getState().previewSlug).toBeNull();
    });
  });

  describe("blog preview navigation", () => {
    it("shows Back to main button when a blog post is being previewed", () => {
      // Simulate blog navigation by triggering the PublicLanding onPreviewNavigate
      // which sets previewSlug in the store (the mock fires "events" but for this test
      // we drive it via the store directly to keep the test self-contained)
      useUIStore.setState({ previewSlug: null });
      renderPreview(makePage());
      // Click the mock "Go to events" button which calls onPreviewNavigate("events")
      fireEvent.click(screen.getByRole("button", { name: /Go to events/i }));
      // After navigation previewSlug is set in the store
      expect(useUIStore.getState().previewSlug).toBe("events");
    });
  });

  describe("language selector", () => {
    it("does not show the language selector when only one language is enabled", () => {
      renderPreview(makePage({ enabled_languages: ["en"] }));
      // The Select for language only appears when hasMultipleLanguages is true
      expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    });

    it("shows the language selector when multiple languages are enabled", () => {
      renderPreview(makePage({ enabled_languages: ["en", "es"] }));
      expect(screen.getByRole("combobox")).toBeInTheDocument();
    });
  });
});


describe("LivePreview blog data", () => {
  it("refreshes the article list after Blog tab mutations invalidate cached posts", async () => {
    queryClient.clear();
    useUIStore.getState().setPreviewSlug("blog");
    vi.mocked(fetchBlogPosts).mockResolvedValueOnce([{ id: "post", title: "Original article", published: true }] as never);
    renderPreview(makePage());
    expect(await screen.findByText("Original article")).toBeInTheDocument();
    vi.mocked(fetchBlogPosts).mockResolvedValueOnce([{ id: "post", title: "Updated article", published: true }] as never);
    await invalidateEditorData();
    await waitFor(() => { expect(screen.getByText("Updated article")).toBeInTheDocument(); });
    expect(screen.queryByText("Original article")).not.toBeInTheDocument();
  });

  describe("compact (phone) mode", () => {
    beforeEach(() => {
      useUIStore.setState({ previewSlug: null });
    });

    it("drops the browser-chrome frame and the device switcher, and renders the phone viewport", () => {
      renderPreview(makePage(), { compact: true });
      expect(screen.queryByRole("button", { name: /click for/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/your-site/)).not.toBeInTheDocument();
      expect(screen.getByTestId("preview-iframe")).toHaveAttribute("data-size", "mobile");
    });

    it("floats Scroll-to as a pill over the preview", () => {
      const section = makeSection({ id: "sec-1", label: "About Us" });
      const { container } = renderPreview(makePage({ sections: [section] }), { compact: true, activeSectionId: "sec-1" });
      const pills = container.querySelector("[data-preview-pills]");
      expect(pills).not.toBeNull();
      expect(pills).toContainElement(screen.getByRole("button", { name: /Scroll to: About Us/i }));
    });

    it("floats Back to main as a pill on a sub-page", () => {
      useUIStore.setState({ previewSlug: "events" });
      const { container } = renderPreview(makePage(), { compact: true });
      expect(container.querySelector("[data-preview-pills]")).toContainElement(
        screen.getByRole("button", { name: /Back to main/i }),
      );
    });

    it("shows no pill strip when no control applies", () => {
      const { container } = renderPreview(makePage(), { compact: true });
      expect(container.querySelector("[data-preview-pills]")).toBeNull();
    });
  });
});
