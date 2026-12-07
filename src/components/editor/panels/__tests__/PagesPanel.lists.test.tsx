/**
 * PagesPanel — its two lists ("Pages & submenus" and "Hidden pages"). Their titles are where a row
 * dragged from the other list can be dropped, so the menu list keeps its title when it has no rows.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PagesPanel } from "../PagesPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import { createEditorStore } from "@/store/editor-store";
import type { Page, Section } from "@/types";

const page = (id: string, extra: Partial<Section> = {}) =>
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
const hidden = (id: string) => page(id, { navigation_mode: "hidden", hidden_location: "page" });

function renderPanel(sections: Section[]) {
  const store = createEditorStore();
  store.getState().setPage({ id: "page-1", owner_id: "owner-1", title: "Site", sections } as Page);
  render(
    <EditorLanguageProvider>
      <PagesPanel storeApi={store} pageId="page-1" />
    </EditorLanguageProvider>,
  );
}

const MENU_HINT = "Drag a hidden page here to list it in the menu.";
const HIDE_HINT = "Drop here to hide it from the menu";

describe("PagesPanel — the two lists", () => {
  it("titles each list that has rows, with no drop hint at rest", () => {
    renderPanel([page("info"), hidden("promo")]);
    expect(screen.getByText("Pages & submenus")).toBeInTheDocument();
    expect(screen.getByText("Hidden pages")).toBeInTheDocument();
    expect(screen.queryByText(MENU_HINT)).not.toBeInTheDocument();
    expect(screen.queryByText(HIDE_HINT)).not.toBeInTheDocument();
  });

  it("keeps the menu list's title, with a hint, when every page is hidden", () => {
    renderPanel([hidden("promo")]);
    expect(screen.getByText("Pages & submenus")).toBeInTheDocument();
    expect(screen.getByText(MENU_HINT)).toBeInTheDocument();
  });

  it("shows no hidden list while there are no hidden pages and nothing is dragged", () => {
    renderPanel([page("info")]);
    expect(screen.queryByText("Hidden pages")).not.toBeInTheDocument();
    expect(screen.queryByText(HIDE_HINT)).not.toBeInTheDocument();
  });

  it("does not call the menu empty when a search merely filters its rows out", async () => {
    const user = userEvent.setup();
    renderPanel([page("info"), hidden("promo")]);
    await user.type(screen.getByPlaceholderText("Search pages by title or URL"), "promo");
    expect(screen.queryByText("Pages & submenus")).not.toBeInTheDocument();
    expect(screen.queryByText(MENU_HINT)).not.toBeInTheDocument();
    expect(screen.getByText("Hidden pages")).toBeInTheDocument();
  });
});
