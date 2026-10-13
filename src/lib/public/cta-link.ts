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
import type { Page, Section } from "@/types";
import { normalizeUrl, internalPathSlug, sameSiteRelativeTarget } from "./url-utils";
import { goToSection, sectionHref } from "./section-navigation";
import { sectionOwnsPageUrl } from "./page-url";
import { usePreviewNav, type PreviewNavigate } from "@/components/public/PreviewNavContext";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { useSiteBaseUrl } from "@/components/public/SiteBaseUrlContext";
import { useSiteNavigate, type SiteNavigate } from "@/components/public/SiteNavigateContext";
import { trackMetaPixelEvent } from "@/lib/meta-pixel";
import { trackGoogleEvent } from "@/lib/google-tags";
import { trackContactClick } from "./whatsapp-link-tracker";

/** Extract the section id from a `#section-<id>` fragment, else `null`. */
function sectionIdFromHash(hash: string): string | null {
  const match = /^#section-(.+)$/.exec(hash);
  return match?.[1] ?? null;
}

export type ResolvedCtaLink =
  | { kind: "scroll"; href: string; sectionId: string; external: false }
  | { kind: "internal-page"; href: string; slug: string; external: false }
  | { kind: "external"; href: string; external: boolean };

export interface CtaAnchorProps {
  href: string;
  target?: string;
  rel?: string;
  onClick?: (e: React.MouseEvent) => void;
  // Marks a platform-owned CTA anchor so the global hand-written-`wa.me` link
  // tracker (whatsapp-link-tracker.ts) skips it — these already fire their own
  // events via the onClick below and must not be double-counted.
  "data-sdc-cta"?: string;
}

function isExternalHref(href: string): boolean {
  return href.startsWith("http://") || href.startsWith("https://") || href.startsWith("//");
}

/**
 * Classify an "external"-kind CTA destination for the GA4 `cta_click` event so
 * contact channels are reported distinctly instead of all rolling up as
 * "external". Derived from the resolved `href` (not the raw action `type`) so a
 * `wa.me` / `api.whatsapp.com` link typed as a plain "url" is still counted as
 * WhatsApp. `tel:` → "phone", `mailto:` → "email", everything else → "external".
 */
function externalLinkType(
  type: string | undefined,
  href: string,
): "whatsapp" | "phone" | "email" | "external" {
  if (type === "whatsapp" || href.includes("wa.me/") || href.includes("api.whatsapp.com")) {
    return "whatsapp";
  }
  if (href.startsWith("tel:")) return "phone";
  if (href.startsWith("mailto:")) return "email";
  return "external";
}

/**
 * Sections a CTA target resolves against — always the FULL page list (including
 * structural page nodes), never a render-filtered list. Shared by every CTA
 * render path (hero, bottom, floating) so a "go to page or section" target that
 * points at a page node resolves to that page's `/slug` identically everywhere.
 * Resolving against a filtered list (e.g. the hero's render list, which drops
 * page nodes) silently downgrades page links to dead `/#section-<id>` anchors.
 */
export function ctaResolutionSections(page: Page): Section[] {
  return page.sections ?? [];
}

/**
 * Map a CTA action (`type` + `target`) to a concrete link destination.
 *
 * `type` accepts the values stored by the editors: "url" (or unset), "whatsapp",
 * and "scroll" / "scroll-to-section". `sections` is only needed to detect a
 * "page"-mode section target (which lives on its own route); omit it and a
 * section target resolves to an in-page `#anchor`.
 *
 * `siteBaseUrl` is the site's own canonical origin (from `canonical_url`). When
 * a "url" target is an absolute URL on that same origin it is relativized so it
 * behaves like an internal link (same tab) or an in-page scroll (same page /
 * `#section-<id>`) instead of opening in a new tab.
 *
 * Returns `null` when there is no usable destination (empty/unsafe target).
 */
