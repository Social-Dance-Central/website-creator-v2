/**
 * Tests for `SaveRecovery` (src/components/editor/SaveRecovery.tsx): the navigation
 * guard and the degraded-load advisory.
 *
 * The guard is driven by the precise collab signal (pendingChanges / saveHealth),
 * matching `isCollabPublishReady` in use-editor-publish.ts. A degraded load shows a
 * passive, non-blocking advisory with the untouched draft downloadable.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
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

describe("SaveRecovery NavigationGuard", () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
  });

  afterEach(() => {
    cleanup();
    confirmSpy.mockRestore();
  });

  function makeStore() {
    const store = createEditorStore();
    store.collab.setState({ pendingChanges: 0, saveHealth: "ok" });
    return store;
  }

  it("does not prompt when collab has no pending changes and healthy sync", async () => {
    const store = makeStore();
    const router = renderWithRouter(store);
    await act(async () => { await router.navigate("/b"); });
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("prompts when collab has pending changes", async () => {
    const store = makeStore();
    const router = renderWithRouter(store);
    act(() => { store.collab.setState({ pendingChanges: 1 }); });
    await act(async () => { await router.navigate("/b"); });
    expect(confirmSpy).toHaveBeenCalledWith("This page has unsaved changes. Leave and discard them?");
  });

  it("prompts when collab save health is error", async () => {
    const store = makeStore();
    const router = renderWithRouter(store);
    act(() => { store.collab.setState({ saveHealth: "error" }); });
    await act(async () => { await router.navigate("/b"); });
    expect(confirmSpy).toHaveBeenCalledWith("This page has unsaved changes. Leave and discard them?");
  });

  it("does not prompt for a same-route navigation", async () => {
    const store = makeStore();
    const router = renderWithRouter(store);
    act(() => { store.collab.setState({ pendingChanges: 2 }); });
    await act(async () => { await router.navigate("/a"); });
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});

describe("SaveRecovery degraded-load advisory", () => {
  afterEach(() => { cleanup(); });

  it("renders nothing when the load was clean", () => {
    render(<SaveRecovery store={createEditorStore()} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a passive advisory with Download draft / Reload actions when sections were quarantined", () => {
    const store = createEditorStore();
    store.setState({ loadDiagnostics: { quarantinedSectionIds: ["s1", "s2"] } });
    render(<SaveRecovery store={store} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/2 sections couldn't be fully loaded/);
    expect(screen.getByRole("button", { name: "Download draft" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload saved page" })).toBeInTheDocument();
  });

  it("uses the singular noun for one quarantined section", () => {
    const store = createEditorStore();
    store.setState({ loadDiagnostics: { quarantinedSectionIds: ["s1"] } });
    render(<SaveRecovery store={store} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/1 section couldn't be fully loaded/);
  });
});
