/**
 * @file editor-store.ts
 * @description Factory for the editor's per-mount document store: a vanilla
 * Zustand store wrapped in Immer (draft mutations) and Zundo (undo/redo over
 * `page` only). It owns the edited Page, its blog posts, the persisted save
 * baseline (`persistedPage`) and the save-status lifecycle; every editor panel
 * writes through the actions declared here.
 *
 * Consumers: `src/pages/Edit.tsx` (creates one store per route mount), the
 * `src/hooks/editor/*` hooks, and every panel under `src/components/editor/`.
 *
 * Invariant: any handler that derives new state from the current page MUST use
 * the function form of `updatePage` — a value captured during render is a stale
 * snapshot and writing a whole sub-object back from it reverts concurrent edits.
 */

import { original } from "immer";
import { createStore } from "zustand/vanilla";
import { immer } from "zustand/middleware/immer";
import { temporal } from "zundo";
import type { Page, Section, SectionType } from "@/types";
import { MAX_HISTORY } from "@/constants/limits";
import { DEFAULT_SECTION_LABELS, DEFAULT_SECTION_LAYOUT } from "@/constants/defaults";
import { isLayoutAllowed, getDefaultLayout } from "@/lib/section-layout-matrix";
import {
  MAIN_PAGE_ID,
  assignToMainPatch,
  assignToPageNodePatch,
  isPageNodeSection,
  makeUniquePageSlug,
} from "@/lib/page-nodes";
import { normalizePageForYDoc } from "@/lib/editor/yjs/page-normalization";
import { isQuarantinedSection } from "@/schemas/section";
import type { EditorState, EditorStore, EditorStoreApi, SaveStatus } from "./editor-store.shared";

// Re-exported so existing import paths (`@/store/editor-store`, `@/store`) keep
// resolving these names unchanged — the types/helper now live in
// `editor-store.shared.ts`, the cycle-free module both this file and
// `editor-store.yjs.ts` import from.
export type {
  EditorState,
  EditorActions,
  EditorStore,
  EditorStoreApi,
  PageUpdate,
  UpdatePage,
} from "./editor-store.shared";
export { ensureItemIds } from "./editor-store.shared";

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

