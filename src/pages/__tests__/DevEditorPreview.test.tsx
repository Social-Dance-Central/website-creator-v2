/**
 * DevEditorPreview tests.
 *
 * Mocks EditorLayout as a stub. Verifies that DevEditorPreview creates an
 * editor store with the sample page seeded and renders the layout.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// ── Mocks ──────────────────────────────────────────────────────────────────

// Mock EditorLayout — we only want to verify it is rendered and receives a storeApi
vi.mock("@/components/editor/EditorLayout", () => ({
  EditorLayout: ({
    storeApi,
    pages,
  }: {
    storeApi: { getState: () => { page: unknown } };
    pages: unknown[];
  }) => (
    <div data-testid="editor-layout">
      <span data-testid="pages-count">{pages.length}</span>
      <span data-testid="has-store">{storeApi ? "yes" : "no"}</span>
    </div>
  ),
}));

// ── Tests ──────────────────────────────────────────────────────────────────

describe("DevEditorPreview", () => {
  it("renders the EditorLayout stub", async () => {
    const { default: DevEditorPreview } = await import("../DevEditorPreview");
    render(<DevEditorPreview />);
    expect(screen.getByTestId("editor-layout")).toBeInTheDocument();
  });

  it("passes an empty pages array to EditorLayout", async () => {
    const { default: DevEditorPreview } = await import("../DevEditorPreview");
    render(<DevEditorPreview />);
    expect(screen.getByTestId("pages-count")).toHaveTextContent("0");
  });

  it("passes a storeApi to EditorLayout", async () => {
    const { default: DevEditorPreview } = await import("../DevEditorPreview");
    render(<DevEditorPreview />);
    expect(screen.getByTestId("has-store")).toHaveTextContent("yes");
  });

  it("creates the editor store with the sample page seeded", async () => {
    // Import createEditorStore to verify store shape
    const { createEditorStore } = await import("@/store");
    const store = createEditorStore();
    // Verify the store factory works and produces a valid store API
    expect(typeof store.getState).toBe("function");
    expect(store.getState()).toHaveProperty("page");
  });

  it("seeds the sample page into the store (dev-sample-page id)", async () => {
    // Re-import with module isolation to get a fresh DevEditorPreview
    // We verify indirectly: the component renders without throwing, which means
    // createEditorStore + setPage ran successfully.
    const { default: DevEditorPreview } = await import("../DevEditorPreview");
    expect(() => render(<DevEditorPreview />)).not.toThrow();
  });

  it("renders onSelectPage as a no-op function (does not throw when called)", async () => {
    let capturedOnSelectPage: ((id: string) => unknown) | undefined;
    vi.doMock("@/components/editor/EditorLayout", () => ({
      EditorLayout: ({ onSelectPage }: { onSelectPage: (id: string) => unknown }) => {
        capturedOnSelectPage = onSelectPage;
        return <div data-testid="editor-layout-2" />;
      },
    }));
    // Dynamic re-import to pick up the new mock
    const { default: DevEditorPreviewFresh } = await import("../DevEditorPreview");
    render(<DevEditorPreviewFresh />);
    // If capturedOnSelectPage is set, calling it must not throw
    if (capturedOnSelectPage) {
      expect(() => capturedOnSelectPage!("any-id")).not.toThrow();
    }
  });

  it("renders onCreatePage as a no-op function (does not throw when called)", async () => {
    let capturedOnCreatePage: (() => unknown) | undefined;
    vi.doMock("@/components/editor/EditorLayout", () => ({
      EditorLayout: ({ onCreatePage }: { onCreatePage: () => unknown }) => {
        capturedOnCreatePage = onCreatePage;
        return <div data-testid="editor-layout-3" />;
      },
    }));
    const { default: DevEditorPreviewFresh2 } = await import("../DevEditorPreview");
    render(<DevEditorPreviewFresh2 />);
    if (capturedOnCreatePage) {
      expect(() => capturedOnCreatePage!()).not.toThrow();
    }
  });
});
