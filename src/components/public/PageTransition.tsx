/**
 * @file PageTransition.tsx
 * @description A subtle fade-in on client-side (SPA) page changes for the
 * published site.
 *
 * The published exported site navigates between pages WITHOUT a reload
 * ([[SiteNavigateContext]]); without this the new page's content swaps in
 * abruptly. On each pathname change — not hash-only in-page scrolls — this fades
 * the routed content from 0 → 1 over ~800ms via the Web Animations API — long
 * enough to read as a smooth transition rather than a flash.
 *
 * Two deliberate guards:
 *  - The INITIAL load is skipped: the prerendered content is already painted, and
 *    animating it from opacity 0 would re-introduce the very flash this change set
 *    out to remove.
 *  - `prefers-reduced-motion: reduce` disables the fade entirely.
 *
 * It renders a plain wrapper `<div>` and runs only in a layout effect, so it is
 * inert during prerender/SSR and produces no hydration mismatch (mirrors the
 * ScrollManager pattern).
 */

import { useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router";

const FADE_MS = 800;

export function PageTransition({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  const isFirst = useRef(true);

  useLayoutEffect(() => {
    if (isFirst.current) {
      // Don't animate the initial (prerendered) page — it's already visible.
      isFirst.current = false;
      return;
    }
    const el = ref.current;
    if (!el || typeof el.animate !== "function") return;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    // Keyframes end at the element's natural opacity (1), so no fill mode is
    // needed and no inline style lingers after the animation completes.
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: "ease-out" });
  }, [pathname]);

  return <div ref={ref}>{children}</div>;
}
