/**
 * SEOPanel.coverage.test.tsx
 *
 * Gap-fill tests targeting uncovered branches in SEOPanel:
 * - isValidCanonicalUrl: empty string → warning shown
 * - isValidCanonicalUrl: non-http/non-https URL → warning shown
 * - isValidCanonicalUrl: http URL → no warning
 * - seo_description character count
 * - seo_keywords input update
 * - canonical_url input update
 * - robots_follow switch toggle
 * - og_description textarea update + char count
 * - twitter_card_type select change
 * - logo_alt input update
 * - og_image_alt input update
 * - SEO Score & Preview collapsible opens and shows SEOScorePanel
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SEOPanel } from "../SEOPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";

// ── Mocks (verbatim from SEOPanel.test.tsx) ───────────────────────────────────

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ label }: { label?: string }) => (
    <div data-testid={`image-upload-${label ?? "upload"}`} />
  ),
}));

vi.mock("@/components/editor/panels/seo/SEOScorePanel", () => ({
  SEOScorePanel: () => <div data-testid="seo-score-panel" />,
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-seo-cov",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    ...overrides,
  } as Page;
}

function renderPanel(page: Page = makePage(), updatePage = vi.fn()) {
  render(
    <EditorLanguageProvider>
      <SEOPanel page={page} updatePage={updatePage} updateSection={vi.fn()} restoreDraftFields={vi.fn(() => [])} onPublish={vi.fn()} isPublishing={false} />
    </EditorLanguageProvider>,
  );
  return { updatePage };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("SEOPanel coverage gaps", () => {
  // PanelList persists its open-group id to localStorage per scope; clear it so
  // each test starts from the panel's default-open group.
  beforeEach(() => {
    localStorage.clear();
  });

  describe("isValidCanonicalUrl edge cases", () => {
    it("shows warning when canonical_url is an empty string", async () => {
      renderPanel(makePage({ canonical_url: "" }));
      await userEvent.click(screen.getByText("Search engine optimization"));
      expect(
        screen.getByText(/Canonical URL is recommended/i),
      ).toBeInTheDocument();
    });

    it("shows warning when canonical_url has a non-http/https protocol (ftp://)", async () => {
      renderPanel(makePage({ canonical_url: "ftp://example.com" }));
      await userEvent.click(screen.getByText("Search engine optimization"));
      expect(
        screen.getByText(/Canonical URL is recommended/i),
      ).toBeInTheDocument();
    });

    it("shows warning when canonical_url is an invalid URL (no protocol)", async () => {
      renderPanel(makePage({ canonical_url: "not-a-url" }));
      await userEvent.click(screen.getByText("Search engine optimization"));
      expect(
        screen.getByText(/Canonical URL is recommended/i),
      ).toBeInTheDocument();
    });

    it("hides warning when canonical_url uses http protocol", async () => {
      renderPanel(makePage({ canonical_url: "http://example.com" }));
      await userEvent.click(screen.getByText("Search engine optimization"));
      expect(
        screen.queryByText(/Canonical URL is recommended/i),
      ).not.toBeInTheDocument();
    });
  });

  describe("seo_description character count", () => {
    it("shows character count for seo_description", async () => {
      renderPanel(makePage({ seo_description: "Hello world" }));
      await userEvent.click(screen.getByText("Search engine optimization"));
      // "Hello world" is 11 chars
      expect(screen.getByText(/11\/160 chars/)).toBeInTheDocument();
    });
  });

  describe("seo_keywords input", () => {
    it("calls updatePage with seo_keywords when Keywords input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ seo_keywords: "" }));
      await user.click(screen.getByText("Search engine optimization"));
      const kwInput = await screen.findByPlaceholderText(
        "salsa dancing, latin dance, dance school",
      );
      await user.type(kwInput, "dance");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          seo_keywords: expect.stringContaining("d"),
        }),
      );
    });
  });

  describe("canonical_url input", () => {
    it("calls updatePage with canonical_url when input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ canonical_url: "" }));
      await user.click(screen.getByText("Search engine optimization"));
      const urlInput = await screen.findByPlaceholderText("https://yourdomain.com");
      await user.type(urlInput, "h");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          canonical_url: expect.stringContaining("h"),
        }),
      );
    });
  });

  describe("robots_follow switch", () => {
    it("calls updatePage with robots_follow=false when Follow links switch is toggled", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ robots_follow: true }));
      await user.click(screen.getByText("Search engine crawling"));
      await user.click(screen.getByRole("switch", { name: "Follow links" }));
      expect(updatePage).toHaveBeenCalledWith({ robots_follow: false });
    });
  });

  describe("og_description textarea", () => {
    it("calls updatePage with og_description when Social Description is changed", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ og_description: "" }));
      await user.click(screen.getByText("Social media sharing"));
      const textarea = await screen.findByLabelText("Social description");
      await user.type(textarea, "X");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          og_description: expect.stringContaining("X"),
        }),
      );
    });

    it("shows character count for og_description", async () => {
      renderPanel(makePage({ og_description: "Hello" }));
      await userEvent.click(screen.getByText("Social media sharing"));
      expect(screen.getByText(/5\/200 chars/)).toBeInTheDocument();
    });
  });

  describe("twitter_card_type select", () => {
    it("calls updatePage with twitter_card_type=summary when Summary is selected", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(
        makePage({ twitter_card_type: "summary_large_image" }),
      );
      await user.click(screen.getByText("Social media sharing"));
      const cardTypeSelect = await screen.findByLabelText("Twitter card type");
      await user.click(cardTypeSelect);
      const summaryOption = await screen.findByRole("option", {
        name: /Summary \(small image\)/i,
      });
      await user.click(summaryOption);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ twitter_card_type: "summary" }),
      );
    });
  });

  describe("logo_alt input", () => {
    it("calls updatePage with logo_alt when Logo Alt Text changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ logo_alt: "" }));
      await user.click(screen.getByText("Social media sharing"));
      const logoAltInput = await screen.findByLabelText("Logo alt text");
      await user.type(logoAltInput, "L");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          logo_alt: expect.stringContaining("L"),
        }),
      );
    });
  });

  describe("og_image_alt input", () => {
    it("calls updatePage with og_image_alt when Social Image Alt Text changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ og_image_alt: "" }));
      await user.click(screen.getByText("Social media sharing"));
      const ogAltInput = await screen.findByLabelText("Social image alt text");
      await user.type(ogAltInput, "O");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          og_image_alt: expect.stringContaining("O"),
        }),
      );
    });
  });

  describe("SEO score & preview group", () => {
    it("shows SEOScorePanel in the SEO score group", async () => {
      renderPanel();
      // Groups start collapsed; open "SEO score & preview" before asserting its body.
      await userEvent.click(screen.getByText("SEO score & preview"));
      expect(await screen.findByTestId("seo-score-panel")).toBeInTheDocument();
    });
  });

  describe("seo_description textarea update", () => {
    it("calls updatePage with seo_description when Meta Description is changed", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ seo_description: "" }));
      await user.click(screen.getByText("Search engine optimization"));
      const textarea = await screen.findByLabelText("Meta description");
      await user.type(textarea, "A");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          seo_description: expect.stringContaining("A"),
        }),
      );
    });
  });
});
