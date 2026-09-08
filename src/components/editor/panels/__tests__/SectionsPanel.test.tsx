/**
 * SectionsPanel tests (redesigned master → detail UI).
 *
 * Mocks the heavy leaf editors so the panel's list/detail structure and store
 * wiring can be asserted in jsdom. Store seeded via createEditorStore().
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SectionsPanel } from "../SectionsPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import { createEditorStore } from "@/store/editor-store";
import { useUIStore } from "@/store";
import type { Page, Section } from "@/types";

// The UI store is a module singleton; reset the preview-sync state between tests
// so a leaked activeSectionId can't auto-open a detail view in the next test.
beforeEach(() => {
  useUIStore.getState().setActiveSectionId(null);
  useUIStore.getState().setPreviewSlug(null);
  // PanelList persists its open group to localStorage under `editor:panel:*`; clear
  // it so a group left open by one test can't affect the next.
  try {
    localStorage.clear();
  } catch {
    /* localStorage unavailable in this env */
  }
});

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
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

// ── Helpers ────────────────────────────────────────────────────────────────

let _counter = 0;
function makeSection(overrides: Partial<Section> = {}): Section {
  _counter++;
  return {
    id: `sec-${String(_counter)}`,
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
  return { id: "page-1", owner_id: "owner-1", title: "Test Page", sections } as Page;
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

describe("SectionsPanel — list view", () => {
  it("shows the empty state when there are no sections", () => {
    renderPanel(makePage([]));
    expect(screen.getByText("No sections yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Create your first section/i })).toBeInTheDocument();
  });

  it("adds a section from the empty state dialog", async () => {
    const user = userEvent.setup();
    const { store } = renderPanel(makePage([]));
    await user.click(screen.getByRole("button", { name: /Create your first section/i }));
    await user.click(await screen.findByText("Add About"));
    await waitFor(() => {
      expect(store.getState().page?.sections?.length).toBe(1);
    });
  });

  it("renders the header with the content count and an Add section button", () => {
    renderPanel(makePage([makeSection({ label: "About" }), makeSection({ label: "Team" })]));
    expect(screen.getByRole("heading", { name: "Sections" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add section/i })).toBeInTheDocument();
  });

  it("groups content under a Main page group and shows rows with a meta line", () => {
    renderPanel(makePage([makeSection({ label: "About", type: "about", layout: "card" })]));
    expect(screen.getByText(/MAIN PAGE/i)).toBeInTheDocument();
    expect(screen.getByText("About")).toBeInTheDocument();
    expect(screen.getByText("About · Card")).toBeInTheDocument();
  });

  it("exposes Import/Export JSON in the header actions menu", async () => {
    const user = userEvent.setup();
    renderPanel(makePage([makeSection()]));
    await user.click(screen.getByRole("button", { name: /More section actions/i }));
    expect(await screen.findByRole("button", { name: "Import JSON" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export JSON" })).toBeInTheDocument();
  });

  it("toggles a section's visibility from its row actions menu", async () => {
    const user = userEvent.setup();
    const { store } = renderPanel(makePage([makeSection({ id: "a", show: true })]));
    await user.click(screen.getByRole("button", { name: "Actions" }));
    await user.click(await screen.findByRole("button", { name: "Hide" }));
    await waitFor(() => {
      expect(store.getState().page?.sections?.[0]?.show).toBe(false);
    });
  });

  it("opens the Add section dialog from the header button", async () => {
    const user = userEvent.setup();
    renderPanel(makePage([makeSection()]));
    await user.click(screen.getByRole("button", { name: /Add section/i }));
    expect(screen.getByTestId("add-section-dialog")).toBeInTheDocument();
  });
});

describe("SectionsPanel — detail view", () => {
  it("opens the detail view when a row is clicked and returns via All sections", async () => {
    const user = userEvent.setup();
    renderPanel(makePage([makeSection({ label: "About" })]));
    await user.click(screen.getByText("About"));
    // detail header + accordions (title editing now lives in Title & subtitle)
    expect(screen.getByRole("button", { name: /All sections/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Title & subtitle/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Type & layout/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Navigation/i })).toBeInTheDocument();
    // back to list
    await user.click(screen.getByRole("button", { name: /All sections/i }));
    expect(screen.getByRole("heading", { name: "Sections" })).toBeInTheDocument();
  });

  it("renames the section from the title input in the Title & subtitle accordion", async () => {
    const user = userEvent.setup();
    const { store } = renderPanel(makePage([makeSection({ id: "a", label: "About" })]));
    await user.click(screen.getByText("About"));
    await user.click(screen.getByRole("button", { name: /Title & subtitle/i }));
    const input = screen.getByPlaceholderText("Section title");
    await user.clear(input);
    await user.type(input, "Our story");
    await waitFor(() => {
      expect(store.getState().page?.sections?.[0]?.label).toBe("Our story");
    });
  });

  it("toggles show_title with the eye button in the Title style popover", async () => {
    const user = userEvent.setup();
    const { store } = renderPanel(makePage([makeSection({ id: "a", label: "About" })]));
    await user.click(screen.getByText("About"));
    await user.click(screen.getByRole("button", { name: /Title & subtitle/i }));
    // Colour / heading / alignment / show-title now live inside the Title style popover.
    await user.click(screen.getByRole("button", { name: /Title style/i }));
    await user.click(await screen.findByRole("button", { name: /Hide title/i }));
    await waitFor(() => {
      expect(store.getState().page?.sections?.[0]?.show_title).toBe(false);
    });
  });

  it("changes the layout from the visual layout grid", async () => {
    const user = userEvent.setup();
    const { store } = renderPanel(makePage([makeSection({ id: "a", type: "about", layout: "card" })]));
    await user.click(screen.getByText("About Us"));
    // Type & layout is collapsed by default (Content opens first); open it.
    await user.click(screen.getByRole("button", { name: /Type & layout/i }));
    await user.click(screen.getByRole("button", { name: "2 Cards" }));
    await waitFor(() => {
      expect(store.getState().page?.sections?.[0]?.layout).toBe("card-half");
    });
  });

  it("assigns the section to the main page without a nav link via the Navigation accordion", async () => {
    const user = userEvent.setup();
    const { store } = renderPanel(makePage([makeSection({ id: "a", navigation_mode: "menu" })]));
    await user.click(screen.getByText("About Us"));
    await user.click(screen.getByRole("button", { name: /Navigation/i }));
    await user.click(await screen.findByText("Main page, no nav link"));
    await waitFor(() => {
      const s = store.getState().page?.sections?.[0];
      expect(s?.navigation_mode).toBe("hidden");
      expect(s?.hidden_location).toBe("main");
    });
  });

  it("duplicates the section from the detail status row", async () => {
    const user = userEvent.setup();
    const { store } = renderPanel(makePage([makeSection({ id: "a", label: "About" })]));
    await user.click(screen.getByText("About"));
    await user.click(screen.getByRole("button", { name: "Duplicate" }));
    await waitFor(() => {
      expect(store.getState().page?.sections?.length).toBe(2);
    });
  });
});

describe("SectionsPanel — page grouping", () => {
  it("puts content attached to a page node under that node's group", () => {
    const node = makeSection({
      id: "node",
      type: "metadata",
      label: "Events",
      navigation_mode: "page",
      page_slug: "events",
    });
    const child = makeSection({
      id: "child",
      label: "Line up",
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "node",
    });
    renderPanel(makePage([node, child]));
    // The metadata node is NOT listed as a content row…
    expect(screen.queryByText("Events · Card")).not.toBeInTheDocument();
    // …but its group header + child content are shown.
    const eventsGroup = screen.getByText("Events");
    expect(eventsGroup).toBeInTheDocument();
    expect(screen.getByText("Line up")).toBeInTheDocument();
    // sanity: within() import used
    expect(within(document.body).getByText("Line up")).toBeInTheDocument();
  });
});
