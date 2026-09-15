/**
 * @file editor-store.yjs.ts
 * @description Y.Doc-backed editor store (C1b) — the flag-ON alternative to the
 * Immer+Zundo store in {@link ./editor-store}. Behind `VITE_YJS_EDITOR="true"`
 * (see `src/lib/editor/yjs/flag.ts`); the default build never loads this path.
 *
 * ## Shape
 * Returns the SAME `EditorStoreApi` surface (EditorState + EditorActions + a
 * `.temporal` façade) so every consumer — panels, `use-page-crud`,
 * `use-editor-publish`, `use-keyboard-shortcuts`, `EditorLayout`, `history.ts` —
 * works UNMODIFIED.
 *
 * ## Model
 * - A `Y.Doc` is authoritative for the edited page (`meta` map + `sections`
 *   array, via the pure C1a layer in `src/lib/editor/yjs/page-ydoc`).
 * - A plain (NON-immer, NON-zundo) Zustand store is a synced *view*: `observeDeep`
 *   drives the incremental materializer (`src/lib/editor/yjs/materialize`), which
 *   reuses object references for untouched sections — reproducing Immer's
 *   structural-sharing identity that `markSaved` and the save-race guards depend
 *   on.
 * - Every mutating action is ONE `doc.transact(..., LOCAL_ORIGIN)`. Save-status
 *   and other non-doc fields are plain `setState` writes (out of undo scope, like
 *   the Immer store's `partialize`).
 * - Undo/redo is a `Y.UndoManager` over the two doc roots; `.temporal` is a thin
 *   Zustand store mirroring its stacks. Hydration uses a distinct origin excluded
 *   from the manager, so loading a page is never undoable.
 */

import * as Y from "yjs";
import { createStore } from "zustand/vanilla";
import type { StoreApi } from "zustand/vanilla";

import type { Section, SectionType } from "@/types";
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
import { applyPageToYDoc, yDocToPage, yMapToSection } from "@/lib/editor/yjs/page-ydoc";
import { createMaterializer } from "@/lib/editor/yjs/materialize";
import {
  createCollabProvider,
  type CollabProviderHandle,
} from "@/lib/editor/yjs/collab-provider";

import type {
  CollabState,
  EditorState,
  EditorStore,
  EditorStoreApi,
} from "./editor-store.shared";
import { ensureItemIds } from "./editor-store.shared";

const META_KEY = "meta" as const;
const SECTIONS_KEY = "sections" as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Build one detached section `Y.Map` (own keys, undefined skipped — rule 1). */
function sectionToYMap(section: Section): Y.Map<unknown> {
  const sy = new Y.Map<unknown>();
  for (const [key, value] of Object.entries(section as Record<string, unknown>)) {
    if (value === undefined) continue;
    sy.set(key, value);
  }
  return sy;
}

/** Apply a partial patch INTO a section map: `undefined` deletes, else sets.
 * Mirrors `Object.assign(section, patch)` where the Immer store would leave an
 * `undefined`-valued key that serialization drops — here the key is removed. */
function applyPatchToYMap(sy: Y.Map<unknown>, patch: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) sy.delete(key);
    else sy.set(key, value);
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

/** The `.temporal` façade state — the subset of the zundo temporal surface the
 * editor actually consumes (`EditorLayout`, `use-keyboard-shortcuts`,
 * `use-page-crud`, `history.ts`). `pastStates`/`futureStates` carry only length. */
interface TemporalFacade {
  undo: (steps?: number) => void;
  redo: (steps?: number) => void;
  clear: () => void;
  pastStates: unknown[];
  futureStates: unknown[];
}

