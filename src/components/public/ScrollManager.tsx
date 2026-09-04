import { useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router";

/**
 * @file ScrollManager.tsx
 * @description Resets the window scroll to the top on client-side page changes.
 *
 * The published site is a React Router SPA: navigating between pages with `<Link>`
 * does not reload the document, and React Router (v7, non-data-router) does not
 * restore/reset scroll on its own. Without this, a visitor who scrolls down and
 * then follows a nav/footer link lands mid-page on the new page. This component,
 * mounted once inside `<BrowserRouter>`, scrolls to the top whenever the pathname
 * changes.
 *
 * When the destination carries a hash (e.g. `/about#section-team`, a deep link to
 * a section), scroll is left to `use-hash-scroll` — which is ready-gated on the
 * page's data and retries across layout shifts — so the two never fight.
 */
export function ScrollManager() {
  const { pathname, hash } = useLocation();
  const prevPathname = useRef<string | null>(null);

  useLayoutEffect(() => {
    // A section deep-link owns its own scroll (use-hash-scroll); don't override it.
    if (hash) {
      prevPathname.current = pathname;
      return;
    }
    // Only reset on an actual page change, not on hash-only updates.
    if (prevPathname.current !== null && prevPathname.current !== pathname) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    }
    prevPathname.current = pathname;
  }, [pathname, hash]);

  return null;
}
