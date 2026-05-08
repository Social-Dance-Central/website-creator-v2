import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SEOSettingsPanel } from "../SEOSettingsPanel";
import type { Page } from "@/types/page";

// ── Mocks ───────────────────────────────────────────────────────────────────

// Mock Radix Select for jsdom compatibility
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  return {
    Select: ({ value, onValueChange, children }: any) => (
      <div data-testid="select-root" data-value={value}>
        {React.Children.map(children, (child: any) => {
          if (!child) return null;
          if (child.type?.displayName === "MockSelectContent")
            return React.cloneElement(child, { onValueChange, currentValue: value });
          if (child.type?.displayName === "MockSelectTrigger")
            return React.cloneElement(child, { currentValue: value });
          return child;
        })}
      </div>
    ),
    SelectTrigger: Object.assign(
      ({ children, currentValue: _currentValue, ...props }: any) => (
        <button role="combobox" aria-expanded="false" {...props}>{children}</button>
      ),
      { displayName: "MockSelectTrigger" },
    ),
    SelectContent: Object.assign(
      ({ children, onValueChange, currentValue }: any) => (
        <div role="listbox">
          {React.Children.map(children, (child: any) => {
            if (!child) return null;
            return React.cloneElement(child, { onValueChange, currentValue });
          })}
        </div>
      ),
      { displayName: "MockSelectContent" },
    ),
    SelectItem: ({ value, children, onValueChange, currentValue }: any) => (
      <div
        role="option"
        aria-selected={currentValue === value}
        onClick={() => onValueChange?.(value)}
        data-value={value}
      >
        {children}
      </div>
    ),
    SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  };
});

vi.mock("../../../ImageUpload", () => ({
  ImageUpload: (props: any) => (
    <div data-testid={`image-upload-${props.label}`}>
      {props.label}
      <button
        data-testid={`image-upload-${props.label}-trigger`}
        onClick={() => props.onChange?.("https://example.com/test-image.png")}
      >
        Upload
      </button>
    </div>
  ),
}));

vi.mock("../SEOScorePanel", () => ({
  SEOScorePanel: (_props: any) => <div data-testid="seo-score-panel">SEO Score Panel</div>,
}));

// ── Helpers ─────────────────────────────────────────────────────────────────

const basePage: Page = {
  id: "page-1",
  title: "Test Site",
  seo_title: "",
  seo_description: "",
  focus_keyword: "",
  canonical_url: "",
  robots_index: true,
  robots_follow: true,
  og_title: "",
  og_description: "",
  og_image: "",
  og_image_alt: "",
  favicon: "",
  twitter_card_type: "summary_large_image",
  sections: [],
} as unknown as Page;

// ── Tests ───────────────────────────────────────────────────────────────────

