/**
 * Progressively reveals a long list as the user scrolls, so a gallery with
 * hundreds/thousands of images never mounts every `<img>` at once.
 *
 * Why: even with `loading="lazy"`, placing 1000+ image nodes into the DOM at
 * mount costs layout/decode/memory, and if the images collapse to ~0px height
 * before load the browser fires every request at once (the "nothing loads until
 * everything loads" flood). Windowing caps how many nodes exist at any time.
 *
 * SSG-safe: the initial `visibleCount` is a deterministic constant (no `window`
 * or IntersectionObserver read during render), so the static prerender and the
 * client's first render agree — no hydration mismatch. Growth happens only in an
 * effect, after mount. Browsers/environments without IntersectionObserver (old
 * browsers, the bare-jsdom prerender that never runs effects, unit tests) fall
 * back to rendering everything, so nothing is ever permanently hidden.
 *
 * Mirrors the guard pattern in `use-scroll-reveal.ts`.
 */

import { useEffect, useRef, useState } from "react";

interface UseProgressiveListOptions {
  /** How many items render on first paint (and in the prerendered HTML). */
  initialBatch?: number;
  /** How many more items are revealed each time the sentinel scrolls into view. */
  batchStep?: number;
  /** IntersectionObserver rootMargin — pre-loads the next batch before it's on screen. */
  rootMargin?: string;
}

interface UseProgressiveListResult {
  /** Number of items to render right now (never exceeds `total`). */
  visibleCount: number;
  /** Attach to a sentinel element placed after the rendered items. */
  sentinelRef: React.RefObject<HTMLDivElement | null>;
}

export function useProgressiveList(
  total: number,
  { initialBatch = 60, batchStep = 60, rootMargin = "800px 0px" }: UseProgressiveListOptions = {},
): UseProgressiveListResult {
  const [visibleCount, setVisibleCount] = useState<number>(() => Math.min(initialBatch, total));
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // No IntersectionObserver (old browsers, bare-jsdom prerender — which never
    // runs effects anyway — and unit tests): render everything so nothing hides.
    if (typeof IntersectionObserver === "undefined") {
      setVisibleCount(total);
      return;
    }

    // Already showing everything → nothing to observe.
    if (visibleCount >= total) return;

    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisibleCount((c) => Math.min(c + batchStep, total));
          }
        }
      },
      { rootMargin },
    );
    observer.observe(node);
    return () => { observer.disconnect(); };
  }, [total, batchStep, rootMargin, visibleCount]);

  // Clamp in case `total` shrank (e.g. images removed in the editor).
  return { visibleCount: Math.min(visibleCount, total), sentinelRef };
}
