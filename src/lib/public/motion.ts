/**
 * @file motion.ts
 * @description Two small checks every auto-moving public component needs (the hero
 * carousel, the Image carousel section): does the visitor ask for less motion, and did
 * focus arrive from the keyboard. Browser-only reads, so call them from effects and
 * event handlers, never during render (the prerender has no `window`).
 */

/** True when the visitor's system asks for reduced motion. `view` = the window to ask (the preview iframe's in the editor). */
export function prefersReducedMotion(view?: Window | null): boolean {
  const target = view ?? (typeof window !== "undefined" ? window : undefined);
  return target !== undefined
    && typeof target.matchMedia === "function"
    && target.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Focus that came from the keyboard (`:focus-visible`), not from a mouse click or a tap. */
export function isKeyboardFocus(el: EventTarget | null): boolean {
  // Duck-typed, not `instanceof Element`: in the editor the element lives in the preview
  // iframe's document, whose `Element` is a different constructor.
  const element = el as { matches?: (selector: string) => boolean } | null;
  if (!element || typeof element.matches !== "function") return false;
  try {
    return element.matches(":focus-visible");
  } catch {
    return true; // No :focus-visible support: keep the conservative answer.
  }
}
