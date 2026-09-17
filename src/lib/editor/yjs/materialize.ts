/**
 * @file materialize.ts
 * @description Incremental Y.Doc → `Page` materializer for the Y.Doc-backed
 * editor store (C1b). This is the load-bearing half of C1b: it reproduces Immer's
 * structural-sharing identity contract so that `markSaved`, the save-race guards
 * (`use-page-crud.ts`, `use-editor-publish.ts`) and `history.ts` — all of which
 * treat "same object reference ⇒ unchanged" — keep working over a CRDT.
 *
 * ## How it preserves identity
 * Granularity line is the SECTION boundary (same as {@link ../page-ydoc}). Each
 * section is materialized from its own `Y.Map` and cached keyed by that `Y.Map`
 * instance (a `WeakMap`). On every `observeDeep` batch we invalidate ONLY the
 * `Y.Map`s that actually changed; untouched sections re-emit their cached
 * `Section` object (same reference). A section's opaque `content` blob is stored
 * by reference in Yjs (`ContentAny`), so an untouched section's content keeps its
 * identity for free. Meta scalars are cheap primitives rebuilt each pass; opaque
 * meta fields (`social_links`, `translations`, …) are likewise reused by
 * reference straight out of the meta map.
 *
 * A naive full re-materialize per keystroke would be correct data-wise but would
 * rewrite every section's identity on every edit, breaking the zundo-equivalent
 * change detection and the save-race guards — hence the incremental cache.
 */

import * as Y from "yjs";

import type { Page, Section } from "@/types";

import { yMapToSection, yValueToJson } from "./page-ydoc";

const META_KEY = "meta" as const;
const SECTIONS_KEY = "sections" as const;

export interface Materializer {
  /**
   * Invalidate cached sections whose `Y.Map` changed. Call with the events from
   * a single `observeDeep` batch BEFORE {@link Materializer.materialize}.
   */
  invalidate: (events: Y.YEvent<Y.AbstractType<unknown>>[]) => void;
  /**
   * Rebuild the `Page` view, reusing prior `Section` references for every section
   * whose `Y.Map` was not invalidated since the last pass.
   */
  materialize: () => Page;
}

/** Build an incremental materializer bound to `doc`'s `meta`/`sections` roots. */
export function createMaterializer(doc: Y.Doc): Materializer {
  const ymeta = doc.getMap(META_KEY);
  const ysections = doc.getArray<Y.Map<unknown>>(SECTIONS_KEY);
  // Keyed by the section Y.Map instance: a detached/replaced map is collectable,
  // and a surviving-but-unchanged map re-emits the same Section reference.
  const sectionCache = new WeakMap<Y.Map<unknown>, Section>();

  return {
    invalidate(events) {
      for (const event of events) {
        const target = event.target;
        // A changed section Y.Map: drop its cache so it re-materializes fresh.
        // (The `meta` map is a Y.Map too but has no cached Section entry, so
        // deleting it is a harmless no-op — meta is always rebuilt below.)
        if (target instanceof Y.Map) {
          sectionCache.delete(target);
        }
        // Nested section content is itself a Y.Map. Its event target is the
        // nested map, so invalidate the owning top-level section map via the
        // first observeDeep path segment (the physical Y.Array index).
        const sectionIndex = event.path[0];
        if (event.currentTarget === ysections && typeof sectionIndex === "number") {
          const owner = ysections.get(sectionIndex);
          sectionCache.delete(owner);
        }
        // Structural changes to the sections Y.Array (add/remove/reorder) have
        // `target === ysections`; the surviving section maps stay cached, new
        // maps are cache-missed, and removed maps drop out of the iteration.
      }
    },

    materialize() {
      const page: Record<string, unknown> = {};
      // Meta: primitives copied; opaque object/array fields reused by reference.
      for (const [key, value] of ymeta.entries()) {
        page[key] = yValueToJson(value);
      }
      // Sections: reuse the cached Section for any untouched Y.Map.
      const sections: Section[] = ysections.map((sy, physicalIndex) => {
        const cached = sectionCache.get(sy);
        const section = cached ?? yMapToSection(sy);
        if (!cached) sectionCache.set(sy, section);
        const rawOrder = sy.get("sort_order");
        return {
          sy,
          section,
          physicalIndex,
          order: typeof rawOrder === "number" && Number.isFinite(rawOrder)
            ? rawOrder
            : physicalIndex,
        };
      }).sort((left, right) => left.order - right.order
        || left.physicalIndex - right.physicalIndex)
        .map(({ sy, section }, sortOrder) => {
          if (section.sort_order === sortOrder) return section;
          const normalized = { ...section, sort_order: sortOrder };
          // Cache the normalized public shape. Logical sorting always reads the
          // raw Y.Map register above, so this does not erase fractional ranks.
          sectionCache.set(sy, normalized);
          return normalized;
        });
      page[SECTIONS_KEY] = sections;
      return page as unknown as Page;
    },
  };
}
