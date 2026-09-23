/**
 * PageDetail — per-sub-page floating button override group.
 *
 * The "Floating button" group lets a sub-page opt in to its own floating CTA. The
 * master toggle writes `floating_cta_override` into the page-node section's content
 * bag (via updateSection); the render layer (SectionPagePreview) reads it back. This
 * test covers the group's presence and that the master toggle persists the flag.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PageDetail } from "../PageDetail";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page, Section } from "@/types";
import type { EditorStoreApi } from "@/store";

function pageNode(content: Record<string, unknown> = {}): Section {
  return {
    id: "anchor",
    type: "metadata",
    label: "Programme",
    show: true,
    sort_order: 0,
    layout: "card",
    navigation_mode: "page",
    page_slug: "programme",
    background_type: "default",
    content,
  } as unknown as Section;
}

function makePage(node: Section): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Aurora",
    sections: [node],
  } as unknown as Page;
}

function makeStore(fns: Partial<Record<string, unknown>> = {}): EditorStoreApi {
  return {
    getState: () => ({
      updateSection: vi.fn(),
      updateSectionContent: vi.fn(),
      updatePage: vi.fn(),
      deletePageNode: vi.fn(),
      ...fns,
    }),
  } as unknown as EditorStoreApi;
}

function renderDetail(node: Section, store: EditorStoreApi) {
  const page = makePage(node);
  render(
    <EditorLanguageProvider>
      <PageDetail
        node={node}
        page={page}
        allNodes={[node]}
        attachedContent={[]}
        storeApi={store}
        onBack={vi.fn()}
        onDuplicate={vi.fn()}
      />
    </EditorLanguageProvider>,
  );
}

describe("PageDetail — floating button override group", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the 'Floating button' group for a sub-page", () => {
    renderDetail(pageNode(), makeStore());
    expect(screen.getByText("Floating button")).toBeInTheDocument();
  });

  it("summarises the group as inheriting the site button when not overridden", () => {
    renderDetail(pageNode(), makeStore());
    expect(screen.getByText("Inherits site")).toBeInTheDocument();
  });

  it("summarises the group as custom when the override is on", () => {
    renderDetail(pageNode({ floating_cta_override: true }), makeStore());
    expect(screen.getByText("Custom")).toBeInTheDocument();
  });

  it("writes floating_cta_override into the page-node content when the master toggle is turned on", async () => {
    const updateSection = vi.fn();
    renderDetail(pageNode(), makeStore({ updateSection }));

    const toggle = screen.getByRole("switch", {
      name: "Custom floating button for this page",
    });
    await userEvent.click(toggle);

    expect(updateSection).toHaveBeenCalledWith(
      "anchor",
      expect.objectContaining({
        content: expect.objectContaining({ floating_cta_override: true }),
      }),
    );
  });
});
