import { useLayoutEffect, useRef } from "react";

// Offset the landing so the target section's heading clears the sticky header
// instead of tucking under it. NavigationHeader publishes its real rendered height
// as `--nav-offset`; fall back to the default 64px bar before it has measured.
const DEFAULT_HEADER_OFFSET = 64;

function headerOffset(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--nav-offset");
  const px = parseFloat(raw);
  return Number.isFinite(px) ? px : DEFAULT_HEADER_OFFSET;
}

/**
 * On a fresh load at `/#section-<id>` (e.g. a nav link to a home-page section
 * clicked from a subpage), scroll to that section. Re-applies the scroll for a
 * short window as images/fonts above the target finish loading and shift the
 * layout — otherwise the first scroll position is stale and the page lands above
 * the section. Stops early once the visitor scrolls themselves.
 */
export function useHashScroll(ready: boolean = true) {
  const done = useRef(false);

  useLayoutEffect(() => {
    if (!ready || done.current) return;

    const hash = window.location.hash;
    if (!hash) return;
    const elementId = hash.slice(1);
    if (!elementId) return;

    let cancelled = false;
    let rafId = 0;
    let attempts = 0;

    const scrollToTarget = () => {
      const element = document.getElementById(elementId);
      if (!element) return;
      const top = element.getBoundingClientRect().top + window.scrollY - headerOffset();
      window.scrollTo({ top: Math.max(top, 0), behavior: "instant" as ScrollBehavior });
    };

    const userEvents = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      userEvents.forEach((e) => { window.removeEventListener(e, stop); });
      window.removeEventListener("load", onLoad);
    };

    // The visitor took over — stop correcting so we don't fight their scroll.
    function stop() {
      cancelled = true;
      done.current = true;
      cleanup();
    }

    // All images loaded — one final correction for the settled layout.
    function onLoad() {
      if (!cancelled) scrollToTarget();
    }

    // Re-scroll across the next ~0.5s of frames to track late layout shifts.
    const tick = () => {
      if (cancelled) return;
      scrollToTarget();
      if (++attempts < 30) {
        rafId = requestAnimationFrame(tick);
      } else {
        done.current = true;
        cleanup();
      }
    };

    userEvents.forEach((e) => { window.addEventListener(e, stop, { passive: true, once: true }); });
    window.addEventListener("load", onLoad, { once: true });

    scrollToTarget(); // immediate, pre-paint, when the element already exists
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [ready]);
}
