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
    if (typeof window === "undefined") return false;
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
