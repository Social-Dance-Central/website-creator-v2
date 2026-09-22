/**
 * Tests for src/hooks/editor/use-before-unload.ts
 *
 * Uses renderHook + a real createEditorStore() so we exercise the actual
 * store subscription. The hook adds/removes a beforeunload listener based on
 * saveStatus. We spy on window.addEventListener / removeEventListener to
 * observe those calls, and dispatch a synthetic BeforeUnloadEvent to confirm
 * e.preventDefault() is invoked when the store is dirty.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { act } from "react";
import { createEditorStore } from "@/store/editor-store";
import { useBeforeUnload } from "../use-before-unload";

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeStore(initialDirty = false) {
  return createEditorStore(
    initialDirty ? { saveStatus: "dirty" } : { saveStatus: "clean" },
  );
}

function beforeunloadCalls(spy: ReturnType<typeof vi.spyOn>) {
  return spy.mock.calls.filter((call: unknown[]) => call[0] === "beforeunload");
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("useBeforeUnload", () => {
  let addSpy: ReturnType<typeof vi.spyOn>;
  let removeSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    addSpy = vi.spyOn(window, "addEventListener");
    removeSpy = vi.spyOn(window, "removeEventListener");
  });

  afterEach(() => {
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it("does not register beforeunload when store starts clean", () => {
    const store = makeStore(false);
    renderHook(() => { useBeforeUnload(store); });
    const beforeunloadCalls = addSpy.mock.calls.filter((call: unknown[]) => call[0] === "beforeunload");
    expect(beforeunloadCalls).toHaveLength(0);
  });

  it.each(["saving", "error"] as const)("protects unsaved content in the %s state", (saveStatus) => {
    const store = createEditorStore({ saveStatus });
    renderHook(() => { useBeforeUnload(store); });
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    act(() => { store.getState().markSaved(); });
    const savedEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(savedEvent);
    expect(savedEvent.defaultPrevented).toBe(false);
  });

  it("registers beforeunload immediately when store starts dirty", () => {
    const store = makeStore(true);
    renderHook(() => { useBeforeUnload(store); });
    const beforeunloadCalls = addSpy.mock.calls.filter((call: unknown[]) => call[0] === "beforeunload");
    expect(beforeunloadCalls.length).toBeGreaterThanOrEqual(1);
  });

  it("adds beforeunload listener when store transitions to dirty", () => {
    const store = makeStore(false);
    renderHook(() => { useBeforeUnload(store); });
    addSpy.mockClear();

    act(() => {
      store.getState().markDirty();
    });

    const calls = addSpy.mock.calls.filter((call: unknown[]) => call[0] === "beforeunload");
    expect(calls.length).toBeGreaterThanOrEqual(1);
  });

  it("removes beforeunload listener when store transitions to clean", () => {
    const store = makeStore(true);
    renderHook(() => { useBeforeUnload(store); });
    removeSpy.mockClear();

    act(() => {
      store.getState().markSaved();
    });

    const calls = removeSpy.mock.calls.filter((call: unknown[]) => call[0] === "beforeunload");
    expect(calls.length).toBeGreaterThanOrEqual(1);
  });

  it("removes beforeunload listener and unsubscribes on unmount", () => {
    const store = makeStore(true);
    const { unmount } = renderHook(() => { useBeforeUnload(store); });
    removeSpy.mockClear();

    unmount();

    const calls = removeSpy.mock.calls.filter((call: unknown[]) => call[0] === "beforeunload");
    expect(calls.length).toBeGreaterThanOrEqual(1);
  });

  it("calls e.preventDefault() on the beforeunload event when store is dirty", () => {
    const store = makeStore(true);
    renderHook(() => { useBeforeUnload(store); });

    const event = new Event("beforeunload") as BeforeUnloadEvent;
    const preventDefaultSpy = vi.spyOn(event, "preventDefault");

    window.dispatchEvent(event);

    expect(preventDefaultSpy).toHaveBeenCalled();
  });

  it("does NOT call e.preventDefault() on the beforeunload event when store is clean", () => {
    const store = makeStore(false);
    renderHook(() => { useBeforeUnload(store); });

    // Transition to dirty then back to clean
    act(() => { store.getState().markDirty(); });
    act(() => { store.getState().markSaved(); });

    const event = new Event("beforeunload") as BeforeUnloadEvent;
    const preventDefaultSpy = vi.spyOn(event, "preventDefault");

    window.dispatchEvent(event);

    expect(preventDefaultSpy).not.toHaveBeenCalled();
  });
});

// ── Collab mode (M2: no false "discard changes?" prompt) ───────────────────────
//
// In collab mode `saveStatus` sits at "dirty" throughout active editing (it
// only clears on the sync-health broadcast), so the guard must be driven by
// the precise collab signal (pendingChanges / saveHealth) instead — matching
// `isCollabPublishReady` in use-editor-publish.ts.
describe("useBeforeUnload (collab mode)", () => {
  let addSpy: ReturnType<typeof vi.spyOn>;
  let removeSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.resetModules();
    vi.doMock("@/lib/editor/yjs/flag", () => ({ YJS_EDITOR_ENABLED: true }));
    vi.doMock("@hocuspocus/provider", () => {
      class HocuspocusProvider {
        synced = false;
        destroy = vi.fn();
      }
      return { HocuspocusProvider };
    });
    addSpy = vi.spyOn(window, "addEventListener");
    removeSpy = vi.spyOn(window, "removeEventListener");
  });

  afterEach(() => {
    addSpy.mockRestore();
    removeSpy.mockRestore();
    vi.doUnmock("@/lib/editor/yjs/flag");
    vi.doUnmock("@hocuspocus/provider");
    vi.resetModules();
  });

  async function makeCollabStore() {
    const { createYjsEditorStore } = await import("@/store/editor-store.yjs");
    const { getCollabStore } = await import("@/store/editor-store.shared");
    const store = createYjsEditorStore();
    // saveStatus stays "dirty" throughout collab editing — the pre-fix bug.
    store.setState({ saveStatus: "dirty" });
    getCollabStore(store)!.setState({ pendingChanges: 0, saveHealth: "ok" });
    return { store, collabStore: getCollabStore(store)! };
  }

  it("does not warn on unload when collab has no pending changes and healthy sync (saveStatus is dirty)", async () => {
    const { useBeforeUnload: useBeforeUnloadCollab } = await import("../use-before-unload");
    const { store } = await makeCollabStore();
    renderHook(() => { useBeforeUnloadCollab(store); });
    expect(beforeunloadCalls(addSpy)).toHaveLength(0);
  });

  it("warns on unload when collab has pending changes", async () => {
    const { useBeforeUnload: useBeforeUnloadCollab } = await import("../use-before-unload");
    const { store, collabStore } = await makeCollabStore();
    renderHook(() => { useBeforeUnloadCollab(store); });
    addSpy.mockClear();

    act(() => { collabStore.setState({ pendingChanges: 1 }); });

    expect(beforeunloadCalls(addSpy).length).toBeGreaterThanOrEqual(1);
  });

  it("warns on unload when collab save health is error", async () => {
    const { useBeforeUnload: useBeforeUnloadCollab } = await import("../use-before-unload");
    const { store, collabStore } = await makeCollabStore();
    renderHook(() => { useBeforeUnloadCollab(store); });
    addSpy.mockClear();

    act(() => { collabStore.setState({ saveHealth: "error" }); });

    expect(beforeunloadCalls(addSpy).length).toBeGreaterThanOrEqual(1);
  });

  it("clears the warning once pending changes flush back to zero", async () => {
    const { useBeforeUnload: useBeforeUnloadCollab } = await import("../use-before-unload");
    const { store, collabStore } = await makeCollabStore();
    act(() => { collabStore.setState({ pendingChanges: 1 }); });
    renderHook(() => { useBeforeUnloadCollab(store); });
    removeSpy.mockClear();

    act(() => { collabStore.setState({ pendingChanges: 0 }); });

    expect(beforeunloadCalls(removeSpy).length).toBeGreaterThanOrEqual(1);
  });
});
