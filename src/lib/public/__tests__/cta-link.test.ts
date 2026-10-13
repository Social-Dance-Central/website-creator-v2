import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  resolveCtaLink,
  buildCtaAnchorProps,
  resolveInheritedCta,
  ctaResolutionSections,
} from "@/lib/public/cta-link";
import { trackGoogleEvent, trackGoogleAdsConversion } from "@/lib/google-tags";
import { trackMetaPixelEvent } from "@/lib/meta-pixel";
import type { Page, Section } from "@/types";

vi.mock("@/lib/google-tags", () => ({
  trackGoogleEvent: vi.fn(),
  trackGoogleAdsConversion: vi.fn(),
}));
vi.mock("@/lib/meta-pixel", () => ({
  trackMetaPixelEvent: vi.fn(),
}));

const inlineSection = { id: "abc", navigation_mode: "menu" } as unknown as Section;
const pageSection = {
  id: "p1",
  navigation_mode: "page",
  page_slug: "about",
} as unknown as Section;

describe("resolveCtaLink", () => {
  it("maps a scroll-to-section target to a root-anchored hash link", () => {
    expect(resolveCtaLink("scroll-to-section", "abc", [inlineSection])).toEqual({
      kind: "scroll",
      href: "/#section-abc",
      sectionId: "abc",
      external: false,
    });
  });

  it("links to the route (not a hash) when the target section is page-mode", () => {
    expect(resolveCtaLink("scroll-to-section", "p1", [pageSection])).toEqual({
      kind: "internal-page",
      href: "/about",
      slug: "about",
      external: false,
    });
  });

  it("does NOT produce a page link when the page-mode target is missing from the sections array", () => {
    // The fragile contract behind the hero regression: resolution to `/slug` only
    // happens when the target section is present. If a caller passes a filtered
    // list that omits the page node, the page link silently downgrades to a dead
    // `/#section-<id>` fragment. `ctaResolutionSections(page)` guards against this
    // by always resolving CTAs against the full `page.sections`.
    expect(resolveCtaLink("scroll-to-section", "p1", [])).toEqual({
      kind: "scroll",
      href: "/#section-p1",
      sectionId: "p1",
      external: false,
    });
  });

  it("links to the route when the target is a hidden page pinned to its own slug", () => {
    const hiddenPage = {
      id: "h1",
      navigation_mode: "hidden",
      hidden_location: "page",
      page_slug: "promo",
    } as unknown as Section;
    expect(resolveCtaLink("scroll-to-section", "h1", [hiddenPage])).toEqual({
      kind: "internal-page",
      href: "/promo",
      slug: "promo",
      external: false,
    });
  });

  it("deep-links to the sub-page anchor when the target section lives on a sub-page", () => {
    const childSection = {
      id: "child",
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "p1",
    } as unknown as Section;
    expect(resolveCtaLink("scroll-to-section", "child", [pageSection, childSection])).toEqual({
      kind: "scroll",
      href: "/about#section-child",
      sectionId: "child",
      external: false,
    });
  });

  it("builds a wa.me link from a whatsapp number, stripping non-digits", () => {
    expect(resolveCtaLink("whatsapp", "+1 (234) 567-890")).toEqual({
      kind: "external",
      href: "https://wa.me/1234567890",
      external: true,
    });
  });

  it("returns null for a whatsapp target with no digits", () => {
    expect(resolveCtaLink("whatsapp", "abc")).toBeNull();
  });

  it("marks an off-site url as external and adds https://", () => {
    expect(resolveCtaLink("url", "example.com")).toEqual({
      kind: "external",
      href: "https://example.com",
      external: true,
    });
  });

  it("keeps an existing protocol on an external url", () => {
    expect(resolveCtaLink("url", "http://example.com")).toMatchObject({
      kind: "external",
      external: true,
    });
  });

  it("treats an internal path (and a bare slug) as an internal page", () => {
    expect(resolveCtaLink("url", "/events")).toMatchObject({ kind: "internal-page", href: "/events" });
    expect(resolveCtaLink("url", "events")).toMatchObject({ kind: "internal-page", href: "/events" });
  });

  it("defaults an unspecified type to url resolution", () => {
    expect(resolveCtaLink(undefined, "example.com")).toMatchObject({ kind: "external" });
  });

  it("returns null for empty / unsafe targets", () => {
    expect(resolveCtaLink("url", "")).toBeNull();
    expect(resolveCtaLink("url", undefined)).toBeNull();
    expect(resolveCtaLink("url", "javascript:alert(1)")).toBeNull();
  });

  describe("same-site absolute urls (canonical_url known)", () => {
    it("relativizes a same-site absolute url to an internal page (same tab)", () => {
      expect(resolveCtaLink("url", "https://mysite.com/eventos", [], "https://mysite.com")).toEqual({
        kind: "internal-page",
        href: "/eventos",
        slug: "eventos",
        external: false,
      });
    });

    it("relativizes the site's own root url to the home page", () => {
      expect(resolveCtaLink("url", "https://mysite.com/", [], "https://mysite.com")).toEqual({
        kind: "internal-page",
        href: "/",
        slug: "",
        external: false,
      });
    });

    it("turns a same-site #section-<id> url into a scroll when the section exists", () => {
      expect(resolveCtaLink("url", "https://mysite.com/#section-abc", [inlineSection], "https://mysite.com")).toEqual({
        kind: "scroll",
        href: "/#section-abc",
        sectionId: "abc",
        external: false,
      });
    });

    it("keeps a same-site #hash that isn't a known section as an internal-page link", () => {
      expect(resolveCtaLink("url", "https://mysite.com/eventos#top", [], "https://mysite.com")).toEqual({
        kind: "internal-page",
        href: "/eventos#top",
        slug: "eventos",
        external: false,
      });
    });

    it("matches the site origin regardless of a trailing slash / path in canonical_url", () => {
      expect(resolveCtaLink("url", "https://mysite.com/eventos", [], "https://mysite.com/")).toMatchObject({
        kind: "internal-page",
        href: "/eventos",
      });
    });

    it("keeps a different-origin absolute url external even with a site base url", () => {
      expect(resolveCtaLink("url", "https://other.com/x", [], "https://mysite.com")).toMatchObject({
        kind: "external",
        external: true,
      });
    });

    it("without a site base url a same-looking absolute url stays external", () => {
      expect(resolveCtaLink("url", "https://mysite.com/eventos")).toMatchObject({
        kind: "external",
        external: true,
      });
    });
  });
});

