/**
 * @file editor-store.yjs.ts
 * @description Y.Doc-backed editor store (C1b) — the editor's only store. Exposed as
 * `createEditorStore` from {@link ./editor-store}.
 *
 * ## Shape
 * Returns the `EditorStoreApi` surface (EditorState + EditorActions + the `.collab`
 * slice + a `.temporal` undo façade) that every consumer — panels, `use-page-crud`,
 * `use-editor-publish`, `use-keyboard-shortcuts`, `EditorLayout` — reads.
 *
 * ## Model
 * - A `Y.Doc` is authoritative for the edited page (`meta` map + `sections`
 *   array, via the pure C1a layer in `src/lib/editor/yjs/page-ydoc`).
 * - A plain Zustand store is a synced *view*: `observeDeep` drives the incremental
 *   materializer (`src/lib/editor/yjs/materialize`), which reuses object
 *   references for untouched sections — the structural sharing that memoized
 *   selectors depend on.
 * - Every mutating action is ONE `doc.transact(..., LOCAL_ORIGIN)`. Non-doc
 *   fields (e.g. `loadDiagnostics`) are plain `setState` writes, out of undo scope.
 * - Undo/redo is a `Y.UndoManager` over the two doc roots; `.temporal` is a thin
 *   Zustand store mirroring its stacks. Hydration uses a distinct origin excluded
 *   from the manager, so loading a page is never undoable.
 * - One local edit is one undo step, except that consecutive edits of one undo gesture
 *   (`@/lib/editor/undo-gesture`: one colour-picker drag) share a single step.
 */

import * as Y from "yjs";
import { createStore } from "zustand/vanilla";
import type { StoreApi } from "zustand/vanilla";

import type { Section, SectionType } from "@/types";
import { MAX_HISTORY } from "@/constants/limits";
import { DEFAULT_SECTION_LABELS, DEFAULT_SECTION_LAYOUT, NEW_IMAGE_CAROUSEL_ENVELOPE } from "@/constants/defaults";
import { SECTION_TYPE } from "@/constants/section-types";
import { initialHighlightContent } from "@/lib/public/app-highlight";
import { isLayoutAllowed, getDefaultLayout } from "@/lib/section-layout-matrix";
import {
  MAIN_PAGE_ID,
  assignToMainPatch,
  assignToPageNodePatch,
  isPageNodeSection,
  makeUniquePageSlug,
  planPageKindChange,
} from "@/lib/page-nodes";
import { isQuarantinedSection } from "@/schemas/section";
import { isRecord } from "@shared/record";
import {
  applyPageToYDoc,
  sectionToYMap,
  setStructuredMapValue,
  structuredRecordToYMap,
  syncSectionYMap,
  syncStructuredMap,
  yDocToPage,
  yMapToSection,
} from "@/lib/editor/yjs/page-ydoc";
import { applyDraftEdits } from "@shared/draft-fields";
import { normalizePageForYDoc } from "@/lib/editor/yjs/page-normalization";
import { withUniqueBackendIds } from "@/lib/editor/section-backend-ids";
import { activeUndoGesture } from "@/lib/editor/undo-gesture";
import { createMaterializer } from "@/lib/editor/yjs/materialize";
import {
  createCollabProvider,
  fetchCollabSession,
  type CollabProviderHandle,
} from "@/lib/editor/yjs/collab-provider";
import {
  clearOfflineUpdate,
  clearQuarantinedOfflineUpdate,
  loadLatestQuarantinedOfflineUpdate,
  loadOfflineUpdate,
  OFFLINE_STORAGE_TIMEOUT_MS,
  offlineDocumentKey,
  quarantineOfflineUpdate,
  saveOfflineUpdate,
  type OfflineDocumentRecord,
  type QuarantinedOfflineDocumentRecord,
} from "@/lib/editor/yjs/offline-update-store";

import type {
  CollabState,
  EditorState,
  EditorStore,
  EditorStoreApi,
} from "./editor-store.shared";

const META_KEY = "meta" as const;
const SECTIONS_KEY = "sections" as const;
const AUTHORITY_MAP = "__collab_authority" as const;
const AUTHORITY_EPOCH_KEY = "epoch" as const;
export const COLLAB_INITIAL_CONNECT_TIMEOUT_MS = 15_000;
const COLLAB_OFFLINE_SAVE_TIMEOUT_MS = 3_000;
const SECTION_ORDER_REBALANCE_SPACING = 1_024;

/** Bound one phase of initial collaboration setup by the remaining shared deadline. */
function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("The collaboration service did not respond. Check your connection and try again."));
    }, Math.max(1, timeoutMs));
    void promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

function authorityEpoch(document: Y.Doc): number {
  const value = document.getMap(AUTHORITY_MAP).get(AUTHORITY_EPOCH_KEY);
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 1;
}

function offlineRecordEpoch(record: OfflineDocumentRecord): number {
  if (record.authorityEpoch !== null) return record.authorityEpoch;
  const snapshot = new Y.Doc();
  Y.applyUpdate(snapshot, record.update);
  return authorityEpoch(snapshot);
}

