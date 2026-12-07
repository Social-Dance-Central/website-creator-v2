/**
 * @file use-carousel-motion.ts
 * @description Moves the Image carousel's strip: the automatic movement (one photo at a
 * time, or a constant glide), the previous / next arrows, drag and swipe, and every
 * reason to hold still. The maths lives in `src/lib/public/image-carousel.ts`; this hook
 * owns the DOM side (measuring the strip, writing the track's transform) and the timers.
 *
 * HOW IT DRAWS. One number, `position` (px), says how far the strip has travelled. It is
 * written straight to the track's `transform` (never through React state, so a glide does
 * not re-render the section) folded into one set of photos (`wrapPosition`); the copies
 * rendered after the last photo make that fold invisible.
 *
 * WHEN IT HOLDS STILL: the tab is hidden, the strip is off screen, keyboard focus is
 * inside it, a mouse is over it (only with "pause on hover"), the visitor is dragging,
 * the caller says `paused`, or the system asks for reduced motion. Hover counts for a
 * MOUSE pointer only (a tap fires `pointerenter` with no `pointerleave`), focus only for
 * `:focus-visible` (a clicked arrow keeps focus and must not stop the strip).
 *
 * SSG-safe: nothing here runs during render. The prerendered strip is the first photos
 * flush left (`position` 0) with `initialCloneCount` copies, which is also the first
 * client render.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FocusEvent, MouseEvent, PointerEvent, SyntheticEvent, UIEvent } from "react";
import {
  CAROUSEL_STEP_MS,
  EMPTY_GEOMETRY,
  centredPosition,
  clonesNeeded,
  easeInOut,
  glideSpeed,
  initialCloneCount,
  nearestTarget,
  remapPosition,
  revealPosition,
  stepTarget,
  wrapPosition,
  type CarouselDirection,
  type CarouselGeometry,
  type CarouselMovement,
  type CarouselTarget,
} from "@/lib/public/image-carousel";
import { isKeyboardFocus, prefersReducedMotion } from "@/lib/public/motion";

/** Longest frame a glide accounts for: a tab that was throttled must not leap ahead. */
const MAX_FRAME_MS = 64;
/** Horizontal travel (px) before a press becomes a drag. */
const DRAG_START_PX = 8;
/** A drag this long (px), or this fast (px/ms), moves on to the next photo instead of settling back. */
const DRAG_STEP_PX = 40;
const FLICK_PX_PER_MS = 0.3;
/** After a drag, clicks are ignored for this long (the click that ends the drag). */
const CLICK_GUARD_MS = 400;

export interface CarouselMotionOptions {
  /** Real photos in the strip (copies excluded). */
  count: number;
  movement: CarouselMovement;
  direction: CarouselDirection;
  /** Seconds per photo. */
  interval: number;
  /** Space between photos in px (part of one set's width). */
  gap: number;
  autoplay: boolean;
  pauseOnHover: boolean;
  /** Held by the caller: the viewer is open, or the visitor pressed Pause. */
  paused: boolean;
  /** Changes whenever the strip's layout can change (photos, order, sizes): re-measure. */
  layoutKey: string;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  /** `position` the drag is measured from. */
  startPosition: number;
  /** False until the press has moved far enough sideways to be a drag. */
  active: boolean;
  lastX: number;
  lastTime: number;
  /** px per ms, sign = pointer direction. */
  velocity: number;
}

interface Engine {
  position: number;
  geometry: CarouselGeometry;
  /** Photo the last step centred; -1 while the strip is not on a centred photo. */
  centred: number;
  /**
   * The slide in flight: its animation frame, the photo it centres (-1 = none), where it
   * is heading, and how to work that target out again if the strip is re-measured meanwhile.
   */
  tween: { raf: number; index: number; to: number; retarget: Retarget } | null;
  drag: DragState | null;
  /** Event time until which clicks are swallowed. */
  ignoreClicksUntil: number;
}

/** A slide's target in a re-measured strip; `undefined` when it no longer exists there. */
type Retarget = (geometry: CarouselGeometry, near: number) => CarouselTarget | undefined;

/** The usual target: the same photo centred again, as long as the strip still has it. */
function centreAgain(index: number): Retarget {
  return (geometry, near) =>
    index >= 0 && index < geometry.offsets.length
      ? { position: centredPosition(geometry, index, near), index }
      : undefined;
}

function sameGeometry(a: CarouselGeometry, b: CarouselGeometry): boolean {
  return a.viewport === b.viewport
    && a.cycle === b.cycle
    && a.offsets.length === b.offsets.length
    && a.offsets.every((offset, i) => offset === b.offsets[i] && a.widths[i] === b.widths[i]);
}

