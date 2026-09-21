/**
 * Focal point → CSS position, shared by the public renderers, the editor
 * preview tiles, and the export worker.
 *
 * A focal point is a normalized `{ x, y }` in the range 0–1 with the origin at
 * the image's top-left corner (`{0,0}` = top-left, `{1,1}` = bottom-right,
 * `{0.5,0.5}` = center). It is applied verbatim to a cover-fitted image via CSS
 * `object-position` (for `<img object-fit:cover>`), so the SAME normalized point
 * keeps the SAME feature (e.g. a face) in frame regardless of the container's
 * aspect ratio — which is exactly why the editor preview and the published site
 * agree once a focal point is set, across every breakpoint.
 *
 * Export-safe: no store/Supabase imports, so the file-collector ships it to
 * exported static sites unchanged.
 */

/** Normalized crop focus, `x`/`y` in 0–1, origin top-left. */
export interface FocalPoint {
  x: number;
  y: number;
}

/** Default `object-position` (dead center) — the render when no focal is set. */
export const CENTER_OBJECT_POSITION = "50% 50%";

/**
 * Explicit center focal point, written when a background image is first added so
 * "center" is a persisted value rather than a legacy implicit default (an unset
 * focal already renders here via {@link focalToObjectPosition}). Keeps new
 * backgrounds off the legacy-content scan.
 */
export const DEFAULT_FOCAL: FocalPoint = { x: 0.5, y: 0.5 };

/** True when a value is a finite number. */
function isFiniteNumber(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/** Clamp a single axis into the valid 0–1 range. */
function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/**
 * Coerce a loosely-typed stored value into a valid {@link FocalPoint}, or
 * `undefined` when it is missing / malformed. Values are read defensively (the
 * jsonb round-trip can hand back anything) and clamped into 0–1, mirroring how
 * every other field in this layer is coerced.
 */
export function normalizeFocal(focal: unknown): FocalPoint | undefined {
  if (!focal || typeof focal !== "object") return undefined;
  const { x, y } = focal as { x?: unknown; y?: unknown };
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) return undefined;
  return { x: clamp01(x), y: clamp01(y) };
}

/** Clamp a known focal point into 0–1 on both axes. */
export function clampFocal(focal: FocalPoint): FocalPoint {
  return { x: clamp01(focal.x), y: clamp01(focal.y) };
}

/** Format a 0–1 fraction as a CSS percentage (≤2 decimals, no float noise). */
function toPercent(n: number): string {
  return `${String(Math.round(n * 10000) / 100)}%`;
}

/**
 * Render a focal point as a CSS `object-position` string (e.g. `"25% 40%"`).
 * Falls back to {@link CENTER_OBJECT_POSITION} for a missing/invalid focal, so
 * legacy images with no stored focal render exactly as they did before (center).
 */
export function focalToObjectPosition(focal: unknown): string {
  const f = normalizeFocal(focal);
  if (!f) return CENTER_OBJECT_POSITION;
  return `${toPercent(f.x)} ${toPercent(f.y)}`;
}
