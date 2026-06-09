import DOMPurify from "dompurify";

/**
 * Hosts allowed as <iframe> sources in permissively-sanitized HTML (HTML Block embeds).
 * Keep this in sync with the CSP `frameSrc` directive in server/web/index.ts.
 */
export const ALLOWED_IFRAME_HOSTS = [
  "google.com",
  "maps.google.com",
  "www.google.com",
  "youtube.com",
  "www.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "player.vimeo.com",
  "www.tickettailor.com",
];

function isAllowedIframeSrc(src: string): boolean {
  if (!src) return false;
  let host: string;
  try {
    // Resolve protocol-relative / relative URLs against a dummy https base.
    host = new URL(src, "https://invalid.local").hostname.toLowerCase();
  } catch {
    return false;
  }
  if (host === "invalid.local") return false; // relative/empty src — not a real embed
  return ALLOWED_IFRAME_HOSTS.some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`),
  );
}

// Register once: strip any <iframe> whose src host isn't in the allowlist.
// This applies to every DOMPurify.sanitize call, but only iframes survive the
// tag config in sanitizePermissive, so strict-mode output is unaffected.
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
 * snippets that ship their own CSS render correctly. `<script>` and inline
 * event handlers are still stripped, and iframes stay host-restricted via the
 * shared hook. Do NOT use this for ordinary rich-text fields — a `<style>` there
 * would leak global CSS.
 */
export function sanitizeEmbed(dirty: string): string {
  ensureIframeHook();
  return DOMPurify.sanitize(dirty, {
    USE_PROFILES: { html: true },
    ADD_TAGS: ["iframe", "style"],
    ADD_ATTR: ["allow", "allowfullscreen", "frameborder", "loading", "referrerpolicy", "title"],
    FORBID_TAGS: ["form", "input", "textarea", "select", "button", "object", "embed"],
    // Without FORCE_BODY a leading <style> is parsed into <head> and dropped by
    // the default body-only parse, so the snippet would lose its stylesheet.
    FORCE_BODY: true,
  });
}
