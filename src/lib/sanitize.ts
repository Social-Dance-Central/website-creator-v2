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

// Register once: strip any <iframe> with an empty/relative src (and, on the editor
// origin, one of the editor itself). Real third-party hosts are all allowed. This applies to every DOMPurify.sanitize call, but only
// iframes survive the tag config in sanitizePermissive, so strict-mode output is
// unaffected.
let iframeHookRegistered = false;
function ensureIframeHook(): void {
  if (iframeHookRegistered) return;
  DOMPurify.addHook("uponSanitizeElement", (node, data) => {
    if (data.tagName !== "iframe") return;
    const el = node as Element;
    const src = el.getAttribute("src") ?? "";
    // On the editor origin an iframe of the editor itself would get the sandbox below with
    // `allow-scripts allow-same-origin`, i.e. no sandbox at all: a hidden `/#access_token=…` frame
    // could swap the viewer's session, a transparent `/edit/…` frame could clickjack them. Dropped.
    if (!isAllowedIframeSrc(src) || (sandboxActive && isCurrentOriginFrame(src))) {
      el.parentNode?.removeChild(el);
    }
  });
  // SEC-PUB-2: while `sandboxActive` (set synchronously around one sanitize call by
  // `withIframeSandbox`), every surviving author iframe gets the sandbox below and keeps
  // only the harmless features of its `allow=` list, and a link (or area) that would
  // navigate the editor tab (`target="_top"` / `"_parent"`, which from inside the preview
  // iframe IS the editor) opens a new tab instead. Attributes set here are not re-validated.
  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (!sandboxActive) return;
    const target = node.getAttribute("target");
    if (target !== null && /^\s*_(top|parent)\s*$/i.test(target)) node.setAttribute("target", "_blank");
    if (node.nodeName.toLowerCase() !== "iframe") return;
    node.setAttribute("sandbox", AUTHOR_IFRAME_SANDBOX);
    const allow = sandboxedAllow(node.getAttribute("allow"));
    if (allow) node.setAttribute("allow", allow);
    else node.removeAttribute("allow");
  });
  iframeHookRegistered = true;
}

/**
 * The sandbox author `<iframe>`s get where author scripts are inert (the editor origin:
 * live preview, `/p/:slug`, `/:slug`, `/blog`). Embeds keep working (YouTube, Vimeo, maps,
 * ticket widgets: scripts, their own origin's storage, forms, popups that open as normal
 * tabs, fullscreen video, a widget's alert/confirm/print and its downloads), but the frame
 * can never navigate the editor tab (no `allow-top-navigation*`). None of these tokens lets
 * the frame reach the editor: `allow-same-origin` keeps the frame's OWN origin, which is why
 * a frame of the editor's own origin is dropped altogether (`isCurrentOriginFrame`).
 * Exported sites (their own origin) keep the iframes exactly as authored.
 */
const AUTHOR_IFRAME_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation allow-modals allow-downloads";

/**
 * The `allow=` features a sandboxed author iframe may keep: players need them (protected
 * audio/video, picture-in-picture, fullscreen, autoplay) and none of them prompts the
 * viewer. Everything else (camera, microphone, geolocation, payment, clipboard…) is
 * dropped, so a frame cannot ask for it under the editor's name.
 */
const SANDBOXED_IFRAME_FEATURES: ReadonlySet<string> = new Set(["autoplay", "encrypted-media", "fullscreen", "picture-in-picture"]);

/** The author's `allow=` list reduced to {@link SANDBOXED_IFRAME_FEATURES} (feature names only, no origin lists). */
function sandboxedAllow(raw: string | null): string {
  if (!raw) return "";
  const kept = new Set<string>();
  for (const directive of raw.split(";")) {
    const feature = directive.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
    if (SANDBOXED_IFRAME_FEATURES.has(feature)) kept.add(feature);
  }
  return [...kept].join("; ");
}

/**
 * Whether an iframe `src` points at the page's own host (the editor, when sandboxing). The
 * scheme and port are ignored on purpose: `http://<editor>` is upgraded to https by HSTS
 * and would load the editor all the same. Without a `location` (no DOM) nothing matches.
 */
function isCurrentOriginFrame(src: string): boolean {
  const here = typeof location === "undefined" ? "" : location.hostname.toLowerCase();
  if (!here) return false;
  try {
    return new URL(src, location.href).hostname.toLowerCase() === here;
  } catch {
    return false;
  }
}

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
   * The editor-origin rules: sandbox every author iframe with {@link AUTHOR_IFRAME_SANDBOX}
   * (keeping only {@link SANDBOXED_IFRAME_FEATURES} of its `allow=`), drop an iframe of the
   * page's own origin, and make `target="_top"`/`"_parent"` links open a new tab. SafeHtml
   * sets it whenever the author-scripts policy is inert (everywhere but the exported site).
   */
  sandboxIframes?: boolean;
}

/** `options.sandboxIframes`: the editor-origin link rule (no `_top`/`_parent`), see {@link IframeSanitizeOptions}. */
export function sanitizeStrict(dirty: string, options: IframeSanitizeOptions = {}): string {
  ensureIframeHook();
  return withIframeSandbox(options.sandboxIframes === true, () => DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: ["p", "br", "strong", "em", "u", "a", "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "img", "span"],
    ALLOWED_ATTR: ["href", "target", "rel", "src", "alt", "width", "height"],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  }));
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
