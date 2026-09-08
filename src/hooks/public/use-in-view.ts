/**
 * One-shot "has this element reached (or nearly reached) the viewport?" hook.
 *
 * Returns `{ ref, inView }`: attach `ref` to a DOM node and `inView` flips to
 * `true` the first time that node scrolls within `rootMargin` of the viewport,
 * then the observer disconnects (it never flips back). Use it to defer an
 * expensive, below-the-fold side-effect — e.g. injecting a heavy third-party
 * `<script>` — until the user is about to see it.
 *
 * SSG-safe: initial `inView` is a deterministic `false` (no `window` /
 * IntersectionObserver read during render), so the static prerender and the
 * client's first render agree — no hydration mismatch. The flip happens only in
 * an effect, after mount. Environments without IntersectionObserver (old
 * browsers, the bare-jsdom prerender that never runs effects, unit tests) fall
 * back to `inView = true` so the dependent effect still runs.
 *
 * Mirrors the guard pattern in `use-progressive-list.ts` / `use-scroll-reveal.ts`.
 */

import { useEffect, useRef, useState } from "react";

interface UseInViewOptions {
  /** IntersectionObserver rootMargin — pre-triggers before the node is on screen. */
  rootMargin?: string;
  /** Fraction of the node that must be visible (0–1). Default: 0 (any pixel). */
  threshold?: number;
  /** Skip observing and never flip `inView` (e.g. feature disabled). */
  disabled?: boolean;
}

interface UseInViewResult {
  ref: React.RefObject<HTMLDivElement | null>;
  inView: boolean;
}

export function useInView({
  rootMargin = "600px 0px",
  threshold = 0,
  disabled = false,
}: UseInViewOptions = {}): UseInViewResult {
  const ref = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (disabled) return;

    // No IntersectionObserver (old browsers, bare-jsdom prerender — which never
    // runs effects anyway — and unit tests): treat as in view so the dependent
    // side-effect still runs, matching use-progressive-list's fallback.
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }

    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true);
            observer.disconnect();
          }
        }
      },
      { rootMargin, threshold },
    );
    observer.observe(node);
    return () => { observer.disconnect(); };
  }, [rootMargin, threshold, disabled]);

  return { ref, inView };
}
