/**
 * Per-sub-page floating-button override.
 *
 * The floating CTA is a site-wide setting; a sub-page can opt in to its OWN
 * floating button via the page-node's content bag (floating_cta_override + the
 * floating_cta_* fields). When it does, the button is self-governing: it shows
 * with the page's own label/link/style INDEPENDENT of the site
 * `show_floating_cta` / `floating_cta_all_pages` gate, and `floating_cta_show:
 * false` hides it on that page only. This test drives SectionPagePreview (the
 * shell that renders sub-pages in both the editor preview and the exported site).
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

beforeAll(() => {
  if (!window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }
});

import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { Page, Section } from "@/types";

const { floatingProps } = vi.hoisted(() => ({
  floatingProps: [] as Record<string, unknown>[],
}));

vi.mock("@/components/public/FloatingCTA", () => ({
  FloatingCTA: (props: Record<string, unknown>) => {
    floatingProps.push(props);
    return <div data-testid="floating-cta" />;
  },
}));
vi.mock("@/components/public/BottomCTA", () => ({ BottomCTA: () => <div /> }));
vi.mock("@/components/public/sections/SectionRenderer", () => ({
  SectionRenderer: () => <div data-testid="section-renderer" />,
}));
vi.mock("@/hooks/public/use-schema-org", () => ({ useSchemaOrg: vi.fn() }));
vi.mock("@/hooks/public/use-hash-scroll", () => ({ useHashScroll: vi.fn() }));
vi.mock("@/hooks/public/use-document-head", () => ({ useDocumentHead: vi.fn() }));

import { SectionPagePreview } from "@/components/public/SectionPagePreview";

/** A metadata page-node anchor for /programme with optional overrides on content. */
function anchor(content: Record<string, unknown>): Section {
  return {
    id: "anchor",
    type: "metadata",
    label: "Programme",
    show: true,
    sort_order: 0,
    layout: "card",
    navigation_mode: "page",
    page_slug: "programme",
    background_type: "default",
    content,
  } as unknown as Section;
}

/** Base page: floating CTA is ON site-wide but NOT shown on sub-pages. */
function makePage(anchorContent: Record<string, unknown>): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Aurora",
    color_primary: "#0F766E",
    color_accent: "#F59E0B",
    main_cta_label: "Main CTA",
    main_cta_type: "url",
    main_cta_target: "https://example.com/main",
    show_floating_cta: true,
    floating_cta_all_pages: false, // site default: NOT on sub-pages
    floating_cta_label: "Site Float",
    floating_cta_type: "url",
    floating_cta_target: "https://example.com/site",
    sections: [anchor(anchorContent)],
  } as unknown as Page;
}

function renderSubPage(page: Page, previewLanguage?: string) {
  render(
    <MemoryRouter initialEntries={["/programme"]}>
      <SectionPagePreview page={page} slug="programme" previewLanguage={previewLanguage} />
    </MemoryRouter>,
  );
}

