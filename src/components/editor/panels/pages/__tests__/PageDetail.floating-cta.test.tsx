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

function makePage(node: Section, site: Record<string, unknown> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Aurora",
    sections: [node],
    ...site,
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

function renderDetail(node: Section, store: EditorStoreApi, site: Record<string, unknown> = {}) {
  const page = makePage(node, site);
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

  describe("'Show as a social network icon'", () => {
    /** The site-wide floating button chats on WhatsApp. */
    const SITE = { floating_cta_type: "whatsapp", floating_cta_target: "+34 600 000 000" };

    /** Panel groups start collapsed: open "Floating button" and return its icon switch. */
    async function openIconSwitch() {
      await userEvent.click(screen.getByText("Floating button"));
      return screen.findByRole("switch", { name: "Show as a social network icon" });
    }

    it("starts from the site-wide switch until this page sets its own", async () => {
      renderDetail(pageNode({ floating_cta_override: true }), makeStore(), { ...SITE, floating_cta_social_icon: true });
      expect(await openIconSwitch()).toBeChecked();
    });

    it("shows this page's own choice over the site-wide switch", async () => {
      renderDetail(
        pageNode({ floating_cta_override: true, floating_cta_social_icon: false }),
        makeStore(),
        { ...SITE, floating_cta_social_icon: true },
      );
      expect(await openIconSwitch()).not.toBeChecked();
    });

    it("writes floating_cta_social_icon into the page-node content", async () => {
      const updateSection = vi.fn();
      renderDetail(pageNode({ floating_cta_override: true }), makeStore({ updateSection }), SITE);

      await userEvent.click(await openIconSwitch());

      expect(updateSection).toHaveBeenCalledWith(
        "anchor",
        expect.objectContaining({
          content: expect.objectContaining({ floating_cta_override: true, floating_cta_social_icon: true }),
        }),
      );
    });

    it("names the network of the link the page inherits from the site-wide button", async () => {
      renderDetail(pageNode({ floating_cta_override: true, floating_cta_social_icon: true }), makeStore(), SITE);
      expect(await openIconSwitch()).toHaveAccessibleDescription(/Shows the WhatsApp icon/);
    });

    it("names the network of the page's own link over the site-wide one", async () => {
      renderDetail(
        pageNode({
          floating_cta_override: true,
          floating_cta_social_icon: true,
          floating_cta_type: "url",
          floating_cta_target: "https://instagram.com/aurorafest",
        }),
        makeStore(),
        SITE,
      );
      expect(await openIconSwitch()).toHaveAccessibleDescription(/Shows the Instagram icon/);
    });
  });
});
