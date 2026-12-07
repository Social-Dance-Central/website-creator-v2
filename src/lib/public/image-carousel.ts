/**
 * @file image-carousel.ts
 * @description The Image carousel section's pure half: its settings (defaults, limits,
 * validation of raw stored content), its image list, and the strip geometry the motion
 * hook (`use-carousel-motion.ts`) steps over. No DOM, no React: everything here is
 * unit-tested with plain numbers. Export-safe (`src/lib/public`).
 *
 * THE STRIP. The photos sit side by side in one row (the "track") inside a clipping
 * "viewport". The track is followed by copies of its first photos, so the row can run
 * for ever: a position `p` (px, unbounded) is drawn at `wrapPosition(p, cycle)`, where
 * `cycle` is the width of one full set of photos including the gaps. Drawing `p` and
 * `p + cycle` gives the same picture, which is what makes the loop seamless.
 */

import type { GalleryImage } from "@/types";
import { normalizeGalleryImages } from "./gallery";
import { tf } from "./ui-strings";

export type CarouselMovement = "steps" | "continuous";
export type CarouselFit = "whole" | "tiles";
export type CarouselTileShape = "portrait" | "square" | "landscape";
export type CarouselDirection = "left" | "right";
export type CarouselRoundness = "none" | "sm" | "md" | "lg";

export interface CarouselSettings {
  /** "steps" = one photo at a time; "continuous" = a constant glide. */
  movement: CarouselMovement;
  /** "whole" = each photo whole, as wide as its own shape; "tiles" = equal cropped tiles. */
  fit: CarouselFit;
  /** Tile shape (fit "tiles" only). */
  tileShape: CarouselTileShape;
  /** Seconds per photo: the wait between steps, or how long a photo takes to glide past. */
  interval: number;
  /** Which way the photos travel. */
  direction: CarouselDirection;
  /** Strip height in px from the `md` breakpoint up. */
  height: number;
  /** Strip height in px on phones. */
  heightMobile: number;
  /** Space between photos in px. */
  gap: number;
  roundness: CarouselRoundness;
  showArrows: boolean;
  /** Moves on its own. Off = arrows and swipe only. */
  autoplay: boolean;
  /** Stop while a mouse pointer is over the strip. */
  pauseOnHover: boolean;
}

/**
 * The look of a new carousel, as measured on the poster strip the section is modelled on
 * (whole posters at one height, 26 px apart, square corners, one photo every 4 s towards
 * the left).
 */
export const CAROUSEL_DEFAULTS: CarouselSettings = {
  movement: "steps",
  fit: "whole",
  tileShape: "portrait",
  interval: 4,
  direction: "left",
  height: 700,
  heightMobile: 420,
  gap: 26,
  roundness: "none",
  showArrows: true,
  autoplay: true,
  pauseOnHover: false,
};

/** Slider ranges of the editor; stored values outside them are clamped when read. */
export const CAROUSEL_LIMITS = {
  interval: { min: 2, max: 20 },
  height: { min: 160, max: 900 },
  heightMobile: { min: 120, max: 700 },
  gap: { min: 0, max: 64 },
} as const;

/** Corner radius in px per roundness step. */
export const CAROUSEL_RADIUS_PX: Record<CarouselRoundness, number> = { none: 0, sm: 6, md: 12, lg: 20 };

/** Width / height of a tile per shape. */
export const CAROUSEL_TILE_RATIO: Record<CarouselTileShape, number> = {
  portrait: 4 / 5,
  square: 1,
  landscape: 3 / 2,
};

/** Shape reserved for a photo whose size is not known yet (no stored size, not loaded). */
export const CAROUSEL_FALLBACK_RATIO = 3 / 4;

/** How long one step's slide lasts, at most. */
export const CAROUSEL_STEP_MS = 800;

