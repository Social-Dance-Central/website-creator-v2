/**
 * @file editor-store.shared.ts
 * @description Cycle-breaker: the editor-state TYPES, shared by BOTH
 * `editor-store.ts` (Immer+Zundo factory) and `editor-store.yjs.ts` (Y.Doc-backed
 * factory, flag-gated). Neither store file imports from the other —
 * `editor-store.ts` imports the `createYjsEditorStore` VALUE (one direction
 * only), and both import their shared types from here — so there is no import
 * cycle between the two store implementations.
 *
 * `EditorStoreApi` is intentionally defined STRUCTURALLY (not via
 * `ReturnType<typeof createImmerEditorStore>`) so it depends on neither
 * factory: both `createImmerEditorStore`'s zundo-backed `.temporal` and
 * `createYjsEditorStore`'s hand-rolled `.temporal` façade satisfy it as-is.
 */

import type { StoreApi } from "zustand/vanilla";
import type { Page, Section, BlogPost, SectionType } from "@/types";
import type { CollabToken } from "@/lib/editor/yjs/collab-provider";
import type { PresenceUser } from "@/lib/editor/yjs/presence";
import { YJS_EDITOR_ENABLED } from "@/lib/editor/yjs/flag";

export type { PresenceUser } from "@/lib/editor/yjs/presence";

export type SaveStatus = "clean" | "dirty" | "saving" | "error";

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

/**
 * The subset of the `.temporal` surface every consumer actually reads —
 * `EditorLayout`, `use-keyboard-shortcuts`, `use-page-crud`, `history.ts`, the
 * panels — via `undo`/`redo`/`clear` and `pastStates`/`futureStates.length`.
 * Zundo's real `TemporalState` (used by {@link createImmerEditorStore}, via
 * the `temporal` zustand middleware) has additional fields (`isTracking`,
 * `pause`, `resume`, `setOnSave`) that structurally satisfy this narrower
 * shape; the Y.Doc store's hand-rolled `TemporalFacade` (in
 * `editor-store.yjs.ts`) matches it exactly. Both factories' return values are
 * therefore assignable to {@link EditorStoreApi} with no consumer changes.
 */
export interface TemporalStateShape {
  undo: (steps?: number) => void;
  redo: (steps?: number) => void;
  clear: () => void;
  pastStates: unknown[];
  futureStates: unknown[];
}

/**
 * The editor store API surface, defined structurally so it depends on neither
 * store factory (breaking the import cycle between `editor-store.ts` and
 * `editor-store.yjs.ts`). Both the Immer+Zundo factory
 * ({@link createImmerEditorStore}) and the Y.Doc-backed factory (C1b,
 * `createYjsEditorStore`) return a value assignable to this type, so
 * consumers never branch on the flag.
 */
export type EditorStoreApi = StoreApi<EditorStore> & { temporal: StoreApi<TemporalStateShape> };

/**
 * Collab (C3c) sync lifecycle, exposed by the Y.Doc-backed store ONLY. The Immer
 * store never carries a `.collab` slice, so the accessor below returns `null`
 * there and the default (flag-off) load path is untouched.
 *
 * - `idle`       — no provider bound (initial / after disconnect).
 * - `connecting` — a provider is opening / awaiting the first server sync.
 * - `synced`     — the server has hydrated the doc and the first sync completed.
 * - `error`      — auth/authorization was rejected, or connecting threw.
 *
 * `synced` is surfaced deliberately so C4's publish barrier can later block a
 * publish until the doc has round-tripped through the server. C3c only exposes
 * it; it does NOT build that barrier.
 */
export type CollabStatus = "idle" | "connecting" | "synced" | "error";

/**
 * SERVER-SIDE durability health (C4e), distinct from the client↔server
 * connection {@link CollabStatus}. `"ok"` (optimistic default) ⇒ the collab
 * server's last store persisted the Y.Doc AND projected it into the normalized
 * Supabase rows; `"error"` ⇒ that persist/projection last FAILED, so the page's
 * edits are live + synced in the Y.Doc but are NOT reaching the database
 * (publish would read stale rows). Delivered by a Hocuspocus stateless
 * "sync-health" broadcast so the indicator can warn instead of showing a false
 * "Synced". See `server/collab/collab-server.ts` (broadcast) and
 * `src/lib/editor/yjs/collab-provider.ts` (receive).
 */
export type SaveHealth = "ok" | "error";

/**
 * Live websocket connection state (mirrors Hocuspocus `WebSocketStatus`),
 * tracked SEPARATELY from {@link CollabStatus} so the indicator can show
 * "Offline — reconnecting" if the socket drops AFTER the first sync (when
 * `status` stays `"synced"` and the page is still editable from the local
 * Y.Doc). `"connecting"` after a first sync means a reconnect is in flight.
 */
export type CollabConnection = "connecting" | "connected" | "disconnected";

export interface StaleDraftRecovery {
  quarantinedAt: number;
  /** Download the quarantined page snapshot as importable JSON. */
  download: () => void;
  /** Permanently remove the quarantined copy after the user has recovered it. */
  discard: () => void;
}

