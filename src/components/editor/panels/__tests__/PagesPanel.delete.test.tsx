/**
 * PagesPanel delete-confirmation tests.
 *
 * Guards the regression fix: the list-row kebab "Delete" must open a confirmation
 * dialog (and NOT delete the page on the click itself). The same controlled
 * <PageDeleteDialog> also backs the detail-view Delete button. Store is seeded via
 * createEditorStore(); a page node is a `metadata` section (isPageNodeSection).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PagesPanel } from "../PagesPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import { createEditorStore } from "@/store/editor-store";
import { useUIStore } from "@/store";
import type { Page, Section } from "@/types";

beforeEach(() => {
  useUIStore.getState().setActiveSectionId(null);
  useUIStore.getState().setPreviewSlug(null);
  try {
    localStorage.clear();
  } catch {
    /* localStorage unavailable in this env */
  }
});

let _counter = 0;
function makePageNode(overrides: Partial<Section> = {}): Section {
  _counter++;
  return {
    id: `node-${String(_counter)}`,
    type: "metadata",
    label: "Events",
    show: true,
    sort_order: 0,
    layout: "card",
    content: {},
    navigation_mode: "page",
    page_slug: "events",
    ...overrides,
  } as Section;
}
function makePage(sections: Section[]): Page {
  return { id: "page-1", owner_id: "owner-1", title: "Test Page", sections } as Page;
}
function renderPanel(page: Page) {
  const store = createEditorStore();
  store.getState().setPage(page);
  render(
    <EditorLanguageProvider>
      <PagesPanel storeApi={store} pageId={page.id} />
    </EditorLanguageProvider>,
  );
  return { store };
}
const nodeCount = (store: ReturnType<typeof createEditorStore>) =>
  (store.getState().page?.sections ?? []).filter((s) => s.type === "metadata").length;

describe("PagesPanel — kebab delete confirmation", () => {
  it("opens a confirmation dialog and does NOT delete the page on the Delete click", async () => {
    const user = userEvent.setup();
    const { store } = renderPanel(makePage([makePageNode({ id: "n1", label: "Events" })]));

    await user.click(screen.getByRole("button", { name: "Actions" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));

    // Confirmation dialog appears (curly quotes → match loosely)…
    expect(await screen.findByText(/Delete .*Events.*\?/)).toBeInTheDocument();
    // …and the page is still present (nothing deleted yet).
    expect(nodeCount(store)).toBe(1);
  });

  it("deletes the page only after confirming from the dialog", async () => {
    const user = userEvent.setup();
    const { store } = renderPanel(makePage([makePageNode({ id: "n1", label: "Events" })]));

    await user.click(screen.getByRole("button", { name: "Actions" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await user.click(await screen.findByRole("button", { name: "Delete page" }));

    await waitFor(() => {
      expect(nodeCount(store)).toBe(0);
    });
  });

  it("keeps the page when the confirmation is cancelled", async () => {
    const user = userEvent.setup();
    const { store } = renderPanel(makePage([makePageNode({ id: "n1", label: "Events" })]));

    await user.click(screen.getByRole("button", { name: "Actions" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByText(/Delete .*Events.*\?/)).not.toBeInTheDocument();
    });
    expect(nodeCount(store)).toBe(1);
  });
});
