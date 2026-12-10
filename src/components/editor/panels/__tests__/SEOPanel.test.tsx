/**
 * SEOPanel tests.
 *
 * Mocks: ImageUpload, SEOScorePanel (heavy sub-panels).
 * Tests the four collapsible sections and their field interactions.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SEOPanel } from "../SEOPanel";
import { EditorLanguageProvider, useEditorLanguage } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ label }: { label?: string }) => (
    <div data-testid={`image-upload-${label ?? "upload"}`} />
  ),
}));

vi.mock("@/components/editor/panels/seo/SEOScorePanel", () => ({
  SEOScorePanel: () => <div data-testid="seo-score-panel" />,
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    ...overrides,
  } as Page;
}

function renderPanel(page: Page = makePage(), updatePage = vi.fn()) {
  render(
    <EditorLanguageProvider>
      <SEOPanel page={page} updatePage={updatePage} restoreDraftFields={vi.fn(() => [])} onPublish={vi.fn()} isPublishing={false} />
    </EditorLanguageProvider>,
  );
  return { updatePage };
}

function ToSpanish() {
  const { setLanguage } = useEditorLanguage();
  return <button type="button" onClick={() => { setLanguage("es"); }}>to Spanish</button>;
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("SEOPanel", () => {
  // PanelList persists its open-group id to localStorage per scope; clear it so
  // each test starts from the panel's default-open group.
  beforeEach(() => {
    localStorage.clear();
  });

  describe("Search & AI visibility group", () => {
    it("says the site was not checked yet, without loading the check itself", () => {
      renderPanel();
      expect(screen.getByText("Search & AI visibility")).toBeInTheDocument();
      expect(screen.getByText("Not checked yet")).toBeInTheDocument();
    });

    it("shows the date of the answer stored in this browser for this page", () => {
      localStorage.setItem("editor:visibility:page-1:report", JSON.stringify({ schema: "sdc-visibility/1", checked_at: "2026-12-06" }));
      localStorage.setItem("editor:visibility:other-page:report", JSON.stringify({ schema: "sdc-visibility/1", checked_at: "2026-11-01" }));
      renderPanel();
      expect(screen.getByText("Checked 2026-12-06")).toBeInTheDocument();
      expect(screen.queryByText("Checked 2026-11-01")).not.toBeInTheDocument();
    });
  });

  describe("section headings visible", () => {
    it("renders all four group titles", () => {
      renderPanel();
      expect(screen.getByText("SEO score & preview")).toBeInTheDocument();
      expect(screen.getByText("Search engine optimization")).toBeInTheDocument();
      expect(screen.getByText("Search engine crawling")).toBeInTheDocument();
      expect(screen.getByText("Social media sharing")).toBeInTheDocument();
    });
  });

  describe("Search Engine Optimization section", () => {
    async function openSEOSection() {
      const user = userEvent.setup();
      await user.click(screen.getByText("Search engine optimization"));
    }

    it("shows Page Title input after opening the section", async () => {
      renderPanel();
      await openSEOSection();
      expect(screen.getByLabelText("Site name")).toBeInTheDocument();
    });

    it("shows Meta Description textarea after opening the section", async () => {
      renderPanel();
      await openSEOSection();
      expect(screen.getByLabelText("Meta description")).toBeInTheDocument();
    });

    it("shows Focus Keyword input after opening the section", async () => {
      renderPanel();
      await openSEOSection();
      expect(screen.getByPlaceholderText("e.g. salsa dancing lessons")).toBeInTheDocument();
    });

    it("shows canonical URL warning when canonical_url is absent", async () => {
      renderPanel(makePage({ canonical_url: undefined }));
      await openSEOSection();
      expect(
        screen.getByText(/Canonical URL is recommended/i),
      ).toBeInTheDocument();
    });

    it("does not show canonical URL warning when a valid canonical_url is set", async () => {
      renderPanel(makePage({ canonical_url: "https://example.com" }));
      await openSEOSection();
      expect(
        screen.queryByText(/Canonical URL is recommended/i),
      ).not.toBeInTheDocument();
    });

    it("calls updatePage with seo_title when the site name is changed", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel();
      await user.click(screen.getByText("Search engine optimization"));
      await user.type(screen.getByLabelText("Site name"), "A");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ seo_title: expect.stringContaining("A") }),
      );
    });

    it("calls updatePage with focus_keyword when Focus Keyword is changed", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel();
      await user.click(screen.getByText("Search engine optimization"));
      await user.type(screen.getByPlaceholderText("e.g. salsa dancing lessons"), "salsa");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ focus_keyword: expect.stringContaining("s") }),
      );
    });

    it("has the title in Google apart from the headline, and counts the headline while it is empty", async () => {
      const updatePage = renderPanel(makePage({ title: "Salsa en Valencia", seo_title: "Hello" })).updatePage;
      expect(screen.getByText(/^17 chars/)).toBeInTheDocument();
      await openSEOSection();
      const field = screen.getByLabelText("Title in Google");
      expect(field).toHaveAttribute("placeholder", "Salsa en Valencia");
      fireEvent.change(field, { target: { value: "Clases de salsa" } });
      expect(updatePage).toHaveBeenCalledWith({ home_seo_title: "Clases de salsa" });
    });

    it("offers the title in Google only in the main language, the one it is published in", async () => {
      render(
        <EditorLanguageProvider>
          <ToSpanish />
          <SEOPanel page={makePage({ title: "Salsa in Valencia", default_language: "en", enabled_languages: ["en", "es"] })} updatePage={vi.fn()} restoreDraftFields={vi.fn(() => [])} onPublish={vi.fn()} isPublishing={false} />
        </EditorLanguageProvider>,
      );
      await openSEOSection();
      expect(screen.getByLabelText("Title in Google")).toBeInTheDocument();
      fireEvent.click(screen.getByText("to Spanish"));
      expect(screen.queryByLabelText("Title in Google")).toBeNull();
    });
  });

  describe("Search Engine Crawling section", () => {
    async function openCrawlingSection() {
      const user = userEvent.setup();
      await user.click(screen.getByText("Search engine crawling"));
    }

    it("shows Allow indexing switch after opening", async () => {
      renderPanel();
      await openCrawlingSection();
      expect(screen.getByText("Allow indexing")).toBeInTheDocument();
    });

    it("calls updatePage with robots_index false when the Allow indexing switch is toggled off", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ robots_index: true }));
      await user.click(screen.getByText("Search engine crawling"));
      await user.click(screen.getByRole("switch", { name: "Allow indexing" }));
      expect(updatePage).toHaveBeenCalledWith({ robots_index: false });
    });

    it("shows Follow links switch after opening", async () => {
      renderPanel();
      await openCrawlingSection();
      expect(screen.getByText("Follow links")).toBeInTheDocument();
    });
  });

  describe("Social Media Sharing section", () => {
    async function openSocialSection() {
      const user = userEvent.setup();
      await user.click(screen.getByText("Social media sharing"));
    }

    it("shows Social Title input after opening", async () => {
      renderPanel();
      await openSocialSection();
      expect(screen.getByLabelText("Social title")).toBeInTheDocument();
    });

    it("calls updatePage with og_title when Social Title is changed", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel();
      await user.click(screen.getByText("Social media sharing"));
      await user.type(screen.getByLabelText("Social title"), "My Title");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ og_title: expect.stringContaining("M") }),
      );
    });

    it("renders Favicon and Social/OG image upload widgets", async () => {
      renderPanel();
      await openSocialSection();
      expect(screen.getByTestId("image-upload-Favicon")).toBeInTheDocument();
      expect(screen.getByTestId("image-upload-Social / OG image")).toBeInTheDocument();
    });

    it("shows Twitter Card Type select after opening", async () => {
      renderPanel();
      await openSocialSection();
      expect(screen.getByLabelText("Twitter card type")).toBeInTheDocument();
    });
  });
});
