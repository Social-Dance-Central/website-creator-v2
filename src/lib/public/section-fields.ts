/**
 * @file section-fields.ts
 * @description Schema-checked readers for a public section's `content` bag.
 *
 * WHY THIS EXISTS (audit T4). `SectionRenderer` takes `Section | UnknownSection`.
 * `UnknownSection.type` is `z.string()`, so the discriminated union collapses: after
 * `case "about":` TypeScript still holds `AboutSection | UnknownSection` and every
 * `content` read degrades to `Record<string, unknown>`. The renderer therefore read 72
 * fields through untyped coercers that the compiler could not check against the
 * per-type content schema (that is how `bool(c.enhancedGalleryOverlayText)` — a
 * `z.string()` field — shipped).
 *
 * DESIGN — why not `sectionSchema.safeParse` narrowing? Two hard constraints rule out
 * validating the section at render time:
 *   1. Export safety. The exported customer site only ships the files the worker's
 *      file-collector copies; of `src/schemas/*` that is `button.ts` alone (see
 *      EXPORT_MANIFEST.rootSchemaFiles). A runtime `import { sectionSchema }` from a
 *      public renderer would fail to resolve in the exported project's build. Type-only
 *      imports (what this file uses) are erased and stay export-safe.
 *   2. Exported sites render RAW data. The published SPA imports its page JSON straight
 *      from `src/data/pageData` — it is never parsed by Zod, unlike the editor path
 *      (`queries.ts`). A guard based on "the section validated" would therefore be
 *      false for a large share of real, perfectly renderable pages (legacy links with
 *      no `type`, gallery images stored as strings, downloads with no `fileName` …),
 *      pushing them onto a degraded path.
 *
 * So the narrowing here is compile-time only, and it is SOUND by construction: the
 * section's runtime `type` selects which content schema the *keys and their declared
 * types* are checked against, while every value is still verified at runtime by the
 * reader (`readStr` returns a value only when `typeof v === "string"`). No reader ever
 * asserts a type it did not check — reading a key that the schema declares as
 * `z.boolean()` with `readStr` is a compile error, and a key that does not exist in the
 * schema at all is a compile error. Values whose stored type contradicts the schema are
 * still handled defensively (they simply read as `undefined`), so a section whose
 * content would fail `sectionSchema` renders exactly as before.
 *
 * Pure + type-only imports → export-safe (`src/lib/public`, auto-collected).
 */

import type { Section } from "@/types";

/** The content type the section schema declares for one section `type`. */
export type ContentOf<T extends Section["type"]> = Extract<Section, { type: T }>["content"];

/**
 * The keys a content schema actually declares. Content schemas are `.passthrough()`,
 * which adds a `[key: string]: unknown` index signature to the inferred type; stripping
 * it is what makes an unknown/misspelled key a compile error again.
 *
 * Exported so `section-write.ts` (the write-side mirror of this read-side guard) can
 * build the same "declared keys only" narrowing for content PATCHES.
 */
export type DeclaredKeys<C> = keyof {
  [K in keyof C as string extends K ? never : number extends K ? never : K]: C[K];
};

/** The declared keys whose schema type is `V` (ignoring `| undefined`). Exported for
 *  the same reason as {@link DeclaredKeys} — see `section-write.ts`. */
export type KeysOfKind<C, V> = {
  [K in DeclaredKeys<C>]: NonNullable<C[K]> extends V ? K : never;
}[DeclaredKeys<C>];

/**
 * A section's `content`, tagged with the content type its schema declares. The values
 * are deliberately `unknown`: the bag is raw stored JSON on an exported site, so only
 * the readers below may unwrap it.
 */
export interface ContentBag<C> {
  /** Phantom — carries the schema type for the readers. Never present at runtime. */
  readonly __contentType?: C;
  readonly [key: string]: unknown;
}

/** A section type's content bag, e.g. `SectionContentBag<"hero">`. */
export type SectionContentBag<T extends Section["type"]> = ContentBag<ContentOf<T>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Tag a section's `content` with the schema of `type` so the readers below can check
 * every key against it. `type` must be the section's own runtime type — it is verified,
 * so a mismatched tag yields an empty bag rather than mis-typed reads.
 */
export function sectionFields<T extends Section["type"]>(
  section: { type: string; content?: unknown },
  type: T,
): SectionContentBag<T> {
  const content = section.type === type ? section.content : undefined;
  return (isRecord(content) ? content : {}) as SectionContentBag<T>;
}

function value(bag: ContentBag<unknown>, key: PropertyKey): unknown {
  return (bag as Record<string, unknown>)[key as string];
}

/** Read a `z.string()` (or string-enum) content field. */
export function readStr<C>(bag: ContentBag<C>, key: KeysOfKind<C, string>): string | undefined {
  const v = value(bag, key);
  return typeof v === "string" ? v : undefined;
}

/** Read a `z.number()` (or numeric-literal-union) content field. */
export function readNum<C>(bag: ContentBag<C>, key: KeysOfKind<C, number>): number | undefined {
  const v = value(bag, key);
  return typeof v === "number" ? v : undefined;
}

/** Read a `z.boolean()` content field. */
export function readBool<C>(bag: ContentBag<C>, key: KeysOfKind<C, boolean>): boolean | undefined {
  const v = value(bag, key);
  return typeof v === "boolean" ? v : undefined;
}

/** Read a `z.array(...)` content field. Elements stay `unknown` — normalize them with `section-items.ts`. */
export function readArr<C>(
  bag: ContentBag<C>,
  key: KeysOfKind<C, readonly unknown[]>,
): unknown[] | undefined {
  const v = value(bag, key);
  return Array.isArray(v) ? v : undefined;
}

/**
 * Read a declared key without checking its runtime type. Use only where the value is
 * handed to a normalizer that does the checking (e.g. an object field), or for a known
 * schema/renderer type disagreement that another change owns.
 */
export function readRaw<C>(bag: ContentBag<C>, key: DeclaredKeys<C>): unknown {
  return value(bag, key);
}

/**
 * Read a key the content schema does NOT declare. Content schemas are `.passthrough()`,
 * so legacy keys survive in stored data; this is the documented escape hatch for them
 * (e.g. the pre-rename `images` key of the enhanced gallery).
 */
export function readLegacy<C>(bag: ContentBag<C>, key: string): unknown {
  return value(bag, key);
}