export function resolveCtaLink(
  type: string | undefined,
  target: string | undefined | null,
  sections: Section[] = [],
  siteBaseUrl?: string | null,
): ResolvedCtaLink | null {
  if (!target) return null;

  if (type === "scroll-to-section") {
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

  // "url" or unspecified: an absolute URL that points at our OWN site should
  // behave like an internal link (same tab) / in-page scroll (same page /
  // #section), not a new-tab external link.
  const sameSite = sameSiteRelativeTarget(target, siteBaseUrl);
  if (sameSite) {
    const sectionId = sectionIdFromHash(sameSite.hash);
    if (sectionId && sections.some((s) => s.id === sectionId)) {
      return { kind: "scroll", href: sectionHref(sectionId, sections), sectionId, external: false };
    }
    const sameSiteSlug = sameSite.path.replace(/^\//, "").split(/[?#]/)[0] ?? "";
    return {
      kind: "internal-page",
      href: `${sameSite.path}${sameSite.hash}`,
      slug: sameSiteSlug,
      external: false,
    };
  }

  // Otherwise distinguish a (relative) internal path from an external URL.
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
  /** Site's own canonical origin — relativizes same-site absolute URLs. */
  siteBaseUrl?: string | null;
  /**
   * Published site only: react-router's client-side navigate. When present, an
   * internal-page or cross-page section link navigates without a full document
   * reload (progressive enhancement over the native `<a href>`). `null` in the
   * editor preview / admin / tests → native anchor behavior.
   */
  siteNavigate?: SiteNavigate | null;
}

/**
 * Published-site click-time fallback: when an "external" CTA actually resolves
 * to the current origin at runtime (a site with no `canonical_url`, so it
 * couldn't be relativized at render time), keep the click in the same tab —
 * scroll for the same page, navigate otherwise — instead of opening a new tab.
 *
 * Returns `"scroll"` / `"navigate"` when it handled the click, else `null` (the
 * native anchor behavior runs). No-ops for modified / non-left clicks so
 * cmd/middle-click still open a new tab as the user intends.
 */
function interceptSameOriginClick(
  e: React.MouseEvent,
  href: string,
  sections: Section[],
  doc: Document,
  siteNavigate: SiteNavigate | null,
): "scroll" | "navigate" | null {
  if (typeof window === "undefined" || e.defaultPrevented) return null;
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  let url: URL;
  try {
    url = new URL(href, window.location.href);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin) return null;

  // Same page (path + query) → in-page scroll to the hash target if any.
  if (url.pathname === window.location.pathname && url.search === window.location.search) {
    e.preventDefault();
    const sectionId = sectionIdFromHash(url.hash);
    if (sectionId) {
      goToSection(sectionId, { sections, doc, isPreview: false });
    } else if (url.hash) {
      doc.getElementById(url.hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    if (url.hash) window.history.replaceState(null, "", url.hash);
    return "scroll";
  }

  // Same origin, different page → same-tab navigation. Prefer client-side
  // (no-reload) navigation when react-router's navigate is available.
  e.preventDefault();
  const dest = `${url.pathname}${url.search}${url.hash}`;
  if (siteNavigate) {
    siteNavigate(dest);
  } else {
    window.location.assign(dest);
  }
  return "navigate";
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
  const link = resolveCtaLink(type, target, sections, ctx.siteBaseUrl);
  if (!link) return null;

  const props: CtaAnchorProps = { href: link.href, "data-sdc-cta": "" };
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
    // Published site: upgrade internal navigation to a client-side (no-reload) SPA
    // transition when react-router's navigate is available, and report the click to
    // the analytics/ads tags. The native `<a href>` stays as the no-JS / cmd-click /
    // crawler fallback; every tag call is a no-op unless that tag is loaded
    // (⇒ marketing consent granted).
    // Only clicks that lead OUT are reported. The contact channels — WhatsApp and phone
    // (tel:) — are leads via trackContactClick: GA4 `generate_lead_whatsapp` /
    // `generate_lead_phone` + the general `generar_lead`, the channel's own Google Ads
    // conversion label, and Meta "Lead" (WhatsApp) / "Contact" (phone). Email (mailto:)
    // is not a contact channel the sites measure, so it fires nothing. Generic external
    // links stay soft touches — Meta "Contact" + GA4 `cta_click`, no Ads conversion.
    // Same-site navigation (internal-page links, in-page scroll, and an "external" link
    // intercepted as same-origin) is pure navigation and fires nothing, to keep
    // Meta/Google conversion data clean.
    const siteNavigate = ctx.siteNavigate ?? null;
    // Modified / non-left clicks (cmd/ctrl/shift/alt, middle-click) keep native
    // behavior so the user can still open a link in a new tab / window.
    const isModifiedClick = (e: React.MouseEvent) =>
      e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;

    props.onClick = (e) => {
      if (link.kind === "external") {
        // Runtime same-origin fallback for sites with no `canonical_url` set: an
        // absolute self-URL couldn't be relativized at render time, so downgrade
        // it to same-tab client-side navigation / in-page scroll here at click time.
        const intercepted = interceptSameOriginClick(e, link.href, sections, ctx.previewDoc, siteNavigate);
        // When intercepted it's internal (same-origin) navigation, not a contact —
        // fire nothing. Otherwise it's a real contact/outbound click: report it.
        if (!intercepted) {
          const linkType = externalLinkType(type, link.href);
          if (linkType === "whatsapp" || linkType === "phone") {
            trackContactClick(linkType);
          } else if (linkType === "external") {
            // Generic outbound link: a soft "Contact" touch, never an Ads conversion.
            trackMetaPixelEvent("Contact");
            trackGoogleEvent("cta_click", { link_type: linkType });
          }
          // linkType === "email": deliberately not measured.
        }
        return;
      }

      if (link.kind === "internal-page") {
        // Navigation to another page of our OWN site is not a contact/conversion, so
        // it fires nothing (no Meta "Contact", no `cta_click`, no Ads conversion) —
        // same as an in-page scroll.
        if (siteNavigate && !e.defaultPrevented && !isModifiedClick(e)) {
          e.preventDefault();
          siteNavigate(link.href);
        }
        return;
      }

      // link.kind === "scroll": in-page scroll is navigation, not a conversion.
      // Route through goToSection so a same-page target scrolls and a cross-page
      // target navigates client-side — both without a blank-page reload flash.
      if (siteNavigate && !e.defaultPrevented && !isModifiedClick(e)) {
        e.preventDefault();
        goToSection(link.sectionId, {
          sections,
          doc: ctx.previewDoc,
          navigate: siteNavigate,
        });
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
  const siteBaseUrl = useSiteBaseUrl();
  const siteNavigate = useSiteNavigate();
  return buildCtaAnchorProps(type, target, { previewNavigate, previewDoc, sections, siteBaseUrl, siteNavigate });
}
