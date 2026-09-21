/**
 * @file section-write.ts
 * @description Compile-time write-side counterpart to `section-fields.ts`'s read-side
 *   guard. TYPES ONLY plus a handful of trivial pure builders — no zod, no runtime
 *   validation, nothing that changes exported-site behavior. Inherits the same
 *   export-safety constraints as `section-fields.ts` (type-only imports, pure
 *   functions, no side effects, no zod import) since it lives alongside it in
 *   `src/lib/public` (auto-collected into exported static sites).
 *
 * WHY THIS EXISTS (sections type-safety hardening, Tier 3). Reads are already
 * compile-time-checked: `readStr`/`readNum`/`readBool`/`readArr` (section-fields.ts)
 * only accept a key the section's content schema actually declares, and only with the
 * reader matching that key's declared zod type. There is no symmetric guard on
 * WRITES — the editor's `updateSectionContent` store action and
 * `EditorProps.onContentChange` both accept a loose `Record<string, unknown>`, so a
 * typo'd key or a value of the wrong shape silently reaches the store (and eventually
 * the save payload) with no compile-time signal.
 *
 * `SectionContentPatch<T>` is the write-side mirror of `SectionContentBag<T>`: a
 * `Partial<Pick<...>>` restricted to the keys `T`'s content schema actually declares
 * (content schemas are `.passthrough()`, so the inferred type carries a
 * `[key: string]: unknown` index signature — `DeclaredKeys` strips it, exactly as it
 * does for the read side, so an unknown/misspelled key is a compile error and a
 * declared key's value must match its schema type).
 *
 * This is a COMPILE-TIME-ONLY net, deliberately NOT wired into runtime writes: doing
 * so would risk rejecting the same intentional legacy writes the read side tolerates
 * (e.g. `buttonConfigToButtonSection`'s legacy button keys, the enhanced gallery's
 * pre-rename `images` key). `writeLegacy` / `writeRaw` are the documented escape
 * hatches for those, symmetric with `readLegacy` / `readRaw`.
 */

import type { Section } from "@/types";
import type { ContentOf, DeclaredKeys, KeysOfKind } from "./section-fields";

/**
 * A type-safe partial patch of section type `T`'s DECLARED content fields — the
 * write-side mirror of `SectionContentBag<T>`. Only keys the content schema declares
 * for `T` are assignable, each typed to match the schema's inferred value type.
 */
export type SectionContentPatch<T extends Section["type"]> = Partial<
  Pick<ContentOf<T>, DeclaredKeys<ContentOf<T>>>
>;

/** Build a one-field content patch for a declared `z.string()` (or string-enum) key. */
export function writeStr<C>(
  key: KeysOfKind<C, string>,
  val: string,
): Partial<Pick<C, DeclaredKeys<C>>> {
  return { [key]: val } as Partial<Pick<C, DeclaredKeys<C>>>;
}

/** Build a one-field content patch for a declared `z.number()` key. */
export function writeNum<C>(
  key: KeysOfKind<C, number>,
  val: number,
): Partial<Pick<C, DeclaredKeys<C>>> {
  return { [key]: val } as Partial<Pick<C, DeclaredKeys<C>>>;
}

/**
 * Escape hatch: build a one-field patch for a DECLARED key without checking the
 * value's runtime type against the schema (mirrors `readRaw`). Use only where a
 * normalizer downstream of the store owns that check (e.g. an object-shaped field).
 */
export function writeRaw<C>(
  key: DeclaredKeys<C>,
  val: unknown,
): Partial<Pick<C, DeclaredKeys<C>>> {
  return { [key]: val } as Partial<Pick<C, DeclaredKeys<C>>>;
}

/**
 * Escape hatch: write a key the content schema does NOT declare. Content schemas are
 * `.passthrough()`, so legacy/undeclared keys are still accepted and persisted at
 * runtime — this is the documented, deliberate way to keep writing them (e.g.
 * `buttonConfigToButtonSection`'s legacy button keys, the enhanced gallery's
 * pre-rename `images` key). Mirrors `readLegacy`. Untyped by design: a legacy key has
 * no declared schema type to check against.
 */
export function writeLegacy(key: string, val: unknown): Record<string, unknown> {
  return { [key]: val };
}
