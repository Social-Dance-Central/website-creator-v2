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
      element.scrollIntoView({ behavior: "instant", block: "start" });
      hasScrolled.current = true;
    }
  }, [ready]);
}
