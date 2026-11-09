/**
 * PagesPanel — hiding a page from its list row (kebab Hide / Show, OFF badge).
 * A hidden page (show: false) and the pages nested under it are left out of the export.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PagesPanel } from "../PagesPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import { createEditorStore } from "@/store/editor-store";
import type { Page, Section } from "@/types";

const node = (id: string, extra: Partial<Section> = {}) =>
  ({
    id,
    type: "metadata",
    label: id,
    show: true,
    sort_order: 0,
    layout: "card",
    content: {},
    navigation_mode: "page",
    page_slug: id,
    ...extra,
  }) as Section;

function renderPanel(sections: Section[]) {
  const store = createEditorStore();
  store.getState().setPage({ id: "page-1", owner_id: "owner-1", title: "Site", sections } as Page);
  render(
    <EditorLanguageProvider>
      <PagesPanel storeApi={store} pageId="page-1" />
    </EditorLanguageProvider>,
  );
  return { store };
}
const shown = (store: ReturnType<typeof createEditorStore>, id: string) =>
  (store.getState().page?.sections ?? []).find((s) => s.id === id)?.show;

describe("PagesPanel — hide a page", () => {
  it("hides and shows a page from its row menu", async () => {
    const user = userEvent.setup();
    const { store } = renderPanel([node("info")]);

    await user.click(screen.getByRole("button", { name: "Actions" }));
    await user.click(await screen.findByRole("button", { name: "Hide" }));
    expect(shown(store, "info")).toBe(false);
    expect(screen.getByText("OFF")).toBeInTheDocument();

    // The menu stays open; the same item now reads Show.
    await user.click(await screen.findByRole("button", { name: "Show" }));
    expect(shown(store, "info")).toBe(true);
    expect(screen.queryByText("OFF")).not.toBeInTheDocument();
  });

  it("marks the pages nested under a hidden page OFF too", () => {
    renderPanel([
      node("info", { show: false }),
      node("venue", { parent_section_id: "info", sort_order: 1 }),
      node("faq", { sort_order: 2 }),
    ]);
    // info (hidden) and venue (nested under it); faq stays published.
    const offRows = screen.getAllByText("OFF").map((badge) => badge.parentElement?.textContent ?? "");
    expect(offRows).toHaveLength(2);
    expect(offRows.some((text) => text.includes("/faq"))).toBe(false);
  });
});
