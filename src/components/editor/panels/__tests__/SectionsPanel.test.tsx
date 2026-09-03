/**
 * SectionsPanel tests.
 *
 * Mocks: RichTextEditor, ColorPickerPopover, SectionEditorRegistry,
 * SectionBackgroundEditor, NavigationModeSelector, AddSectionDialog,
 * useEffectiveColors, sonner/toast.
 *
 * Store state seeded directly via createEditorStore() matching the CTAPanel test pattern.
 */
import { describe, it, expect, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SectionsPanel } from "../SectionsPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import { createEditorStore } from "@/store/editor-store";
import type { Page, Section } from "@/types";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/RichTextEditor", () => ({
  RichTextEditor: () => <div data-testid="rich-text-editor" />,
}));

vi.mock("@/components/editor/shared/ColorPickerPopover", () => ({
  ColorPickerPopover: () => null,
}));

vi.mock("@/components/editor/section-editors/SectionEditorRegistry", () => ({
  SectionEditorRegistry: ({ sectionType }: { sectionType: string }) => (
    <div data-testid={`registry-${sectionType}`} />
  ),
}));

vi.mock("@/components/editor/shared/SectionBackgroundEditor", () => ({
  SectionBackgroundEditor: () => <div data-testid="bg-editor" />,
}));

// Renders once per non-empty card; the per-section render counter backs the
// memoization guard test ("re-renders only the edited section's card").
const { navSelectorRenders } = vi.hoisted(() => ({
  navSelectorRenders: new Map<string, number>(),
}));
vi.mock("@/components/editor/shared/NavigationModeSelector", () => ({
  NavigationModeSelector: ({ section }: { section: Section }) => {
    navSelectorRenders.set(section.id, (navSelectorRenders.get(section.id) ?? 0) + 1);
    return <div data-testid="nav-selector" />;
  },
}));

vi.mock("@/components/editor/AddSectionDialog", () => ({
  AddSectionDialog: ({
    open,
    onAdd,
  }: {
    open: boolean;
    onAdd: (type: string) => void;
    onOpenChange: (v: boolean) => void;
  }) =>
    open ? (
      <div data-testid="add-section-dialog">
        <button onClick={() => { onAdd("about"); }}>Add About</button>
      </div>
    ) : null,
}));

