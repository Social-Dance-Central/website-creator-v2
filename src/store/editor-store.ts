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
import type { Page, Section, BlogPost, SectionType } from "@/types";
import { MAX_HISTORY } from "@/constants/limits";
import { DEFAULT_SECTION_LABELS, DEFAULT_SECTION_LAYOUT } from "@/constants/defaults";
import { isLayoutAllowed, getDefaultLayout } from "@/lib/section-layout-matrix";
import {
  MAIN_PAGE_ID,
  assignToMainPatch,
  assignToPageNodePatch,
  ensurePageNodes,
  isPageNodeSection,
  makeUniquePageSlug,
} from "@/lib/page-nodes";
import { isQuarantinedSection } from "@/schemas/section";
import { YJS_EDITOR_ENABLED } from "@/lib/editor/yjs/flag";
import { createYjsEditorStore } from "./editor-store.yjs";

type SaveStatus = "clean" | "dirty" | "saving" | "error";

export interface EditorState {
  page: Page | null;
  blogPosts: BlogPost[];
  persistedPage: Page | null;
  saveError: string | null;
  saveConflict: boolean;
  saveStatus: SaveStatus;
  lastSavedAt: Date | null;
  /**
   * Transient, load-time-only diagnostics (D4): the ids of sections that loaded
   * degraded (quarantined opaque blobs). Derived from the loaded page's quarantine
   * markers in {@link EditorActions.setPage}; NEVER persisted onto the Page. Drives
   * the passive, non-blocking advisory in `SaveRecovery`. `null` when the load was
   * fully clean.
   */
  loadDiagnostics: { quarantinedSectionIds: string[] } | null;
}

/**
 * A page update: either a literal patch, or — when the new values are derived
 * from the current page — a recipe that receives the LIVE page. Always use the
 * recipe form for read-modify-write, never a `page` captured during render.
 */
export type PageUpdate = Partial<Page> | ((page: Page) => Partial<Page>);

/** The `updatePage` action, as passed down to panels that don't take a store. */
export type UpdatePage = (updates: PageUpdate) => void;

export interface EditorActions {
  setPage: (page: Page) => void;
  /**
   * Swap in a wholesale-rewritten page (e.g. a media-URL migration) and mark it
   * dirty. Unlike {@link EditorActions.setPage} this is an edit, not a load, so
   * it must not reset `saveStatus` to "clean".
   */
  replacePage: (page: Page) => void;
  setBlogPosts: (posts: BlogPost[]) => void;

  // Section CRUD
  addSection: (
    type: SectionType,
    afterSectionId?: string,
    overrides?: Partial<Omit<Section, "type" | "id">>,
  ) => void;
  removeSection: (sectionId: string) => void;
  updateSection: (sectionId: string, updates: Partial<Omit<Section, 'type' | 'id'>>) => void;
  changeSectionType: (sectionId: string, newType: SectionType) => void;
  updateSectionContent: (sectionId: string, contentUpdates: Record<string, unknown>) => void;
  reorderSections: (sectionIds: string[]) => void;
  toggleSectionVisibility: (sectionId: string) => void;
  /** Duplicate a section in place; returns the new section's id (or null if not found). */
  duplicateSection: (sectionId: string) => string | null;

  // Pages tab: page-node structure (see @/lib/page-nodes)
  /** Attach a content section to the Main page or a page node (writes nav fields). */
  assignSectionToPage: (sectionId: string, target: string, inNav?: boolean) => void;
  /** Delete a page node; its content sections are reassigned to Main or deleted. */
  deletePageNode: (nodeId: string, deleteChildren?: boolean) => void;
  /**
   * Duplicate a page node together with the content sections assigned to it. The copy
   * gets a unique slug (URL-owning pages) and a "… (copy)" label. Nested child page
   * nodes are not deep-copied. Returns the new node's id (or null if not found).
   */
  duplicatePageNode: (nodeId: string) => string | null;

