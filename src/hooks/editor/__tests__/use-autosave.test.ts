import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { createEditorStore } from "@/store/editor-store";
import { useAutosave } from "../use-autosave";

// FLAG-OFF (Immer) suite: client autosave only runs off the collab path. Pin the
// flag off so `createEditorStore` is the Immer store under either test run; the
// collab no-op is covered by use-autosave.collab.test.ts. (C4c)
vi.mock("@/lib/editor/yjs/flag", () => ({ YJS_EDITOR_ENABLED: false }));

afterEach(() => vi.useRealTimers());
function setup() {
  vi.useFakeTimers();
  const store = createEditorStore();
  store.getState().setPage({ id: "page", owner_id: "owner", version: 0, sections: [] });
  const save = vi.fn().mockResolvedValue(true);
  const hook = renderHook(() => { useAutosave(store, save); });
  return { store, save, ...hook };
}
describe("server autosave scheduling", () => {
  it("saves after 30 idle seconds", async () => {
    const { store, save } = setup();
    act(() => { store.getState().updatePage({ title: "Changed" }); });
    await act(() => vi.advanceTimersByTimeAsync(29999)); expect(save).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1)); expect(save).toHaveBeenCalledOnce();
  });
  it("saves within 60 seconds of uninterrupted typing", async () => {
    const { store, save } = setup();
    for (let n = 0; n < 6; n++) {
      act(() => { store.getState().updatePage({ title: String(n) }); });
      await act(() => vi.advanceTimersByTimeAsync(10000));
    }
    expect(save).toHaveBeenCalledOnce();
  });
  it("pauses for conflicts and unmount, but still autosaves a degraded load", async () => {
    const { store, save, unmount } = setup();
    act(() => { store.setState({ saveConflict: true }); store.getState().markDirty(); });
    await act(() => vi.advanceTimersByTimeAsync(60000)); expect(save).not.toHaveBeenCalled();
    // A degraded/quarantined load no longer blocks autosave (D4): once the conflict
    // clears, an edit on a page carrying loadDiagnostics schedules a save as normal.
    act(() => {
      store.setState({ saveConflict: false, loadDiagnostics: { quarantinedSectionIds: ["s1"] } });
      store.getState().updatePage({ title: "Edit on a degraded load" });
    });
    await act(() => vi.advanceTimersByTimeAsync(60000)); expect(save).toHaveBeenCalledOnce();
    unmount();
    act(() => { store.getState().updatePage({ title: "after unmount" }); });
    await act(() => vi.advanceTimersByTimeAsync(60000)); expect(save).toHaveBeenCalledOnce();
  });
  it("does not mark edits made during a save clean", () => {
    const { store } = setup();
    const snapshot = store.getState().page!;
    store.getState().markSaving(); store.getState().updatePage({ title: "Edited during save" });
    store.getState().markSaved(snapshot, 5);
    expect(store.getState().saveStatus).toBe("dirty");
    expect(store.getState().persistedPage?.version).toBe(5);
    expect(store.getState().page?.title).toBe("Edited during save");
  });
});
