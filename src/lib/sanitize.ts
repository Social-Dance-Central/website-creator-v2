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
  // SEC-PUB-2: while `sandboxActive` (set synchronously around one sanitize call by
  // `withIframeSandbox`), every surviving author iframe gets the sandbox below and
  // loses its `allow=` permission list. Attributes set here are not re-validated.
  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (!sandboxActive || node.nodeName.toLowerCase() !== "iframe") return;
    node.setAttribute("sandbox", AUTHOR_IFRAME_SANDBOX);
    node.removeAttribute("allow");
  });
  iframeHookRegistered = true;
}

/**
 * The sandbox author `<iframe>`s get where author scripts are inert (the editor origin:
 * live preview, `/p/:slug`, `/:slug`, `/blog`). Embeds keep working (YouTube, Vimeo, maps,
 * ticket widgets: scripts, their own origin's storage, forms, popups that open as normal
 * tabs, fullscreen video), but the frame can never navigate the editor tab
 * (no `allow-top-navigation*`), and the author's `allow=` list is dropped so a frame
 * cannot ask for camera, microphone, location… under the editor's name. Exported sites
 * (their own origin) keep the iframes exactly as authored.
 */
const AUTHOR_IFRAME_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation";

let sandboxActive = false;

/** Run one synchronous sanitize call with (or without) the author-iframe sandbox. */
function withIframeSandbox(sandbox: boolean, run: () => string): string {
  const previous = sandboxActive;
  sandboxActive = sandbox;
  try {
    return run();
  } finally {
    sandboxActive = previous;
  }
}

/** Options for the iframe-keeping sanitizers. */
interface IframeSanitizeOptions {
  /**
   * Sandbox every author iframe with {@link AUTHOR_IFRAME_SANDBOX} and drop its `allow=`.
   * SafeHtml sets it whenever the author-scripts policy is inert (everywhere but the
   * exported site).
   */
  sandboxIframes?: boolean;
}

export function sanitizeStrict(dirty: string): string {
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: ["p", "br", "strong", "em", "u", "a", "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "img", "span"],
    ALLOWED_ATTR: ["href", "target", "rel", "src", "alt", "width", "height"],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  });
}

export function sanitizePermissive(dirty: string, options: IframeSanitizeOptions = {}): string {
  ensureIframeHook();
  return withIframeSandbox(options.sandboxIframes === true, () => DOMPurify.sanitize(dirty, {
    USE_PROFILES: { html: true },
    ADD_TAGS: ["iframe"],
    ADD_ATTR: ["allow", "allowfullscreen", "frameborder", "loading", "referrerpolicy", "title"],
    // iframe is intentionally NOT forbidden here — it is allowed but host-restricted
    // by the uponSanitizeElement hook above. object/embed remain blocked entirely.
    FORBID_TAGS: ["form", "input", "textarea", "select", "button", "object", "embed"],
  }));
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
 * would leak global CSS. `options.sandboxIframes`: see {@link IframeSanitizeOptions}.
 */
export function sanitizeEmbed(dirty: string, options: IframeSanitizeOptions = {}): string {
  ensureIframeHook();
  return withIframeSandbox(options.sandboxIframes === true, () => DOMPurify.sanitize(dirty, {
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
  }));
}