/** Materialize a quarantined Y.Doc snapshot into user-recoverable page JSON. */
function downloadOfflineDraft(record: OfflineDocumentRecord, pageId: string): void {
  const recoveryDoc = new Y.Doc();
  Y.applyUpdate(recoveryDoc, record.update);
  const page = yDocToPage(recoveryDoc);
  const blob = new Blob([JSON.stringify(page, null, 2)], { type: "application/json" });
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = `offline-draft-${pageId}.json`;
  anchor.click();
  URL.revokeObjectURL(href);
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function durableVectorCoversDoc(document: Y.Doc, encoded: string): boolean {
  try {
    const durable = Y.decodeStateVector(decodeBase64(encoded));
    const current = Y.decodeStateVector(Y.encodeStateVector(document));
    for (const [client, clock] of current) {
      if ((durable.get(client) ?? 0) < clock) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Apply a partial patch INTO a section map: `undefined` deletes, else sets.
 * Like `Object.assign(section, patch)`, except that an `undefined` value removes
 * the key (serialization would drop it anyway). */
function applyPatchToYMap(sy: Y.Map<unknown>, patch: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) sy.delete(key);
    else if (key === "content" && isRecord(value)) {
      const current = sy.get(key);
      if (current instanceof Y.Map) syncStructuredMap(current, value);
      else {
        sy.set(key, structuredRecordToYMap(value));
      }
    } else sy.set(key, value);
  }
}

function createNewSection(
  type: SectionType,
  sortOrder: number,
  overrides?: Partial<Omit<Section, "type" | "id">>,
): Section {
  const baseSection = {
    id: crypto.randomUUID(),
    label: DEFAULT_SECTION_LABELS[type],
    show: true,
    sort_order: sortOrder,
    layout: DEFAULT_SECTION_LAYOUT,
    content: {},
  };
  return { ...baseSection, ...overrides, type } as Section;
}

/** The `.temporal` façade state — the undo/redo surface (mirroring the
 * `Y.UndoManager` stacks) the editor actually consumes (`EditorLayout`, `use-keyboard-shortcuts`,
 * `use-page-crud`). `pastStates`/`futureStates` carry only length. */
interface TemporalFacade {
  undo: (steps?: number) => void;
  redo: (steps?: number) => void;
  clear: () => void;
  pastStates: unknown[];
  futureStates: unknown[];
}

/**
 * Length-only placeholder arrays: every `.temporal` consumer reads only `.length`
 * (EditorLayout undo/redo counts and history badge). A future History popover would
 * need real snapshots (e.g. Y.UndoManager stack-item metadata) instead of these.
 */
function lenArray(n: number): unknown[] {
  return Array.from({ length: n }, () => ({}));
}

export function createYjsEditorStore(initialState?: Partial<EditorState>): EditorStoreApi {
  // Origins: LOCAL edits are undoable; HYDRATE (page load) is excluded so a load
  // never becomes an undo step.
  const LOCAL_ORIGIN = { local: true } as const;
  const HYDRATE_ORIGIN = { hydrate: true } as const;

  // The store decides where an undo step ends (`handleBeforeTransaction`), never the clock: the
  // manager merges two tracked transactions unless `stopCapturing()` ran between them or
  // `captureTimeout` passed, and a finite timeout would split a colour drag wherever the pointer rests.
  const newUndoManager = (m: Y.Map<unknown>, s: Y.Array<Y.Map<unknown>>): Y.UndoManager =>
    new Y.UndoManager([m, s], {
      captureTimeout: Number.POSITIVE_INFINITY,
      trackedOrigins: new Set([LOCAL_ORIGIN]),
    });

  // The doc + its bindings are REBUILT per page (see recreateDoc): a Y.Doc is a
  // UNION CRDT with one persistent clientID, so reusing ONE doc across collab
  // rooms leaks its struct/tombstone history between pages — content bleeds in
  // AND (worse) the destructive tombstones from leaving page A replay when A is
  // revisited, DELETING A's content and projecting it empty. A fresh doc per
  // room has a brand-new clientID with no history to leak. Hence `let`, not
  // `const` — recreateDoc reassigns all five in place.
  let doc = new Y.Doc();
  let ymeta = doc.getMap<unknown>(META_KEY);
  let ysections = doc.getArray<Y.Map<unknown>>(SECTIONS_KEY);
  let undoManager = newUndoManager(ymeta, ysections);
  let materializer = createMaterializer(doc);

  // ── Undo steps ────────────────────────────────────────────────────────────
  // One local edit is one undo step. The exception is an undo gesture
  // (`@/lib/editor/undo-gesture`): a continuous control (a colour picker fires a change per
  // pointer move) runs every edit of one interaction in the same gesture, and consecutive edits
  // of one gesture share ONE step. `openGesture` is the gesture of the latest local edit, i.e.
  // the one whose step the next edit may still join.
  let openGesture: object | null = null;
  /** End the current undo step: the next local edit starts a new one. */
  const closeUndoStep = (): void => {
    openGesture = null;
    undoManager.stopCapturing();
  };
  /**
   * Runs before EVERY transaction, so no local edit (store action or offline replay) can skip it:
   * a local edit starts a new undo step unless it continues the gesture of the previous one.
   */
  const handleBeforeTransaction = (transaction: Y.Transaction): void => {
    if (transaction.origin !== LOCAL_ORIGIN) return;
    const gesture = activeUndoGesture();
    if (gesture === null || gesture !== openGesture) closeUndoStep();
    openGesture = gesture;
  };
  doc.on("beforeTransaction", handleBeforeTransaction);

  // ── The `.temporal` façade store ──────────────────────────────────────────
  const temporal = createStore<TemporalFacade>(() => ({
    undo: (steps = 1) => { doUndo(steps); },
    redo: (steps = 1) => { doRedo(steps); },
    clear: () => { doClear(); },
    pastStates: [],
    futureStates: [],
  }));

  function syncTemporal(): void {
    temporal.setState({
      pastStates: lenArray(undoManager.undoStack.length),
      futureStates: lenArray(undoManager.redoStack.length),
    });
  }

  // ── The view store ────────────────────────────────────────────────────────
  const store = createStore<EditorStore>()((set, get) => {
    const findIndex = (sectionId: string): number => {
      for (let i = 0; i < ysections.length; i++) {
        if (ysections.get(i).get("id") === sectionId) return i;
      }
      return -1;
    };
    // Ordering is LOGICAL — carried by each section's `sort_order` register, NOT
    // the physical Y.Array position (which the H2 fix stopped rebuilding so
    // concurrent per-section edits survive a reorder). `toOrder` reads that
    // register with a physical-index fallback for legacy/missing values.
    const toOrder = (raw: unknown, physicalIndex: number): number =>
      typeof raw === "number" && Number.isFinite(raw) ? raw : physicalIndex;
    /**
     * Allocate stable fractional slots AFTER `afterSectionId`. Structural edits
     * must only write the new maps: renumbering survivors races a peer's reorder
     * registers and can silently discard that peer's ordering intent.
     */
    const ordersAfter = (afterSectionId: string | undefined, count: number): number[] => {
      if (count <= 0) return [];
      const ordered = ysections
        .toArray()
        .map((sy, physicalIndex) => ({
          id: String(sy.get("id")),
          order: toOrder(sy.get("sort_order"), physicalIndex),
          physicalIndex,
          sy,
        }))
        .sort((left, right) => left.order - right.order
          || left.physicalIndex - right.physicalIndex);
      const targetIndex = afterSectionId === undefined
        ? -1
        : ordered.findIndex(({ id }) => id === afterSectionId);
      const target = targetIndex === -1 ? undefined : ordered[targetIndex];
      if (target) {
        const lower = target.order;
        const upper = ordered[targetIndex + 1]?.order;
        if (upper !== undefined && upper > lower) {
          const candidates = Array.from({ length: count }, (_, index) => {
            const candidate = lower + ((upper - lower) * (index + 1)) / (count + 1);
            return candidate;
          });
          if (candidates.every((candidate, index) => {
            const previous = index === 0 ? lower : candidates[index - 1];
            return previous !== undefined && candidate > previous && candidate < upper;
          })) return candidates;

          // IEEE-754 eventually has no representable midpoint after repeated
          // insertion into the same gap. Re-space the current logical order
          // only at that boundary, then allocate from the fresh wide gap.
          ordered.forEach(({ sy }, index) => {
            sy.set("sort_order", index * SECTION_ORDER_REBALANCE_SPACING);
          });
          const rebalancedLower = targetIndex * SECTION_ORDER_REBALANCE_SPACING;
          const rebalancedUpper = (targetIndex + 1) * SECTION_ORDER_REBALANCE_SPACING;
          return Array.from({ length: count }, (_, index) => (
            rebalancedLower
            + ((rebalancedUpper - rebalancedLower) * (index + 1)) / (count + 1)
          ));
        }
        return Array.from({ length: count }, (_, index) => lower + index + 1);
      }
      const max = ordered.at(-1)?.order ?? -1;
      return Array.from({ length: count }, (_, index) => max + index + 1);
    };
    /**
     * Move one section to right after `afterId` in the section order (null = first).
     * Only that section gets a new rank, between its new neighbours: writing every
     * section's rank would race a peer's reorder. Neighbours that leave no room (equal
     * ranks, or the precision is used up) are re-spaced once. Call it inside a
     * transaction.
     */
    const moveSectionAfter = (sectionId: string, afterId: string | null): void => {
      const ordered = ysections
        .toArray()
        .map((sy, physicalIndex) => ({ id: String(sy.get("id")), order: toOrder(sy.get("sort_order"), physicalIndex), physicalIndex, sy }))
        .sort((left, right) => left.order - right.order || left.physicalIndex - right.physicalIndex);
      const moved = ordered.find((entry) => entry.id === sectionId);
      const rest = ordered.filter((entry) => entry.id !== sectionId);
      const at = afterId === null ? 0 : rest.findIndex((entry) => entry.id === afterId) + 1;
      if (!moved || rest.length === 0 || (afterId !== null && at === 0)) return;
      const lower = rest[at - 1]?.order ?? -Infinity;
      const upper = rest[at]?.order ?? Infinity;
      const rank = lower === -Infinity ? upper - 1 : upper === Infinity ? lower + 1 : lower + (upper - lower) / 2;
      if (rank > lower && rank < upper) {
        moved.sy.set("sort_order", rank);
        return;
      }
      rest.splice(at, 0, moved);
      rest.forEach(({ sy }, index) => { sy.set("sort_order", index * SECTION_ORDER_REBALANCE_SPACING); });
    };
    /** After a local edit: split the undo item (unless a gesture keeps it open), cap history, sync façade. */
    const commitLocalEdit = (): void => {
      // `handleBeforeTransaction` already decides where a step starts. Closing the step of an
      // edit made outside a gesture here as well means nothing can ever join it by accident.
      if (openGesture === null) undoManager.stopCapturing();
      const overflow = undoManager.undoStack.length - MAX_HISTORY;
      if (overflow > 0) undoManager.undoStack.splice(0, overflow);
      syncTemporal();
    };

    // Drop a removed section's per-locale translation overrides from the doc.
    // A translation whose section no longer exists is an orphan. The surviving
    // writer (save_full_page_service) now SKIPS orphans, but pruning here keeps the
    // doc clean and the projection payload minimal (the removed save_full_page_v2
    // used to RAISE 22023 and roll back the whole save, wedging the page in
    // "Not saved — retrying" on every edit).
    // Must be called INSIDE the deleting doc.transact so it is one atomic edit.
    // Translations live in ymeta under "translations": Map<locale, { sections: Map<id, …> }>.
    const pruneSectionTranslations = (sectionId: string): void => {
      const ytranslations = ymeta.get("translations");
      if (!(ytranslations instanceof Y.Map)) return;
      ytranslations.forEach((localeEntry) => {
        if (!(localeEntry instanceof Y.Map)) return;
        const overrides: unknown = localeEntry.get("sections");
        if (overrides instanceof Y.Map && overrides.has(sectionId)) {
          overrides.delete(sectionId);
        }
      });
    };

    return {
      page: null,
      blogPosts: [],
      loadDiagnostics: null,
      ...initialState,

      setPage: (page) => {
        // Migrate legacy pages + backfill stable item ids (the same idempotent
        // `normalizePageForYDoc` chain the server's first hydration runs) BEFORE
        // hydrating the doc.
        const migratedPage = normalizePageForYDoc(page);
        const quarantinedSectionIds = (page.sections ?? [])
          .filter((s) => isQuarantinedSection(s))
          .map((s) => s.id);

        // Hydrate under the HYDRATE origin so it is not undoable; observeDeep sets
        // `page` synchronously during the transact.
        doc.transact(() => { applyPageToYDoc(doc, migratedPage); }, HYDRATE_ORIGIN);
        doClear();
        set({
          loadDiagnostics:
            quarantinedSectionIds.length > 0 ? { quarantinedSectionIds } : null,
        });
      },

      replacePage: (page) => {
        doc.transact(() => { applyPageToYDoc(doc, page); }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      setBlogPosts: (posts) => { set({ blogPosts: posts }); },

      addSection: (type, afterSectionId, overrides) => {
        const page = get().page;
        if (!page) return;
        // A new Highlight section takes over the logo Schedule → Teams set under the points.
        // A new Image carousel starts edge to edge with its title hidden, unless the
        // caller chose a layout.
        const initial = type === SECTION_TYPE.APP_HIGHLIGHT && !overrides?.content
          ? { ...overrides, content: initialHighlightContent(page.sections ?? []) }
          : type === SECTION_TYPE.IMAGE_CAROUSEL && overrides?.layout === undefined
            ? { ...NEW_IMAGE_CAROUSEL_ENVELOPE, ...overrides }
            : overrides;
        doc.transact(() => {
          // Placement is LOGICAL via sort_order (physical position is irrelevant
          // — the materializer orders by sort_order). Slot right after the target.
          const [order = 0] = ordersAfter(afterSectionId, 1);
          const newSection = createNewSection(type, Math.floor(order), initial);
          const ymap = sectionToYMap(newSection);
          ymap.set("sort_order", order);
          ysections.push([ymap]);
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      removeSection: (sectionId) => {
        if (!get().page) return;
        doc.transact(() => {
          const idx = findIndex(sectionId);
          if (idx !== -1) ysections.delete(idx, 1);
          pruneSectionTranslations(sectionId);
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      duplicateSection: (sectionId) => {
        if (!get().page) return null;
        const idx = findIndex(sectionId);
        if (idx === -1) return null;
        let newId: string | null = null;
        const pageSections = get().page?.sections;
        doc.transact(() => {
          const original = yMapToSection(ysections.get(idx));
          // A poll/survey copy gets its own backend id: sharing the original's would sync
          // both sections to one festival-backend question on Publish.
          const [copy = original] = withUniqueBackendIds(
            [JSON.parse(JSON.stringify(original)) as Section],
            pageSections,
          );
          copy.id = crypto.randomUUID();
          copy.label = `${original.label} (copy)`;
          newId = copy.id;
          // Slot the copy after the original without rewriting any survivor.
          const [copyOrder = toOrder(ysections.get(idx).get("sort_order"), idx) + 1] =
            ordersAfter(sectionId, 1);
          copy.sort_order = copyOrder;
          ysections.push([sectionToYMap(copy)]);
        }, LOCAL_ORIGIN);
        commitLocalEdit();
        return newId;
      },

      updateSection: (sectionId, updates) => {
        const idx = findIndex(sectionId);
        if (idx === -1) return;
        doc.transact(() => {
          applyPatchToYMap(ysections.get(idx), updates as Record<string, unknown>);
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      changeSectionType: (sectionId, newType) => {
        const idx = findIndex(sectionId);
        if (idx === -1) return;
        const sy = ysections.get(idx);
        const oldType = sy.get("type") as SectionType;
        if (oldType === newType) return;
        doc.transact(() => {
          sy.set("type", newType);
          // Content is a discriminated union keyed on `type`: the old content is
          // meaningless for the new type — reset to the empty shape.
          sy.set("content", {});
          if (!isLayoutAllowed(newType, sy.get("layout") as string)) {
            sy.set("layout", getDefaultLayout(newType));
          }
          if (sy.get("label") === DEFAULT_SECTION_LABELS[oldType]) {
            sy.set("label", DEFAULT_SECTION_LABELS[newType]);
          }
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      restoreDraftFields: (edits) => {
        const results = applyDraftEdits(doc, edits, LOCAL_ORIGIN, "restore");
        if (results.some((result) => result.ok && result.changed)) commitLocalEdit();
        return results.map((result) => result.ok);
      },

      updateSectionContent: (sectionId, contentUpdates) => {
        const idx = findIndex(sectionId);
        if (idx === -1) return;
        doc.transact(() => {
          const sy = ysections.get(idx);
          const current = sy.get("content");
          const content: Y.Map<unknown> = current instanceof Y.Map
            ? current as Y.Map<unknown>
            : structuredRecordToYMap(isRecord(current) ? current : {});
          if (!(current instanceof Y.Map)) {
            sy.set("content", content);
          }
          for (const [key, value] of Object.entries(contentUpdates)) {
            setStructuredMapValue(content, key, value);
          }
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      reorderSections: (sectionIds) => {
        if (!get().page) return;
        doc.transact(() => {
          const current = ysections.toArray();
          const sectionMap = new Map(current.map((sy) => [String(sy.get("id")), sy]));
          const reordered: Y.Map<unknown>[] = [];
          for (const id of sectionIds) {
            const section = sectionMap.get(id);
            if (section) reordered.push(section);
          }
          for (const sy of current) {
            if (!sectionIds.includes(String(sy.get("id")))) reordered.push(sy);
          }
          // Preserve every integrated Y.Map. Ordering is represented by the
          // per-section sort_order register and materialized deterministically.
          reordered.forEach((sy, i) => { sy.set("sort_order", i); });
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      toggleSectionVisibility: (sectionId) => {
        if (!get().page) return;
        const idx = findIndex(sectionId);
        if (idx === -1) return;
        doc.transact(() => {
          const sy = ysections.get(idx);
          sy.set("show", !(sy.get("show") as boolean));
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      assignSectionToPage: (sectionId, target, inNav = true) => {
        if (!get().page) return;
        const idx = findIndex(sectionId);
        if (idx === -1) return;
        const patch =
          target === MAIN_PAGE_ID ? assignToMainPatch(inNav) : assignToPageNodePatch(target);
        doc.transact(() => {
          applyPatchToYMap(ysections.get(idx), patch as Record<string, unknown>);
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      deletePageNode: (nodeId, deleteChildren = false) => {
        if (!get().page) return;
        doc.transact(() => {
          const maps = ysections.toArray();
          const sections = maps.map((sy) => yMapToSection(sy));

          const isAttachedChild = (s: Section) =>
            s.navigation_mode === "hidden" &&
            s.hidden_location === "parent" &&
            s.hidden_parent_id === nodeId;

          const grandparentId = sections.find((s) => s.id === nodeId)?.parent_section_id;

          for (const [index, s] of sections.entries()) {
            const sy = maps[index];
            if (!sy) continue;
            if (isAttachedChild(s) && !deleteChildren) {
              applyPatchToYMap(sy, assignToMainPatch(true) as Record<string, unknown>);
            }
            if (s.parent_section_id === nodeId) {
              applyPatchToYMap(sy, { parent_section_id: grandparentId });
            }
          }
          const deleted = sections
            .map((s, index) => ({ s, index }))
            .filter(({ s }) => s.id === nodeId || (deleteChildren && isAttachedChild(s)));
          const deleteIndexes = deleted.map(({ index }) => index).sort((a, b) => b - a);
          for (const index of deleteIndexes) ysections.delete(index, 1);
          for (const { s } of deleted) pruneSectionTranslations(s.id);
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      duplicatePageNode: (nodeId) => {
        if (!get().page) return null;
        const sections = ysections.toArray().map((sy) => yMapToSection(sy));
        const idx = sections.findIndex((s) => s.id === nodeId);
        if (idx === -1) return null;
        const original = sections[idx];
        if (!original || !isPageNodeSection(original)) return null;

        let newNodeId: string | null = null;
        doc.transact(() => {
          const isAttachedChild = (s: Section) =>
            s.navigation_mode === "hidden" &&
            s.hidden_location === "parent" &&
            s.hidden_parent_id === nodeId;
          // Every poll/survey copy (the node or its attached sections) gets its own backend
          // id: sharing the original's would sync both to one festival-backend question.
          const [nodeCopy = original, ...childCopies] = withUniqueBackendIds(
            [original, ...sections.filter(isAttachedChild)].map((s) => JSON.parse(JSON.stringify(s)) as Section),
            sections,
          );
          nodeCopy.id = crypto.randomUUID();
          nodeCopy.label = `${original.label} (copy)`;
          newNodeId = nodeCopy.id;
          if (original.page_slug) {
            const taken = sections
              .filter((s) => s.id !== nodeId && s.page_slug)
              .map((s) => s.page_slug as string);
            nodeCopy.page_slug = makeUniquePageSlug(original.page_slug, taken);
          }

          for (const copy of childCopies) {
            copy.id = crypto.randomUUID();
            copy.hidden_parent_id = nodeCopy.id;
          }

          // Slot the copies after the original node without renumbering any
          // existing map, which would race a concurrent reorder.
          const orders = ordersAfter(nodeId, childCopies.length + 1);
          nodeCopy.sort_order = orders[0] ?? original.sort_order;
          childCopies.forEach((copy, index) => {
            copy.sort_order = orders[index + 1] ?? nodeCopy.sort_order;
          });
          ysections.push([nodeCopy, ...childCopies].map(sectionToYMap));
        }, LOCAL_ORIGIN);
        commitLocalEdit();
        return newNodeId;
      },

      changePageNodeKind: (nodeId, kind, placement) => {
        if (!get().page) return;
        const maps = ysections.toArray();
        const sections = maps.map((sy) => yMapToSection(sy));
        const node = sections.find((s) => s.id === nodeId);
        const plan = node && isPageNodeSection(node) ? planPageKindChange(node, kind, sections) : null;
        if (!plan) return;
        doc.transact(() => {
          const mapOf = (id: string) => maps[sections.findIndex((s) => s.id === id)];
          for (const { id, patch } of plan.patches) {
            const sy = mapOf(id);
            if (sy) applyPatchToYMap(sy, patch as Record<string, unknown>);
          }
          const sy = mapOf(nodeId);
          if (!placement || !sy) return;
          // A hidden page has no parent: the plan already cleared it.
          if (kind !== "hidden") applyPatchToYMap(sy, { parent_section_id: placement.parentId });
          moveSectionAfter(nodeId, placement.after);
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      updatePage: (updates) => {
        // Resolve the recipe against the LIVE materialized page, then write the
        // resulting patch into the doc.
        const live = get().page;
        if (!live) return;
        const patch = typeof updates === "function" ? updates(live) : updates;
        doc.transact(() => {
          for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
            if (key === SECTIONS_KEY) {
              const arr = (value as Section[] | undefined) ?? [];
              const existing = new Map(
                ysections.toArray().map((sy, index) => [String(sy.get("id")), { sy, index }]),
              );
              const desiredIds = new Set(arr.map((section) => section.id));
              const liveSurvivorIds = (live.sections ?? [])
                .map((section) => section.id)
                .filter((id) => desiredIds.has(id));
              const desiredSurvivorIds = arr
                .map((section) => section.id)
                .filter((id) => existing.has(id));
              const preservesSurvivorOrder = liveSurvivorIds.length === desiredSurvivorIds.length
                && liveSurvivorIds.every((id, index) => id === desiredSurvivorIds[index]);
              const desiredOrders = arr.map((section, index) => {
                const entry = existing.get(section.id);
                return entry && preservesSurvivorOrder
                  ? toOrder(entry.sy.get("sort_order"), entry.index)
                  : entry
                    ? index
                    : undefined;
              });
              if (preservesSurvivorOrder) {
                // Whole-page maintenance operations often clone every section.
                // Allocate ranks only for genuinely new maps and leave survivor
                // registers untouched so an unrelated concurrent reorder wins.
                for (let start = 0; start < desiredOrders.length;) {
                  if (desiredOrders[start] !== undefined) {
                    start += 1;
                    continue;
                  }
                  let end = start;
                  while (end < desiredOrders.length && desiredOrders[end] === undefined) end += 1;
                  const count = end - start;
                  const lower = start > 0 ? desiredOrders[start - 1] : undefined;
                  const upper = end < desiredOrders.length ? desiredOrders[end] : undefined;
                  for (let offset = 0; offset < count; offset += 1) {
                    desiredOrders[start + offset] = lower !== undefined && upper !== undefined && upper > lower
                      ? lower + ((upper - lower) * (offset + 1)) / (count + 1)
                      : lower !== undefined
                        ? lower + offset + 1
                        : upper !== undefined
                          ? upper - count + offset
                          : offset;
                  }
                  start = end;
                }
              }
              const deleteIndexes = [...existing.entries()]
                .filter(([id]) => !desiredIds.has(id))
                .map(([, entry]) => entry.index)
                .sort((a, b) => b - a);
              for (const index of deleteIndexes) ysections.delete(index, 1);
              for (const [index, nextSection] of arr.entries()) {
                const section = {
                  ...nextSection,
                  sort_order: desiredOrders[index] ?? index,
                } as Section;
                const current = existing.get(section.id)?.sy;
                if (current) syncSectionYMap(current, section);
                else ysections.push([sectionToYMap(section)]);
              }
            } else if (key === "translations" && isRecord(value)) {
              const current = ymeta.get(key);
              if (current instanceof Y.Map) syncStructuredMap(current, value);
              else {
                ymeta.set(key, structuredRecordToYMap(value));
              }
            } else if (value === undefined) {
              ymeta.delete(key);
            } else {
              setStructuredMapValue(ymeta, key, value);
            }
          }
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

    };
  });

  // ── Wire the doc → view sync ──────────────────────────────────────────────
  // observeDeep lives on the shared types, not the Doc. Observing both roots
  // deeply catches meta changes and every section Y.Map's key changes (including
  // maps inserted later). A transaction touching both roots fires the handler
  // once per root; each rebuild reuses caches, so the final `page` is correct.
  const handleChange = (events: Y.YEvent<Y.AbstractType<unknown>>[]): void => {
    materializer.invalidate(events);
    store.setState({ page: materializer.materialize() });
  };
  ysections.observeDeep(handleChange);
  ymeta.observeDeep(handleChange);

  let offlineKey: string | null = null;
  let offlineWritesBlocked = false;
  let offlineWriteDeferred = false;
  let retryOfflineFence: (() => Promise<void>) | null = null;
  // Tracks the most recent offline write still in flight, so a discard can wait
  // it out before clearing the record (see `discardUnsyncedChanges`).
  let inFlightOfflineWrite: Promise<void> | null = null;
  const runOfflinePersist = async (): Promise<void> => {
    if (offlineWritesBlocked && retryOfflineFence) await retryOfflineFence();
    if (offlineWritesBlocked) {
      throw new Error("Offline recovery must be resolved before this draft can be replaced");
    }
    if (offlineKey) {
      await saveOfflineUpdate(offlineKey, Y.encodeStateAsUpdate(doc), authorityEpoch(doc));
    }
  };
  // Every offline write goes through here, so tracking the in-flight promise at
  // this single choke point lets `discardUnsyncedChanges` drain any write still
  // running before it clears the record (TOCTOU guard). Callers get the original
  // promise so rejection/timeout semantics are unchanged.
  const persistCurrentDocOffline = (): Promise<void> => {
    const write = runOfflinePersist();
    const tracked = write.catch(() => undefined);
    inFlightOfflineWrite = tracked;
    void tracked.finally(() => { if (inFlightOfflineWrite === tracked) inFlightOfflineWrite = null; });
    return write;
  };
  const handleDocUpdate = (_update: Uint8Array, origin: unknown): void => {
    if (origin === LOCAL_ORIGIN || origin === undoManager) {
      if (offlineWritesBlocked) {
        offlineWriteDeferred = true;
        return;
      }
    }
    if (offlineKey && (origin === LOCAL_ORIGIN || origin === undoManager)) {
      void persistCurrentDocOffline().catch(() => undefined);
    }
  };
  doc.on("update", handleDocUpdate);

  /**
   * REBUILD the doc + its bindings with a fresh clientID. Called by the collab
   * slice when SWITCHING pages so the new page's room binds a doc with NO struct
   * history — the only correct way to reuse one editor mount across collab rooms
   * (a reused doc/clientID leaks tombstones between rooms → cross-page
   * contamination AND content deletion on revisit; see the `let doc` note). The
   * old doc's observers/manager are torn down first; the new empty doc
   * materializes to an empty page until the room hydrates it.
   */
  function recreateDoc(): void {
    ysections.unobserveDeep(handleChange);
    ymeta.unobserveDeep(handleChange);
    doc.off("update", handleDocUpdate);
    doc.off("beforeTransaction", handleBeforeTransaction);
    undoManager.destroy();
    doc.destroy();

    doc = new Y.Doc();
    ymeta = doc.getMap<unknown>(META_KEY);
    ysections = doc.getArray<Y.Map<unknown>>(SECTIONS_KEY);
    undoManager = newUndoManager(ymeta, ysections);
    openGesture = null;
    materializer = createMaterializer(doc);
    ysections.observeDeep(handleChange);
    ymeta.observeDeep(handleChange);
    doc.on("update", handleDocUpdate);
    doc.on("beforeTransaction", handleBeforeTransaction);

    store.setState({ page: materializer.materialize() });
    syncTemporal();
  }

  // ── Undo/redo drivers (no new history) ────────
  // Each one ends the open undo step: a gesture that goes on afterwards starts a new step.
  function doUndo(steps: number): void {
    closeUndoStep();
    for (let i = 0; i < steps; i++) undoManager.undo();
    syncTemporal();
  }
  function doRedo(steps: number): void {
    closeUndoStep();
    for (let i = 0; i < steps; i++) undoManager.redo();
    syncTemporal();
  }
  function doClear(): void {
    closeUndoStep();
    undoManager.clear();
    syncTemporal();
  }

  // ── Collab (C3c): provider-backed real-time sync ──────────────────────────
  // Binds THIS store's Y.Doc to the C3b collab service. The SERVER hydrates the
  // doc (onLoadDocument) — the load path connects and waits for `synced` instead
  // of calling `setPage`, so page content is never seeded client-side here. Sync
  // state is surfaced on the `.collab` slice; the publish barrier in
  // `use-editor-publish` waits on it.
  let collabHandle: CollabProviderHandle | null = null;
  let collabPageId: string | null = null;
  let collabAuthorityEpoch: number | null = null;
  let requestedPageId: string | null = null;
  let cancelPendingConnect: (() => void) | null = null;
  let connectGeneration = 0;
  let lifecycleGeneration = 0;

  const collab = createStore<CollabState>((setCollab, getCollab) => ({
    status: "idle",
    authorityEpoch: null,
    synced: false,
    error: null,
    presence: [],
    saveHealth: "ok",
    saveHealthReason: null,
    staleDraft: null,
    connection: "connecting",
    pendingChanges: 0,

    connect: ({ pageId, token, url, user, timeoutMs }) => {
      // Idempotent: an already-synced binding for this page (e.g. a StrictMode
      // double-mount or a redundant load) needs no reconnect.
      if (collabPageId === pageId
        && requestedPageId === pageId
        && getCollab().status === "synced") {
        return Promise.resolve();
      }
      const lifecycle = ++lifecycleGeneration;
      // Resolve (rather than reject) a superseded load attempt; its caller has
      // already moved to a different request id and must not hang forever.
      cancelPendingConnect?.();
      cancelPendingConnect = null;
      const pageBeingLeft = collabPageId ?? requestedPageId;
      // Mirror the disconnect cleanup for page switches: when leaving a DIFFERENT
      // page that is fully synced, its live-key draft is redundant and would
      // trip stale detection on a later revisit. Captured before teardown.
      const leavingKey = offlineKey;
      const leavingClean = !!leavingKey
        && pageBeingLeft !== null
        && pageBeingLeft !== pageId
        && getCollab().pendingChanges === 0
        && getCollab().saveHealth === "ok"
        && getCollab().staleDraft === null
        && !offlineWritesBlocked;
      requestedPageId = pageId;
      const previousOfflineSave = getCollab().pendingChanges > 0
        ? withTimeout(persistCurrentDocOffline(), COLLAB_OFFLINE_SAVE_TIMEOUT_MS)
        : Promise.resolve();

      return (async () => {
        // Never destroy the previous page's provider/doc until every pending
        // edit has reached durable browser storage. A failed IndexedDB write
        // blocks the switch and leaves the live document recoverable.
        try {
          await previousOfflineSave;
        } catch {
          if (lifecycle !== lifecycleGeneration) return;
          requestedPageId = collabPageId;
          const message = "Your offline edits could not be saved. Keep this page open and try again.";
          setCollab({
            status: "error",
            synced: false,
            error: message,
            saveHealth: "error",
            saveHealthReason: "offline-storage",
          });
          throw new Error(message);
        }
        if (lifecycle !== lifecycleGeneration) return;
        if (leavingClean && leavingKey) {
          void clearOfflineUpdate(leavingKey).catch(() => undefined);
        }
        const generation = ++connectGeneration;
        const isCurrentProviderGeneration = (): boolean => generation === connectGeneration;
        const isCurrentConnection = (): boolean => isCurrentProviderGeneration()
          && lifecycle === lifecycleGeneration;
        const connectDeadline = Date.now()
          + Math.max(1, timeoutMs ?? COLLAB_INITIAL_CONNECT_TIMEOUT_MS);
        const remainingConnectMs = (): number => Math.max(1, connectDeadline - Date.now());
        let session: { authorityEpoch: number };
        try {
          session = await fetchCollabSession({
            pageId,
            token,
            url,
            signal: AbortSignal.timeout(remainingConnectMs()),
            timeoutMs: remainingConnectMs(),
          });
        } catch (err) {
          if (!isCurrentConnection()) return;
          const message = err instanceof Error
            ? err.message
            : "Failed to establish a collaboration session";
          setCollab({ status: "error", synced: false, error: message });
          throw new Error(message);
        }
        if (!isCurrentConnection()) return;
        if (collabHandle) {
          collabHandle.destroy();
          collabHandle = null;
        }
        // A different page gets a fresh clientID so prior struct/tombstone
        // history cannot contaminate its room. Same-page reconnect preserves
        // the current doc and its offline edits.
        if ((pageBeingLeft !== null && pageBeingLeft !== pageId)
          || (collabAuthorityEpoch !== null
            && collabAuthorityEpoch !== session.authorityEpoch)) {
          recreateDoc();
        }
        collabPageId = pageId;
        collabAuthorityEpoch = session.authorityEpoch;
        const nextOfflineKey = offlineDocumentKey(user?.id, pageId);
        offlineKey = null;
        // Do not reuse the live key until its existing record has been checked
        // against the server generation. Otherwise one edit during initial sync
        // can overwrite the only recoverable stale-generation snapshot.
        offlineWritesBlocked = true;
        offlineWriteDeferred = false;
        retryOfflineFence = null;
        setCollab({
          status: "connecting",
          authorityEpoch: session.authorityEpoch,
          synced: false,
          error: null,
          presence: [],
          saveHealth: "ok",
          saveHealthReason: null,
          staleDraft: null,
          connection: "connecting",
          pendingChanges: 0,
        });

        // Load the durable draft, but do NOT merge it until the server has
        // supplied the current authority epoch. A pre-rollback snapshot belongs
        // to a different CRDT generation and merging it would union stale structs
        // into the fresh page before the epoch conflict can be observed.
        let pendingOffline: OfflineDocumentRecord | null = null;
        let quarantinedOffline: QuarantinedOfflineDocumentRecord | null = null;
        const recoveryReadBudget = remainingConnectMs();
        const [pendingResult, quarantineResult] = await Promise.allSettled([
          withTimeout(loadOfflineUpdate(nextOfflineKey), recoveryReadBudget),
          withTimeout(loadLatestQuarantinedOfflineUpdate(nextOfflineKey), recoveryReadBudget),
        ]);
        if (!isCurrentConnection()) return;
        const pendingReadSucceeded = pendingResult.status === "fulfilled";
        if (pendingReadSucceeded) pendingOffline = pendingResult.value;
        if (quarantineResult.status === "fulfilled") {
          quarantinedOffline = quarantineResult.value;
        }
        if (!isCurrentConnection()) return;
        offlineKey = nextOfflineKey;

        const exposeRecoverableDraft = (
          record: OfflineDocumentRecord,
          quarantinedAt: number,
          discard: () => void,
        ): void => {
          if (!isCurrentConnection()) return;
          setCollab({
            saveHealth: "error",
            saveHealthReason: "stale-offline-draft",
            error: "An offline draft belongs to an older collaboration session and is available to download.",
            staleDraft: {
              quarantinedAt,
              download: () => { downloadOfflineDraft(record, pageId); },
              discard,
            },
          });
        };
        const resumeOfflineWrites = (duringLifecycleTransition = false): void => {
          if (!isCurrentProviderGeneration()
            || (!duringLifecycleTransition && lifecycle !== lifecycleGeneration)) return;
          offlineWritesBlocked = false;
          if (!offlineWriteDeferred) return;
          offlineWriteDeferred = false;
          void persistCurrentDocOffline().catch(() => {
            offlineWriteDeferred = true;
            if (!isCurrentConnection()) return;
            setCollab({
              saveHealth: "error",
              saveHealthReason: "offline-storage",
              error: "Offline edits are not safely stored. Keep this page open.",
            });
          });
        };
        const exposeQuarantinedDraft = (
          record: QuarantinedOfflineDocumentRecord,
        ): void => {
          let discarded = false;
          exposeRecoverableDraft(record, record.quarantinedAt, () => {
            if (discarded) return;
            discarded = true;
            void clearQuarantinedOfflineUpdate(record.quarantineKey).then(() => {
              if (!isCurrentConnection()) return;
              setCollab({
                staleDraft: null,
                saveHealth: "ok",
                saveHealthReason: null,
                error: null,
              });
            }).catch(() => {
              if (!isCurrentConnection()) return;
              setCollab({
                error: "The recovered offline draft could not be removed from this browser.",
              });
            });
          });
        };
        const preserveStaleOfflineDraft = (staleRecord: OfflineDocumentRecord): void => {
          // Expose an in-memory download immediately. Quarantine may fail
          // (private mode, quota, IndexedDB abort); until it succeeds or the
          // user explicitly discards this draft, keep the live key write-fenced.
          const rawQuarantineAttempt = quarantineOfflineUpdate(nextOfflineKey, staleRecord);
          const quarantineAttempt = withTimeout(rawQuarantineAttempt, OFFLINE_STORAGE_TIMEOUT_MS);
          let discardRequested = false;
          // A browser may complete the raw IndexedDB request after our deadline.
          // If the user already dismissed recovery, remove that late copy too.
          void rawQuarantineAttempt.then((record) => {
            if (discardRequested) void clearQuarantinedOfflineUpdate(record.quarantineKey);
          }).catch(() => undefined);
          exposeRecoverableDraft(staleRecord, Date.now(), () => {
            if (discardRequested) return;
            discardRequested = true;
            void quarantineAttempt.then(
              (record) => clearQuarantinedOfflineUpdate(record.quarantineKey),
              () => clearOfflineUpdate(nextOfflineKey),
            ).then(() => {
              if (!isCurrentConnection()) return;
              setCollab({
                staleDraft: null,
                saveHealth: "ok",
                saveHealthReason: null,
                error: null,
              });
              resumeOfflineWrites();
            }).catch(() => {
              if (!isCurrentConnection()) return;
              setCollab({
                error: "The recovered offline draft could not be removed from this browser.",
              });
            });
          });
          setCollab({
            saveHealth: "error",
            saveHealthReason: "stale-offline-draft",
            error: "An offline draft belongs to an older collaboration session and is being preserved for recovery.",
          });
          // Quarantine moved the stale draft off the live key, so new edits can
          // resume writing to it. Do NOT re-expose the banner here: the recovery
          // banner above is still shown and its discard already resolves the
          // quarantine key. Re-exposing was the source of the dismiss→reappear
          // loop (it re-set staleDraft after the user had dismissed).
          void quarantineAttempt.then(() => {
            if (discardRequested || !isCurrentConnection()) return;
            resumeOfflineWrites();
          }).catch(() => {
            if (discardRequested || !isCurrentConnection()) return;
            setCollab({
              error: "An offline draft could not be quarantined. Keep this page open and download it before editing.",
            });
          });
        };
        if (quarantinedOffline) exposeQuarantinedDraft(quarantinedOffline);
        if (!pendingReadSucceeded) {
          setCollab({
            saveHealth: "error",
            saveHealthReason: "offline-storage",
            error: "Saved offline edits could not be checked. New edits will stay in memory until you reconnect.",
          });
        }
        // With no live-key draft there is nothing that can be overwritten, so
        // edits made while the provider is still reaching first sync may be
        // buffered immediately, but only after a successful read confirmed the
        // key is empty. A failed read remains fenced: absence was not proven.
        // A loaded draft stays fenced until onSynced compares its authority epoch.
        if (pendingReadSucceeded && !pendingOffline) resumeOfflineWrites();

        return new Promise<void>((resolve, reject) => {
        let settled = false;
        let timeoutId: ReturnType<typeof setTimeout> | null = setTimeout(() => {
          if (settled) return;
          collabHandle?.destroy();
          collabHandle = null;
          fail("The collaboration service did not respond. Check your connection and try again.");
        }, remainingConnectMs());
        const finish = (): void => {
          if (timeoutId) clearTimeout(timeoutId);
          timeoutId = null;
          if (cancelPendingConnect === cancelThis) cancelPendingConnect = null;
        };
        const cancelThis = (): void => {
          if (settled) return;
          settled = true;
          finish();
          resolve();
        };
        cancelPendingConnect = cancelThis;
        const fail = (message: string): void => {
          finish();
          if (!isCurrentConnection()) {
            if (!settled) {
              settled = true;
              resolve();
            }
            return;
          }
          setCollab({ status: "error", synced: false, error: message });
          if (!settled) {
            settled = true;
            reject(new Error(message));
          }
        };
        try {
          collabHandle = createCollabProvider({
            pageId,
            authorityEpoch: session.authorityEpoch,
            doc,
            token,
            url,
            user,
            onPresenceChange: (users) => {
              if (!isCurrentConnection()) return;
              setCollab({ presence: users });
            },
            // Live socket state (C4f): a drop AFTER the first sync surfaces
            // "Offline — reconnecting" while `status` stays "synced" (the page
            // is still editable from the local Y.Doc; edits re-sync on reconnect).
            onStatus: (connection) => {
              if (!isCurrentConnection()) return;
              setCollab({ connection });
            },
            onClose: (reason) => {
              if (!isCurrentConnection()) return;
              setCollab({
                connection: "disconnected",
                synced: false,
                ...(reason ? {
                  status: "error",
                  error: reason,
                } : {}),
              });
            },
            // Unsynced local-edit count (C4f): drives the transient "Saving…"
            // cue, distinct from an offline drop.
            onUnsyncedChanges: (pending) => {
              if (!isCurrentConnection()) return;
              setCollab({ pendingChanges: pending });
              if (pending > 0) {
                if (offlineWritesBlocked) {
                  offlineWriteDeferred = true;
                  return;
                }
                void persistCurrentDocOffline().catch(() => {
                  if (!isCurrentConnection()) return;
                  setCollab({
                    saveHealth: "error",
                    saveHealthReason: "offline-storage",
                    error: "Offline edits are not safely stored. Keep this page open.",
                  });
                });
              }
            },
            // Server-side durability (C4e): reflect the collab server's last
            // persist+projection outcome so the indicator warns when edits sync
            // to the Y.Doc but aren't reaching Supabase (stale-rows / no publish).
            onSyncHealth: ({ ok, reason, durableStateVector }) => {
              if (!isCurrentConnection()) return;
              setCollab({
                saveHealth: ok ? "ok" : "error",
                saveHealthReason: ok ? null : (reason ?? "unknown"),
              });
              if (durableStateVector && durableVectorCoversDoc(doc, durableStateVector)) {
                // While stale-draft recovery is unresolved the live key still
                // contains the only recovery copy. Current server durability
                // must not delete that older-generation record.
                if (!offlineWritesBlocked) void clearOfflineUpdate(nextOfflineKey);
              }
            },
            onSynced: (isSynced) => {
              if (!isCurrentConnection()) return;
              if (!isSynced) {
                setCollab({ synced: false });
                return;
              }
              let replayedOffline = false;
              let staleOfflineDraft = false;
              if (pendingOffline) {
                const draftEpoch = offlineRecordEpoch(pendingOffline);
                const serverEpoch = authorityEpoch(doc);
                if (draftEpoch === serverEpoch) {
                  const update = pendingOffline.update;
                  pendingOffline = null;
                  Y.applyUpdate(doc, update, LOCAL_ORIGIN);
                  replayedOffline = true;
                } else {
                  const staleRecord = pendingOffline;
                  pendingOffline = null;
                  staleOfflineDraft = true;
                  preserveStaleOfflineDraft(staleRecord);
                }
              }
              if (!staleOfflineDraft && pendingReadSucceeded) resumeOfflineWrites();
              // The server has hydrated the doc; `observeDeep` already
              // materialized `page`. Refresh the load diagnostics (mirrors the
              // post-load state of `setPage`) WITHOUT re-seeding content — the
              // server owns hydration in provider mode.
              const live = store.getState().page;
              const quarantinedSectionIds = (live?.sections ?? [])
                .filter((section) => isQuarantinedSection(section))
                .map((section) => section.id);
              store.setState({
                loadDiagnostics: quarantinedSectionIds.length > 0
                  ? { quarantinedSectionIds }
                  : null,
              });
              setCollab({
                status: "synced",
                synced: true,
                error: !pendingReadSucceeded
                  ? "Saved offline edits could not be checked. New edits will stay in memory until you reconnect."
                  : staleOfflineDraft
                    ? "An offline draft belongs to an older collaboration session and is being preserved for recovery."
                    : null,
                connection: "connected",
                ...(replayedOffline ? {} : { pendingChanges: 0 }),
              });
              if (!pendingReadSucceeded && !retryOfflineFence) {
                let retryInFlight: Promise<void> | null = null;
                const retry = (): Promise<void> => {
                  if (retryInFlight) return retryInFlight;
                  retryInFlight = (async () => {
                    const recovered = await withTimeout(
                      loadOfflineUpdate(nextOfflineKey),
                      OFFLINE_STORAGE_TIMEOUT_MS,
                    );
                    if (!isCurrentProviderGeneration()) return;
                    if (recovered) {
                      if (offlineRecordEpoch(recovered) === authorityEpoch(doc)) {
                        retryOfflineFence = null;
                        Y.applyUpdate(doc, recovered.update, LOCAL_ORIGIN);
                      } else if (!isCurrentConnection()) {
                        // A page switch/unmount may be the operation that
                        // finally recovers IndexedDB. Move the stale generation
                        // aside synchronously before allowing the outgoing
                        // document to reuse its live key.
                        quarantinedOffline = await withTimeout(
                          quarantineOfflineUpdate(nextOfflineKey, recovered),
                          OFFLINE_STORAGE_TIMEOUT_MS,
                        );
                        if (!isCurrentProviderGeneration()) return;
                        retryOfflineFence = null;
                      } else {
                        retryOfflineFence = null;
                        preserveStaleOfflineDraft(recovered);
                        return;
                      }
                    } else retryOfflineFence = null;
                    resumeOfflineWrites(true);
                    if (!quarantinedOffline && isCurrentConnection()) {
                      setCollab({
                        saveHealth: "ok",
                        saveHealthReason: null,
                        error: null,
                      });
                    }
                  })().finally(() => { retryInFlight = null; });
                  return retryInFlight;
                };
                retryOfflineFence = retry;
                // Retry once immediately. If IndexedDB is still unavailable,
                // keep the retry closure installed so the next page switch or
                // disconnect retries instead of permanently trapping the user.
                void retry().catch(() => undefined);
              }
              if (!settled) {
                settled = true;
                finish();
                resolve();
              }
            },
            onAuthenticationFailed: (reason) => {
              if (!isCurrentConnection()) return;
              fail(reason || "Collaboration authentication failed");
            },
          });
        } catch (err) {
          fail(err instanceof Error ? err.message : "Failed to connect to the collaboration service");
        }
        });
      })();
    },

    disconnect: () => {
      const lifecycle = ++lifecycleGeneration;
      cancelPendingConnect?.();
      cancelPendingConnect = null;
      requestedPageId = null;
      // On a fully-synced clean teardown (no pending edits, server persist
      // healthy, no unresolved recovery) the live-key offline draft is
      // redundant with what the server already holds. Leaving it behind is what
      // trips stale-offline-draft detection on the NEXT reopen once the server
      // bumps the authority epoch — so clear it. Captured before teardown nulls
      // `offlineKey`. Never clears when pendingChanges>0: those bytes are the
      // only copy of unsynced work (that path buffers them below).
      const liveKey = offlineKey;
      const canClearLiveDraft = getCollab().pendingChanges === 0
        && getCollab().saveHealth === "ok"
        && getCollab().staleDraft === null
        && !offlineWritesBlocked
        && !!liveKey;
      // Make a same-page remount start a real connection immediately. The old
      // provider stays alive only while its exact document is snapshotted.
      setCollab({ status: "idle", synced: false, connection: "disconnected" });
      const finishDisconnect = (): void => {
        if (lifecycle !== lifecycleGeneration) return;
        ++connectGeneration;
        if (collabHandle) {
          collabHandle.destroy();
          collabHandle = null;
        }
        collabPageId = null;
        collabAuthorityEpoch = null;
        requestedPageId = null;
        if (canClearLiveDraft && liveKey) {
          void clearOfflineUpdate(liveKey).catch(() => undefined);
        }
        offlineKey = null;
        retryOfflineFence = null;
        setCollab({
          status: "idle",
          authorityEpoch: null,
          synced: false,
          error: null,
          presence: [],
          saveHealth: "ok",
          saveHealthReason: null,
          staleDraft: null,
          connection: "disconnected",
          pendingChanges: 0,
        });
      };
      if (getCollab().pendingChanges > 0) {
        // Best-effort buffer of unsent edits, THEN always tear down — disconnect()
        // runs on editor unmount, so the provider/socket must be released even if
        // the offline write fails (leaking it is worse than losing an offline
        // buffer). `persistCurrentDocOffline` no-ops when IndexedDB is absent.
        void withTimeout(persistCurrentDocOffline(), COLLAB_OFFLINE_SAVE_TIMEOUT_MS)
          .catch(() => undefined)
          .then(finishDisconnect);
        return;
      }
      finishDisconnect();
    },

    discardUnsyncedChanges: async () => {
      // Block any further offline writes FIRST so a racing `handleDocUpdate`
      // can't re-persist the still-dirty in-memory doc while we clear (the
      // safety interlock that keeps the bad edits from resurrecting).
      offlineWritesBlocked = true;
      // Drain any offline write already in flight (across every persist path) so
      // it can't re-persist the record after we clear it below (TOCTOU guard).
      // New writes are refused now that writes are blocked, so this terminates.
      while (inFlightOfflineWrite) await inFlightOfflineWrite;
      const liveKey = offlineKey;
      if (liveKey) {
        // Clear the live per-page draft. A rejection still proceeds to reload —
        // a leftover stale record is exactly the wedge we're escaping.
        await clearOfflineUpdate(liveKey).catch(() => undefined);
        // Also drop any quarantined stale-generation sibling for this page,
        // which is the other source a reconnect could replay/surface.
        const quarantined = await loadLatestQuarantinedOfflineUpdate(liveKey).catch(() => null);
        if (quarantined) {
          await clearQuarantinedOfflineUpdate(quarantined.quarantineKey).catch(() => undefined);
        }
      }
      // Reload: the post-reload connect() finds nothing to replay, so the
      // server's onLoadDocument hydrates the authoritative last-saved doc.
      if (typeof window !== "undefined") window.location.reload();
    },
  }));

  // Attach the `.temporal` façade + `.collab` slice so the returned api matches
  // EditorStoreApi (and exposes `.collab`).
  const api = store as StoreApi<EditorStore> & {
    temporal: StoreApi<TemporalFacade>;
    collab: StoreApi<CollabState>;
  };
  api.temporal = temporal;
  api.collab = collab;

  // The runtime object is a vanilla zustand store with the `.temporal` façade and
  // the `.collab` slice attached afterwards; this single boundary cast gives it
  // the nominal `EditorStoreApi` type the app consumes.
  return api as unknown as EditorStoreApi;
}

// Re-export so callers can obtain the same round-trip helper the store uses.
export { yDocToPage };