vi.mock("@/hooks/public/use-effective-colors", () => ({
  useEffectiveColors: () => ({
    primary: "#3B82F6",
    heading: "#111827",
    text: "#374151",
    gradientEnd: "#8B5CF6",
  }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

// ── Helpers ────────────────────────────────────────────────────────────────

let _sectionCounter = 0;
function makeSection(overrides: Partial<Section> = {}): Section {
  _sectionCounter++;
  return {
    id: `sec-${String(_sectionCounter)}`,
    type: "about",
    label: "About Us",
    show: true,
    sort_order: 0,
    layout: "card",
    content: { text: "Hello" },
    navigation_mode: "menu",
    ...overrides,
  } as Section;
}

function makePage(sections: Section[] = []): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections,
  } as Page;
}

function renderPanel(page: Page) {
  const store = createEditorStore();
  store.getState().setPage(page);

  render(
    <EditorLanguageProvider>
      <SectionsPanel storeApi={store} pageId={page.id} />
    </EditorLanguageProvider>,
  );

  return { store };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("SectionsPanel", () => {
  describe("empty state", () => {
    it("shows No sections yet when the page has no sections", () => {
      renderPanel(makePage([]));
      expect(screen.getByText("No sections yet")).toBeInTheDocument();
    });

    it("shows Create Your First Section button when empty", () => {
      renderPanel(makePage([]));
      expect(
        screen.getByRole("button", { name: /Create Your First Section/i }),
      ).toBeInTheDocument();
    });

    it("shows Import from JSON button when empty", () => {
      renderPanel(makePage([]));
      // The button's aria-label is "Import sections from JSON"
      expect(
        screen.getByRole("button", { name: /Import sections from JSON/i }),
      ).toBeInTheDocument();
    });

    it("opens AddSectionDialog when Create Your First Section is clicked", async () => {
      const user = userEvent.setup();
      renderPanel(makePage([]));
      await user.click(screen.getByRole("button", { name: /Create Your First Section/i }));
      expect(screen.getByTestId("add-section-dialog")).toBeInTheDocument();
    });
  });

  describe("non-empty state — toolbar", () => {
    it("shows Add Section, Export, and Import buttons", () => {
      const s = makeSection();
      renderPanel(makePage([s]));
      expect(screen.getByRole("button", { name: /Add Section/i })).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /Export sections as JSON/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /Import sections from JSON/i }),
      ).toBeInTheDocument();
    });

    it("opens AddSectionDialog when Add Section is clicked", async () => {
      const user = userEvent.setup();
      renderPanel(makePage([makeSection()]));
      await user.click(screen.getByRole("button", { name: /Add Section/i }));
      expect(screen.getByTestId("add-section-dialog")).toBeInTheDocument();
    });
  });

  describe("section card rendering", () => {
    it("renders a card for each section", () => {
      const sections = [
        makeSection({ label: "Section A", sort_order: 0 }),
        makeSection({ label: "Section B", sort_order: 1 }),
      ];
      renderPanel(makePage(sections));
      expect(screen.getByDisplayValue("Section A")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Section B")).toBeInTheDocument();
    });

    it("shows section count in the footer", () => {
      const sections = [
        makeSection({ sort_order: 0 }),
        makeSection({ sort_order: 1 }),
        makeSection({ sort_order: 2 }),
      ];
      renderPanel(makePage(sections));
      expect(screen.getByText("3 sections")).toBeInTheDocument();
    });

    it("shows '1 section' (singular) for a single section", () => {
      renderPanel(makePage([makeSection()]));
      expect(screen.getByText("1 section")).toBeInTheDocument();
    });
  });

  describe("section visibility", () => {
    it("renders a visibility switch for each section", () => {
      renderPanel(makePage([makeSection({ show: true })]));
      const visSwitch = screen.getByRole("switch", {
        name: /Hide section|Show section/i,
      });
      expect(visSwitch).toBeInTheDocument();
    });

    it("toggles visibility in the store when the switch is clicked", async () => {
      const user = userEvent.setup();
      const section = makeSection({ show: true });
      const { store } = renderPanel(makePage([section]));
      const visSwitch = screen.getByRole("switch", { name: /Hide section/i });
      await user.click(visSwitch);
      await waitFor(() => {
        const updated = store
          .getState()
          .page?.sections?.find((s) => s.id === section.id);
        expect(updated?.show).toBe(false);
      });
    });
  });

  describe("section duplication", () => {
    it("duplicates a section when the Duplicate button is clicked", async () => {
      const user = userEvent.setup();
      const section = makeSection();
      const { store } = renderPanel(makePage([section]));
      const dupBtn = screen.getByRole("button", { name: /Duplicate section/i });
      await user.click(dupBtn);
      await waitFor(() => {
        expect(store.getState().page?.sections).toHaveLength(2);
      });
    });
  });

  describe("section deletion", () => {
    it("shows a delete confirmation dialog when the trash button is clicked", async () => {
      const user = userEvent.setup();
      renderPanel(makePage([makeSection({ label: "Hero Section" })]));
      const deleteBtn = screen.getByRole("button", { name: /Delete section/i });
      await user.click(deleteBtn);
      expect(await screen.findByText(/Delete this section/i)).toBeInTheDocument();
    });

    it("removes the section when Delete is confirmed", async () => {
      const user = userEvent.setup();
      const section = makeSection({ label: "To Remove" });
      const { store } = renderPanel(makePage([section]));
      await user.click(screen.getByRole("button", { name: /Delete section/i }));
      await user.click(await screen.findByRole("button", { name: /^Delete$/i }));
      await waitFor(() => {
        expect(store.getState().page?.sections).toHaveLength(0);
      });
    });

    it("cancels deletion when Cancel is clicked", async () => {
      const user = userEvent.setup();
      const section = makeSection();
      const { store } = renderPanel(makePage([section]));
      await user.click(screen.getByRole("button", { name: /Delete section/i }));
      await user.click(await screen.findByRole("button", { name: /Cancel/i }));
      await waitFor(() => {
        expect(store.getState().page?.sections).toHaveLength(1);
      });
    });
  });

  describe("section label editing", () => {
    it("updates section label in the store when the label input changes", async () => {
      const user = userEvent.setup();
      const section = makeSection({ label: "Old Label" });
      const { store } = renderPanel(makePage([section]));
      const labelInput = screen.getByDisplayValue("Old Label");
      await user.clear(labelInput);
      await user.type(labelInput, "New Label");
      await waitFor(() => {
        const updated = store
          .getState()
          .page?.sections?.find((s) => s.id === section.id);
        expect(updated?.label).toContain("New Label");
      });
    });
  });

  describe("expand / collapse all", () => {
    it("shows the expand-all button when sections are present", () => {
      renderPanel(makePage([makeSection()]));
      expect(
        screen.getByRole("button", { name: /Expand all sections/i }),
      ).toBeInTheDocument();
    });

    it("toggles to collapse-all when expand-all is clicked", async () => {
      const user = userEvent.setup();
      renderPanel(makePage([makeSection()]));
      await user.click(screen.getByRole("button", { name: /Expand all sections/i }));
      expect(
        screen.getByRole("button", { name: /Collapse all sections/i }),
      ).toBeInTheDocument();
    });
  });

  describe("page filter", () => {
    it("shows All Pages and Main Page options in the filter", async () => {
      const user = userEvent.setup();
      renderPanel(makePage([makeSection()]));
      // The filter combobox has aria-label via its trigger — use getAllByRole and pick
      // the first one that matches "All Pages" text or filter by flex-1 class presence
      const comboboxes = screen.getAllByRole("combobox");
      // The filter select is h-8 flex-1; type/layout selects per-card are h-9
      // The filter select is always the first combobox in the non-empty panel
      await user.click(comboboxes[0]!);
      expect(await screen.findByRole("option", { name: "All Pages" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: "Main Page" })).toBeInTheDocument();
    });

    it("shows filtered count when a sub-filter is active", async () => {
      const user = userEvent.setup();
      const menuSection = makeSection({
        label: "Home",
        sort_order: 0,
        navigation_mode: "menu",
      });
      const pageSection = makeSection({
        label: "Events",
        sort_order: 1,
        navigation_mode: "page",
        page_slug: "events",
      });
      renderPanel(makePage([menuSection, pageSection]));
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[0]!);
      await user.click(await screen.findByRole("option", { name: "Main Page" }));
      await waitFor(() => {
        expect(screen.getByText(/1 of 2/)).toBeInTheDocument();
      });
    });
  });

  describe("empty type card (spacer)", () => {
    it("renders the empty-card description for empty-type sections", () => {
      const spacer = makeSection({ type: "empty", label: "Spacer", content: {} });
      renderPanel(makePage([spacer]));
      expect(
        screen.getByText(/Empty Card — blank spacer/i),
      ).toBeInTheDocument();
    });
  });

  describe("move up / move down", () => {
    it("disables the up-arrow for the first section", () => {
      const sections = [
        makeSection({ sort_order: 0 }),
        makeSection({ sort_order: 1 }),
      ];
      renderPanel(makePage(sections));
      const upButtons = screen.getAllByRole("button", { name: /Move section up/i });
      expect(upButtons[0]).toBeDisabled();
    });

    it("disables the down-arrow for the last section", () => {
      const sections = [
        makeSection({ sort_order: 0 }),
        makeSection({ sort_order: 1 }),
      ];
      renderPanel(makePage(sections));
      const downButtons = screen.getAllByRole("button", { name: /Move section down/i });
      expect(downButtons[downButtons.length - 1]).toBeDisabled();
    });

    it("reorders sections in the store when Move Up is clicked on the second section", async () => {
      const user = userEvent.setup();
      const s1 = makeSection({ label: "First", sort_order: 0 });
      const s2 = makeSection({ label: "Second", sort_order: 1 });
      const { store } = renderPanel(makePage([s1, s2]));
      const upButtons = screen.getAllByRole("button", { name: /Move section up/i });
      await user.click(upButtons[1]!); // Second section's up button
      await waitFor(() => {
        const secs = store.getState().page?.sections ?? [];
        expect(secs[0]?.id).toBe(s2.id);
        expect(secs[1]?.id).toBe(s1.id);
      });
    });
  });

  describe("section type change dialog", () => {
    it("opens the type-change confirmation dialog when switching type with existing content", async () => {
      const user = userEvent.setup();
      // Section with non-empty content so the dialog fires
      const section = makeSection({ type: "about", content: { text: "Some content" } });
      renderPanel(makePage([section]));
      // Open the Type select
      const typeSelects = screen.getAllByRole("combobox");
      // Second combobox in the non-empty panel is the type selector (first is page filter)
      await user.click(typeSelects[1]!);
      // Choose a different type from the dropdown
      const ctaOption = await screen.findByRole("option", { name: /Contact Form/i });
      await user.click(ctaOption);
      expect(await screen.findByText(/Change section type\?/i)).toBeInTheDocument();
    });

    it("cancels the type-change dialog without changing the type", async () => {
      const user = userEvent.setup();
      const section = makeSection({ type: "about", content: { text: "Content" } });
      const { store } = renderPanel(makePage([section]));
      const typeSelects = screen.getAllByRole("combobox");
      await user.click(typeSelects[1]!);
      const ctaOption = await screen.findByRole("option", { name: /Contact Form/i });
      await user.click(ctaOption);
      await screen.findByText(/Change section type\?/i);
      await user.click(screen.getByRole("button", { name: /^Cancel$/i }));
      await waitFor(() => {
        const s = store.getState().page?.sections?.[0];
        expect(s?.type).toBe("about");
      });
    });

    it("changes the section type when Change type is confirmed", async () => {
      const user = userEvent.setup();
      const section = makeSection({ type: "about", content: { text: "Content" } });
      const { store } = renderPanel(makePage([section]));
      const typeSelects = screen.getAllByRole("combobox");
      await user.click(typeSelects[1]!);
      const ctaOption = await screen.findByRole("option", { name: /Contact Form/i });
      await user.click(ctaOption);
      await screen.findByText(/Change section type\?/i);
      await user.click(screen.getByRole("button", { name: /^Change type$/i }));
      await waitFor(() => {
        const s = store.getState().page?.sections?.[0];
        expect(s?.type).toBe("form");
      });
    });
  });

  describe("edit content expansion", () => {
    it("shows Edit Content button for non-empty section types", () => {
      renderPanel(makePage([makeSection({ type: "about" })]));
      expect(screen.getByRole("button", { name: /Edit Content/i })).toBeInTheDocument();
    });

    it("does not show Edit Content button for empty-type sections", () => {
      const spacer = makeSection({ type: "empty", content: {} });
      renderPanel(makePage([spacer]));
      expect(screen.queryByRole("button", { name: /Edit Content/i })).not.toBeInTheDocument();
    });

    it("expands the content editor when Edit Content is clicked", async () => {
      const user = userEvent.setup();
      const section = makeSection({ type: "about" });
      renderPanel(makePage([section]));
      await user.click(screen.getByRole("button", { name: /Edit Content/i }));
      // The SectionEditorRegistry stub renders with the section type as testid
      expect(await screen.findByTestId(`registry-about`)).toBeInTheDocument();
    });

    it("shows the background editor when content is expanded", async () => {
      const user = userEvent.setup();
      renderPanel(makePage([makeSection({ type: "about" })]));
      await user.click(screen.getByRole("button", { name: /Edit Content/i }));
      expect(await screen.findByTestId("bg-editor")).toBeInTheDocument();
    });

    // Perf guard: SortableSectionCard is memoized with identity-stable props so
    // a store update touching ONE section re-renders only that section's card.
    // Every non-empty card mounts a live subtitle Tiptap editor even while
    // collapsed, so re-rendering every card on each keystroke cost
    // ~667ms/keystroke on a 265-section page. The NavigationModeSelector mock
    // counts renders per section id; the untouched card's count must not move.
    it("re-renders only the edited section's card on a content update", () => {
      const a = makeSection({ type: "about" });
      const b = makeSection({ type: "about" });
      const { store } = renderPanel(makePage([a, b]));

      const before = new Map(navSelectorRenders);
      act(() => {
        store.getState().updateSectionContent(a.id, { text: "updated" });
      });

      expect(navSelectorRenders.get(a.id)).toBeGreaterThan(before.get(a.id) ?? 0);
      expect(navSelectorRenders.get(b.id)).toBe(before.get(b.id));
    });
  });

  describe("title heading level toggles", () => {
    it("renders H1, H2, H3 heading-level buttons for non-empty sections", () => {
      renderPanel(makePage([makeSection({ type: "about" })]));
      expect(screen.getByRole("button", { name: /Heading 1/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Heading 2/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Heading 3/i })).toBeInTheDocument();
    });

    it("updates title_heading_level in the store when H1 is clicked", async () => {
      const user = userEvent.setup();
      const section = makeSection({ type: "about" });
      const { store } = renderPanel(makePage([section]));
      await user.click(screen.getByRole("button", { name: /Heading 1/i }));
      await waitFor(() => {
        const s = store.getState().page?.sections?.[0];
        expect(s?.title_heading_level).toBe("h1");
      });
    });
  });

  describe("title alignment toggles", () => {
    it("renders Align left, Align center, Align right buttons", () => {
      renderPanel(makePage([makeSection({ type: "about" })]));
      expect(screen.getByRole("button", { name: /Align left/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Align center/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Align right/i })).toBeInTheDocument();
    });

    it("updates title_alignment to center in the store when Align center is clicked", async () => {
      const user = userEvent.setup();
      const section = makeSection({ type: "about" });
      const { store } = renderPanel(makePage([section]));
      await user.click(screen.getByRole("button", { name: /Align center/i }));
      await waitFor(() => {
        const s = store.getState().page?.sections?.[0];
        expect(s?.title_alignment).toBe("center");
      });
    });
  });

  describe("show/hide title button", () => {
    it("renders the Hide title button for a visible title", () => {
      const section = makeSection({ type: "about" });
      // show_title defaults to undefined (truthy / visible)
      renderPanel(makePage([section]));
      expect(screen.getByRole("button", { name: /Hide title/i })).toBeInTheDocument();
    });

    it("toggles show_title to false in the store when Hide title is clicked", async () => {
      const user = userEvent.setup();
      const section = makeSection({ type: "about" });
      const { store } = renderPanel(makePage([section]));
      await user.click(screen.getByRole("button", { name: /Hide title/i }));
      await waitFor(() => {
        const s = store.getState().page?.sections?.[0];
        expect(s?.show_title).toBe(false);
      });
    });

    it("shows Show title button when title is hidden", () => {
      const section = makeSection({ type: "about", show_title: false } as unknown as Section);
      renderPanel(makePage([section]));
      expect(screen.getByRole("button", { name: /Show title/i })).toBeInTheDocument();
    });
  });

  describe("show/hide subtitle button", () => {
    it("renders the Hide subtitle button for a visible subtitle", () => {
      renderPanel(makePage([makeSection({ type: "about" })]));
      expect(screen.getByRole("button", { name: /Hide subtitle/i })).toBeInTheDocument();
    });

    it("toggles show_subtitle to false in the store when Hide subtitle is clicked", async () => {
      const user = userEvent.setup();
      const section = makeSection({ type: "about" });
      const { store } = renderPanel(makePage([section]));
      await user.click(screen.getByRole("button", { name: /Hide subtitle/i }));
      await waitFor(() => {
        const s = store.getState().page?.sections?.[0];
        expect(s?.show_subtitle).toBe(false);
      });
    });
  });

  describe("hidden-on-page amber badge", () => {
    it("renders the amber hidden-page badge for sections with navigation_mode=hidden and hidden_location=page", () => {
      const section = makeSection({
        type: "about",
        navigation_mode: "hidden",
        hidden_location: "page",
        page_slug: "events",
      } as unknown as Section);
      renderPanel(makePage([section]));
      expect(screen.getByText(/Hidden page: \/events/i)).toBeInTheDocument();
    });

    it("renders a Preview button for hidden-on-page sections", () => {
      const section = makeSection({
        type: "about",
        navigation_mode: "hidden",
        hidden_location: "page",
        page_slug: "events",
      } as unknown as Section);
      renderPanel(makePage([section]));
      expect(screen.getByRole("button", { name: /Preview/i })).toBeInTheDocument();
    });
  });

  describe("submenu child badge", () => {
    it("renders the submenu child badge for sections with navigation_mode=submenu", () => {
      const parent = makeSection({ id: "parent-1", label: "Parent Section", sort_order: 0 });
      const child = makeSection({
        id: "child-1",
        label: "Child Section",
        sort_order: 1,
        navigation_mode: "submenu",
        parent_section_id: "parent-1",
      } as unknown as Section);
      renderPanel(makePage([parent, child]));
      expect(screen.getByText(/Under:/i)).toBeInTheDocument();
    });
  });

  describe("empty filter result", () => {
    it("shows No sections on this page when the active filter matches nothing", async () => {
      const user = userEvent.setup();
      // A "page" navigation section gives the filter a sub-page option
      const pageSection = makeSection({
        label: "Events",
        sort_order: 0,
        navigation_mode: "page",
        page_slug: "events",
      });
      // A "menu" section that won't match the "main" filter... actually we need
      // to filter by a slug page and have no matching sections.
      // Easiest: filter by "main" when the only section is a "page" nav section
      renderPanel(makePage([pageSection]));
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[0]!);
      await user.click(await screen.findByRole("option", { name: "Main Page" }));
      await waitFor(() => {
        expect(screen.getByText(/No sections on this page/i)).toBeInTheDocument();
      });
    });
  });

  describe("import from JSON (empty-state)", () => {
    it("triggers file input click when Import from JSON is clicked in empty state", async () => {
      const user = userEvent.setup();
      renderPanel(makePage([]));
      const importBtn = screen.getByRole("button", { name: /Import sections from JSON/i });
      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      const clickSpy = vi.spyOn(fileInput, "click");
      await user.click(importBtn);
      expect(clickSpy).toHaveBeenCalled();
    });
  });

  describe("borderless card toggle", () => {
    it("renders the Borderless switch for card-layout sections", () => {
      // Default layout is "card" which is a card layout
      renderPanel(makePage([makeSection({ type: "about", layout: "card" })]));
      expect(screen.getByText("Borderless")).toBeInTheDocument();
    });

    it("updates card_style to borderless in the store when the Borderless switch is clicked", async () => {
      const user = userEvent.setup();
      const section = makeSection({ type: "about", layout: "card" });
      const { store } = renderPanel(makePage([section]));
      // The Borderless switch is the second switch (after visibility)
      const switches = screen.getAllByRole("switch");
      // switches[0] is visibility, switches[1] is borderless
      const borderlessSwitch = switches.find(
        (s) => s.getAttribute("aria-label") === null || !s.getAttribute("aria-label")?.match(/hide|show section/i),
      );
      if (!borderlessSwitch) throw new Error("Borderless switch not found");
      await user.click(borderlessSwitch);
      await waitFor(() => {
        const s = store.getState().page?.sections?.[0];
        expect(s?.card_style).toBe("borderless");
      });
    });
  });
});
