/**
 * @file SiteBaseUrlContext.tsx
 * @description Exposes the site's own canonical base URL (origin) to the render
 * tree so CTA/nav link resolution can detect "this link points at my own site".
 *
 * The value is the page's site-wide `canonical_url` setting (e.g.
 * `https://mysite.com`). It lets {@link resolveCtaLink} reclassify an absolute
 * self-URL (a hand-typed `https://mysite.com/…` in an "Open URL" button) as an
 * in-page scroll / same-tab navigation instead of a new-tab external link.
 *
 * Why a context (not `window.location`): at prerender/SSR time `window` is a
 * placeholder origin, and in the editor preview the browser origin is the
 * editor's, not the site's — so `canonical_url` is the only reliable same-site
 * signal at render time, and it's deterministic across SSR + hydration. On the
 * published site, `buildCtaAnchorProps` additionally falls back to
 * `window.location` at click time for sites that never set `canonical_url`.
 *
 * With no provider (plain tests) `useSiteBaseUrl()` returns `null`, so link
 * resolution behaves exactly as before.
 */

import { createContext, useContext } from "react";

const SiteBaseUrlContext = createContext<string | null>(null);

export const SiteBaseUrlProvider = SiteBaseUrlContext.Provider;

/** The site's canonical base URL (origin), or `null` when unknown/unset. */
export function useSiteBaseUrl(): string | null {
  return useContext(SiteBaseUrlContext);
}
