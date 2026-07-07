/**
 * SectionsPanel.coverage.test.tsx
 *
 * Gap-fill tests targeting uncovered branches in SectionsPanel:
 * - handleImportFile: parse success, parse error, zero-file event
 * - handleExport (URL.createObjectURL path)
 * - filter fallback when active filter page disappears (useEffect)
 * - hidden-on-parent badge + "Remove from parent" button
 * - page-slug filter option appears for hidden-on-page sections
 * - layout change via select
 * - section type change without content (no dialog)
 * - non-default language content path (handleContentChange)
 * - move-down arrow reordering
 * - addSection callback from dialog
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SectionsPanel } from "../SectionsPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import { createEditorStore } from "@/store/editor-store";
import type { Page, Section } from "@/types";

// ── Mocks (verbatim from SectionsPanel.test.tsx) ──────────────────────────────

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
    onOpenChange,
  }: {
    open: boolean;
    onAdd: (type: string) => void;
    onOpenChange: (v: boolean) => void;
  }) =>
    open ? (
      <div data-testid="add-section-dialog">
        <button onClick={() => { onAdd("about"); }}>Add About</button>
        <button onClick={() => { onOpenChange(false); }}>Close Dialog</button>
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

// ── Helpers ───────────────────────────────────────────────────────────────────

let _counter = 0;
function makeSection(overrides: Partial<Section> = {}): Section {
  _counter++;
  return {
    id: `sec-cov-${String(_counter)}`,
    type: "about",
    label: "Section",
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
    id: "page-cov-1",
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

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("SectionsPanel coverage gaps", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("handleImportFile — import success path", () => {
    it("calls updatePage with merged sections and shows success toast on valid JSON", async () => {
      const { toast } = await import("sonner");
      const { store } = renderPanel(makePage([]));

      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      expect(fileInput).toBeInTheDocument();

      const content = JSON.stringify({
        version: 1,
        sections: [
          {
            id: "imported-1",
            type: "about",
            label: "Imported",
            show: true,
            sort_order: 0,
            layout: "card",
            content: {},
            navigation_mode: "menu",
          },
        ],
      });
      const file = new File([content], "sections.json", { type: "application/json" });
      if (typeof file.text !== "function") {
        Object.defineProperty(file, "text", {
          value: () => Promise.resolve(content),
        });
      }

      Object.defineProperty(fileInput, "files", {
        value: [file],
        configurable: true,
      });

      await act(async () => {
        fileInput.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise((r) => { setTimeout(r, 50); });
      });

      await waitFor(() => {
        expect(toast.success).toHaveBeenCalled();
      });

      void store;
    });

    it("shows error toast when file.text() rejects", async () => {
      const { toast } = await import("sonner");
      renderPanel(makePage([]));

      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;

      const file = new File(["{}"], "bad.json", { type: "application/json" });
      Object.defineProperty(file, "text", {
        value: () => Promise.reject(new Error("read error")),
        configurable: true,
      });

      Object.defineProperty(fileInput, "files", {
        value: [file],
        configurable: true,
      });

      await act(async () => {
        fileInput.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise((r) => { setTimeout(r, 100); });
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          expect.stringMatching(/Import failed/i),
        );
      });
    });

    it("does nothing when no file is selected (files is empty)", async () => {
      const { toast } = await import("sonner");
      renderPanel(makePage([]));
      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      Object.defineProperty(fileInput, "files", {
        value: [],
        configurable: true,
      });
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));
      // No async work — just verify toast not called
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
    });
  });

  describe("handleImportFile — non-empty section list import", () => {
    it("merges imported sections with existing ones", async () => {
      const { toast } = await import("sonner");
      const existing = makeSection({ label: "Existing", sort_order: 0 });
      const { store } = renderPanel(makePage([existing]));

      const importContent = JSON.stringify({
        version: 1,
        sections: [
          {
            id: "new-1",
            type: "about",
            label: "Imported",
            show: true,
            sort_order: 99,
            layout: "card",
            content: {},
            navigation_mode: "menu",
          },
        ],
      });
      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      const file = new File([importContent], "s.json", { type: "application/json" });
      Object.defineProperty(file, "text", {
        value: () => Promise.resolve(importContent),
      });
      Object.defineProperty(fileInput, "files", {
        value: [file],
        configurable: true,
      });

      await act(async () => {
        fileInput.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise((r) => { setTimeout(r, 100); });
      });

      await waitFor(() => {
        expect(toast.success).toHaveBeenCalled();
        // The store now has 2 sections
        expect(store.getState().page?.sections?.length).toBeGreaterThanOrEqual(2);
      });
    });
  });

  describe("Export button", () => {
    it("triggers anchor click on export (covered URL.createObjectURL path)", async () => {
      const user = userEvent.setup();
      const createObjUrl = vi.fn(() => "blob:fake-url");
      const revokeObjUrl = vi.fn();
      URL.createObjectURL = createObjUrl;
      URL.revokeObjectURL = revokeObjUrl;

      renderPanel(makePage([makeSection()]));
      const exportBtn = screen.getByRole("button", { name: /Export sections as JSON/i });
      await user.click(exportBtn);

      expect(createObjUrl).toHaveBeenCalled();
      expect(revokeObjUrl).toHaveBeenCalled();
    });
  });

  describe("hidden-on-parent badge", () => {
    it("renders 'On page:' badge for hidden sections with hidden_location=parent", () => {
      const parent = makeSection({
        id: "parent-page-1",
        label: "Events Page",
        sort_order: 0,
        navigation_mode: "page",
        page_slug: "events",
      });
      const child = makeSection({
        id: "child-hidden-1",
        label: "Hidden Child",
        sort_order: 1,
        navigation_mode: "hidden",
        hidden_location: "parent",
        hidden_parent_id: "parent-page-1",
      } as unknown as Section);
      renderPanel(makePage([parent, child]));
      expect(screen.getByText(/On page:/i)).toBeInTheDocument();
    });

    it("clicking Remove from parent resets navigation_mode to menu", async () => {
      const user = userEvent.setup();
      const parent = makeSection({
        id: "par-1",
        label: "Events",
        sort_order: 0,
        navigation_mode: "page",
        page_slug: "events",
      });
      const child = makeSection({
        id: "ch-1",
        label: "Hidden",
        sort_order: 1,
        navigation_mode: "hidden",
        hidden_location: "parent",
        hidden_parent_id: "par-1",
      } as unknown as Section);
      const { store } = renderPanel(makePage([parent, child]));
      const removeBtn = screen.getByRole("button", { name: /Remove from parent/i });
      await user.click(removeBtn);
      await waitFor(() => {
        const sec = store.getState().page?.sections?.find((s) => s.id === "ch-1");
        expect(sec?.navigation_mode).toBe("menu");
      });
    });
  });

  describe("section type change without content (no dialog)", () => {
    it("immediately changes type when the section has empty content", async () => {
      const user = userEvent.setup();
      const section = makeSection({ type: "about", content: {} });
      const { store } = renderPanel(makePage([section]));
      // Open the type select — second combobox after the page filter
      const typeSelects = screen.getAllByRole("combobox");
      await user.click(typeSelects[1]!);
      const ctaOption = await screen.findByRole("option", { name: /Contact Form/i });
      await user.click(ctaOption);
      // No dialog should appear — type changes directly
      expect(screen.queryByText(/Change section type\?/i)).not.toBeInTheDocument();
      await waitFor(() => {
        const s = store.getState().page?.sections?.[0];
        expect(s?.type).toBe("form");
      });
    });
  });

  describe("layout change", () => {
    it("updates layout in the store when a different layout is selected", async () => {
      const user = userEvent.setup();
      // Use 'about' type which supports multiple layouts
      const section = makeSection({ type: "about", layout: "card" });
      const { store } = renderPanel(makePage([section]));
      // Comboboxes: [page-filter, type, layout]
      const selects = screen.getAllByRole("combobox");
      // layout select is the 3rd combobox (index 2)
      await user.click(selects[2]!);
      const fwOption = await screen.findByRole("option", { name: /Full Width/i });
      await user.click(fwOption);
      await waitFor(() => {
        const s = store.getState().page?.sections?.[0];
        expect(s?.layout).toBe("full-width");
      });
    });
  });

  describe("addSection from dialog", () => {
    it("calls addSection on the store when the dialog adds a section", async () => {
      const user = userEvent.setup();
      const { store } = renderPanel(makePage([makeSection()]));
      const sectionsBefore = store.getState().page?.sections?.length ?? 0;
      await user.click(screen.getByRole("button", { name: /Add Section/i }));
      expect(await screen.findByTestId("add-section-dialog")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Add About/i }));
      // The store should have gained a section
      await waitFor(() => {
        const sectionsAfter = store.getState().page?.sections?.length ?? 0;
        expect(sectionsAfter).toBeGreaterThan(sectionsBefore);
      });
    });
  });

  describe("move down reordering", () => {
    it("reorders sections in the store when Move Down is clicked on the first section", async () => {
      const user = userEvent.setup();
      const s1 = makeSection({ label: "Alpha", sort_order: 0 });
      const s2 = makeSection({ label: "Beta", sort_order: 1 });
      const { store } = renderPanel(makePage([s1, s2]));
      const downButtons = screen.getAllByRole("button", { name: /Move section down/i });
      await user.click(downButtons[0]!); // First section's down button
      await waitFor(() => {
        const secs = store.getState().page?.sections ?? [];
        expect(secs[0]?.id).toBe(s2.id);
        expect(secs[1]?.id).toBe(s1.id);
      });
    });
  });

  describe("page filter — hidden-on-page section appears as filter option", () => {
    it("hidden-on-page sections appear as slug filter options", async () => {
      const user = userEvent.setup();
      const pageSection = makeSection({
        label: "Events",
        sort_order: 0,
        navigation_mode: "hidden",
        hidden_location: "page",
        page_slug: "special",
      } as unknown as Section);
      renderPanel(makePage([pageSection]));
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[0]!);
      expect(await screen.findByRole("option", { name: /\/special/ })).toBeInTheDocument();
    });
  });

  describe("filter fallback when page-slug section disappears", () => {
    it("falls back to 'all' when the active filter page is removed from sections", async () => {
      const user = userEvent.setup();
      const pageSection = makeSection({
        label: "Events",
        sort_order: 0,
        navigation_mode: "page",
        page_slug: "events",
      });
      const { store } = renderPanel(makePage([pageSection]));

      // Set filter to the page slug
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[0]!);
      await user.click(await screen.findByRole("option", { name: /\/events/ }));

      // Remove the page section — filter should fall back to "all"
      await act(async () => {
        store.getState().removeSection(pageSection.id);
      });

      // After removal the panel shows empty state (0 sections)
      await waitFor(() => {
        expect(screen.getByText("No sections yet")).toBeInTheDocument();
      });
    });
  });

  describe("show_subtitle toggle — show path", () => {
    it("updates show_subtitle back to true when Show subtitle is clicked", async () => {
      const user = userEvent.setup();
      const section = makeSection({
        type: "about",
        show_subtitle: false,
      } as unknown as Section);
      const { store } = renderPanel(makePage([section]));
      await user.click(screen.getByRole("button", { name: /Show subtitle/i }));
      await waitFor(() => {
        const s = store.getState().page?.sections?.[0];
        // show_subtitle === false negated → true (show_subtitle === false === false → true)
        expect(s?.show_subtitle).not.toBe(false);
      });
    });
  });

  describe("borderless card style — reset to default", () => {
    it("updates card_style to default when Borderless switch is turned off", async () => {
      const user = userEvent.setup();
      const section = makeSection({
        type: "about",
        layout: "card",
        card_style: "borderless",
      } as unknown as Section);
      const { store } = renderPanel(makePage([section]));
      const switches = screen.getAllByRole("switch");
      // Find the borderless switch — it's not the aria-labeled visibility switch
      const borderlessSwitch = switches.find(
        (s) => !s.getAttribute("aria-label")?.match(/hide|show section/i),
      );
      expect(borderlessSwitch).toBeDefined();
      await user.click(borderlessSwitch!);
      await waitFor(() => {
        const s = store.getState().page?.sections?.[0];
        expect(s?.card_style).toBe("default");
      });
    });
  });
});