export function createImmerEditorStore(initialState?: Partial<EditorState>) {
  const store = createStore<EditorStore>()(
    temporal(
      immer((set, get) => ({
        page: null,
        blogPosts: [],
        persistedPage: initialState?.page ?? null,
        saveError: null,
        saveConflict: false,
        saveStatus: "clean" as SaveStatus,
        lastSavedAt: null,
        loadDiagnostics: null,
        ...initialState,

        setPage: (page) => {
          set((state) => {
            // Migrate legacy pages (anchors that predate the Pages tab) into the
            // metadata-node model on load, so the editor never shows a "legacy" page.
            // Idempotent: unchanged when there's nothing to migrate.
            state.persistedPage = page;
            state.saveError = null;
            state.saveConflict = false;
            // Load-time diagnostics (D4): surface which sections loaded degraded
            // (quarantined), read off the page's quarantine markers. Transient —
            // stored on the store slice, never written back onto the Page.
            const quarantinedSectionIds = (page.sections ?? [])
              .filter((s) => isQuarantinedSection(s))
              .map((s) => s.id);
            state.loadDiagnostics =
              quarantinedSectionIds.length > 0 ? { quarantinedSectionIds } : null;
            const normalizedPage = normalizePageForYDoc(page);
            const anyMigration = normalizedPage !== page;
            state.page = normalizedPage;
            // If either migration normalised anything, mark dirty so a Save persists it.
            state.saveStatus = anyMigration ? "dirty" : "clean";
          });
        },

        replacePage: (page) => {
          set((state) => {
            state.page = page;
            state.saveStatus = "dirty";
          });
        },

        setBlogPosts: (posts) => {
          set((state) => {
            state.blogPosts = posts;
          });
        },

        addSection: (type, afterSectionId, overrides) => {
          set((state) => {
            if (!state.page) return;
            state.page.sections ??= [];

            let insertIndex = state.page.sections.length;
            if (afterSectionId !== undefined) {
              const idx = state.page.sections.findIndex((s) => s.id === afterSectionId);
              if (idx !== -1) insertIndex = idx + 1;
            }

            const newSection = createNewSection(type, insertIndex, overrides);
            state.page.sections.splice(insertIndex, 0, newSection);

            // Re-index sort_order
            for (let i = 0; i < state.page.sections.length; i++) {
              const s = state.page.sections[i];
              if (s) s.sort_order = i;
            }
            state.saveStatus = "dirty";
          });
        },

        removeSection: (sectionId) => {
          set((state) => {
            if (!state.page?.sections) return;
            state.page.sections = state.page.sections.filter((s) => s.id !== sectionId);
            // Drop the removed section's per-locale translation overrides so they
            // cannot become orphans (save_full_page RAISEs 22023 on a translation
            // whose section no longer exists — see server/shared/save-full-page-payload).
            for (const translation of Object.values(state.page.translations ?? {})) {
              if (translation.sections) Reflect.deleteProperty(translation.sections, sectionId);
            }
            // Re-index sort_order
            for (let i = 0; i < state.page.sections.length; i++) {
              const s = state.page.sections[i];
              if (s) s.sort_order = i;
            }
            state.saveStatus = "dirty";
          });
        },

        duplicateSection: (sectionId) => {
          let newId: string | null = null;
          set((state) => {
            if (!state.page?.sections) return;
            const idx = state.page.sections.findIndex((s) => s.id === sectionId);
            if (idx === -1) return;
            const original = state.page.sections[idx];
            if (!original) return;
            const copy = JSON.parse(JSON.stringify(original)) as Section;
            copy.id = crypto.randomUUID();
            copy.label = `${original.label} (copy)`;
            newId = copy.id;
            state.page.sections.splice(idx + 1, 0, copy);
            for (let i = 0; i < state.page.sections.length; i++) {
              const s = state.page.sections[i];
              if (s) s.sort_order = i;
            }
            state.saveStatus = "dirty";
          });
          return newId;
        },

        updateSection: (sectionId: string, updates: Partial<Omit<Section, 'type' | 'id'>>) => {
          set((state) => {
            if (!state.page?.sections) return;
            const section = state.page.sections.find((s) => s.id === sectionId);
            if (section) {
              Object.assign(section, updates);
              state.saveStatus = "dirty";
            }
          });
        },

        changeSectionType: (sectionId, newType) => {
          set((state) => {
            if (!state.page?.sections) return;
            const section = state.page.sections.find((s) => s.id === sectionId);
            if (!section || section.type === newType) return;

            const oldType = section.type;

            // Content is a discriminated union keyed on `type`, so the old
            // content is meaningless for the new type. Reset to the same empty
            // shape `createNewSection` uses for a freshly added section.
            section.type = newType;
            (section as { content: Record<string, unknown> }).content = {};

            // Clamp the layout to one the new type permits (per the layout matrix).
            if (!isLayoutAllowed(newType, section.layout)) {
              section.layout = getDefaultLayout(newType);
            }

            // Only auto-relabel if the label was still the old type's default —
            // a user's custom label is preserved across the type change.
            if (section.label === DEFAULT_SECTION_LABELS[oldType]) {
              section.label = DEFAULT_SECTION_LABELS[newType];
            }

            // Any stale per-field entries in `page.translations` for this section
            // are simply never read again (editor/renderers only read fields that
            // exist on the new content), so no cleanup is needed here.
            state.saveStatus = "dirty";
          });
        },

        updateSectionContent: (sectionId, contentUpdates) => {
          set((state) => {
            if (!state.page?.sections) return;
            const section = state.page.sections.find((s) => s.id === sectionId);
            if (section) {
              // section.content is typed per discriminant; cast to allow dynamic updates
              Object.assign(section.content as Record<string, unknown>, contentUpdates);
              state.saveStatus = "dirty";
            }
          });
        },

        reorderSections: (sectionIds) => {
          set((state) => {
            if (!state.page?.sections) return;
            const sectionMap = new Map(state.page.sections.map((s) => [s.id, s]));
            const reordered: Section[] = [];
            for (const id of sectionIds) {
              const section = sectionMap.get(id);
              if (section) reordered.push(section);
            }
            // Append any sections not in the new order (safety net)
            for (const section of state.page.sections) {
              if (!sectionIds.includes(section.id)) reordered.push(section);
            }
            // Re-index
            for (let i = 0; i < reordered.length; i++) {
              const s = reordered[i];
              if (s) s.sort_order = i;
            }
            state.page.sections = reordered;
            state.saveStatus = "dirty";
          });
        },

        toggleSectionVisibility: (sectionId) => {
          set((state) => {
            if (!state.page?.sections) return;
            const section = state.page.sections.find((s) => s.id === sectionId);
            if (section) {
              section.show = !section.show;
              state.saveStatus = "dirty";
            }
          });
        },

        assignSectionToPage: (sectionId, target, inNav = true) => {
          set((state) => {
            if (!state.page?.sections) return;
            const section = state.page.sections.find((s) => s.id === sectionId);
            if (!section) return;
            const patch =
              target === MAIN_PAGE_ID
                ? assignToMainPatch(inNav)
                : assignToPageNodePatch(target);
            Object.assign(section, patch);
            state.saveStatus = "dirty";
          });
        },

        deletePageNode: (nodeId, deleteChildren = false) => {
          set((state) => {
            if (!state.page?.sections) return;
            const sections = state.page.sections;

            // Content attached below this node (renders on its sub-page).
            const isAttachedChild = (s: Section) =>
              s.navigation_mode === "hidden" &&
              s.hidden_location === "parent" &&
              s.hidden_parent_id === nodeId;

            // Nested page/submenu nodes re-attach to the deleted node's own parent
            // (its grandparent) so a mid-tree delete preserves the subtree's shape
            // rather than yanking the whole branch to the root.
            const grandparentId = sections.find((s) => s.id === nodeId)?.parent_section_id;

            for (const s of sections) {
              if (isAttachedChild(s) && !deleteChildren) {
                // Reassign to Main (in-nav) so content is never orphaned.
                Object.assign(s, assignToMainPatch(true));
              }
              // Any node nested under this one (submenu/page) moves up one level.
              if (s.parent_section_id === nodeId) {
                s.parent_section_id = grandparentId;
              }
            }

            const removedIds = sections
              .filter((s) => s.id === nodeId || (deleteChildren && isAttachedChild(s)))
              .map((s) => s.id);
            state.page.sections = sections.filter((s) => {
              if (s.id === nodeId) return false;
              if (deleteChildren && isAttachedChild(s)) return false;
              return true;
            });
            // Prune the removed sections' translation overrides (orphan-safety; see removeSection).
            for (const translation of Object.values(state.page.translations ?? {})) {
              if (!translation.sections) continue;
              for (const id of removedIds) Reflect.deleteProperty(translation.sections, id);
            }

            for (let i = 0; i < state.page.sections.length; i++) {
              const s = state.page.sections[i];
              if (s) s.sort_order = i;
            }
            state.saveStatus = "dirty";
          });
        },

        duplicatePageNode: (nodeId) => {
          let newNodeId: string | null = null;
          set((state) => {
            if (!state.page?.sections) return;
            const sections = state.page.sections;
            const idx = sections.findIndex((s) => s.id === nodeId);
            if (idx === -1) return;
            const original = sections[idx];
            if (!original || !isPageNodeSection(original)) return;

            // Clone the page node itself with a fresh id + "(copy)" label.
            const nodeCopy = JSON.parse(JSON.stringify(original)) as Section;
            nodeCopy.id = crypto.randomUUID();
            nodeCopy.label = `${original.label} (copy)`;
            newNodeId = nodeCopy.id;
            // URL-owning pages need a unique slug; submenu nodes carry none.
            if (original.page_slug) {
              const taken = sections
                .filter((s) => s.id !== nodeId && s.page_slug)
                .map((s) => s.page_slug as string);
              nodeCopy.page_slug = makeUniquePageSlug(original.page_slug, taken);
            }

            // Clone the content sections attached below this node, re-pointing each
            // to the new node id (same predicate deletePageNode uses).
            const isAttachedChild = (s: Section) =>
              s.navigation_mode === "hidden" &&
              s.hidden_location === "parent" &&
              s.hidden_parent_id === nodeId;
            const childCopies = sections.filter(isAttachedChild).map((child) => {
              const copy = JSON.parse(JSON.stringify(child)) as Section;
              copy.id = crypto.randomUUID();
              copy.hidden_parent_id = nodeCopy.id;
              return copy;
            });

            // Insert the new node + its content right after the original node.
            sections.splice(idx + 1, 0, nodeCopy, ...childCopies);
            for (let i = 0; i < sections.length; i++) {
              const s = sections[i];
              if (s) s.sort_order = i;
            }
            state.saveStatus = "dirty";
          });
          return newNodeId;
        },

        updatePage: (updates) => {
          // Resolve the recipe against the LIVE page (via `get()`, outside the
          // Immer draft) so a read-modify-write can never be computed from a
          // render-time snapshot — and so the value handed to `Object.assign`
          // is plain state, never a draft that Immer would have to re-finalize.
          const live = get().page;
          if (!live) return;
          const patch = typeof updates === "function" ? updates(live) : updates;
          set((state) => {
            if (!state.page) return;
            Object.assign(state.page, patch);
            state.saveStatus = "dirty";
          });
        },

        markDirty: () => {
          set((state) => {
            state.saveStatus = "dirty";
          });
        },
        markSaving: () => {
          set((state) => {
            state.saveStatus = "saving";
          });
        },
        markSaved: (snapshot, version) => {
          set((state) => {
            if (snapshot && state.page?.id !== snapshot.id) return;
            // Snapshot identity remains stable through Immer when content did not change.
            state.saveStatus = !snapshot || (state.page && original(state.page)) === snapshot ? "clean" : "dirty";
            if (snapshot) state.persistedPage = { ...snapshot, version };
            state.saveError = null;
            state.lastSavedAt = new Date();
          });
        },
        markError: () => {
          set((state) => {
            state.saveStatus = "error";
          });
        },
      })),
      {
        limit: MAX_HISTORY,
        partialize: (state) => ({
          page: state.page,
        }),
        // Runs on EVERY store write (i.e. every keystroke), so it must be O(keys),
        // not O(page). A shallow per-key `===` is exact here *because* Immer gives
        // the page structural sharing: a real edit rewrites the object identity of
        // the changed key (and only that key), while untouched keys keep theirs.
        // The `a === b` fast path can essentially never hit for the same reason —
        // which is why the previous JSON.stringify-per-key comparison ran a full
        // double serialization of the whole page on every keystroke.
        equality: (a, b) => {
          if (a === b) return true;
          const pageA = a.page;
          const pageB = b.page;
          if (pageA === pageB) return true;
          if (pageA == null || pageB == null) return false;
          const keysA = Object.keys(pageA) as (keyof Page)[];
          if (keysA.length !== Object.keys(pageB).length) return false;
          return keysA.every((k) => pageA[k] === pageB[k]);
        },
      },
    ),
  );

  // History snapshots exclude saveStatus. Reconcile real history mutations once,
  // for toolbar, keyboard, and rollback callers, without adding undo entries.
  const history = store.temporal.getState();
  const applyHistory = (action: (steps?: number) => void, steps?: number) => {
    const before = store.getState().page;
    action(steps);
    if (store.getState().page !== before) store.getState().markDirty();
  };
  store.temporal.setState({
    undo: (steps) => { applyHistory(history.undo, steps); },
    redo: (steps) => { applyHistory(history.redo, steps); },
  });
  return store;
}

/**
 * The per-mount editor store factory. Behind the default-OFF `VITE_YJS_EDITOR`
 * flag this IS {@link createImmerEditorStore} — byte-identical to today. Flipped
 * ON, it swaps in the Y.Doc-backed store (`editor-store.yjs.ts`) with the same
 * `EditorStoreApi` surface. The choice is a build-time constant, resolved once.
 */
export const createEditorStore: (
  initialState?: Partial<EditorState>,
) => EditorStoreApi = createImmerEditorStore;
