/**
 * Triggers entrance animations when sections scroll into view.
 * Uses IntersectionObserver to add `.is-visible` to `.scroll-reveal` containers.
 * Run-once: after revealing, the element is unobserved and stays visible.
 *
 * Threshold is `0` by default so tall sections always trigger even when
 * elementHeight > viewportHeight. Browsers without IntersectionObserver — and
 * users who prefer reduced motion — reveal content immediately.
 */

import { useRef, useCallback, useEffect, useState } from "react";

// --- first-load vs SPA-navigation detection --------------------------------
// `reveal-instant` (added in #315) suppresses the entrance animation for
// above-the-fold content so a page switch doesn't flash opacity:0 → fade-in.
// That anti-flash is only wanted on client-side SPA navigation *between* pages;
// on the FIRST page load above-the-fold content should still animate in.
// (On a wide/tall DESKTOP viewport almost every section starts in view, so the
// old "any section in view at mount → instant" shortcut froze all of them —
// the desktop-only "no entrance animations" bug.)
//
// `initialLoadSettled` starts false on every hard navigation (the module is
// freshly evaluated) and flips to true once the first page has painted. Section
// refs for the initial page run during that first commit, while it is still
// false, so they animate; sections that mount later (i.e. after a client-side
// SPA page switch) see true and take the instant anti-flash path.
let initialLoadSettled = false;
let settleScheduled = false;

function scheduleInitialLoadSettle(): void {
  if (settleScheduled || typeof window === "undefined") return;
  settleScheduled = true;
  const mark = () => { initialLoadSettled = true; };
  // Defer across two animation frames so the whole initial commit is covered
  // (including sections that mount within the first frame); fall back to a
  // macrotask where rAF is unavailable (e.g. jsdom / SSR).
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => requestAnimationFrame(mark));
  } else {
    setTimeout(mark, 0);
  }
}

/**
 * Test-only: force the first-load vs SPA-navigation state deterministically and
 * suppress the real rAF scheduler so it can't flip the flag mid-test. Not used
 * by application code.
 *
 * @internal test seam: the module-level first-load flag can't be reset any other way.
 */
export function __setScrollRevealSettledForTests(settled: boolean): void {
  initialLoadSettled = settled;
  settleScheduled = true;
}

interface UseScrollRevealOptions {
  /** Disable scroll-reveal (e.g. in preview mode). */
  disabled?: boolean;
  /** Fraction of element that must be visible (0–1). Default: 0 (any pixel). */
  threshold?: number;
  /** IntersectionObserver rootMargin. Default: "0px 0px -50px 0px" */
  rootMargin?: string;
}

export function useScrollReveal({
  disabled = false,
  threshold = 0,
  rootMargin = "0px 0px -50px 0px",
}: UseScrollRevealOptions = {}) {
  const observerRef = useRef<IntersectionObserver | null>(null);
  const elementRef = useRef<HTMLElement | null>(null);
  const hasRevealedRef = useRef(false);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    // `window` exists but `matchMedia` may not during a static prerender under jsdom
    // (jsdom does not implement matchMedia). Guard the METHOD, not just `window`, so
    // the render-phase initializer never throws server-side. The rendered output
    // (the `scroll-reveal` className) does not depend on this value, so returning
    // `false` here can't cause a hydration mismatch — the client's IntersectionObserver
    // ref callback still applies reduced-motion behavior after mount.
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleChange = (e: MediaQueryListEvent) => { setPrefersReducedMotion(e.matches); };
    mql.addEventListener("change", handleChange);
    return () => { mql.removeEventListener("change", handleChange); };
  }, []);

  useEffect(() => {
    // After the first page has painted, later mounts are SPA page switches.
    scheduleInitialLoadSettle();
    return () => {
      observerRef.current?.disconnect();
    };
  }, []);

  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }

      elementRef.current = node;

      if (!node || disabled || hasRevealedRef.current) return;

      if (prefersReducedMotion || typeof IntersectionObserver === "undefined") {
        node.classList.add("is-visible");
        hasRevealedRef.current = true;
        return;
      }

      // Above-the-fold at mount. On a client-side SPA page switch, reveal
      // INSTANTLY with no entrance animation so content already in view doesn't
      // flash opacity:0 → fade-in (a visible "jump" between pages). On the FIRST
      // page load, still play the entrance animation (add only `is-visible`) —
      // otherwise a wide/tall desktop, where everything starts in view, would
      // freeze every section with `reveal-instant` and show no animation at all.
      // Below-the-fold sections keep the scroll-reveal animation via the observer
      // below. Guarded for jsdom (getBoundingClientRect returns all-zeros there →
      // not "in view", so it falls through to the observer).
      const rect = node.getBoundingClientRect();
      const viewportH = window.innerHeight || document.documentElement.clientHeight || 0;
      const inViewportNow = viewportH > 0 && rect.top < viewportH && rect.bottom > 0;
      if (inViewportNow) {
        node.classList.add("is-visible");
        if (initialLoadSettled) node.classList.add("reveal-instant");
        hasRevealedRef.current = true;
        return;
      }

      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              observer.unobserve(entry.target);
              hasRevealedRef.current = true;
            }
          }
        },
        { threshold, rootMargin },
      );

      observer.observe(node);
      observerRef.current = observer;
    },
    [disabled, threshold, rootMargin, prefersReducedMotion],
  );

  return {
    ref,
    className: disabled ? "" : "scroll-reveal",
  };
}
