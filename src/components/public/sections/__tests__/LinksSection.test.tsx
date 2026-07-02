import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import LinksSection from "../LinksSection";

// LinksSection uses usePreviewNav and usePreviewDocument — both resolve from
// context and fall back gracefully (null / document) when no provider is present.

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function makeLink(label: string, type: string, target: string) {
  return { label, type, target };
}

// ---------------------------------------------------------------------------
// Tests — empty state
// ---------------------------------------------------------------------------
describe("LinksSection — empty state", () => {
  it("renders the empty state message when links is undefined", () => {
    const { getByText } = render(<LinksSection />);
    expect(getByText("No links added yet")).toBeTruthy();
  });

  it("renders the empty state message when links is an empty array", () => {
    const { getByText } = render(<LinksSection links={[]} />);
    expect(getByText("No links added yet")).toBeTruthy();
  });

  it("filters out malformed link items", () => {
    const { getByText } = render(
      // Items missing label or target are filtered by toLinkItem
      <LinksSection links={[{ label: "ok", type: "url" /* no target */ }]} />,
    );
    expect(getByText("No links added yet")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — URL links
// ---------------------------------------------------------------------------
describe("LinksSection — URL links", () => {
  it("renders an anchor for a url link", () => {
    const { getByRole } = render(
      <LinksSection links={[makeLink("Visit Us", "url", "https://example.com")]} />,
    );
    const link = getByRole("link", { name: /Visit Us/i });
    expect(link).toBeTruthy();
    expect(link.getAttribute("href")).toBe("https://example.com");
  });

  it("renders the ExternalLink icon for URL-type links", () => {
    const { container } = render(
      <LinksSection links={[makeLink("Visit Us", "url", "https://example.com")]} />,
    );
    // Lucide icons render as SVG elements
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("renders multiple URL links", () => {
    const { getAllByRole } = render(
      <LinksSection
        links={[
          makeLink("First", "url", "https://first.com"),
          makeLink("Second", "url", "https://second.com"),
        ]}
      />,
    );
    expect(getAllByRole("link")).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Tests — WhatsApp links
// ---------------------------------------------------------------------------
describe("LinksSection — WhatsApp links", () => {
  it("renders an anchor with a whatsapp href", () => {
    const { getByRole } = render(
      <LinksSection links={[makeLink("Chat", "whatsapp", "+15551234567")]} />,
    );
    const link = getByRole("link", { name: /Chat/i });
    expect(link).toBeTruthy();
    // buildCtaAnchorProps builds the wa.me URL
    expect(link.getAttribute("href")).toContain("wa.me");
  });
});

// ---------------------------------------------------------------------------
// Tests — scroll links
// ---------------------------------------------------------------------------
describe("LinksSection — scroll links", () => {
  it("renders a link element for a scroll-type link", () => {
    const { getByRole } = render(
      <LinksSection links={[makeLink("Go to Section", "scroll", "about")]} />,
    );
    // scroll type → anchor with /#section-<target> or button depending on context
    // In the test environment (no preview) buildCtaAnchorProps returns an anchor
    expect(getByRole("link", { name: /Go to Section/i })).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — mixed link types
// ---------------------------------------------------------------------------
describe("LinksSection — mixed link types", () => {
  it("renders all links regardless of type", () => {
    const { getAllByRole } = render(
      <LinksSection
        links={[
          makeLink("URL Link", "url", "https://example.com"),
          makeLink("WA Link", "whatsapp", "+15551234567"),
          makeLink("Scroll Link", "scroll", "about"),
        ]}
      />,
    );
    // All 3 should produce anchor or button elements
    const interactives = getAllByRole("link");
    expect(interactives.length).toBeGreaterThanOrEqual(2); // at minimum url + whatsapp
  });
});

// ---------------------------------------------------------------------------
// Tests — label rendering
// ---------------------------------------------------------------------------
describe("LinksSection — label rendering", () => {
  it("renders the label text in each link", () => {
    const { getByText } = render(
      <LinksSection links={[makeLink("Buy Tickets", "url", "https://tickets.com")]} />,
    );
    expect(getByText("Buy Tickets")).toBeTruthy();
  });
});