describe("resolveInheritedCta", () => {
  it("inherits the whole main CTA when the own target is empty (the floating-CTA bug)", () => {
    expect(resolveInheritedCta("scroll-to-section", "", "url", "https://example.com")).toEqual({
      type: "url",
      target: "https://example.com",
    });
  });

  it("inherits when the own target is undefined", () => {
    expect(resolveInheritedCta(undefined, undefined, "whatsapp", "12345")).toEqual({
      type: "whatsapp",
      target: "12345",
    });
  });

  it("inherits when the own target is whitespace-only", () => {
    expect(resolveInheritedCta("url", "   ", "url", "https://main.com")).toEqual({
      type: "url",
      target: "https://main.com",
    });
  });

  it("keeps the own type + target when the own target is set", () => {
    expect(resolveInheritedCta("scroll-to-section", "sec1", "url", "https://main.com")).toEqual({
      type: "scroll-to-section",
      target: "sec1",
    });
  });

  it("falls back to the main type only when the own type is missing but target is set", () => {
    expect(resolveInheritedCta(undefined, "https://own.com", "url", "https://main.com")).toEqual({
      type: "url",
      target: "https://own.com",
    });
  });
});

describe("buildCtaAnchorProps", () => {
  const doc = document;

  it("on the published site (no preview): scroll links are native anchors (no preventDefault without siteNavigate)", () => {
    const props = buildCtaAnchorProps("scroll-to-section", "abc", {
      previewNavigate: null,
      previewDoc: doc,
    });
    expect(props?.href).toBe("/#section-abc");
    // An onClick is attached but, with no siteNavigate, it must NOT preventDefault —
    // native navigation still runs on the published site.
    expect(typeof props?.onClick).toBe("function");
    const preventDefault = vi.fn();
    props?.onClick?.({ preventDefault } as unknown as React.MouseEvent);
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it("adds target/rel for external links", () => {
    const props = buildCtaAnchorProps("url", "example.com", { previewNavigate: null, previewDoc: doc });
    expect(props).toMatchObject({
      href: "https://example.com",
      target: "_blank",
      rel: "noopener noreferrer",
    });
  });

  it("in the editor preview: a scroll link intercepts the click", () => {
    const previewNavigate = vi.fn();
    const props = buildCtaAnchorProps("scroll-to-section", "abc", { previewNavigate, previewDoc: doc });
    expect(typeof props?.onClick).toBe("function");
  });

  it("in the editor preview: an internal-page link switches the preview pane", () => {
    const previewNavigate = vi.fn();
    const preventDefault = vi.fn();
    const props = buildCtaAnchorProps("url", "/about", { previewNavigate, previewDoc: doc });
    props?.onClick?.({ preventDefault } as unknown as React.MouseEvent);
    expect(preventDefault).toHaveBeenCalled();
    expect(previewNavigate).toHaveBeenCalledWith("about");
  });

  it("does not intercept external links in preview (native new tab)", () => {
    const previewNavigate = vi.fn();
    const props = buildCtaAnchorProps("url", "example.com", { previewNavigate, previewDoc: doc });
    expect(props?.onClick).toBeUndefined();
    expect(props?.target).toBe("_blank");
  });

  it("with a site base url, a same-site absolute url renders as a same-tab anchor (no _blank)", () => {
    const props = buildCtaAnchorProps("url", "https://mysite.com/eventos", {
      previewNavigate: null,
      previewDoc: doc,
      siteBaseUrl: "https://mysite.com",
    });
    expect(props?.href).toBe("/eventos");
    expect(props?.target).toBeUndefined();
  });

  it("published site: a same-origin absolute url is intercepted at click time (no new tab)", () => {
    // No site base url at render → still marked external, but downgraded on click.
    const href = `${window.location.origin}${window.location.pathname}#section-none`;
    const props = buildCtaAnchorProps("url", href, { previewNavigate: null, previewDoc: doc });
    expect(props?.target).toBe("_blank");
    const preventDefault = vi.fn();
    props?.onClick?.({ preventDefault, button: 0, defaultPrevented: false } as unknown as React.MouseEvent);
    expect(preventDefault).toHaveBeenCalled();
  });

  it("published site: a genuinely external url click is NOT intercepted", () => {
    const props = buildCtaAnchorProps("url", "https://other-domain.example/x", {
      previewNavigate: null,
      previewDoc: doc,
    });
    const preventDefault = vi.fn();
    props?.onClick?.({ preventDefault, button: 0, defaultPrevented: false } as unknown as React.MouseEvent);
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it("published site: a modified (cmd/middle) click still opens a new tab", () => {
    const href = `${window.location.origin}/somewhere-else`;
    const props = buildCtaAnchorProps("url", href, { previewNavigate: null, previewDoc: doc });
    const preventDefault = vi.fn();
    props?.onClick?.({ preventDefault, button: 0, metaKey: true, defaultPrevented: false } as unknown as React.MouseEvent);
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it("published site + siteNavigate: an internal-page link navigates client-side (no reload)", () => {
    const siteNavigate = vi.fn();
    const props = buildCtaAnchorProps("url", "/about", { previewNavigate: null, previewDoc: doc, siteNavigate });
    expect(props?.href).toBe("/about");
    const preventDefault = vi.fn();
    props?.onClick?.({ preventDefault, button: 0, defaultPrevented: false } as unknown as React.MouseEvent);
    expect(preventDefault).toHaveBeenCalled();
    expect(siteNavigate).toHaveBeenCalledWith("/about");
  });

  it("published site + siteNavigate: a modified click keeps native navigation (new tab)", () => {
    const siteNavigate = vi.fn();
    const props = buildCtaAnchorProps("url", "/about", { previewNavigate: null, previewDoc: doc, siteNavigate });
    const preventDefault = vi.fn();
    props?.onClick?.({ preventDefault, button: 0, metaKey: true, defaultPrevented: false } as unknown as React.MouseEvent);
    expect(preventDefault).not.toHaveBeenCalled();
    expect(siteNavigate).not.toHaveBeenCalled();
  });

  it("published site + siteNavigate: a scroll link is intercepted for client-side handling", () => {
    const siteNavigate = vi.fn();
    const props = buildCtaAnchorProps("scroll-to-section", "abc", {
      previewNavigate: null,
      previewDoc: doc,
      sections: [inlineSection],
      siteNavigate,
    });
    const preventDefault = vi.fn();
    props?.onClick?.({ preventDefault, button: 0, defaultPrevented: false } as unknown as React.MouseEvent);
    expect(preventDefault).toHaveBeenCalled();
  });

  it("published site + siteNavigate: a same-origin absolute url navigates client-side (not window.location)", () => {
    const siteNavigate = vi.fn();
    const href = `${window.location.origin}/somewhere-else`;
    const props = buildCtaAnchorProps("url", href, { previewNavigate: null, previewDoc: doc, siteNavigate });
    const preventDefault = vi.fn();
    props?.onClick?.({ preventDefault, button: 0, defaultPrevented: false } as unknown as React.MouseEvent);
    expect(preventDefault).toHaveBeenCalled();
    expect(siteNavigate).toHaveBeenCalledWith("/somewhere-else");
  });
});

describe("buildCtaAnchorProps — cta_click link_type + Ads conversion", () => {
  const doc = document;
  const fire = (type: string | undefined, target: string, extra: Record<string, unknown> = {}) => {
    const props = buildCtaAnchorProps(type, target, {
      previewNavigate: null,
      previewDoc: doc,
      ...extra,
    });
    props?.onClick?.({
      preventDefault: vi.fn(),
      button: 0,
      defaultPrevented: false,
    } as unknown as React.MouseEvent);
    return props;
  };

  beforeEach(() => {
    vi.mocked(trackGoogleEvent).mockClear();
    vi.mocked(trackGoogleAdsConversion).mockClear();
    vi.mocked(trackMetaPixelEvent).mockClear();
  });

  it("reports a tel: link as a PHONE lead (generate_lead_phone + generar_lead + phone Ads label + Meta Contact)", () => {
    fire("url", "tel:+34123456789");
    expect(trackGoogleEvent).toHaveBeenCalledWith("generate_lead_phone");
    expect(trackGoogleEvent).toHaveBeenCalledWith("generar_lead");
    expect(trackGoogleEvent).not.toHaveBeenCalledWith("cta_click", expect.anything());
    expect(trackGoogleAdsConversion).toHaveBeenCalledTimes(1);
    expect(trackGoogleAdsConversion).toHaveBeenCalledWith("phone");
    expect(trackMetaPixelEvent).toHaveBeenCalledWith("Contact");
  });

  it("a mailto: link fires NOTHING (email is not a measured contact channel)", () => {
    fire("url", "mailto:hola@example.com");
    expect(trackGoogleEvent).not.toHaveBeenCalled();
    expect(trackGoogleAdsConversion).not.toHaveBeenCalled();
    expect(trackMetaPixelEvent).not.toHaveBeenCalled();
  });

  it("reports a whatsapp-type link as a WhatsApp lead (generate_lead_whatsapp + generar_lead + WhatsApp Ads label + Meta Lead)", () => {
    fire("whatsapp", "+1 (234) 567-890");
    expect(trackMetaPixelEvent).toHaveBeenCalledWith("Lead");
    expect(trackGoogleEvent).toHaveBeenCalledWith("generate_lead_whatsapp");
    expect(trackGoogleEvent).toHaveBeenCalledWith("generar_lead");
    expect(trackGoogleEvent).not.toHaveBeenCalledWith("cta_click", expect.anything());
    expect(trackMetaPixelEvent).not.toHaveBeenCalledWith("Contact");
    expect(trackGoogleAdsConversion).toHaveBeenCalledTimes(1);
    expect(trackGoogleAdsConversion).toHaveBeenCalledWith("whatsapp");
  });

  it("reports a wa.me url typed as a plain url as a WhatsApp lead too (derived from href)", () => {
    fire("url", "https://wa.me/1234567890");
    expect(trackMetaPixelEvent).toHaveBeenCalledWith("Lead");
    expect(trackGoogleEvent).toHaveBeenCalledWith("generate_lead_whatsapp");
    expect(trackMetaPixelEvent).not.toHaveBeenCalledWith("Contact");
    expect(trackGoogleAdsConversion).toHaveBeenCalledWith("whatsapp");
  });

  it("reports a genuinely external url as a cta_click soft touch with NO Ads conversion", () => {
    fire("url", "https://other-domain.example/x");
    expect(trackGoogleEvent).toHaveBeenCalledWith("cta_click", { link_type: "external" });
    expect(trackGoogleEvent).not.toHaveBeenCalledWith("generar_lead");
    expect(trackMetaPixelEvent).toHaveBeenCalledWith("Contact");
    expect(trackGoogleAdsConversion).not.toHaveBeenCalled();
  });

  it("an internal-page click fires NOTHING (no cta_click, no Ads conversion, no Meta Contact)", () => {
    const siteNavigate = vi.fn();
    fire("url", "/about", { siteNavigate });
    expect(trackGoogleEvent).not.toHaveBeenCalled();
    expect(trackGoogleAdsConversion).not.toHaveBeenCalled();
    expect(trackMetaPixelEvent).not.toHaveBeenCalled();
    expect(siteNavigate).toHaveBeenCalledWith("/about");
  });

  it("an in-page scroll click fires NOTHING (no cta_click, no Ads conversion, no Meta Contact)", () => {
    fire("scroll-to-section", "abc", { sections: [inlineSection], siteNavigate: vi.fn() });
    expect(trackGoogleEvent).not.toHaveBeenCalled();
    expect(trackGoogleAdsConversion).not.toHaveBeenCalled();
    expect(trackMetaPixelEvent).not.toHaveBeenCalled();
  });

  it("a same-origin absolute url intercepted as internal nav fires NOTHING", () => {
    const siteNavigate = vi.fn();
    const href = `${window.location.origin}/somewhere-else`;
    fire("url", href, { siteNavigate });
    expect(trackGoogleEvent).not.toHaveBeenCalled();
    expect(trackGoogleAdsConversion).not.toHaveBeenCalled();
    expect(trackMetaPixelEvent).not.toHaveBeenCalled();
    expect(siteNavigate).toHaveBeenCalledWith("/somewhere-else");
  });
});

describe("ctaResolutionSections", () => {
  const node = { id: "n", navigation_mode: "page", page_slug: "x" } as unknown as Section;

  it("returns the full page.sections list (the canonical CTA resolution source)", () => {
    expect(ctaResolutionSections({ sections: [node] } as unknown as Page)).toEqual([node]);
  });

  it("returns an empty array when the page has no sections", () => {
    expect(ctaResolutionSections({} as unknown as Page)).toEqual([]);
  });
});
