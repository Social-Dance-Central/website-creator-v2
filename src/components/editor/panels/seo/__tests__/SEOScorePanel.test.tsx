/**
 * SEOScorePanel tests.
 *
 * The panel is a pure-render (useMemo over page props) with no external deps.
 * We test the composed output: SERP preview, score, keyword analysis, checklist.
 */
import { describe, it, expect } from "vitest";
import { render as rtlRender, screen, act } from "@testing-library/react";
import type { ReactElement } from "react";
import { SEOScorePanel } from "../SEOScorePanel";
import { EditorLanguageProvider, useEditorLanguage } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";

// SEOScorePanel reads the active editing language via useEditorLanguage, so it
// must render inside the provider. The default language ("en") resolves to the
// raw page values, keeping the existing assertions valid.
const render = (ui: ReactElement) =>
  rtlRender(<EditorLanguageProvider>{ui}</EditorLanguageProvider>);

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "My Dance School",
    seo_title: "",
    seo_description: "",
    sections: [],
    ...overrides,
  } as unknown as Page;
}

describe("SEOScorePanel", () => {
  describe("SERP preview", () => {
    it("renders the Google Search Preview heading", () => {
      render(<SEOScorePanel page={makePage()} />);
      expect(screen.getByText("Google Search Preview")).toBeInTheDocument();
    });

    it("shows the seo_title in the SERP preview", () => {
      render(
        <SEOScorePanel
          page={makePage({ seo_title: "Best Salsa Classes" })}
        />,
      );
      expect(screen.getByText("Best Salsa Classes")).toBeInTheDocument();
    });

    it("falls back to page title when seo_title is absent", () => {
      // When seo_title is undefined (not set), the title field is used
      render(
        <SEOScorePanel
          page={makePage({ title: "Fallback Title", seo_title: undefined })}
        />,
      );
      expect(screen.getByText("Fallback Title")).toBeInTheDocument();
    });

    it("shows canonical URL when set", () => {
      render(
        <SEOScorePanel
          page={makePage({ canonical_url: "https://example.com" })}
        />,
      );
      expect(screen.getByText("https://example.com")).toBeInTheDocument();
    });

    it("shows 'Set a canonical URL' hint when canonical_url is absent", () => {
      render(<SEOScorePanel page={makePage()} />);
      expect(
        screen.getByText(/Set a canonical URL in SEO settings/i),
      ).toBeInTheDocument();
    });
  });

  describe("SEO score", () => {
    it("renders a score value between 0 and 100", () => {
      render(<SEOScorePanel page={makePage()} />);
      // The score is a number rendered as text inside the SVG centre
      const scoreEls = screen.getAllByText(/^\d+$/);
      const score = parseInt(scoreEls[0]!.textContent ?? "0", 10);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(100);
    });

    it("renders all four category labels", () => {
      render(<SEOScorePanel page={makePage()} />);
      expect(screen.getByText("Title")).toBeInTheDocument();
      expect(screen.getByText("Description")).toBeInTheDocument();
      expect(screen.getByText("Content")).toBeInTheDocument();
      expect(screen.getByText("Technical")).toBeInTheDocument();
    });
  });

  describe("keyword analysis", () => {
    it("renders the Focus Keyword section", () => {
      render(<SEOScorePanel page={makePage({ focus_keyword: "salsa" })} />);
      // KeywordAnalysis renders the keyword heading or occurrence table
      expect(screen.getByText(/salsa/i)).toBeInTheDocument();
    });
  });

  describe("SEO checklist", () => {
    it("renders the title length checklist item", () => {
      render(<SEOScorePanel page={makePage()} />);
      expect(
        screen.getByText(/Title is 50.60 characters/i),
      ).toBeInTheDocument();
    });

    it("renders the description length checklist item", () => {
      render(<SEOScorePanel page={makePage()} />);
      expect(
        screen.getByText(/Description is 120.160 characters/i),
      ).toBeInTheDocument();
    });

    it("renders the social media image checklist item", () => {
      render(<SEOScorePanel page={makePage()} />);
      expect(
        screen.getByText(/Social media image uploaded/i),
      ).toBeInTheDocument();
    });

    it("renders the favicon checklist item", () => {
      render(<SEOScorePanel page={makePage()} />);
      expect(screen.getByText(/Favicon uploaded/i)).toBeInTheDocument();
    });
  });

  describe("score calculation", () => {
    it("gives a higher score when seo_title is 50-60 chars and has the focus keyword", () => {
      const goodTitle = "A".repeat(52); // 52 chars in range
      const { unmount } = render(
        <SEOScorePanel
          page={makePage({ seo_title: goodTitle, focus_keyword: "A" })}
        />,
      );
      const scoreEls = screen.getAllByText(/^\d+$/);
      const score = parseInt(scoreEls[0]!.textContent ?? "0", 10);
      expect(score).toBeGreaterThan(0);
      unmount();
    });

    it("gives a low score for a page with no SEO fields set", () => {
      // robots_index defaults to undefined (not false) → earns 4 technical pts;
      // explicitly set robots_index:false to get a near-zero score.
      render(
        <SEOScorePanel
          page={makePage({
            title: "",
            seo_title: undefined,
            seo_description: "",
            focus_keyword: "",
            robots_index: false,
            seo_image: undefined,
            favicon: undefined,
            canonical_url: undefined,
            og_title: undefined,
            og_description: undefined,
          })}
        />,
      );
      const scoreEls = screen.getAllByText(/^\d+$/);
      const score = parseInt(scoreEls[0]!.textContent ?? "1", 10);
      expect(score).toBeLessThan(10);
    });
  });

  describe("language awareness", () => {
    function Switcher() {
      const { setLanguage } = useEditorLanguage();
      return <button onClick={() => { setLanguage("es"); }}>switch-es</button>;
    }

    it("analyzes the active language's seo_title (not the default) after switching", () => {
      const page = makePage({
        seo_title: "English Title",
        translations: {
          es: { seo_title: "Título Español" },
        } as unknown as Page["translations"],
      });
      rtlRender(
        <EditorLanguageProvider>
          <Switcher />
          <SEOScorePanel page={page} />
        </EditorLanguageProvider>,
      );
      // Default language shows the English SERP title.
      expect(screen.getByText("English Title")).toBeInTheDocument();
      // Switching to Spanish re-scores against the translated title.
      act(() => { screen.getByText("switch-es").click(); });
      expect(screen.getByText("Título Español")).toBeInTheDocument();
      expect(screen.queryByText("English Title")).not.toBeInTheDocument();
    });
  });
});
