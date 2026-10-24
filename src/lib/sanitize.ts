import DOMPurify from "dompurify";

// Iframes from any host are allowed (owner-authored embeds — Billetweb, maps,
// TicketTailor, etc.). We only reject iframes with an empty/relative src, which
// are never a real third-party embed.
function isAllowedIframeSrc(src: string): boolean {
  if (!src) return false;
  let host: string;
  try {
    // Resolve protocol-relative / relative URLs against a dummy https base.
    const parsed = new URL(src, "https://invalid.local");
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) return false;
    host = parsed.hostname.toLowerCase();
  } catch {
    return false;
  }
  if (host === "invalid.local") return false; // relative/empty src — not a real embed
  return true;
}

// Register once: strip any <iframe> with an empty/relative src. Real third-party
// hosts are all allowed. This applies to every DOMPurify.sanitize call, but only
// iframes survive the tag config in sanitizePermissive, so strict-mode output is
// unaffected.
let iframeHookRegistered = false;
function ensureIframeHook(): void {
  if (iframeHookRegistered) return;
  DOMPurify.addHook("uponSanitizeElement", (node, data) => {
    if (data.tagName !== "iframe") return;
    const el = node as Element;
    const src = el.getAttribute("src") ?? "";
    if (!isAllowedIframeSrc(src)) {
      el.parentNode?.removeChild(el);
    }
  });
  iframeHookRegistered = true;
}

export function sanitizeStrict(dirty: string): string {
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: ["p", "br", "strong", "em", "u", "a", "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "img", "span"],
    ALLOWED_ATTR: ["href", "target", "rel", "src", "alt", "width", "height"],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  });
}

export function sanitizePermissive(dirty: string): string {
  ensureIframeHook();
  return DOMPurify.sanitize(dirty, {
    USE_PROFILES: { html: true },
    ADD_TAGS: ["iframe"],
    ADD_ATTR: ["allow", "allowfullscreen", "frameborder", "loading", "referrerpolicy", "title"],
    // iframe is intentionally NOT forbidden here — it is allowed but host-restricted
    // by the uponSanitizeElement hook above. object/embed remain blocked entirely.
    FORBID_TAGS: ["form", "input", "textarea", "select", "button", "object", "embed"],
  });
}

/**
 * Embed-grade sanitizer for owner-authored widget blocks (HTML Block, and the
 * non-script remainder of Script/Shortcode embeds). Same policy as
 * sanitizePermissive but additionally keeps `<style>` blocks so self-contained
 * snippets that ship their own CSS render correctly, and keeps link `target`
 * so embed links can open in a new tab. `<script>` and inline
 * event handlers are still stripped; iframes from any host are allowed (only
 * empty/relative-src iframes are dropped, via the shared hook). Do NOT use this
 * for ordinary rich-text fields — a `<style>` there
 * would leak global CSS.
 */
export function sanitizeEmbed(dirty: string): string {
  ensureIframeHook();
  return DOMPurify.sanitize(dirty, {
    USE_PROFILES: { html: true },
    ADD_TAGS: ["iframe", "style"],
    // `target` lets owner-authored links open in a new tab (e.g. store buttons in
    // an HTML Block). DOMPurify's html profile strips it by default. Browsers
    // imply rel="noopener" for target="_blank", and no `rel` is forced so the
    // destination keeps its referral data and the link keeps passing SEO credit.
    ADD_ATTR: ["allow", "allowfullscreen", "frameborder", "loading", "referrerpolicy", "title", "target"],
    FORBID_TAGS: ["form", "input", "textarea", "select", "button", "object", "embed"],
    // Without FORCE_BODY a leading <style> is parsed into <head> and dropped by
    // the default body-only parse, so the snippet would lose its stylesheet.
    FORCE_BODY: true,
  });
}
