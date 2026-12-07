/**
 * PageDetail — "Page type": switch a page between sub-page, submenu, external link and
 * hidden page in place (the page node's kind; see `planPageKindChange`).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { PageDetail } from "../PageDetail";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import { groupContentByPage, isPageNodeSection } from "@/lib/page-nodes";
import { useUIStore } from "@/store";
import type { Page, Section } from "@/types";
import type { EditorStoreApi } from "@/store";

vi.mock("sonner", () => ({ toast: { message: vi.fn() } }));

const section = (id: string, extra: Partial<Section> = {}) =>
  ({ id, type: "metadata", label: id, show: true, sort_order: 0, layout: "card", content: {}, ...extra }) as unknown as Section;

const hiddenPage = (id: string, extra: Partial<Section> = {}) =>
  section(id, { navigation_mode: "hidden", hidden_location: "page", page_slug: id, ...extra });
const subPage = (id: string, extra: Partial<Section> = {}) =>
  section(id, { navigation_mode: "page", page_slug: id, ...extra });
/** A content section placed on page `nodeId`. */
const placedOn = (nodeId: string) =>
  section(`text-on-${nodeId}`, {
    type: "about", navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: nodeId,
  } as Partial<Section>);

/** Render the detail of `node` on a site made of `sections`, wired as PagesPanel does. */
function renderDetail(node: Section, sections: Section[] = [node]) {
  const changePageNodeKind = vi.fn();
  const page = { id: "p", owner_id: "o", title: "Site", sections } as unknown as Page;
  const store = {
    getState: () => ({
      changePageNodeKind,
      updateSection: vi.fn(),
      updateSectionContent: vi.fn(),
      updatePage: vi.fn(),
      deletePageNode: vi.fn(),
    }),
  } as unknown as EditorStoreApi;
  render(
    <EditorLanguageProvider defaultLanguage="en">
      <PageDetail
        node={node}
        page={page}
        allNodes={sections.filter(isPageNodeSection)}
        attachedContent={groupContentByPage(sections).byNodeId.get(node.id) ?? []}
        storeApi={store}
        onBack={vi.fn()}
        onDuplicate={vi.fn()}
      />
    </EditorLanguageProvider>,
  );
  return { changePageNodeKind };
}

/** Open Page settings and the Page type list. */
async function openPageType(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByText("Page settings"));
  const picker = screen.getByRole("combobox", { name: "Page type" });
  await user.click(picker);
  return picker;
}

describe("PageDetail — page type", () => {
  beforeEach(() => {
    vi.mocked(toast.message).mockClear();
    useUIStore.setState({ previewSlug: null });
  });

  it("turns a hidden page with sections into a sub-page", async () => {
    const user = userEvent.setup();
    const promo = hiddenPage("promo");
    const { changePageNodeKind } = renderDetail(promo, [promo, placedOn("promo")]);
    useUIStore.setState({ previewSlug: "promo" });

    const picker = await openPageType(user);
    expect(picker).toHaveTextContent("Hidden page");
    await user.click(await screen.findByRole("option", { name: /^Sub-page/ }));

    expect(changePageNodeKind).toHaveBeenCalledWith("promo", "page");
    expect(toast.message).not.toHaveBeenCalled();
    // It keeps its URL, so the preview stays on it.
    expect(useUIStore.getState().previewSlug).toBe("promo");
  });

  it("keeps Submenu and External link off while sections are placed on the page, and says why", async () => {
    const user = userEvent.setup();
    const promo = hiddenPage("promo");
    const { changePageNodeKind } = renderDetail(promo, [promo, placedOn("promo")]);

    await openPageType(user);
    for (const name of [/^Submenu/, /^External link/]) {
      const option = await screen.findByRole("option", { name });
      expect(option).toHaveAttribute("aria-disabled", "true");
      expect(option).toHaveTextContent("Move this page’s sections to another page first");
    }
    await user.click(screen.getByRole("option", { name: /^Submenu/ }));
    expect(changePageNodeKind).not.toHaveBeenCalled();
  });

  it("offers every type for a page with no sections, each with what it is", async () => {
    const user = userEvent.setup();
    const promo = hiddenPage("promo");
    // The section belongs to another page, so it doesn't hold this one back.
    const { changePageNodeKind } = renderDetail(promo, [promo, subPage("info"), placedOn("info")]);

    await openPageType(user);
    const submenu = await screen.findByRole("option", { name: /^Submenu/ });
    expect(submenu).not.toHaveAttribute("aria-disabled", "true");
    expect(submenu).toHaveTextContent("A dropdown item nested under a parent");
    useUIStore.setState({ previewSlug: "promo" });
    await user.click(submenu);
    expect(changePageNodeKind).toHaveBeenCalledWith("promo", "submenu");
    // A submenu has no URL: the preview leaves the page it was showing.
    expect(useUIStore.getState().previewSlug).toBeNull();
  });

  it("names the nested pages that moved up when the new type can hold none", async () => {
    const user = userEvent.setup();
    const info = subPage("info", { label: "Info" });
    const sections = [
      info,
      subPage("venue", { label: "Venue", parent_section_id: "info" }),
      subPage("parking", { label: "", parent_section_id: "info" }),
      subPage("tickets", { label: "Tickets" }),
    ];
    const { changePageNodeKind } = renderDetail(info, sections);

    await openPageType(user);
    await user.click(await screen.findByRole("option", { name: /^Hidden page/ }));

    expect(changePageNodeKind).toHaveBeenCalledWith("info", "hidden");
    expect(toast.message).toHaveBeenCalledWith("Moved up one level: Venue, Untitled", {
      description: "Nothing can be nested under this page type. You can undo with Ctrl+Z.",
    });
  });

  it("offers a legacy page (a section that shows itself on its own URL) only the two types with a URL", async () => {
    const user = userEvent.setup();
    const legacy = subPage("about", { type: "about" } as Partial<Section>);
    renderDetail(legacy);

    await openPageType(user);
    const names = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(names).toHaveLength(2);
    expect(names[0]).toMatch(/^Sub-page/);
    expect(names[1]).toMatch(/^Hidden page/);
  });

  it("shows no type picker for a legacy submenu, which can't be anything else", async () => {
    const user = userEvent.setup();
    const parent = subPage("classes");
    const legacy = section("salsa", { type: "about", navigation_mode: "submenu", parent_section_id: "classes" } as Partial<Section>);
    renderDetail(legacy, [parent, legacy]);

    await user.click(screen.getByText("Page settings"));
    expect(screen.queryByRole("combobox", { name: "Page type" })).not.toBeInTheDocument();
  });
});
