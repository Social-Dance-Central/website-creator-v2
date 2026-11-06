/**
 * @file app-footer-offset.ts
 * @description Keeps the app's bottom cards (the install banner and the
 * notifications "Stay updated!" prompt) above the compact app footer instead of
 * on top of it, so the footer's bell, account button and links stay tappable.
 * The footer publishes how much of it is currently on screen as the CSS
 * variable `--app-footer-offset` on its own document's root (the published app,
 * or the editor preview's iframe); the fixed cards use it as their `bottom`
 * (APP_FOOTER_OFFSET_BOTTOM). Scrolled away from the footer the offset is 0 and
 * the cards sit on the screen edge as before. Export-safe.
 */
import { useEffect } from "react";

export const APP_FOOTER_OFFSET_VAR = "--app-footer-offset";

/** `bottom` for a fixed bottom card: just above the visible part of the app footer. */
export const APP_FOOTER_OFFSET_BOTTOM = `var(${APP_FOOTER_OFFSET_VAR}, 0px)`;

/**
 * Bottom padding for a fixed bottom card: at least `min`, and the safe-area inset
 * (home indicator) only where the footer, which already pads for it, is not in between.
 */
export function appFooterOffsetPadding(min: string): string {
  return `max(${min}, calc(env(safe-area-inset-bottom, 0px) - var(${APP_FOOTER_OFFSET_VAR}, 0px)))`;
}

/** Height of the part of `rect` inside a viewport of height `viewportHeight` (never negative). */
export function visibleFooterHeight(rect: { top: number; bottom: number }, viewportHeight: number): number {
  const top = Math.max(rect.top, 0);
  const bottom = Math.min(rect.bottom, viewportHeight);
  return Math.max(0, Math.round(bottom - top));
}

/**
 * Publish the footer's visible height while it is mounted: on mount, scroll (any
 * scroller — captured), resize, and size changes of the footer or of the page body
 * (content loading above the footer moves it without a scroll), at most once per frame.
 * Takes the footer ELEMENT (a callback ref's state), not a ref object, so a footer that
 * first renders nothing and appears later (a plugin button registering in its slot)
 * still publishes. Removes the variable on unmount, so pages without the footer keep
 * the cards at the edge.
 */
export function useAppFooterOffset(el: HTMLElement | null): void {
  useEffect(() => {
    const doc = el?.ownerDocument;
    const win = doc?.defaultView;
    if (!el || !doc || !win) return;
    const root = doc.documentElement;
    let frame = 0;
    let last = -1;
    const update = () => {
      frame = 0;
      const next = visibleFooterHeight(el.getBoundingClientRect(), win.innerHeight);
      if (next === last) return;
      last = next;
      root.style.setProperty(APP_FOOTER_OFFSET_VAR, `${String(next)}px`);
    };
    const schedule = () => {
      if (!frame) frame = win.requestAnimationFrame(update);
    };
    update();
    win.addEventListener("scroll", schedule, { passive: true, capture: true });
    win.addEventListener("resize", schedule);
    const observer = typeof win.ResizeObserver === "function" ? new win.ResizeObserver(schedule) : undefined;
    observer?.observe(el);
    observer?.observe(doc.body);
    return () => {
      if (frame) win.cancelAnimationFrame(frame);
      win.removeEventListener("scroll", schedule, { capture: true });
      win.removeEventListener("resize", schedule);
      observer?.disconnect();
      root.style.removeProperty(APP_FOOTER_OFFSET_VAR);
    };
  }, [el]);
}
