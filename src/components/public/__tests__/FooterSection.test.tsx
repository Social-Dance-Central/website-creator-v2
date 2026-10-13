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

  it("renders the phone number as a click-to-call tel: link plus a WhatsApp icon link", () => {
    const page = makePage({ business_phone: "+34 925 00 00 00" });
    const { getByRole } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const call = getByRole("link", { name: "+34 925 00 00 00" });
    expect(call.getAttribute("href")).toBe("tel:+34925000000");
    expect(call.getAttribute("target")).toBeNull();
    const whatsapp = getByRole("link", { name: "WhatsApp" });
    expect(whatsapp.getAttribute("href")).toBe("https://wa.me/34925000000");
  });

  it("renders a phone with no digits as plain text (no links)", () => {
    const page = makePage({ business_phone: "ask at reception" });
    const { getByText, queryByRole } = render(<FooterSection page={page} {...BASE_COLORS} />);
    expect(getByText("ask at reception").tagName).toBe("P");
    expect(queryByRole("link", { name: "WhatsApp" })).toBeNull();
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

describe("FooterSection — Footbar", () => {
  it("defaults to a border-top and a bottom divider", () => {
    const page = makePage({});
    const { container } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const footer = container.querySelector("footer");
    expect(footer?.className).toContain("border-t");
    expect(footer?.className).toContain("py-12");
  });

  it("hides the top border when footer_show_top_border is false", () => {
    const page = makePage({ footer_show_top_border: false });
    const { container } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const footer = container.querySelector("footer");
    expect(footer?.className).not.toContain("border-t");
  });

  it("applies the solid footer background color by default", () => {
    const page = makePage({});
    const { container } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const footer = container.querySelector("footer") as HTMLElement;
    expect(footer.style.backgroundColor).toBe("rgb(15, 23, 42)");
  });

  it("applies a gradient background when footer_bg_type is gradient", () => {
    const page = makePage({
      footer_bg_type: "gradient",
      footer_gradient_start: "#111111",
      footer_gradient_end: "#222222",
    });
    const { container } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const footer = container.querySelector("footer") as HTMLElement;
    expect(footer.style.background).toContain("linear-gradient(135deg, #111111, #222222)");
  });

  it("falls back to solid when footer_bg_type is image but no image is set", () => {
    const page = makePage({ footer_bg_type: "image" });
    const { container } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const footer = container.querySelector("footer") as HTMLElement;
    expect(footer.style.backgroundColor).toBe("rgb(15, 23, 42)");
  });

  it("respects footer_business_align for the business-info block", () => {
    const page = makePage({ business_name: "Acme", footer_business_align: "center" });
    const { getByText } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const heading = getByText("Acme").closest("div");
    expect(heading?.className).toContain("text-center");
  });

  it("respects footer_bottom_align: left for the bottom bar", () => {
    const page = makePage({ footer_bottom_align: "left" });
    const { getByText } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const bottomBar = getByText(/©/).closest("div");
    expect(bottomBar?.className).toContain("justify-start");
    expect(bottomBar?.className).not.toContain("justify-between");
  });

  it("removes the bottom divider when footer_show_bottom_divider is false", () => {
    const page = makePage({ footer_show_bottom_divider: false });
    const { getByText } = render(<FooterSection page={page} {...BASE_COLORS} />);
    const bottomBar = getByText(/©/).closest("div");
    expect(bottomBar?.className).not.toContain("border-t");
    expect(bottomBar?.className).not.toContain("pt-8");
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
