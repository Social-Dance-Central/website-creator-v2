/**
 * @file useScrollReveal.ts
 * @description Hook that triggers entrance animations when sections scroll into view.
 * Uses IntersectionObserver to add `.is-visible` to `.scroll-reveal` containers.
 * Run-once: after revealing, the element is unobserved and stays visible.
 *
 * Threshold is `0` by default so tall sections (e.g. long legal text on a narrow
 * mobile viewport, where the element is taller than the viewport) always trigger —
 * a non-zero threshold is mathematically unreachable when `elementHeight > viewportHeight / threshold`.
 * A `fallbackMs` timer force-reveals the element if the observer hasn't fired by then,
 * so content is never left stuck at `opacity: 0` due to a browser or layout edge case.
 */

import { useRef, useCallback, useEffect } from "react";

interface UseScrollRevealOptions {
  /** Disable scroll-reveal (e.g. in preview mode) */
  disabled?: boolean;
  /** Fraction of element that must be visible (0–1). Default: 0 (any pixel). */
  threshold?: number;
  /** IntersectionObserver rootMargin. Default: "0px 0px -50px 0px" */
  rootMargin?: string;
  /** Force-reveal after this many ms if observer hasn't fired. Default: 1500. */
  fallbackMs?: number;
}

export function useScrollReveal({
  disabled = false,
  threshold = 0,
  rootMargin = "0px 0px -50px 0px",
  fallbackMs = 1500,
}: UseScrollRevealOptions = {}) {
  const observerRef = useRef<IntersectionObserver | null>(null);
  const elementRef = useRef<HTMLElement | null>(null);
  const hasRevealedRef = useRef(false);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Check for reduced motion preference
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  // Cleanup observer + timer on unmount
  useEffect(() => {
    return () => {
      observerRef.current?.disconnect();
      if (fallbackTimerRef.current !== null) {
        clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
    };
  }, []);

  const ref = useCallback(
    (node: HTMLElement | null) => {
      // Disconnect previous observer + clear previous fallback if element changes
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
      if (fallbackTimerRef.current !== null) {
        clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }

      elementRef.current = node;

      if (!node || disabled || hasRevealedRef.current) return;

      // If reduced motion or no IntersectionObserver, reveal immediately
      if (prefersReducedMotion || typeof IntersectionObserver === "undefined") {
        node.classList.add("is-visible");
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
              if (fallbackTimerRef.current !== null) {
                clearTimeout(fallbackTimerRef.current);
                fallbackTimerRef.current = null;
              }
            }
          }
        },
        { threshold, rootMargin },
      );

      observer.observe(node);
      observerRef.current = observer;

      // Safety net: if the observer never fires (e.g. layout edge case where the
      // element is mounted but never scrolled through), force-reveal after a delay.
      fallbackTimerRef.current = setTimeout(() => {
        if (hasRevealedRef.current) return;
        node.classList.add("is-visible");
        hasRevealedRef.current = true;
        observer.disconnect();
        observerRef.current = null;
        fallbackTimerRef.current = null;
      }, fallbackMs);
    },
    [disabled, threshold, rootMargin, prefersReducedMotion, fallbackMs],
  );

  return {
    ref,
    className: disabled ? "" : "scroll-reveal",
  };
}