export function useCarouselMotion({
  count,
  movement,
  direction,
  interval,
  gap,
  autoplay,
  pauseOnHover,
  paused,
  layoutKey,
}: CarouselMotionOptions) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Engine>({
    position: 0,
    geometry: EMPTY_GEOMETRY,
    centred: -1,
    tween: null,
    drag: null,
    ignoreClicksUntil: 0,
  });
  // Read by the measuring / pointer code, which must not be re-created on every setting change.
  const liveRef = useRef({ count, gap });
  useLayoutEffect(() => {
    liveRef.current = { count, gap };
  }, [count, gap]);

  const [cloneCount, setCloneCount] = useState(() => initialCloneCount(count));
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [inView, setInView] = useState(true);
  const [dragging, setDragging] = useState(false);
  // Bumped by every step and every manual move: the wait for the next step starts over.
  const [turn, setTurn] = useState(0);

  /** The window the strip lives in (the preview iframe's in the editor). */
  const viewOf = useCallback((): Window => viewportRef.current?.ownerDocument.defaultView ?? window, []);

  /** Write `position` to the track. `settled` snaps to whole device pixels so a resting photo stays sharp. */
  const draw = useCallback((settled = false) => {
    const track = trackRef.current;
    if (!track) return;
    const engine = engineRef.current;
    let x = wrapPosition(engine.position, engine.geometry.cycle);
    if (settled) {
      const ratio = viewOf().devicePixelRatio || 1;
      x = Math.round(x * ratio) / ratio;
    }
    track.style.transform = `translate3d(${String(-x)}px, 0, 0)`;
  }, [viewOf]);

  const stopTween = useCallback(() => {
    const engine = engineRef.current;
    if (!engine.tween) return;
    viewOf().cancelAnimationFrame(engine.tween.raf);
    engine.tween = null;
  }, [viewOf]);

  /**
   * Slide to `target` over `duration` ms (at once with reduced motion). `retarget` says
   * where the slide should end if the strip is re-measured before it gets there (default:
   * the same photo, centred).
   */
  const tweenTo = useCallback((target: CarouselTarget | undefined, duration: number, retarget?: Retarget) => {
    if (!target) return;
    const engine = engineRef.current;
    const view = viewOf();
    stopTween();
    const from = engine.position;
    const to = target.position;
    const finish = () => {
      engine.tween = null;
      engine.position = to;
      engine.centred = target.index;
      draw(true);
    };
    if (duration <= 0 || prefersReducedMotion(view)) {
      finish();
      return;
    }
    let start = 0;
    const tween = { raf: 0, index: target.index, to, retarget: retarget ?? centreAgain(target.index) };
    const frame = (now: number) => {
      // Stopped (a drag began, the section unmounted) between two frames.
      if (engine.tween !== tween) return;
      if (start === 0) start = now;
      const progress = Math.min(1, (now - start) / duration);
      if (progress >= 1) {
        finish();
        return;
      }
      engine.position = from + (to - from) * easeInOut(progress);
      draw();
      tween.raf = view.requestAnimationFrame(frame);
    };
    engine.tween = tween;
    tween.raf = view.requestAnimationFrame(frame);
  }, [draw, stopTween, viewOf]);

  /** Read the strip's layout; keep the visitor's place when it changed. */
  const measure = useCallback(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;
    const engine = engineRef.current;
    const live = liveRef.current;
    // The real photos come first in the track; the copies follow.
    const originals = Array.from(track.querySelectorAll<HTMLElement>(":scope > [data-carousel-index]")).slice(0, live.count);
    const first = originals[0];
    const last = originals[originals.length - 1];
    // offsetLeft / offsetWidth, not getBoundingClientRect: an entrance animation that
    // scales the section would scale the rects with it. A strip with no size (inside a
    // hidden container) is not laid out yet: nothing to move until it is.
    const next: CarouselGeometry = first && last && viewport.clientWidth > 0 && last.offsetWidth > 0
      ? {
          viewport: viewport.clientWidth,
          offsets: originals.map((el) => el.offsetLeft - first.offsetLeft),
          widths: originals.map((el) => el.offsetWidth),
          cycle: last.offsetLeft + last.offsetWidth - first.offsetLeft + live.gap,
        }
      : EMPTY_GEOMETRY;
    const previous = engine.geometry;
    if (sameGeometry(previous, next)) return;
    engine.geometry = next;

    const kept = remapPosition(previous, next, engine.position);
    if (engine.tween) {
      // A slide in flight lands at once where it was heading, worked out again for the
      // new layout. Its target may be gone (the photo was removed) or may not be a
      // centred photo at all (a focused first photo is shown from the start of the
      // strip): then the strip just keeps its place.
      const landing = engine.tween.retarget(next, kept);
      stopTween();
      engine.position = landing ? landing.position : kept;
      engine.centred = landing ? landing.index : -1;
    } else if (engine.drag?.active) {
      engine.drag.startPosition += kept - engine.position;
      engine.position = kept;
    } else if (engine.centred >= 0 && engine.centred < next.offsets.length) {
      // Resting on a photo (after a step, an arrow, a focus): keep that photo centred.
      engine.position = centredPosition(next, engine.centred, kept);
    } else {
      engine.position = kept;
      engine.centred = -1;
    }
    setCloneCount(clonesNeeded(next));
    draw(true);
  }, [draw, stopTween]);

  // Re-measure after every render that can change the layout (photos, sizes, copies)…
  useLayoutEffect(() => {
    measure();
  }, [measure, layoutKey, cloneCount]);

  // …and whenever the viewport or the track changes size on its own (window resize, a
  // photo arriving with its real shape).
  useEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;
    const view = viewOf() as Window & { ResizeObserver?: typeof ResizeObserver };
    if (typeof view.ResizeObserver !== "function") return;
    const observer = new view.ResizeObserver(() => { measure(); });
    observer.observe(viewport);
    observer.observe(track);
    return () => { observer.disconnect(); };
  }, [measure, viewOf]);

  // Hold still while the tab is hidden.
  useEffect(() => {
    const doc = viewportRef.current?.ownerDocument;
    if (!doc) return;
    const update = () => { setHidden(doc.visibilityState === "hidden"); };
    update();
    doc.addEventListener("visibilitychange", update);
    return () => { doc.removeEventListener("visibilitychange", update); };
  }, []);

  // Hold still while the strip is off screen. No IntersectionObserver → always "in view".
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const view = viewOf() as Window & { IntersectionObserver?: typeof IntersectionObserver };
    if (typeof view.IntersectionObserver !== "function") return;
    const observer = new view.IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry) setInView(entry.isIntersecting);
    });
    observer.observe(viewport);
    return () => { observer.disconnect(); };
  }, [viewOf]);

  useEffect(() => stopTween, [stopTween]);

  const sign: 1 | -1 = direction === "right" ? -1 : 1;
  const stepMs = Math.min(CAROUSEL_STEP_MS, interval * 500);

  /** Move one photo on (1) or back (-1). */
  const step = useCallback((towards: 1 | -1) => {
    const engine = engineRef.current;
    // A second press while a slide is still running goes one photo beyond where that
    // slide is heading, so three quick presses move three photos.
    const sameWay = engine.tween !== null && Math.sign(engine.tween.to - engine.position) === towards;
    const from = sameWay && engine.tween ? engine.tween.to : engine.position;
    tweenTo(stepTarget(engine.geometry, from, towards), stepMs);
    setTurn((n) => n + 1);
  }, [tweenTo, stepMs]);

  const moving =
    autoplay && count > 1 && !paused && !(pauseOnHover && hovered) && !focused && !hidden && inView && !dragging;

  // Steps: wait one interval, move one photo, repeat (`turn` restarts the wait).
  useEffect(() => {
    if (!moving || movement !== "steps") return;
    const view = viewOf();
    if (prefersReducedMotion(view)) return;
    const timer = view.setTimeout(() => { step(sign); }, interval * 1000);
    return () => { view.clearTimeout(timer); };
  }, [moving, movement, interval, sign, turn, step, viewOf]);

  // Continuous: glide a little every frame, by elapsed time (same speed at 60 and 120 Hz).
  useEffect(() => {
    if (!moving || movement !== "continuous") return;
    const view = viewOf();
    if (prefersReducedMotion(view)) return;
    const engine = engineRef.current;
    let raf = 0;
    let last = 0;
    let stopped = false;
    const frame = (now: number) => {
      if (stopped) return;
      const elapsed = last === 0 ? 0 : Math.min(now - last, MAX_FRAME_MS);
      last = now;
      // An arrow's slide or a drag has the strip for now; pick up again after it.
      if (!engine.tween && !engine.drag?.active) {
        const travelled = sign * glideSpeed(engine.geometry, interval) * (elapsed / 1000);
        engine.position = wrapPosition(engine.position + travelled, engine.geometry.cycle);
        engine.centred = -1;
        draw();
      }
      raf = view.requestAnimationFrame(frame);
    };
    raf = view.requestAnimationFrame(frame);
    return () => {
      stopped = true;
      view.cancelAnimationFrame(raf);
    };
  }, [moving, movement, interval, sign, draw, viewOf]);

  const next = useCallback(() => { step(1); }, [step]);
  const previous = useCallback(() => { step(-1); }, [step]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (count < 2) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // A drag in progress belongs to its own pointer. A second finger must not take it
    // over: the first finger's lift would then end nothing, and the strip would stay
    // "dragging" (autoplay held) for good.
    if (engineRef.current.drag?.active) return;
    engineRef.current.drag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPosition: engineRef.current.position,
      active: false,
      lastX: e.clientX,
      lastTime: e.timeStamp,
      velocity: 0,
    };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    const drag = engine.drag;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.active) {
      // Not sideways (yet): leave the press alone, so a tap still clicks and a
      // vertical swipe still scrolls the page.
      if (Math.abs(dx) < DRAG_START_PX || Math.abs(dx) < Math.abs(dy)) return;
      drag.active = true;
      if (engine.tween) {
        // A step was in flight: stop it and carry on from where it got to, without a jump.
        stopTween();
        drag.startPosition = engine.position + dx;
      }
      setDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // The pointer is already gone: the drag just ends on the next pointer event.
      }
    }
    const elapsed = e.timeStamp - drag.lastTime;
    if (elapsed > 0) drag.velocity = (e.clientX - drag.lastX) / elapsed;
    drag.lastX = e.clientX;
    drag.lastTime = e.timeStamp;
    engine.position = drag.startPosition - dx;
    engine.centred = -1;
    draw();
  };

  /** The press is over. `cancelled` = the browser took the gesture away (its coordinates mean nothing). */
  const endDrag = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const engine = engineRef.current;
    const drag = engine.drag;
    if (!drag || drag.pointerId !== e.pointerId) return;
    engine.drag = null;
    if (!drag.active) return;
    setDragging(false);
    engine.ignoreClicksUntil = e.timeStamp + CLICK_GUARD_MS;
    // A glide just carries on from here; a stepping strip settles on a photo.
    if (movement === "steps" || !autoplay) {
      const dx = drag.lastX - drag.startX;
      const onward = !cancelled && (Math.abs(dx) > DRAG_STEP_PX || Math.abs(drag.velocity) > FLICK_PX_PER_MS);
      const target = onward
        ? stepTarget(engine.geometry, engine.position, dx < 0 ? 1 : -1)
        : nearestTarget(engine.geometry, engine.position);
      tweenTo(target, stepMs * 0.6);
    }
    setTurn((n) => n + 1);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => { endDrag(e, false); };
  const onPointerCancel = (e: PointerEvent<HTMLDivElement>) => { endDrag(e, true); };
  /** The capture went away without an up or a cancel: the drag is over all the same. */
  const onLostPointerCapture = (e: PointerEvent<HTMLDivElement>) => { endDrag(e, true); };

  /** The click that ends a drag must not open a photo or follow its link. */
  const onClickCapture = (e: MouseEvent<HTMLDivElement>) => {
    if (e.timeStamp < engineRef.current.ignoreClicksUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  /**
   * Focusing a photo that is off screen makes the browser scroll the clipped viewport
   * to it, which would shift the whole strip: undo that scroll (the strip moves by its
   * transform only; `onFocus` brings the photo into view).
   */
  const onScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollLeft !== 0) el.scrollLeft = 0;
    if (el.scrollTop !== 0) el.scrollTop = 0;
  };

  /** No native image / link drag ghost: a sideways press moves the strip. */
  const onDragStart = (e: SyntheticEvent) => {
    e.preventDefault();
  };

  const onPointerEnter = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") setHovered(true);
  };
  const onPointerLeave = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") setHovered(false);
  };

  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    // Every focus change inside decides the hold again: focus that a mouse click moved
    // (from a tabbed-to photo to an arrow) must lift the hold the keyboard focus set.
    const keyboard = isKeyboardFocus(e.target);
    setFocused(keyboard);
    if (!keyboard) return;
    // Tabbed onto a photo: bring that photo (the real one, not a copy) into view.
    const slide = e.target.closest<HTMLElement>("[data-carousel-index]");
    if (!slide || slide.dataset.carouselClone === "true") return;
    const index = Number(slide.dataset.carouselIndex);
    const engine = engineRef.current;
    if (!Number.isInteger(index) || index < 0 || index >= engine.geometry.offsets.length) return;
    tweenTo(
      revealPosition(engine.geometry, index, engine.position),
      stepMs * 0.5,
      (geometry, near) => revealPosition(geometry, index, near),
    );
  };
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
  };

  return {
    viewportRef,
    trackRef,
    /** How many leading photos to render again after the last one. */
    cloneCount,
    next,
    previous,
    /** For the element that wraps the strip and its controls. */
    rootProps: { onPointerEnter, onPointerLeave, onFocus, onBlur },
    /** For the clipping viewport. */
    viewportProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onLostPointerCapture,
      onClickCapture,
      onScroll,
      onDragStart,
    },
  };
}
