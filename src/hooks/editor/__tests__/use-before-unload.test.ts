/**
 * Tests for src/hooks/editor/use-before-unload.ts
 *
 * Uses renderHook + a real createEditorStore() so we exercise the actual `.collab`
 * subscription. The hook adds/removes a beforeunload listener from the precise collab
 * signal (pendingChanges / saveHealth), matching `isCollabPublishReady` in
 * use-editor-publish.ts. We spy on window.addEventListener / removeEventListener to
 * observe those calls, and dispatch a synthetic BeforeUnloadEvent to confirm
 * e.preventDefault() is invoked while edits are unsynced.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { act } from "react";
import { createEditorStore } from "@/store/editor-store";
import { useBeforeUnload } from "../use-before-unload";

function makeStore(collab: { pendingChanges?: number; saveHealth?: "ok" | "error" } = {}) {
  const store = createEditorStore();
  store.collab.setState({ pendingChanges: 0, saveHealth: "ok", ...collab });
  return store;
}

function beforeunloadCalls(spy: ReturnType<typeof vi.spyOn>) {
  return spy.mock.calls.filter((call: unknown[]) => call[0] === "beforeunload");
}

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

  it("does not warn on unload when there are no pending changes and sync is healthy", () => {
    const store = makeStore();
    renderHook(() => { useBeforeUnload(store); });
    expect(beforeunloadCalls(addSpy)).toHaveLength(0);
  });

  it("registers beforeunload immediately when the store starts with pending changes", () => {
    const store = makeStore({ pendingChanges: 2 });
    renderHook(() => { useBeforeUnload(store); });
    expect(beforeunloadCalls(addSpy).length).toBeGreaterThanOrEqual(1);
  });

  it("warns on unload when pending changes appear", () => {
    const store = makeStore();
    renderHook(() => { useBeforeUnload(store); });
    addSpy.mockClear();

    act(() => { store.collab.setState({ pendingChanges: 1 }); });

    expect(beforeunloadCalls(addSpy).length).toBeGreaterThanOrEqual(1);
  });

  it("warns on unload when server save health is error", () => {
    const store = makeStore();
    renderHook(() => { useBeforeUnload(store); });
    addSpy.mockClear();

    act(() => { store.collab.setState({ saveHealth: "error" }); });

    expect(beforeunloadCalls(addSpy).length).toBeGreaterThanOrEqual(1);
  });

  it("clears the warning once pending changes flush back to zero", () => {
    const store = makeStore({ pendingChanges: 1 });
    renderHook(() => { useBeforeUnload(store); });
    removeSpy.mockClear();

    act(() => { store.collab.setState({ pendingChanges: 0 }); });

    expect(beforeunloadCalls(removeSpy).length).toBeGreaterThanOrEqual(1);
  });

  it("removes the beforeunload listener and unsubscribes on unmount", () => {
    const store = makeStore({ pendingChanges: 1 });
    const { unmount } = renderHook(() => { useBeforeUnload(store); });
    removeSpy.mockClear();

    unmount();

    expect(beforeunloadCalls(removeSpy).length).toBeGreaterThanOrEqual(1);
  });

  it("calls e.preventDefault() on the beforeunload event while edits are unsynced", () => {
    const store = makeStore({ pendingChanges: 1 });
    renderHook(() => { useBeforeUnload(store); });

    const event = new Event("beforeunload") as BeforeUnloadEvent;
    const preventDefaultSpy = vi.spyOn(event, "preventDefault");

    window.dispatchEvent(event);

    expect(preventDefaultSpy).toHaveBeenCalled();
  });

  it("does NOT call e.preventDefault() once everything is synced again", () => {
    const store = makeStore();
    renderHook(() => { useBeforeUnload(store); });

    act(() => { store.collab.setState({ pendingChanges: 3 }); });
    act(() => { store.collab.setState({ pendingChanges: 0 }); });

    const event = new Event("beforeunload") as BeforeUnloadEvent;
    const preventDefaultSpy = vi.spyOn(event, "preventDefault");

    window.dispatchEvent(event);

    expect(preventDefaultSpy).not.toHaveBeenCalled();
  });
});