function clampNumber(value: unknown, range: { min: number; max: number }, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(range.max, Math.max(range.min, value));
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** The raw content values of a carousel section, as stored (unvalidated on exported sites). */
export interface RawCarouselSettings {
  movement?: unknown;
  fit?: unknown;
  tileShape?: unknown;
  interval?: unknown;
  direction?: unknown;
  height?: unknown;
  heightMobile?: unknown;
  gap?: unknown;
  roundness?: unknown;
  showArrows?: unknown;
  autoplay?: unknown;
  pauseOnHover?: unknown;
}

/** Stored content values → usable settings: unknown or out-of-range values fall back to the defaults / limits. */
export function resolveCarouselSettings(raw: RawCarouselSettings): CarouselSettings {
  const d = CAROUSEL_DEFAULTS;
  return {
    movement: oneOf(raw.movement, ["steps", "continuous"], d.movement),
    fit: oneOf(raw.fit, ["whole", "tiles"], d.fit),
    tileShape: oneOf(raw.tileShape, ["portrait", "square", "landscape"], d.tileShape),
    interval: clampNumber(raw.interval, CAROUSEL_LIMITS.interval, d.interval),
    direction: oneOf(raw.direction, ["left", "right"], d.direction),
    height: clampNumber(raw.height, CAROUSEL_LIMITS.height, d.height),
    heightMobile: clampNumber(raw.heightMobile, CAROUSEL_LIMITS.heightMobile, d.heightMobile),
    gap: clampNumber(raw.gap, CAROUSEL_LIMITS.gap, d.gap),
    roundness: oneOf(raw.roundness, ["none", "sm", "md", "lg"], d.roundness),
    showArrows: typeof raw.showArrows === "boolean" ? raw.showArrows : d.showArrows,
    autoplay: typeof raw.autoplay === "boolean" ? raw.autoplay : d.autoplay,
    pauseOnHover: typeof raw.pauseOnHover === "boolean" ? raw.pauseOnHover : d.pauseOnHover,
  };
}

/** One photo of the strip, ready to render. */
export interface CarouselImage extends GalleryImage {
  /** Stable key. */
  id: string;
  /** Accessible name: the owner's description, else "Gallery image N" in the page language. */
  label: string;
  /** Optional link (same fields as the Image section). Without one the photo opens larger. */
  linkType?: string;
  linkTarget?: string;
}

/**
 * Stored `carouselImages` → the photos to show. Entries without an image URL (a row
 * added in the editor and not filled in yet) are dropped, and a photo without a
 * description is named by its place among the photos that ARE shown.
 */
export function toCarouselImages(raw: unknown[] | undefined, lang?: string): CarouselImage[] {
  const source = raw ?? [];
  const images: CarouselImage[] = [];
  normalizeGalleryImages(source, lang).forEach((image, index) => {
    if (image.url.trim() === "") return;
    const entry: unknown = source[index];
    const record: Record<string, unknown> =
      typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>) : {};
    // The owner's own description only: the shared normalizer's "Gallery image N" counts
    // the dropped rows too.
    const described = typeof record.altText === "string" ? record.altText.trim() : "";
    images.push({
      ...image,
      altText: described || undefined,
      id: typeof record.id === "string" && record.id !== "" ? record.id : `image-${String(index)}`,
      label: described || tf("chromeGalleryImage", lang, { n: images.length + 1 }),
      linkType: typeof record.linkType === "string" && record.linkType !== "" ? record.linkType : undefined,
      linkTarget: typeof record.linkTarget === "string" && record.linkTarget !== "" ? record.linkTarget : undefined,
    });
  });
  return images;
}

/** Width / height of a photo from its stored size; `undefined` when the size is unknown. */
export function storedRatio(image: { width?: number; height?: number }): number | undefined {
  const { width, height } = image;
  if (typeof width !== "number" || typeof height !== "number") return undefined;
  if (!(width > 0) || !(height > 0)) return undefined;
  return width / height;
}

/**
 * The measured strip. `offsets[i]` is where photo `i` starts and `widths[i]` how wide it
 * is (px, within one set); `cycle` is the width of one full set including its trailing
 * gap; `viewport` is the visible width.
 */
export interface CarouselGeometry {
  viewport: number;
  cycle: number;
  offsets: number[];
  widths: number[];
}

export const EMPTY_GEOMETRY: CarouselGeometry = { viewport: 0, cycle: 0, offsets: [], widths: [] };

/** True when the strip has been laid out and has something to move. */
export function hasGeometry(geometry: CarouselGeometry): boolean {
  return geometry.cycle > 0 && geometry.offsets.length > 0;
}

/** A position folded into one set: `[0, cycle)`. */
export function wrapPosition(position: number, cycle: number): number {
  if (!(cycle > 0)) return 0;
  const wrapped = position % cycle;
  return wrapped < 0 ? wrapped + cycle : wrapped;
}

/** The position that puts photo `index` in the middle of the viewport (within one set, may be negative). */
function centredBase(geometry: CarouselGeometry, index: number): number {
  const offset = geometry.offsets[index] ?? 0;
  const width = Math.min(geometry.widths[index] ?? 0, geometry.viewport);
  return offset + width / 2 - geometry.viewport / 2;
}

/** The centred position of photo `index` that is closest to `near`. */
export function centredPosition(geometry: CarouselGeometry, index: number, near: number): number {
  const base = centredBase(geometry, index);
  if (!(geometry.cycle > 0)) return base;
  return base + Math.round((near - base) / geometry.cycle) * geometry.cycle;
}

export interface CarouselTarget {
  /** Position to move to. */
  position: number;
  /** The photo that ends up centred. */
  index: number;
}

/** Positions closer than this count as "already there" (sub-pixel layout rounding). */
const SAME_POSITION_PX = 1;

/**
 * The next centred photo beyond `position`: `direction` 1 = further along the strip
 * (the photos travel left), -1 = back (they travel right). `undefined` before the strip
 * is measured.
 */
