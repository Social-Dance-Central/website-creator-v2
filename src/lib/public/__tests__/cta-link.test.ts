import { describe, it, expect, vi } from "vitest";
import { resolveCtaLink, buildCtaAnchorProps } from "@/lib/public/cta-link";
import type { Section } from "@/types";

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

  it("treats the editor 'scroll' alias the same as 'scroll-to-section'", () => {
    expect(resolveCtaLink("scroll", "abc")).toMatchObject({ kind: "scroll", href: "/#section-abc" });
  });

  it("links to the route (not a hash) when the target section is page-mode", () => {
    expect(resolveCtaLink("scroll-to-section", "p1", [pageSection])).toEqual({
      kind: "internal-page",
      href: "/about",
      slug: "about",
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
});

describe("buildCtaAnchorProps", () => {
  const doc = document;

  it("on the published site (no preview): scroll links are plain native anchors", () => {
    const props = buildCtaAnchorProps("scroll-to-section", "abc", {
      previewNavigate: null,
      previewDoc: doc,
    });
    expect(props).toEqual({ href: "/#section-abc" });
    expect(props?.onClick).toBeUndefined();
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
});
