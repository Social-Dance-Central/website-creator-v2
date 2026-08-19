/**
 * @file meta-pixel.ts
 * @description Shared runtime for the Meta (Facebook) Pixel on the exported/published site.
 * Unlike PostHog (which runs cookieless/anonymous by default), the Meta Pixel sets cookies
 * (`_fbp`) and sends data to Meta, so it is strictly consent-first: nothing is loaded, no
 * `fbevents.js` request is made, and no events are sent until the visitor grants **marketing**
 * consent (the banner "Accept all" or the footer "Manage Cookies" dialog).
 *
 * The exported `<head>` only advertises the configured pixel id via `window.__metaPixelId`; the
 * actual base-code load + `init` + `PageView` happens here in `applyMetaPixelConsent()` the moment
 * marketing consent is present (on mount for a returning consented visitor, or right after they
 * accept). All of this is a no-op in the editor preview, where no pixel id is injected.
 */

import { getCookiePreferences } from "@/lib/cookie-consent";

/** Meta's `fbq` function (queue stub + real fn share this call signature). */
type MetaPixelFn = (...args: unknown[]) => void;

interface MetaPixelWindow {
  fbq?: MetaPixelFn;
  _fbq?: MetaPixelFn;
  __metaPixelId?: string;
  __metaPixelLoaded?: boolean;
}

/** The Meta base-code loader source, kept identical to the official snippet. */
const FBEVENTS_SRC = "https://connect.facebook.net/en_US/fbevents.js";

function metaWindow(): MetaPixelWindow | undefined {
  if (typeof window === "undefined") return undefined;
  return window as unknown as MetaPixelWindow;
}

/** The configured pixel id, injected into the exported `<head>`. Undefined in the editor
 *  preview and on sites without the pixel enabled — which keeps every side effect export-only. */
export function getMetaPixelId(): string | undefined {
  return metaWindow()?.__metaPixelId;
}

/** True when the exported page advertises a pixel id (⇒ Meta Pixel enabled for this site). */
export function isMetaPixelConfigured(): boolean {
  return typeof getMetaPixelId() === "string" && getMetaPixelId() !== "";
}

/** Returns the `fbq` global once the pixel has actually loaded (⇒ consent granted), else undefined. */
export function getMetaPixel(): MetaPixelFn | undefined {
  const w = metaWindow();
  return w?.__metaPixelLoaded ? w.fbq : undefined;
}

/** Injects Meta's base code (defines `fbq`, loads `fbevents.js`), inits the pixel, and sends the
 *  initial PageView. Idempotent via `window.__metaPixelLoaded`. Only called once consent is known. */
function loadMetaPixel(id: string): void {
  const w = metaWindow();
  if (!w || w.__metaPixelLoaded) return;

  // Official Meta Pixel base code (defines fbq + queue, injects fbevents.js).
  /* eslint-disable */
  (function (f: any, b: any, e: any, v: any, n?: any, t?: any, s?: any) {
    if (f.fbq) return;
    n = f.fbq = function () {
      n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
    };
    if (!f._fbq) f._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = "2.0";
    n.queue = [];
    t = b.createElement(e);
    t.async = true;
    t.src = v;
    s = b.getElementsByTagName(e)[0];
    if (s && s.parentNode) s.parentNode.insertBefore(t, s);
    else b.head.appendChild(t);
  })(w, document, "script", FBEVENTS_SRC);
  /* eslint-enable */

  w.__metaPixelLoaded = true;
  const fbq = w.fbq;
  if (!fbq) return;
  fbq("init", id);
  fbq("track", "PageView");
}

/**
 * Reconcile the Meta Pixel with the visitor's stored decision. Called on mount and whenever the
 * choice changes. No-op unless the pixel is configured for this (exported) site.
 *  - marketing granted  → load the pixel (once) and start tracking.
 *  - marketing declined → if it was already loaded this session, revoke consent (stop sending).
 */
export function applyMetaPixelConsent(): void {
  const id = getMetaPixelId();
  if (!id) return; // Not the exported site, or pixel disabled → nothing to do.
  const prefs = getCookiePreferences();
  if (prefs?.marketing === true) {
    loadMetaPixel(id);
  } else {
    // Declined / no decision yet: never load. If a previous grant already loaded it, stop sending.
    getMetaPixel()?.("consent", "revoke");
  }
}

/**
 * Track a Meta standard event (e.g. "Lead", "Contact"). No-op unless the pixel has loaded — which
 * only happens on the exported site after marketing consent — so pre-consent and editor-preview
 * clicks never leak an event.
 */
export function trackMetaPixelEvent(name: string, params?: Record<string, unknown>): void {
  const fbq = getMetaPixel();
  if (!fbq) return;
  if (params) fbq("track", name, params);
  else fbq("track", name);
}
