/**
 * PageDetail — "Publish this page" (the page node's `show`; off = left out of the export).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PageDetail } from "../PageDetail";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page, Section } from "@/types";
import type { EditorStoreApi } from "@/store";

const node = (id: string, extra: Partial<Section> = {}) =>
  ({
    id,
    type: "metadata",
    label: id,
    show: true,
    sort_order: 0,
    layout: "card",
    navigation_mode: "page",
    page_slug: id,
    content: {},
    ...extra,
  }) as unknown as Section;

function renderDetail(n: Section, allNodes: Section[] = [n]) {
  const updateSection = vi.fn();
  const page = { id: "p", owner_id: "o", title: "Site", sections: allNodes } as unknown as Page;
  const store = {
    getState: () => ({ updateSection, updateSectionContent: vi.fn(), updatePage: vi.fn(), deletePageNode: vi.fn() }),
  } as unknown as EditorStoreApi;
  render(
    <EditorLanguageProvider defaultLanguage="en">
      <PageDetail node={n} page={page} allNodes={allNodes} attachedContent={[]} storeApi={store} onBack={vi.fn()} onDuplicate={vi.fn()} />
    </EditorLanguageProvider>,
  );
  return { updateSection };
}

describe("PageDetail — publish this page", () => {
  it("hides a published page", async () => {
    const user = userEvent.setup();
    const { updateSection } = renderDetail(node("info"));
    await user.click(screen.getByText("Page settings"));
    const toggle = screen.getByRole("switch", { name: "Publish this page" });
    expect(toggle).toBeChecked();
    await user.click(toggle);
    expect(updateSection).toHaveBeenCalledWith("info", { show: false });
  });

  it("publishes a hidden page again, any kind", async () => {
    const user = userEvent.setup();
    const { updateSection } = renderDetail(
      node("tickets", { show: false, navigation_mode: "external", page_slug: undefined }),
    );
    // The collapsed group's summary says so.
    expect(screen.getByText("Not published")).toBeInTheDocument();
    await user.click(screen.getByText("Page settings"));
    await user.click(screen.getByRole("switch", { name: "Publish this page" }));
    expect(updateSection).toHaveBeenCalledWith("tickets", { show: true });
  });

  it("says when the page is left out because a page it is nested under is hidden", async () => {
    const user = userEvent.setup();
    const parent = node("info", { show: false, label: "Info" });
    const child = node("venue", { parent_section_id: "info" });
    renderDetail(child, [parent, child]);
    await user.click(screen.getByText("Page settings"));
    expect(screen.getByText("Not published: it is nested under “Info”, which is hidden.")).toBeInTheDocument();
  });
});
