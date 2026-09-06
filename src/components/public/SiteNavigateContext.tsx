/**
 * @file SiteNavigateContext.tsx
 * @description Exposes react-router's client-side `navigate` to the public render
 * tree so CTA / nav / section links can navigate WITHOUT a full document reload.
 *
 * The published exported site is a hydrated React Router SPA. Internal links are
 * still rendered as real `<a href>` (SEO / no-JS / cmd-click), but when this
 * context provides a navigate fn, `buildCtaAnchorProps` and the nav menu upgrade
 * an unmodified left-click to a client-side transition (`e.preventDefault()` +
 * `navigate(href)`) — no blank-page flash, no asset re-fetch, no re-hydration.
 *
 * With no provider `useSiteNavigate()` returns `null`, so links keep their native
 * full-navigation behavior. The editor preview intentionally does NOT provide it
 * (its own `PreviewNavContext` handles in-iframe navigation); plain tests and the
 * editor admin also get `null`, so behavior there is unchanged. Mirrors the
 * sibling {@link file://./SiteBaseUrlContext.tsx} pattern.
 */

import { createContext, useContext } from "react";

/** A client-side navigate fn: `(to) => void`, matching react-router's `navigate(to)`. */
export type SiteNavigate = (to: string) => void;

const SiteNavigateContext = createContext<SiteNavigate | null>(null);

export const SiteNavigateProvider = SiteNavigateContext.Provider;

/** react-router's client-side navigate on the published site, or `null` when unavailable. */
export function useSiteNavigate(): SiteNavigate | null {
  return useContext(SiteNavigateContext);
}