export interface CollabState {
  status: CollabStatus;
  /** Active database-fenced generation used in the websocket room identity. */
  authorityEpoch: number | null;
  /** Convenience mirror of `status === "synced"` for the publish barrier (C4). */
  synced: boolean;
  /** Human-readable reason when `status === "error"`, else `null`. */
  error: string | null;
  /**
   * Live socket state. Drives the mid-session "Offline — reconnecting" cue (a
   * drop after the first sync). Reset to `"connecting"` on every (re)connect.
   */
  connection: CollabConnection;
  /**
   * Count of LOCAL edits not yet acknowledged by the server (0 ⇒ flushed).
   * Drives the transient "Saving…" cue distinct from a connection drop.
   */
  pendingChanges: number;
  /**
   * Server-side persist/projection health ({@link SaveHealth}). Optimistically
   * `"ok"` until the server broadcasts a failing store; reset to `"ok"` on every
   * (re)connect. Never surfaced on the Immer store (no `.collab` slice).
   */
  saveHealth: SaveHealth;
  /** Coarse reason for a `saveHealth === "error"` (e.g. `"save-failed"`,
   *  `"persist-failed"`); never raw internal error detail. `null` when healthy. */
  saveHealthReason: string | null;
  /** Separately keyed obsolete-generation draft; never replaced by live edits. */
  staleDraft: StaleDraftRecovery | null;
  /**
   * Page-level presence (C4d): the OTHER collaborators currently connected to
   * this page — self excluded, deduped by user id. Empty when solo or before
   * the first Awareness update; always empty on the Immer store (no `.collab`
   * slice exists there at all). Rich text is opaque/section-level, so this is
   * WHO is on the page, not in-text cursor positions.
   */
  presence: PresenceUser[];
  /**
   * Bind a provider to the store's Y.Doc for `pageId` and resolve on the FIRST
   * successful sync (the server hydrates the doc; the store's materializer then
   * renders the page). Rejects if auth/authorization fails or the provider
   * throws. Re-calling for the already-synced page is a no-op; calling for a new
   * page tears down the previous provider first. Prefer the function `token`
   * form so reconnects pick up a refreshed Supabase token.
   *
   * `user`, when provided, seeds the local Awareness identity (C4d) — see
   * {@link PresenceUser} / `src/lib/editor/yjs/presence.ts`.
   */
  connect: (opts: {
    pageId: string;
    token: CollabToken;
    url?: string;
    /** Remaining end-to-end bootstrap budget after caller-side authentication. */
    timeoutMs?: number;
    user?: { id: string; email?: string | null; name?: string | null };
  }) => Promise<void>;
  /** Tear down the active provider and reset to `idle` (clears `presence`). */
  disconnect: () => void;
  /**
   * Escape hatch for a wedged save (`saveHealth === "error"` that will not
   * clear): durably remove THIS page's offline recovery record(s) — the live
   * per-page draft plus any quarantined sibling — and then reload so the server
   * re-hydrates the last saved authoritative state. The unsaved local edits are
   * permanently discarded. Clearing the offline record BEFORE reload is required:
   * a plain reload would otherwise replay it back into the doc. The clears are
   * awaited, then `window.location.reload()` is requested and the promise
   * resolves; in a browser the reload then supersedes this context. No-op on the
   * Immer store (no `.collab` slice).
   */
  discardUnsyncedChanges: () => Promise<void>;
}

export type CollabStoreApi = StoreApi<CollabState>;

/**
 * The Y.Doc-backed store attaches a `.collab` slice (like `.temporal`); the
 * Immer store does not. Returns it when present, else `null` — callers branch on
 * `null` to keep the flag-off path fetch-based and byte-identical.
 */
export function getCollabStore(store: EditorStoreApi): CollabStoreApi | null {
  return (store as EditorStoreApi & { collab?: CollabStoreApi }).collab ?? null;
}

/**
 * True when the editor is in COLLAB MODE (C4c): the Y.Doc flag is on AND the
 * mounted store actually carries a `.collab` slice. In this mode the doc syncs
 * continuously to the server (C3) and projects to Supabase (C4a), so the old
 * explicit-save machinery (client `savePage`, autosave, local backup/recovery)
 * is obsolete and the hooks that drive it no-op. The Immer store never has a
 * `.collab` slice and the flag defaults off, so the default path stays
 * byte-identical (this returns `false`).
 */
export function isCollabEditor(store: EditorStoreApi): boolean {
  return YJS_EDITOR_ENABLED && getCollabStore(store) != null;
}

/**
 * Precise collab "unsaved" signal for the navigation guard and the beforeunload prompt:
 * local edits the server has not acknowledged, or a failing server-side persist. The coarse
 * `saveStatus` sits at "dirty" throughout active collab editing (it only clears on the
 * sync-health broadcast), so it would fire those warnings continuously.
 */
export function hasUnsyncedCollabChanges(state: Pick<CollabState, "pendingChanges" | "saveHealth">): boolean {
  return state.pendingChanges > 0 || state.saveHealth === "error";
}

/**
 * Every live collaboration predicate required at an export boundary (the publish barrier). Stricter
 * than "nothing unsynced": the doc must also be synced, connected and in the expected authority epoch.
 * `isCollabPublishReady(s, e)` implies `!hasUnsyncedCollabChanges(s)` (pinned by a test).
 */
export function isCollabPublishReady(state: CollabState, authorityEpoch: number): boolean {
  return state.status === "synced"
    && state.synced
    && state.connection === "connected"
    && state.pendingChanges === 0
    && state.saveHealth === "ok"
    && state.authorityEpoch === authorityEpoch;
}