/**
 * Length-only placeholder arrays: every WIRED `.temporal` consumer reads only
 * `.length` (EditorLayout undo/redo counts, history.ts `unsavedCount`/`historyCount`).
 *
 * PRE-FLIP CAVEAT: the PARKED History-popover path in `src/lib/editor/history.ts`
 * (`trackHistory`/`summarizeChange`) reads `pastStates[last].page` to diff states.
 * Under this façade those elements are `{}`, so per-entry summaries would degrade to
 * the generic "Edited page". This is inert today (that popover is unshipped) — but if
 * `VITE_YJS_EDITOR` is flipped on AND the History popover is shipped, source the
 * summaries from a real snapshot (e.g. Y.UndoManager stack-item metadata) instead of
 * these placeholders. See history.ts summarizeChange.
 */
function lenArray(n: number): unknown[] {
  return Array.from({ length: n }, () => ({}));
}

export function createYjsEditorStore(initialState?: Partial<EditorState>): EditorStoreApi {
  // Origins: LOCAL edits are undoable; HYDRATE (page load) is excluded so a load
  // never becomes an undo step (replaces the Immer store's `temporal.clear()`).
  const LOCAL_ORIGIN = { local: true } as const;
  const HYDRATE_ORIGIN = { hydrate: true } as const;

  const newUndoManager = (m: Y.Map<unknown>, s: Y.Array<Y.Map<unknown>>): Y.UndoManager =>
    new Y.UndoManager([m, s], { captureTimeout: 250, trackedOrigins: new Set([LOCAL_ORIGIN]) });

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
    const reindex = (): void => {
      for (let i = 0; i < ysections.length; i++) ysections.get(i).set("sort_order", i);
    };
    /** After a local edit: split the undo item, cap history, sync façade, dirty. */
    const commitLocalEdit = (): void => {
      undoManager.stopCapturing();
      const overflow = undoManager.undoStack.length - MAX_HISTORY;
      if (overflow > 0) undoManager.undoStack.splice(0, overflow);
      syncTemporal();
      set({ saveStatus: "dirty" });
    };

    return {
      page: null,
      blogPosts: [],
      persistedPage: initialState?.page ?? null,
      saveError: null,
      saveConflict: false,
      saveStatus: "clean",
      lastSavedAt: null,
      loadDiagnostics: null,
      ...initialState,

      setPage: (page) => {
        // Migrate legacy pages + backfill stable item ids (same idempotent chain
        // as the Immer store) BEFORE hydrating the doc.
        const existingSections = page.sections ?? [];
        const nodesMigrated = ensurePageNodes(existingSections);
        const itemsMigrated = ensureItemIds(nodesMigrated);
        const anyMigration =
          nodesMigrated !== existingSections || itemsMigrated !== nodesMigrated;
        const migratedPage = anyMigration ? { ...page, sections: itemsMigrated } : page;
        const quarantinedSectionIds = (page.sections ?? [])
          .filter((s) => isQuarantinedSection(s))
          .map((s) => s.id);

        // Hydrate under the HYDRATE origin so it is not undoable; observeDeep sets
        // `page` synchronously during the transact.
        doc.transact(() => { applyPageToYDoc(doc, migratedPage); }, HYDRATE_ORIGIN);
        undoManager.clear();
        syncTemporal();
        set({
          persistedPage: page,
          saveError: null,
          saveConflict: false,
          loadDiagnostics:
            quarantinedSectionIds.length > 0 ? { quarantinedSectionIds } : null,
          saveStatus: anyMigration ? "dirty" : "clean",
        });
      },

      replacePage: (page) => {
        doc.transact(() => { applyPageToYDoc(doc, page); }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      setBlogPosts: (posts) => { set({ blogPosts: posts }); },

      addSection: (type, afterSectionId, overrides) => {
        if (!get().page) return;
        doc.transact(() => {
          let insertIndex = ysections.length;
          if (afterSectionId !== undefined) {
            const idx = findIndex(afterSectionId);
            if (idx !== -1) insertIndex = idx + 1;
          }
          const newSection = createNewSection(type, insertIndex, overrides);
          ysections.insert(insertIndex, [sectionToYMap(newSection)]);
          reindex();
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      removeSection: (sectionId) => {
        if (!get().page) return;
        doc.transact(() => {
          const idx = findIndex(sectionId);
          if (idx !== -1) ysections.delete(idx, 1);
          reindex();
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      duplicateSection: (sectionId) => {
        if (!get().page) return null;
        const idx = findIndex(sectionId);
        if (idx === -1) return null;
        let newId: string | null = null;
        doc.transact(() => {
          const original = yMapToSection(ysections.get(idx));
          const copy = JSON.parse(JSON.stringify(original)) as Section;
          copy.id = crypto.randomUUID();
          copy.label = `${original.label} (copy)`;
          newId = copy.id;
          ysections.insert(idx + 1, [sectionToYMap(copy)]);
          reindex();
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

      updateSectionContent: (sectionId, contentUpdates) => {
        const idx = findIndex(sectionId);
        if (idx === -1) return;
        doc.transact(() => {
          const sy = ysections.get(idx);
          const current = sy.get("content");
          const base = isRecord(current) ? current : {};
          // Opaque whole-blob replace (by reference), mirroring C1a semantics.
          sy.set("content", { ...base, ...contentUpdates });
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      reorderSections: (sectionIds) => {
        if (!get().page) return;
        doc.transact(() => {
          const current = ysections.toArray().map((sy) => yMapToSection(sy));
          const sectionMap = new Map(current.map((s) => [s.id, s]));
          const reordered: Section[] = [];
          for (const id of sectionIds) {
            const section = sectionMap.get(id);
            if (section) reordered.push(section);
          }
          for (const section of current) {
            if (!sectionIds.includes(section.id)) reordered.push(section);
          }
          reordered.forEach((s, i) => { s.sort_order = i; });
          // Y.Array has no atomic move: delete all then reinsert as fresh maps.
          ysections.delete(0, ysections.length);
          ysections.insert(0, reordered.map(sectionToYMap));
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
          const sections = ysections.toArray().map((sy) => yMapToSection(sy));

          const isAttachedChild = (s: Section) =>
            s.navigation_mode === "hidden" &&
            s.hidden_location === "parent" &&
            s.hidden_parent_id === nodeId;

          const grandparentId = sections.find((s) => s.id === nodeId)?.parent_section_id;

          for (const s of sections) {
            if (isAttachedChild(s) && !deleteChildren) {
              Object.assign(s, assignToMainPatch(true));
            }
            if (s.parent_section_id === nodeId) {
              s.parent_section_id = grandparentId;
            }
          }

          const next = sections.filter((s) => {
            if (s.id === nodeId) return false;
            if (deleteChildren && isAttachedChild(s)) return false;
            return true;
          });
          next.forEach((s, i) => { s.sort_order = i; });

          ysections.delete(0, ysections.length);
          ysections.insert(0, next.map(sectionToYMap));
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
          const nodeCopy = JSON.parse(JSON.stringify(original)) as Section;
          nodeCopy.id = crypto.randomUUID();
          nodeCopy.label = `${original.label} (copy)`;
          newNodeId = nodeCopy.id;
          if (original.page_slug) {
            const taken = sections
              .filter((s) => s.id !== nodeId && s.page_slug)
              .map((s) => s.page_slug as string);
            nodeCopy.page_slug = makeUniquePageSlug(original.page_slug, taken);
          }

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

          const next = [...sections];
          next.splice(idx + 1, 0, nodeCopy, ...childCopies);
          next.forEach((s, i) => { s.sort_order = i; });

          ysections.delete(0, ysections.length);
          ysections.insert(0, next.map(sectionToYMap));
        }, LOCAL_ORIGIN);
        commitLocalEdit();
        return newNodeId;
      },

      updatePage: (updates) => {
        // Resolve the recipe against the LIVE materialized page, exactly like the
        // Immer store resolves it outside the draft.
        const live = get().page;
        if (!live) return;
        const patch = typeof updates === "function" ? updates(live) : updates;
        doc.transact(() => {
          for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
            if (key === SECTIONS_KEY) {
              const arr = (value as Section[] | undefined) ?? [];
              ysections.delete(0, ysections.length);
              ysections.insert(0, arr.map(sectionToYMap));
            } else if (value === undefined) {
              ymeta.delete(key);
            } else {
              ymeta.set(key, value);
            }
          }
        }, LOCAL_ORIGIN);
        commitLocalEdit();
      },

      markDirty: () => { set({ saveStatus: "dirty" }); },
      markSaving: () => { set({ saveStatus: "saving" }); },
      markSaved: (snapshot, version) => {
        const state = get();
        if (snapshot && state.page?.id !== snapshot.id) return;
        // The incremental materializer keeps `page` reference-stable between doc
        // mutations, and a save never mutates the doc — so `state.page === snapshot`
        // is clean iff no edit landed since the snapshot was captured at save start
        // (the direct analog of the Immer `original(page) === snapshot` check).
        set({
          saveStatus: !snapshot || state.page === snapshot ? "clean" : "dirty",
          ...(snapshot ? { persistedPage: { ...snapshot, version } } : {}),
          saveError: null,
          lastSavedAt: new Date(),
        });
      },
      markError: () => { set({ saveStatus: "error" }); },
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
    undoManager.destroy();
    doc.destroy();

    doc = new Y.Doc();
    ymeta = doc.getMap<unknown>(META_KEY);
    ysections = doc.getArray<Y.Map<unknown>>(SECTIONS_KEY);
    undoManager = newUndoManager(ymeta, ysections);
    materializer = createMaterializer(doc);
    ysections.observeDeep(handleChange);
    ymeta.observeDeep(handleChange);

    store.setState({ page: materializer.materialize() });
    syncTemporal();
  }

  // ── Undo/redo drivers (mark dirty on a real change, no new history) ────────
  function doUndo(steps: number): void {
    const before = store.getState().page;
    for (let i = 0; i < steps; i++) undoManager.undo();
    syncTemporal();
    if (store.getState().page !== before) store.getState().markDirty();
  }
  function doRedo(steps: number): void {
    const before = store.getState().page;
    for (let i = 0; i < steps; i++) undoManager.redo();
    syncTemporal();
    if (store.getState().page !== before) store.getState().markDirty();
  }
  function doClear(): void {
    undoManager.clear();
    syncTemporal();
  }

  // ── Collab (C3c): provider-backed real-time sync ──────────────────────────
  // Binds THIS store's Y.Doc to the C3b collab service. In flag-ON provider mode
  // the SERVER hydrates the doc (onLoadDocument) — the load path connects and
  // waits for `synced` instead of calling `setPage`, so page content is never
  // seeded client-side here. Sync state is surfaced so C4's publish barrier can
  // later block until synced (not built here).
  let collabHandle: CollabProviderHandle | null = null;
  let collabPageId: string | null = null;

  const collab = createStore<CollabState>((setCollab, getCollab) => ({
    status: "idle",
    synced: false,
    error: null,
    presence: [],
    saveHealth: "ok",
    saveHealthReason: null,
    connection: "connecting",
    pendingChanges: 0,

    connect: ({ pageId, token, url, user }) => {
      // Idempotent: an already-synced binding for this page (e.g. a StrictMode
      // double-mount or a redundant load) needs no reconnect.
      if (collabPageId === pageId && getCollab().status === "synced") {
        return Promise.resolve();
      }
      // Switching pages tears down the previous room's provider first.
      if (collabHandle) {
        collabHandle.destroy();
        collabHandle = null;
      }
      // REBUILD the doc with a fresh clientID when SWITCHING to a DIFFERENT page
      // so the previous page's struct history can't leak into — or, on revisit,
      // delete — this page's room (see {@link recreateDoc}). Skipped on the first
      // connect (doc already fresh) and on a same-page reconnect (`collabPageId
      // === pageId` — preserve any offline edits). The provider below binds the
      // NEW `doc`.
      if (collabPageId !== null && collabPageId !== pageId) {
        recreateDoc();
      }
      collabPageId = pageId;
      setCollab({
        status: "connecting",
        synced: false,
        error: null,
        presence: [],
        saveHealth: "ok",
        saveHealthReason: null,
        connection: "connecting",
        pendingChanges: 0,
      });

      return new Promise<void>((resolve, reject) => {
        let settled = false;
        const fail = (message: string): void => {
          setCollab({ status: "error", synced: false, error: message });
          if (!settled) {
            settled = true;
            reject(new Error(message));
          }
        };
        try {
          collabHandle = createCollabProvider({
            pageId,
            doc,
            token,
            url,
            user,
            onPresenceChange: (users) => { setCollab({ presence: users }); },
            // Live socket state (C4f): a drop AFTER the first sync surfaces
            // "Offline — reconnecting" while `status` stays "synced" (the page
            // is still editable from the local Y.Doc; edits re-sync on reconnect).
            onStatus: (connection) => { setCollab({ connection }); },
            // Unsynced local-edit count (C4f): drives the transient "Saving…"
            // cue, distinct from an offline drop.
            onUnsyncedChanges: (pending) => { setCollab({ pendingChanges: pending }); },
            // Server-side durability (C4e): reflect the collab server's last
            // persist+projection outcome so the indicator warns when edits sync
            // to the Y.Doc but aren't reaching Supabase (stale-rows / no publish).
            onSyncHealth: ({ ok, reason }) => {
              setCollab({
                saveHealth: ok ? "ok" : "error",
                saveHealthReason: ok ? null : (reason ?? "unknown"),
              });
            },
            onSynced: (isSynced) => {
              if (!isSynced) return;
              // The server has hydrated the doc; `observeDeep` already
              // materialized `page`. Mark a clean baseline (mirrors the
              // post-load state of `setPage`) WITHOUT re-seeding content — the
              // server owns hydration in provider mode.
              const live = store.getState().page;
              store.setState({
                persistedPage: live,
                saveError: null,
                saveConflict: false,
                saveStatus: "clean",
              });
              setCollab({
                status: "synced",
                synced: true,
                error: null,
                connection: "connected",
                pendingChanges: 0,
              });
              if (!settled) {
                settled = true;
                resolve();
              }
            },
            onAuthenticationFailed: (reason) => {
              fail(reason || "Collaboration authentication failed");
            },
          });
        } catch (err) {
          fail(err instanceof Error ? err.message : "Failed to connect to the collaboration service");
        }
      });
    },

    disconnect: () => {
      if (collabHandle) {
        collabHandle.destroy();
        collabHandle = null;
      }
      collabPageId = null;
      setCollab({
        status: "idle",
        synced: false,
        error: null,
        presence: [],
        saveHealth: "ok",
        saveHealthReason: null,
        connection: "disconnected",
        pendingChanges: 0,
      });
    },
  }));

  // Attach the `.temporal` façade + `.collab` slice so the returned api matches
  // EditorStoreApi (and exposes collab via getCollabStore).
  const api = store as StoreApi<EditorStore> & {
    temporal: StoreApi<TemporalFacade>;
    collab: StoreApi<CollabState>;
  };
  api.temporal = temporal;
  api.collab = collab;

  // The Yjs store and the Immer store are structurally different runtime objects
  // (a manual `.temporal` store vs zundo's). They expose the identical surface the
  // app consumes; this single boundary cast reconciles the nominal types.
  return api as unknown as EditorStoreApi;
}

// Re-export so callers can obtain the same round-trip helper the store uses.
export { yDocToPage };