  // Page updates
  /**
   * Merge a patch into the page. Pass a function to read-modify-write against
   * the live page: `updatePage((live) => ({ sections: recolor(live.sections) }))`.
   * Passing a value derived from a rendered `page` prop silently reverts every
   * edit another handler made since that render.
   */
  updatePage: UpdatePage;

  // Save lifecycle
  markDirty: () => void;
  markSaving: () => void;
  markSaved: (snapshot?: Page, version?: number) => void;
  markError: () => void;
}

export type EditorStore = EditorState & EditorActions;

/** The six id-less nested content arrays that need a stable per-item id (Slice 2). */
const ITEM_ARRAY_KEYS = ["highlights", "items", "attributes", "links", "testimonials", "tiers"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Stamp a stable `id` (crypto.randomUUID()) onto any item — across the six
 * id-less nested content arrays (`highlights`, `items`, `attributes`, `links`,
 * `testimonials`, `tiers`) — that is missing one. This is a lazy, load-time
 * backfill (no SQL migration): legacy pages heal the first time they're opened.
 *
 * Mirrors `ensurePageNodes`'s idempotent-by-reference contract: returns the
 * SAME `sections` array when nothing needed an id, and only clones the
 * sections/content/arrays/items it actually touches — so a page with every
 * item already ided round-trips through this function by reference, keeping
 * the digest no-op guard and undo history stable in steady state.
 */
export function ensureItemIds(sections: Section[]): Section[] {
  const out = sections.map((section) => {
    const content = section.content;
    if (!isRecord(content)) return section;
    let contentChanged = false;
    const nextContent: Record<string, unknown> = { ...content };
    for (const key of ITEM_ARRAY_KEYS) {
      const arr = content[key];
      if (!Array.isArray(arr)) continue;
      const arrItems = arr as unknown[];
      const nextArr = arrItems.map((item) =>
        isRecord(item) && typeof item.id !== "string" ? { ...item, id: crypto.randomUUID() } : item,
      );
      // Reference-equality per element (never mutated above), not a flag reassigned
      // inside the .map callback — avoids narrowing that a value set only inside a
      // closure back to a variable read after the call resolves.
      const arrChanged = nextArr.some((item, i) => item !== arrItems[i]);
      if (arrChanged) {
        nextContent[key] = nextArr;
        contentChanged = true;
      }
    }
    return contentChanged ? ({ ...section, content: nextContent } as Section) : section;
  });
  // Same reference-equality approach at the section level: whether `out` differs
  // from `sections` is derived, not tracked via a mutated flag inside `.map`.
  return out.some((s, i) => s !== sections[i]) ? out : sections;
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
            const existingSections = page.sections ?? [];
            const nodesMigrated = ensurePageNodes(existingSections);
            // Slice 2: backfill stable ids onto id-less nested content-array items
            // (highlights/items/attributes/links/testimonials/tiers), chained after
            // the page-nodes migration so both run idempotently in one load.
            const itemsMigrated = ensureItemIds(nodesMigrated);
            const anyMigration = nodesMigrated !== existingSections || itemsMigrated !== nodesMigrated;
            state.page = anyMigration ? { ...page, sections: itemsMigrated } : page;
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

            state.page.sections = sections.filter((s) => {
              if (s.id === nodeId) return false;
              if (deleteChildren && isAttachedChild(s)) return false;
              return true;
            });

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
 * The editor store API surface, pinned to the Immer implementation. Both the
 * Immer and the Y.Doc-backed factory (C1b) return a value assignable to this
 * type, so consumers never branch on the flag.
 */
export type EditorStoreApi = ReturnType<typeof createImmerEditorStore>;

/**
 * The per-mount editor store factory. Behind the default-OFF `VITE_YJS_EDITOR`
 * flag this IS {@link createImmerEditorStore} — byte-identical to today. Flipped
 * ON, it swaps in the Y.Doc-backed store (`editor-store.yjs.ts`) with the same
 * `EditorStoreApi` surface. The choice is a build-time constant, resolved once.
 */
export const createEditorStore: (
  initialState?: Partial<EditorState>,
) => EditorStoreApi = YJS_EDITOR_ENABLED ? createYjsEditorStore : createImmerEditorStore;
