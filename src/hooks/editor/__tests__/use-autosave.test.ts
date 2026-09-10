import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { createEditorStore } from "@/store/editor-store";
import { useAutosave } from "../use-autosave";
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
  it("pauses for conflicts, incomplete loads and unmount", async () => {
    const { store, save, unmount } = setup();
    act(() => { store.setState({ saveConflict: true }); store.getState().markDirty(); });
    await act(() => vi.advanceTimersByTimeAsync(60000)); expect(save).not.toHaveBeenCalled();
    act(() => { store.setState({ saveConflict: false }); store.getState().updatePage({ loadWarning: "Incomplete" }); });
    await act(() => vi.advanceTimersByTimeAsync(60000)); expect(save).not.toHaveBeenCalled();
    unmount();
    act(() => { store.getState().updatePage({ loadWarning: undefined }); });
    await act(() => vi.advanceTimersByTimeAsync(60000)); expect(save).not.toHaveBeenCalled();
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