describe("SectionPagePreview — per-sub-page floating button override", () => {
  beforeEach(() => {
    floatingProps.length = 0;
  });

  it("does NOT show the floating button on a sub-page when the site gate is off and there's no override", () => {
    renderSubPage(makePage({}));
    expect(floatingProps).toHaveLength(0);
  });

  it("shows the sub-page's OWN button even when the site 'all pages' gate is off", () => {
    renderSubPage(
      makePage({
        floating_cta_override: true,
        floating_cta_label: "Unique Sub Float",
        floating_cta_type: "url",
        floating_cta_target: "https://example.com/unique",
        floating_cta_style: "outline",
      }),
    );
    expect(floatingProps).toHaveLength(1);
    expect(floatingProps[0]?.label).toBe("Unique Sub Float");
    expect(floatingProps[0]?.ctaTarget).toBe("https://example.com/unique");
    expect(floatingProps[0]?.buttonStyle).toBe("outline");
  });

  it("hides the button on this page only when the override sets floating_cta_show=false", () => {
    renderSubPage(
      makePage({
        floating_cta_override: true,
        floating_cta_show: false,
        floating_cta_label: "Unique Sub Float",
      }),
    );
    expect(floatingProps).toHaveLength(0);
  });

  it("falls back to the site floating label when the override leaves it blank", () => {
    renderSubPage(
      makePage({
        floating_cta_override: true,
        floating_cta_target: "https://example.com/unique",
      }),
    );
    expect(floatingProps).toHaveLength(1);
    // Blank override label → site floating label (then main CTA) per the fallback chain.
    expect(floatingProps[0]?.label).toBe("Site Float");
    expect(floatingProps[0]?.ctaTarget).toBe("https://example.com/unique");
  });

  describe("social icon", () => {
    /** The site button chats on WhatsApp and shows as an icon. */
    function iconSite(anchorContent: Record<string, unknown>): Page {
      const page = makePage(anchorContent) as unknown as Record<string, unknown>;
      page.floating_cta_type = "whatsapp";
      page.floating_cta_target = "+34 600 000 000";
      page.floating_cta_social_icon = true;
      return page as unknown as Page;
    }

    it("inherits the site switch when the override does not set its own", () => {
      renderSubPage(iconSite({ floating_cta_override: true, floating_cta_label: "Unique Sub Float" }));
      expect(floatingProps).toHaveLength(1);
      expect(floatingProps[0]?.icon).toBe("whatsapp");
      expect(floatingProps[0]?.label).toBe("Unique Sub Float");
    });

    it("shows the network of the override's own link", () => {
      renderSubPage(
        iconSite({
          floating_cta_override: true,
          floating_cta_type: "url",
          floating_cta_target: "https://instagram.com/aurorafest",
        }),
      );
      expect(floatingProps[0]?.icon).toBe("instagram");
    });

    it("lets the override turn the icon off, or on over a site that has it off", () => {
      renderSubPage(iconSite({ floating_cta_override: true, floating_cta_social_icon: false }));
      expect(floatingProps[0]?.icon).toBeUndefined();

      floatingProps.length = 0;
      const siteOff = iconSite({ floating_cta_override: true, floating_cta_social_icon: true });
      (siteOff as unknown as Record<string, unknown>).floating_cta_social_icon = false;
      renderSubPage(siteOff);
      expect(floatingProps[0]?.icon).toBe("whatsapp");
    });

    it("follows the page node's switch in a translated language, not a stale translated copy", () => {
      // "Copy from default" stores the node's whole content bag in the translation. The
      // switch was off then; the editor turned it on later, which writes the node itself.
      const page = iconSite({ floating_cta_override: true, floating_cta_social_icon: true, floating_cta_label: "Chat" }) as unknown as Record<string, unknown>;
      page.default_language = "en";
      page.enabled_languages = ["en", "es"];
      page.translations = {
        es: { sections: { anchor: { content: { floating_cta_override: true, floating_cta_social_icon: false, floating_cta_label: "Chatea" } } } },
      };
      renderSubPage(page as unknown as Page, "es");
      expect(floatingProps).toHaveLength(1);
      // The translated label still applies; the switch is the node's.
      expect(floatingProps[0]?.label).toBe("Chatea");
      expect(floatingProps[0]?.icon).toBe("whatsapp");
    });

    it("keeps the label when the override's link is not a network", () => {
      renderSubPage(
        iconSite({
          floating_cta_override: true,
          floating_cta_type: "url",
          floating_cta_target: "https://example.com/unique",
        }),
      );
      expect(floatingProps[0]?.icon).toBeUndefined();
    });
  });

  it("still honours the site gate (shows the site button) when 'all pages' is on and no override", () => {
    const page = makePage({});
    (page as unknown as Record<string, unknown>).floating_cta_all_pages = true;
    renderSubPage(page);
    expect(floatingProps).toHaveLength(1);
    expect(floatingProps[0]?.label).toBe("Site Float");
  });
});
