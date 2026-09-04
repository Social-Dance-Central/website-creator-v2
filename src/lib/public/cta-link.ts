/**
 * @file cta-link.ts
 * @description Resolve a CTA / nav destination (an action `type` + `target`)
 * into real anchor (`<a href>`) props.
 *
 * "Go somewhere" controls should be standard links so they work on the published
 * site with zero JS: in-page section targets become native `#section-<id>`
 * anchors (browser scrolls + updates the URL hash), external/WhatsApp targets
 * become `https://…` anchors that open in a new tab, and internal-page targets
 * link to `/<slug>`.
 *
 * In the editor preview (the `PreviewNav` context is present) clicks are
 * intercepted so the action happens *inside the preview iframe* — scroll the
 * previewed document or switch the preview pane — instead of navigating for
 * real. On the published site there is no preview context, so the anchor's
 * native behavior runs.
 */
import type React from "react";
import type { Section } from "@/types";
import { normalizeUrl, internalPathSlug } from "./url-utils";
import { goToSection, sectionHref } from "./section-navigation";
import { sectionOwnsPageUrl } from "@/lib/page-nodes";
import { usePreviewNav, type PreviewNavigate } from "@/components/public/PreviewNavContext";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { trackMetaPixelEvent } from "@/lib/meta-pixel";
import { trackGoogleEvent, trackGoogleAdsConversion } from "@/lib/google-tags";

export type ResolvedCtaLink =
  | { kind: "scroll"; href: string; sectionId: string; external: false }
  | { kind: "internal-page"; href: string; slug: string; external: false }
  | { kind: "external"; href: string; external: boolean };

export interface CtaAnchorProps {
  href: string;
  target?: string;
  rel?: string;
  onClick?: (e: React.MouseEvent) => void;
}

function isExternalHref(href: string): boolean {
  return href.startsWith("http://") || href.startsWith("https://") || href.startsWith("//");
}

/**
 * Map a CTA action (`type` + `target`) to a concrete link destination.
 *
 * `type` accepts the values stored by the editors: "url" (or unset), "whatsapp",
 * and "scroll" / "scroll-to-section". `sections` is only needed to detect a
 * "page"-mode section target (which lives on its own route); omit it and a
 * section target resolves to an in-page `#anchor`.
 *
 * Returns `null` when there is no usable destination (empty/unsafe target).
 */
export function resolveCtaLink(
  type: string | undefined,
  target: string | undefined | null,
  sections: Section[] = [],
): ResolvedCtaLink | null {
  if (!target) return null;

  if (type === "scroll" || type === "scroll-to-section") {
    const section = sections.find((s) => s.id === target);
    // A section that owns its own route — a page, or a hidden page pinned to its
    // own slug — links to that route instead of scrolling.
    if (section && sectionOwnsPageUrl(section)) {
      const slug = section.page_slug ?? "";
      return { kind: "internal-page", href: `/${slug}`, slug, external: false };
    }
    // Page-aware anchor so it works from any route: a section on the home page is
    // `/#section-<id>`, a section on a sub-page is `/<slug>#section-<id>`. On the
    // owning page it's a pure fragment scroll (no reload); from elsewhere it
    // navigates to that page and `ScrollManager` finishes the scroll on load.
    return { kind: "scroll", href: sectionHref(target, sections), sectionId: target, external: false };
  }

  if (type === "whatsapp") {
    const digits = target.replace(/[^0-9]/g, "");
    if (!digits) return null;
    return { kind: "external", href: `https://wa.me/${digits}`, external: true };
  }

  // "url" or unspecified: distinguish an internal path from an external URL.
  const slug = internalPathSlug(target);
  if (slug !== null) {
    return { kind: "internal-page", href: `/${slug}`, slug, external: false };
  }
  const href = normalizeUrl(target);
  if (href === "#") return null; // empty / blocked (javascript:, data:, …)
  return { kind: "external", href, external: isExternalHref(href) };
}

/**
 * Resolve the effective CTA action for a secondary CTA (bottom / floating) that
 * inherits from the main CTA. A blank own-target (`undefined`, `""`, whitespace)
 * means "use the main CTA" — type and target inherit together so they never mix
 * (e.g. a floating `scroll` type pointing at the main CTA's `url` target).
 */
export function resolveInheritedCta(
  ownType: string | undefined,
  ownTarget: string | undefined,
  mainType: string | undefined,
  mainTarget: string | undefined,
): { type: string | undefined; target: string | undefined } {
  if (ownTarget && ownTarget.trim() !== "") {
    return { type: ownType ?? mainType, target: ownTarget };
  }
  return { type: mainType, target: mainTarget };
}

interface CtaAnchorContext {
  /** Non-null only inside the editor preview. */
  previewNavigate: PreviewNavigate | null;
  /** Document the page renders into (iframe doc in preview, else global). */
  previewDoc: Document;
  /** All sections — used to resolve "page"-mode section targets. */
  sections?: Section[];
}

/**
 * Build spreadable `<a>` props for a CTA destination. Returns `null` when there
 * is no usable target (caller should fall back to a plain, inert control).
 *
 * Pure (no hooks) so it can be used inside `.map()` loops; pass the preview
 * context in. Single-use components can use {@link useCtaAnchorProps} instead.
 */
export function buildCtaAnchorProps(
  type: string | undefined,
  target: string | undefined | null,
  ctx: CtaAnchorContext,
): CtaAnchorProps | null {
  const sections = ctx.sections ?? [];
  const link = resolveCtaLink(type, target, sections);
  if (!link) return null;

  const props: CtaAnchorProps = { href: link.href };
  if (link.external) {
    props.target = "_blank";
    props.rel = "noopener noreferrer";
  }

  // Editor preview only: intercept in-page scroll + internal-page navigation so
  // the click acts inside the preview iframe instead of navigating for real.
  // External / WhatsApp links keep their native new-tab behavior even here.
  const nav = ctx.previewNavigate;
  if (nav !== null) {
    if (link.kind === "scroll") {
      const sectionId = link.sectionId;
      props.onClick = (e) => {
        e.preventDefault();
        goToSection(sectionId, { sections, doc: ctx.previewDoc, isPreview: true, onPreviewNavigate: nav });
      };
    } else if (link.kind === "internal-page") {
      const slug = link.slug;
      props.onClick = (e) => {
        e.preventDefault();
        nav(slug || null);
      };
    }
  } else {
    // Published site: report the click to the analytics/ads tags. Native navigation is unaffected;
    // every call is a no-op unless the relevant tag is loaded (⇒ marketing consent granted).
    // - Meta: "Contact" on every CTA click (unchanged).
    // - Google: only clicks that lead OUT / to booking (WhatsApp, external links, an internal
    //   booking page) count as a conversion — in-page scroll CTAs are navigation, not conversions,
    //   so they're excluded to keep Google Ads bidding data clean.
    const isBookingClick = link.kind !== "scroll";
    props.onClick = () => {
      trackMetaPixelEvent("Contact");
      if (isBookingClick) {
        trackGoogleEvent("cta_click", {
          link_type: type === "whatsapp" ? "whatsapp" : link.kind,
        });
        trackGoogleAdsConversion();
      }
    };
  }
  return props;
}

/** Hook form of {@link buildCtaAnchorProps} for single-use components. */
export function useCtaAnchorProps(
  type: string | undefined,
  target: string | undefined | null,
  sections?: Section[],
): CtaAnchorProps | null {
  const previewNavigate = usePreviewNav();
  const previewDoc = usePreviewDocument();
  return buildCtaAnchorProps(type, target, { previewNavigate, previewDoc, sections });
}
