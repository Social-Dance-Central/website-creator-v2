/**
 * SEOPanel accessibility tests (§10 rules 1, 3, 5, 10).
 *
 * SEOPanel is a <PanelList> of four <PanelGroup>s (single-open accordion) —
 * this exercises rule 5 (aria-expanded/aria-controls) at the group level, and
 * the FieldRow-driven fields (label/help wiring, rule 10) once a group is
 * opened. ImageUpload / SEOScorePanel are mocked (heavy sub-panels, already
 * covered elsewhere).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { SEOPanel } from "../SEOPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ label }: { label?: string }) => (
    <div data-testid={`image-upload-${label ?? "upload"}`}>{label}</div>
  ),
}));

vi.mock("@/components/editor/panels/seo/SEOScorePanel", () => ({
  SEOScorePanel: () => <div data-testid="seo-score-panel" />,
}));

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    ...overrides,
  } as Page;
}

function renderPanel(page: Page = makePage()) {
  return render(
    <EditorLanguageProvider>
      <SEOPanel page={page} updatePage={vi.fn()} updateSection={vi.fn()} restoreDraftFields={vi.fn(() => [])} onPublish={vi.fn()} isPublishing={false} />
    </EditorLanguageProvider>,
  );
}

describe("SEOPanel accessibility", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("has no axe violations fully collapsed (group headers only)", async () => {
    const { container } = renderPanel();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with the SEO optimization group open (FieldRow help text)", async () => {
    const user = userEvent.setup();
    const { container } = renderPanel(makePage({ canonical_url: undefined }));
    await user.click(screen.getByText("Search engine optimization"));
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with the social sharing group open (mocked ImageUpload)", async () => {
    const user = userEvent.setup();
    const { container } = renderPanel();
    await user.click(screen.getByText("Social media sharing"));
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with the crawling group open (switches)", async () => {
    const user = userEvent.setup();
    const { container } = renderPanel();
    await user.click(screen.getByText("Search engine crawling"));
    expect(await axe(container)).toHaveNoViolations();
  });

  describe("accordion semantics (§10 rule 5)", () => {
    it("every group header exposes aria-expanded + aria-controls", () => {
      renderPanel();
      const headers = ["SEO score & preview", "Search engine optimization", "Search engine crawling", "Social media sharing"]
        .map((title) => screen.getByText(title).closest("button")!);
      for (const header of headers) {
        expect(header).toHaveAttribute("aria-expanded");
        expect(header).toHaveAttribute("aria-controls");
      }
    });

    it("aria-expanded flips to true and aria-controls resolves to a real element when opened", async () => {
      const user = userEvent.setup();
      renderPanel();
      const header = screen.getByText("Search engine crawling").closest("button")!;
      expect(header).toHaveAttribute("aria-expanded", "false");
      await user.click(header);
      expect(header).toHaveAttribute("aria-expanded", "true");
      const controlsId = header.getAttribute("aria-controls")!;
      expect(document.getElementById(controlsId)).toBeInTheDocument();
    });
  });
});
