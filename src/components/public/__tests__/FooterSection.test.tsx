import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { FooterSection } from "@/components/public/FooterSection";
import type { Page } from "@/types";

// ── Helpers ───────────────────────────────────────────────────────────────

const BASE_COLORS = {
  effectiveColorFooterBg: "#0f172a",
  effectiveColorBorder: "#334155",
  effectiveColorSecondaryText: "#94a3b8",
  effectiveColorLink: "#60a5fa",
  effectiveColorPrimary: "#6366f1",
  effectiveColorText: "#f8fafc",
  fontHeading: "Inter",
};

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner",
    title: "Test Page",
    sections: [],
    ...overrides,
  } as unknown as Page;
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe("FooterSection — business info", () => {
  it("renders business_name when provided", () => {
    const page = makePage({ business_name: "Acme Dance Studio" });
    const { getByText } = render(<FooterSection page={page} {...BASE_COLORS} />);
    expect(getByText("Acme Dance Studio")).toBeTruthy();
  });

  it("falls back to page title when business_name is absent", () => {
    const page = makePage({ business_name: undefined, title: "My Studio Page" });
    const { getAllByText } = render(<FooterSection page={page} {...BASE_COLORS} />);
    // Appears in heading and bottom copyright line.
    expect(getAllByText(/My Studio Page/).length).toBeGreaterThan(0);
  });

  it("renders business_description when provided", () => {
    const page = makePage({ business_description: "We teach salsa and bachata." });
    const { getByText } = render(<FooterSection page={page} {...BASE_COLORS} />);
    expect(getByText("We teach salsa and bachata.")).toBeTruthy();
  });

  it("renders business_address when provided", () => {
    const page = makePage({ business_address: "123 Dance St" });
    const { getByText } = render(<FooterSection page={page} {...BASE_COLORS} />);
    expect(getByText("123 Dance St")).toBeTruthy();
  });

  it("renders business_email when provided", () => {
    const page = makePage({ business_email: "info@dance.com" });
    const { getByText } = render(<FooterSection page={page} {...BASE_COLORS} />);
    expect(getByText("info@dance.com")).toBeTruthy();
  });

  it("renders business_phone when provided", () => {
    const page = makePage({ business_phone: "+1 555 000 1234" });
    const { getByText } = render(<FooterSection page={page} {...BASE_COLORS} />);
    expect(getByText("+1 555 000 1234")).toBeTruthy();
  });

  it("renders business_website as a link with https:// prefix when missing scheme", () => {
    const page = makePage({ business_website: "dance.com" });
    const { getByRole } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const link = getByRole("link", { name: "dance.com" });
    expect(link.getAttribute("href")).toBe("https://dance.com");
  });

  it("keeps business_website href as-is when it already has https://", () => {
    const page = makePage({ business_website: "https://dance.com" });
    const { getByRole } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const link = getByRole("link", { name: "https://dance.com" });
    expect(link.getAttribute("href")).toBe("https://dance.com");
  });
});

describe("FooterSection — social links", () => {
  it("renders social links with correct href and aria-label", () => {
    const page = makePage({
      social_links: [
        { platform: "instagram", url: "https://instagram.com/studio" },
      ],
    });
    const { getByLabelText } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const link = getByLabelText("instagram");
    expect(link.getAttribute("href")).toBe("https://instagram.com/studio");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("renders no social links section when social_links is empty", () => {
    const page = makePage({ social_links: [] });
    const { queryByLabelText } = render(<FooterSection page={page} {...BASE_COLORS} />);
    // No platform aria-labels present.
    expect(queryByLabelText("instagram")).toBeNull();
  });

  it("skips social links with unknown platforms (no icon)", () => {
    const page = makePage({
      social_links: [
        { platform: "unknownplatform", url: "https://unknown.com" },
      ],
    });
    const { queryByLabelText } = render(<FooterSection page={page} {...BASE_COLORS} />);
    expect(queryByLabelText("unknownplatform")).toBeNull();
  });
});

describe("FooterSection — footer links", () => {
  it("renders an external footer link with target=_blank", () => {
    const page = makePage({
      footer_links: [
        { type: "url", label: "Privacy Policy", target: "https://privacy.example.com" },
      ],
    });
    const { getByRole } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const link = getByRole("link", { name: "Privacy Policy" });
    expect(link.getAttribute("href")).toBe("https://privacy.example.com");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("renders an internal footer link with href /<target>", () => {
    const page = makePage({
      footer_links: [
        { type: "internal", label: "About Us", target: "about" },
      ],
    });
    const { getByRole } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const link = getByRole("link", { name: "About Us" });
    expect(link.getAttribute("href")).toBe("/about");
  });

  it("calls onPreviewNavigate when an internal link is clicked in preview mode", () => {
    const onPreviewNavigate = vi.fn();
    const page = makePage({
      footer_links: [
        { type: "internal", label: "About Us", target: "about" },
      ],
    });
    const { getByRole } = render(
      <FooterSection
        page={page}
        {...BASE_COLORS}
        isPreview
        onPreviewNavigate={onPreviewNavigate}
      />,
    );
    fireEvent.click(getByRole("link", { name: "About Us" }));
    expect(onPreviewNavigate).toHaveBeenCalledWith("about");
  });

  it("skips footer links with missing label or target", () => {
    const page = makePage({
      footer_links: [
        { type: "url", label: "", target: "https://example.com" },
        { type: "url", label: "No Target", target: "" },
        { type: "url", label: "Good Link", target: "https://good.com" },
      ],
    });
    const { getAllByRole } = render(<FooterSection page={page} {...BASE_COLORS} />);
    // Only the "Good Link" should be an <a>; others are skipped plus the branding link.
    const links = getAllByRole("link").filter(
      (l) => l.textContent === "Good Link",
    );
    expect(links).toHaveLength(1);
  });
});

describe("FooterSection — branding", () => {
  it("renders the branding link by default", () => {
    const page = makePage({ show_footer_branding: undefined });
    const { getByRole } = render(<FooterSection page={page} {...BASE_COLORS} />);
    expect(getByRole("link", { name: /powered by social dance central/i })).toBeTruthy();
  });

  it("hides the branding link when show_footer_branding is false", () => {
    const page = makePage({ show_footer_branding: false });
    const { queryByRole } = render(<FooterSection page={page} {...BASE_COLORS} />);
    expect(queryByRole("link", { name: /powered by social dance central/i })).toBeNull();
  });
});

describe("FooterSection — language switcher slot", () => {
  it("renders the language switcher node when provided", () => {
    const page = makePage({});
    const { getByTestId } = render(
      <FooterSection
        page={page}
        {...BASE_COLORS}
        languageSwitcher={<div data-testid="lang-switcher">EN</div>}
      />,
    );
    expect(getByTestId("lang-switcher")).toBeTruthy();
  });

  it("renders no language switcher slot when prop is absent", () => {
    const page = makePage({});
    const { queryByTestId } = render(<FooterSection page={page} {...BASE_COLORS} />);
    expect(queryByTestId("lang-switcher")).toBeNull();
  });
});
