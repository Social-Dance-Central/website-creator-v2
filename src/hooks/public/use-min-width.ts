import { useEffect, useState } from "react";

/**
 * SSR-safe `(min-width: {px}px)` media-query match. Starts `false` on the server
 * and the first client render — so prerendered HTML and hydration agree — then
 * flips to the real value after mount. Callers use it to MOUNT (not just CSS-hide)
 * viewport-specific content: a layer gated on this hook is genuinely absent on the
 * other side of the breakpoint (no sourced <video>/<img> downloaded), which CSS
 * `display:none` cannot guarantee.
 *
 * Export-safe: imports only React, so the file-collector ships it to exported
 * static sites unchanged.
 */
export function useMinWidth(px: number): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(`(min-width: ${String(px)}px)`);
    const update = () => { setMatches(mq.matches); };
    update();
    mq.addEventListener("change", update);
    return () => { mq.removeEventListener("change", update); };
  }, [px]);

  return matches;
}
