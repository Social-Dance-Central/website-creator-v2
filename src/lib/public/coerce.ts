/**
 * @file coerce.ts
 * @description The shared runtime type-coercers for reading loosely-typed section
 * `content` / page fields in the public renderers. Extracted from byte-identical
 * copies that had drifted into SectionRenderer, HeroBlockSection, schemas/button.ts,
 * DetailsSection and route-head.ts. Pure, no deps — export-safe (src/lib/public,
 * auto-collected).
 */

/** A string, or undefined if `v` isn't a string. */
export function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

/** A number, or undefined if `v` isn't a number.
 * @public Part of the coercion family with `str` (knip: unused today).
 */
export function num(v: unknown): number | undefined {
  return typeof v === "number" ? v : undefined;
}

/** A boolean, or undefined if `v` isn't a boolean.
 * @public Part of the coercion family with `str` (knip: unused today).
 */
export function bool(v: unknown): boolean | undefined {
  return typeof v === "boolean" ? v : undefined;
}

/** The array, or undefined if `v` isn't an array.
 * @public Part of the coercion family with `str` (knip: unused today).
 */
export function arr(v: unknown): unknown[] | undefined {
  return Array.isArray(v) ? v : undefined;
}

/** A string, or `fallback` (default "") if `value` isn't a string. */
export function toStr(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

/** Keep only the string members of an array. */
export function toStringArray(input: unknown[]): string[] {
  return input.filter((x): x is string => typeof x === "string");
}