describe("SEOSettingsPanel", () => {
  let setPage: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    setPage = vi.fn();
  });

  it("renders SEO Settings heading", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    expect(screen.getByText("SEO Settings")).toBeInTheDocument();
  });

  it("renders the SEO Score Panel", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    expect(screen.getByTestId("seo-score-panel")).toBeInTheDocument();
  });

  it("renders Page Title input", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const input = screen.getByLabelText("Page Title");
    expect(input).toBeInTheDocument();
  });

  it("renders Meta Description textarea", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const textarea = screen.getByLabelText("Meta Description");
    expect(textarea).toBeInTheDocument();
  });

  it("renders Focus Keyword input", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const input = screen.getByLabelText("Focus Keyword");
    expect(input).toBeInTheDocument();
  });

  it("renders Canonical URL input", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const input = screen.getByLabelText("Canonical URL");
    expect(input).toBeInTheDocument();
  });

  it("calls setPage when Page Title changes", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const input = screen.getByLabelText("Page Title");
    fireEvent.change(input, { target: { value: "New Title" } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ seo_title: "New Title" }),
    );
  });

  it("calls setPage when Meta Description changes", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const textarea = screen.getByLabelText("Meta Description");
    fireEvent.change(textarea, { target: { value: "New description" } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ seo_description: "New description" }),
    );
  });

  it("calls setPage when Focus Keyword changes", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const input = screen.getByLabelText("Focus Keyword");
    fireEvent.change(input, { target: { value: "salsa" } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ focus_keyword: "salsa" }),
    );
  });

  it("renders Allow Search Engines to Index switch", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    expect(screen.getByText("Allow Search Engines to Index")).toBeInTheDocument();
  });

  it("renders Allow Search Engines to Follow Links switch", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    expect(screen.getByText("Allow Search Engines to Follow Links")).toBeInTheDocument();
  });

  it("renders Social Media Sharing section", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    expect(screen.getByText("Social Media Sharing")).toBeInTheDocument();
  });

  it("shows canonical URL warning when empty", () => {
    render(
      <SEOSettingsPanel
        page={{ ...basePage, canonical_url: "" }}
        setPage={setPage}
      />,
    );
    expect(
      screen.getByText(/Canonical URL is required/i),
    ).toBeInTheDocument();
  });

  it("hides canonical URL warning when valid", () => {
    render(
      <SEOSettingsPanel
        page={{ ...basePage, canonical_url: "https://example.com" }}
        setPage={setPage}
      />,
    );
    expect(
      screen.queryByText(/Canonical URL is required/i),
    ).not.toBeInTheDocument();
  });

  it("shows canonical URL warning for non-http URL (line 29 - invalid protocol)", () => {
    render(
      <SEOSettingsPanel
        page={{ ...basePage, canonical_url: "ftp://example.com" }}
        setPage={setPage}
      />,
    );
    expect(
      screen.getByText(/Canonical URL is required/i),
    ).toBeInTheDocument();
  });

  it("shows canonical URL warning for malformed URL (line 29 - catch block)", () => {
    render(
      <SEOSettingsPanel
        page={{ ...basePage, canonical_url: "not a valid url" }}
        setPage={setPage}
      />,
    );
    expect(
      screen.getByText(/Canonical URL is required/i),
    ).toBeInTheDocument();
  });

  it("calls setPage when Canonical URL changes (line 128)", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const input = screen.getByLabelText("Canonical URL");
    fireEvent.change(input, { target: { value: "https://mysite.com" } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ canonical_url: "https://mysite.com" }),
    );
  });

  it("calls setPage when robots_index toggle changes (line 153)", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    // Find the switch for "Allow Search Engines to Index" by its role
    const switches = screen.getAllByRole("switch");
    // First switch is robots_index
    fireEvent.click(switches[0]);
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ robots_index: false }),
    );
  });

  it("calls setPage when robots_follow toggle changes (line 166)", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const switches = screen.getAllByRole("switch");
    // Second switch is robots_follow
    fireEvent.click(switches[1]);
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ robots_follow: false }),
    );
  });

  it("calls setPage when og_title changes (line 183)", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const input = screen.getByLabelText("Social Media Title");
    fireEvent.change(input, { target: { value: "OG Title" } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ og_title: "OG Title" }),
    );
  });

  it("calls setPage when og_description changes (line 196)", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const textarea = screen.getByLabelText("Social Media Description");
    fireEvent.change(textarea, { target: { value: "OG Desc" } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ og_description: "OG Desc" }),
    );
  });

  it("calls setPage when og_image_alt changes (line 256)", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const input = screen.getByLabelText("Social Media Image Alt Text");
    fireEvent.change(input, { target: { value: "My alt text" } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ og_image_alt: "My alt text" }),
    );
  });

  it("renders favicon and og image upload components (lines 229, 242)", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    expect(screen.getByTestId("image-upload-Favicon")).toBeInTheDocument();
    expect(screen.getByTestId("image-upload-Social Media Image")).toBeInTheDocument();
  });

  it("displays character count for og_description (line 202)", () => {
    render(
      <SEOSettingsPanel
        page={{ ...basePage, og_description: "Hello" } as any}
        setPage={setPage}
      />,
    );
    expect(screen.getByText(/5\/200 characters/)).toBeInTheDocument();
  });

  it("calls setPage when twitter_card_type changes (line 210)", () => {
    render(
      <SEOSettingsPanel page={basePage} setPage={setPage} />,
    );
    // Click the "Summary (Small image)" option
    const summaryOption = screen.getByRole("option", { name: /Summary \(Small image\)/ });
    fireEvent.click(summaryOption);
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ twitter_card_type: "summary" }),
    );
  });

  it("calls setPage when favicon is uploaded (line 229)", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const faviconTrigger = screen.getByTestId("image-upload-Favicon-trigger");
    fireEvent.click(faviconTrigger);
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ favicon: "https://example.com/test-image.png" }),
    );
  });

  it("calls setPage when og_image is uploaded (line 242)", () => {
    render(<SEOSettingsPanel page={basePage} setPage={setPage} />);
    const ogImageTrigger = screen.getByTestId("image-upload-Social Media Image-trigger");
    fireEvent.click(ogImageTrigger);
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ og_image: "https://example.com/test-image.png" }),
    );
  });
});
