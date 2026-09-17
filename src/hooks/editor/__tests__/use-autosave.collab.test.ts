/**
 * @file use-autosave.collab.test.ts
 * @description FLAG-ON collab mode (C4c). With `VITE_YJS_EDITOR` mocked on and a
 * Y.Doc-backed store (whose `.collab` slice is present), client autosave is
 * OBSOLETE — the doc persists continuously via the provider/server — so
 * `useAutosave` must never call `save`. The flag-off Immer autosave behaviour is
 * covered by use-autosave.test.ts.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";

// Flag ON for this suite only.
vi.mock("@/lib/editor/yjs/flag", () => ({ YJS_EDITOR_ENABLED: true }));

// The Y.Doc store imports the provider transitively; mock it so no socket opens.
vi.mock("@hocuspocus/provider", () => {
  class HocuspocusProvider {
    synced = false;
    destroy = vi.fn();
  }
  return { HocuspocusProvider };
});

import { createYjsEditorStore } from "@/store/editor-store.yjs";
import { useAutosave } from "../use-autosave";

afterEach(() => vi.useRealTimers());

describe("useAutosave — collab mode", () => {
  it("never calls save even after edits and the autosave timers fire", () => {
    vi.useFakeTimers();
    const store = createYjsEditorStore();
    store.getState().setPage({ id: "page", owner_id: "owner", version: 0, sections: [] });
    const save = vi.fn().mockResolvedValue(true);

    renderHook(() => { useAutosave(store, save); });

    act(() => { store.getState().updatePage({ title: "edited" }); });
    // Advance well past both the 30s idle and 60s maximum autosave windows.
    act(() => { vi.advanceTimersByTime(120_000); });

    expect(save).not.toHaveBeenCalled();
  });
});
