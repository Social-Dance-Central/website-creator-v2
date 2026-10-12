/**
 * PageDetail — app-mode "Page title" group (show title + subtitle on the page node).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PageDetail } from "../PageDetail";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page, Section } from "@/types";
import type { EditorStoreApi } from "@/store";

const node = (content: Record<string, unknown> = {}) =>
  ({
    id: "anchor",
    type: "metadata",
    label: "Factions",
    show: true,
    sort_order: 0,
    layout: "card",
    navigation_mode: "page",
    page_slug: "factions",
    background_type: "default",
    content,
  }) as unknown as Section;

function renderDetail(n: Section, appMode: boolean, updateSection = vi.fn()) {
  const page = { id: "p", owner_id: "o", title: "BB26", app_mode: appMode, sections: [n] } as unknown as Page;
  const store = {
    getState: () => ({ updateSection, updateSectionContent: vi.fn(), updatePage: vi.fn(), deletePageNode: vi.fn() }),
  } as unknown as EditorStoreApi;
  render(
    <EditorLanguageProvider>
      <PageDetail node={n} page={page} allNodes={[n]} attachedContent={[]} storeApi={store} onBack={vi.fn()} onDuplicate={vi.fn()} />
    </EditorLanguageProvider>,
  );
  return { updateSection };
}

describe("PageDetail — app page title", () => {
  it("is not offered for regular websites", () => {
    renderDetail(node(), false);
    expect(screen.queryByText("Page title")).not.toBeInTheDocument();
  });

  it("toggles the visible title and edits the subtitle in app mode", async () => {
    const user = userEvent.setup();
    const { updateSection } = renderDetail(node({ page_subtitle: "Hi" }), true);
    expect(screen.getByText("Title + subtitle")).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Show page title" }));
    expect(updateSection).toHaveBeenCalledWith("anchor", { content: { page_subtitle: "Hi", show_page_title: false } });
    await user.click(screen.getByText("Page title"));
    await user.type(screen.getByLabelText("Subtitle (optional)"), "!");
    expect(updateSection).toHaveBeenLastCalledWith("anchor", { content: { page_subtitle: "Hi!" } });
  });
});