export function stepTarget(
  geometry: CarouselGeometry,
  position: number,
  direction: 1 | -1,
): CarouselTarget | undefined {
  if (!hasGeometry(geometry)) return undefined;
  const { cycle } = geometry;
  let best: CarouselTarget | undefined;
  geometry.offsets.forEach((_, index) => {
    const base = centredBase(geometry, index);
    // First copy of this photo's centred position strictly beyond `position`.
    const turns =
      direction === 1
        ? Math.floor((position + SAME_POSITION_PX - base) / cycle) + 1
        : Math.ceil((position - SAME_POSITION_PX - base) / cycle) - 1;
    const candidate = base + turns * cycle;
    if (!best || (direction === 1 ? candidate < best.position : candidate > best.position)) {
      best = { position: candidate, index };
    }
  });
  return best;
}

/** The centred photo closest to `position` (where a short drag settles). */
export function nearestTarget(geometry: CarouselGeometry, position: number): CarouselTarget | undefined {
  if (!hasGeometry(geometry)) return undefined;
  let best: CarouselTarget | undefined;
  geometry.offsets.forEach((_, index) => {
    const candidate = centredPosition(geometry, index, position);
    if (!best || Math.abs(candidate - position) < Math.abs(best.position - position)) {
      best = { position: candidate, index };
    }
  });
  return best;
}

/**
 * Where to move so the REAL photo `index` (never one of its copies) is fully in view:
 * centred when that is possible within the first set, else the start of the strip. Used
 * when keyboard focus lands on a photo. `index` of the result is -1 when the photo is
 * shown without being centred.
 */
export function revealPosition(geometry: CarouselGeometry, index: number, near: number): CarouselTarget | undefined {
  if (!hasGeometry(geometry) || index < 0 || index >= geometry.offsets.length) return undefined;
  const centred = centredBase(geometry, index);
  const base = Math.max(0, centred);
  return {
    position: base + Math.round((near - base) / geometry.cycle) * geometry.cycle,
    index: centred >= 0 ? index : -1,
  };
}

/** Most copies ever appended: a guard against a strip measured before it has a real size. */
const MAX_CLONES = 120;

/** Copies rendered before the strip is measured (prerender and first paint). */
export function initialCloneCount(count: number): number {
  if (count < 2) return 0;
  return Math.min(count, 6);
}

/**
 * How many leading photos must be repeated after the last one so the viewport never
 * shows a hole: enough to cover one viewport width, plus one spare (a photo still
 * loading can turn out narrower than the space reserved for it).
 */
export function clonesNeeded(geometry: CarouselGeometry): number {
  const count = geometry.offsets.length;
  if (count < 2) return 0;
  if (!hasGeometry(geometry) || !(geometry.viewport > 0)) return initialCloneCount(count);
  let covered = 0;
  let clones = 0;
  while (covered < geometry.viewport && clones < MAX_CLONES) {
    const index = clones % count;
    const next = index + 1 < count ? (geometry.offsets[index + 1] ?? 0) : geometry.cycle;
    // A zero-width photo would never fill the viewport: count it as 1 px so the loop ends.
    covered += Math.max(1, next - (geometry.offsets[index] ?? 0));
    clones += 1;
  }
  return Math.min(MAX_CLONES, clones + 1);
}

/**
 * Carry a position over to a re-measured strip (window resized, a photo loaded with its
 * real shape): the same photo stays under the viewport's left edge, at the same fraction
 * of its width. Photos added or removed → back to the start.
 */
export function remapPosition(previous: CarouselGeometry, next: CarouselGeometry, position: number): number {
  if (!hasGeometry(previous) || !hasGeometry(next)) return 0;
  const count = previous.offsets.length;
  if (count !== next.offsets.length) return 0;
  const x = wrapPosition(position, previous.cycle);
  let index = count - 1;
  while (index > 0 && (previous.offsets[index] ?? 0) > x) index -= 1;
  const pitch = (geometry: CarouselGeometry): number => {
    const end = index + 1 < count ? (geometry.offsets[index + 1] ?? 0) : geometry.cycle;
    return end - (geometry.offsets[index] ?? 0);
  };
  const before = pitch(previous);
  const fraction = before > 0 ? (x - (previous.offsets[index] ?? 0)) / before : 0;
  return (next.offsets[index] ?? 0) + fraction * pitch(next);
}

/** Glide speed (px per second) at which one photo passes every `interval` seconds, on average. */
export function glideSpeed(geometry: CarouselGeometry, interval: number): number {
  const count = geometry.offsets.length;
  if (!hasGeometry(geometry) || !(interval > 0)) return 0;
  return geometry.cycle / count / interval;
}

/** Slow start, slow stop. `t` in 0–1. */
export function easeInOut(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5 ? 4 * clamped * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

/**
 * The `sizes` hint for a photo's `srcset`: its displayed width on desktop and on phones
 * (never wider than the screen), so the browser downloads a variant of the right size.
 */
export function carouselImageSizes(ratio: number, settings: Pick<CarouselSettings, "height" | "heightMobile">): string {
  const desktop = Math.max(1, Math.round(settings.height * ratio));
  const mobile = Math.max(1, Math.round(settings.heightMobile * ratio));
  return `(min-width: 768px) min(100vw, ${String(desktop)}px), min(100vw, ${String(mobile)}px)`;
}
