/**
 * @file useHashScroll.ts
 * @description Scrolls to the element matching window.location.hash on page load.
 * Uses useLayoutEffect to set scroll position before the browser paints,
 * preventing the flash where users briefly see the top of the page
 * before it scrolls to the target section.
 *
 * @param ready - Set to true when the page content is in the DOM (e.g., after mount or data load)
 */

import { useLayoutEffect, useRef } from "react";

export function useHashScroll(ready: boolean = true) {
  const hasScrolled = useRef(false);

  useLayoutEffect(() => {
    if (!ready || hasScrolled.current) return;

    const hash = window.location.hash;
    if (!hash) return;

    const elementId = hash.slice(1);
    if (!elementId) return;

    const element = document.getElementById(elementId);
    if (element) {
      // "instant" prevents visible scroll animation from top → section
      element.scrollIntoView({ behavior: "instant", block: "start" });
      hasScrolled.current = true;
    }
  }, [ready]);
}
