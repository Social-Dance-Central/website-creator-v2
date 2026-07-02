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
import { render, screen, waitFor } from "@testing-library/react";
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

vi.mock("@/components/editor/shared/NavigationModeSelector", () => ({
  NavigationModeSelector: () => <div data-testid="nav-selector" />,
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
});
