/**
 * Tests for the `NavigationGuard` in src/components/editor/SaveRecovery.tsx.
 *
 * M2: the "unsaved changes" navigation guard must NOT fire on `saveStatus`
 * alone in collab mode — `saveStatus` sits at "dirty" throughout active collab
 * editing (it only clears on the sync-health broadcast), which produced a
 * near-continuous false "This page has unsaved changes. Leave and discard
 * them?" prompt with no Save action to resolve it. In collab mode the guard
 * must instead be driven by the precise collab signal (pendingChanges /
 * saveHealth), matching `isCollabPublishReady` in use-editor-publish.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { createEditorStore } from "@/store/editor-store";
import { SaveRecovery } from "../SaveRecovery";
import type { EditorStoreApi } from "@/store/editor-store";

function renderWithRouter(store: EditorStoreApi) {
  const router = createMemoryRouter(
    [
      { path: "/a", element: <SaveRecovery store={store} /> },
      { path: "/b", element: <SaveRecovery store={store} /> },
    ],
    { initialEntries: ["/a"] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe("SaveRecovery NavigationGuard (non-collab)", () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
  });

  afterEach(() => {
    cleanup();
    confirmSpy.mockRestore();
  });

  it("prompts when dirty and navigating to a different route", async () => {
    const store = createEditorStore({ saveStatus: "dirty" });
    const router = renderWithRouter(store);
    await act(async () => { await router.navigate("/b"); });
    expect(confirmSpy).toHaveBeenCalledWith("This page has unsaved changes. Leave and discard them?");
  });

  it("does not prompt when clean and navigating to a different route", async () => {
    const store = createEditorStore({ saveStatus: "clean" });
    const router = renderWithRouter(store);
    await act(async () => { await router.navigate("/b"); });
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});

describe("SaveRecovery NavigationGuard (collab mode)", () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>;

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
    confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
  });

  afterEach(() => {
    cleanup();
    confirmSpy.mockRestore();
    vi.doUnmock("@/lib/editor/yjs/flag");
    vi.doUnmock("@hocuspocus/provider");
    vi.resetModules();
  });

  async function makeCollabStore() {
    const { createYjsEditorStore } = await import("@/store/editor-store.yjs");
    const { getCollabStore } = await import("@/store/editor-store.shared");
    const store = createYjsEditorStore();
    // saveStatus stays "dirty" throughout collab editing — the pre-fix bug
    // source: the coarse status must NOT drive the guard in collab mode.
    store.setState({ saveStatus: "dirty" });
    getCollabStore(store)!.setState({ pendingChanges: 0, saveHealth: "ok" });
    return { store, collabStore: getCollabStore(store)! };
  }

  async function renderCollabWithRouter(store: EditorStoreApi) {
    const { SaveRecovery: SaveRecoveryCollab } = await import("../SaveRecovery");
    const router = createMemoryRouter(
      [
        { path: "/a", element: <SaveRecoveryCollab store={store} /> },
        { path: "/b", element: <SaveRecoveryCollab store={store} /> },
      ],
      { initialEntries: ["/a"] },
    );
    render(<RouterProvider router={router} />);
    return router;
  }

  it("does not prompt when collab has no pending changes and healthy sync (saveStatus is dirty)", async () => {
    const { store } = await makeCollabStore();
    const router = await renderCollabWithRouter(store);
    await act(async () => { await router.navigate("/b"); });
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("prompts when collab has pending changes", async () => {
    const { store, collabStore } = await makeCollabStore();
    const router = await renderCollabWithRouter(store);
    act(() => { collabStore.setState({ pendingChanges: 1 }); });
    await act(async () => { await router.navigate("/b"); });
    expect(confirmSpy).toHaveBeenCalledWith("This page has unsaved changes. Leave and discard them?");
  });

  it("prompts when collab save health is error", async () => {
    const { store, collabStore } = await makeCollabStore();
    const router = await renderCollabWithRouter(store);
    act(() => { collabStore.setState({ saveHealth: "error" }); });
    await act(async () => { await router.navigate("/b"); });
    expect(confirmSpy).toHaveBeenCalledWith("This page has unsaved changes. Leave and discard them?");
  });
});
