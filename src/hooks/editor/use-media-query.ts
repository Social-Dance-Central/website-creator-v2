/**
 * @file use-media-query.ts
 * @description Subscribe a component to a CSS media query (e.g. the editor's
 * desktop breakpoint) so it renders ONE layout instead of mounting both and
 * hiding one with CSS. Uses useSyncExternalStore, so the value is correct on the
 * first render and updates on resize/rotation.
 */
import { useCallback, useSyncExternalStore } from "react";

/** jsdom (tests) and very old browsers have no matchMedia. */
function hasMatchMedia(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function";
}

/**
 * True while `query` matches. `fallback` is returned where matchMedia is missing
 * (jsdom), so tests keep rendering the layout they always have.
 */
export function useMediaQuery(query: string, fallback = false): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!hasMatchMedia()) return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => { mql.removeEventListener("change", onChange); };
    },
    [query],
  );
  const getSnapshot = () => (hasMatchMedia() ? window.matchMedia(query).matches : fallback);
  return useSyncExternalStore(subscribe, getSnapshot, () => fallback);
}

/** The editor's two-column breakpoint (Tailwind `lg`). Below it: preview + bottom panel. */
export const EDITOR_DESKTOP_QUERY = "(min-width: 1024px)";
/** Phone widths (below Tailwind `sm`): the preview drops its browser frame. */
export const EDITOR_PHONE_QUERY = "(max-width: 639.98px)";
