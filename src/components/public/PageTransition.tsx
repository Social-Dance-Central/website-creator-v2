/**
 * @file PageTransition.tsx
 * @description A subtle fade-in on client-side (SPA) page changes for the
 * published site.
 *
 * The published exported site navigates between pages WITHOUT a reload
 * ([[SiteNavigateContext]]); without this the new page's content swaps in
 * abruptly. On each pathname change — not hash-only in-page scrolls — this fades
 * the routed content from 0 → 1 over `durationMs` via the Web Animations API —
 * long enough to read as a smooth transition rather than a flash.
 *
 * `durationMs` is configurable from the editor's Animation → Page Transition
 * control (default 800ms "relaxing"; 400ms "sharp"; the exported App passes 0 for
 * "none"). The exported `App` injects the resolved value; when omitted it defaults
 * to 800ms so existing callers are unchanged.
 *
 * Three deliberate guards:
 *  - `durationMs <= 0` disables the fade entirely (the "none" option): the page
 *    swaps in instantly, exactly as it did before this transition existed.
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

const DEFAULT_FADE_MS = 800;

export function PageTransition({
  children,
  durationMs = DEFAULT_FADE_MS,
}: {
  children: React.ReactNode;
  durationMs?: number;
}) {
  const { pathname } = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  const isFirst = useRef(true);

  useLayoutEffect(() => {
    if (isFirst.current) {
      // Don't animate the initial (prerendered) page — it's already visible.
      isFirst.current = false;
      return;
    }
    // "none" option: no fade — swap the page in instantly.
    if (durationMs <= 0) return;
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
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: durationMs, easing: "ease-out" });
  }, [pathname, durationMs]);

  return <div ref={ref}>{children}</div>;
}
