/**
 * AddSectionDialog tests.
 *
 * Opens the dialog, clicks a type from the regular-site picker groups,
 * asserts the onAdd callback receives the right payload.
 */
import { afterEach, describe, it, expect, vi } from "vitest";
import { activateEditorLocale } from "@/i18n/i18n";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AddSectionDialog } from "../AddSectionDialog";
import { SECTION_TYPES, sectionTypesByCategory } from "@/constants/section-types";

const REGULAR_SITE_GROUPS = sectionTypesByCategory(false);

// ── Helpers ────────────────────────────────────────────────────────────────

function renderDialog(
  open = true,
  onAdd = vi.fn(),
  onOpenChange = vi.fn(),
) {
  render(
    <AddSectionDialog open={open} onAdd={onAdd} onOpenChange={onOpenChange} />,
  );
  return { onAdd, onOpenChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("AddSectionDialog", () => {
  describe("initial focus", () => {
    const realMatchMedia = window.matchMedia;
    afterEach(() => {
      window.matchMedia = realMatchMedia;
    });
    const pointer = (coarse: boolean) => {
      window.matchMedia = ((query: string) => ({
        matches: coarse && query === "(pointer: coarse)",
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })) as typeof window.matchMedia;
    };

    it("focuses the search field with a mouse or keyboard", async () => {
      pointer(false);
      renderDialog();
      const search = screen.getByPlaceholderText("Search section types…");
      await vi.waitFor(() => { expect(search).toHaveFocus(); });
    });

    it("leaves the search field unfocused on a touch screen, so no keyboard pops up", async () => {
      pointer(true);
      renderDialog();
      const dialog = screen.getByRole("dialog");
      await vi.waitFor(() => { expect(dialog).toHaveFocus(); });
      expect(screen.getByPlaceholderText("Search section types…")).not.toHaveFocus();
    });
  });

  describe("dialog content", () => {
    it("renders the 'Add a section' title when open", () => {
      renderDialog();
      expect(screen.getByText("Add a section")).toBeInTheDocument();
    });

    it("does not render dialog content when closed", () => {
      renderDialog(false);
      expect(screen.queryByText("Add a section")).not.toBeInTheDocument();
    });

    it("renders all category headings", () => {
      renderDialog();
      const categories = Object.keys(REGULAR_SITE_GROUPS);
      for (const cat of categories) {
        expect(screen.getByText(cat)).toBeInTheDocument();
      }
    });

    it("renders section type buttons for every type in the first category", () => {
      renderDialog();
      const firstCategory = Object.values(REGULAR_SITE_GROUPS)[0]!;
      for (const st of firstCategory) {
        expect(screen.getByText(st.label)).toBeInTheDocument();
      }
    });
  });

  describe("translation", () => {
    afterEach(async () => { await activateEditorLocale("en"); });

    it("shows the category, label and description of a tile in the editor language", async () => {
      await activateEditorLocale("es");
      render(<AddSectionDialog open appMode onAdd={vi.fn()} onOpenChange={vi.fn()} />);
      // One of the four festival-app types whose descriptions were in no catalog.
      expect(screen.getByText("Programa del festival por día y sala")).toBeInTheDocument();
      expect(screen.getByText("Botones a subpáginas")).toBeInTheDocument();
      expect(screen.queryByText("Festival timetable by day and room")).not.toBeInTheDocument();
    });

    it("has a Spanish translation for every section type's description", async () => {
      const es = (await import("@/locales/es/editor.json")).default as Record<string, string>;
      const all = SECTION_TYPES;
      for (const st of all) expect(es[st.description]?.trim(), st.description).toBeTruthy();
    });
  });

  describe("onAdd callback", () => {
    it("calls onAdd with the correct type when an About button is clicked", async () => {
      const user = userEvent.setup();
      const { onAdd } = renderDialog();
      await user.click(screen.getByText("About"));
      expect(onAdd).toHaveBeenCalledWith("about");
    });

    it("calls onAdd with the correct type when an Enhanced Gallery button is clicked", async () => {
      const user = userEvent.setup();
      const { onAdd } = renderDialog();
      await user.click(screen.getByText("Enhanced Gallery"));
      expect(onAdd).toHaveBeenCalledWith("enhanced_gallery");
    });

    it("does not offer the deprecated legacy Gallery type", () => {
      renderDialog();
      expect(screen.queryByText("Gallery")).not.toBeInTheDocument();
    });

    it("calls onAdd with the correct type when a Location button is clicked", async () => {
      const user = userEvent.setup();
      const { onAdd } = renderDialog();
      await user.click(screen.getByText("Location"));
      expect(onAdd).toHaveBeenCalledWith("location");
    });

    it("calls onOpenChange(false) after a section type is clicked", async () => {
      const user = userEvent.setup();
      const { onOpenChange } = renderDialog();
      await user.click(screen.getByText("About"));
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe("section descriptions", () => {
    it("renders a description for the About type", () => {
      renderDialog();
      // the regular-site picker groups "content" → about → description: "Rich text content"
      const allTypes = Object.values(REGULAR_SITE_GROUPS).flat();
      const about = allTypes.find((t) => t.value === "about");
      expect(about).toBeDefined();
      expect(screen.getByText(about!.description)).toBeInTheDocument();
    });
  });

  describe("app mode", () => {
    const FESTIVAL_DESCRIPTIONS = [
      "Festival timetable by day and room",
      "Team cards from your schedule",
      "Sessions picked from your schedule",
      "Buttons to sub-pages",
    ];

    it("hides the festival-app types on a regular site", () => {
      renderDialog();
      for (const text of FESTIVAL_DESCRIPTIONS) expect(screen.queryByText(text)).not.toBeInTheDocument();
    });

    it("offers them on an app-mode site with Teams & scores on", () => {
      render(<AddSectionDialog open appMode plugins={new Set(["teams"])} onAdd={vi.fn()} onOpenChange={vi.fn()} />);
      for (const text of FESTIVAL_DESCRIPTIONS) expect(screen.getByText(text)).toBeInTheDocument();
    });

    it("leaves out the Teams section while Teams & scores is off", () => {
      render(<AddSectionDialog open appMode onAdd={vi.fn()} onOpenChange={vi.fn()} />);
      expect(screen.getByText("Festival timetable by day and room")).toBeInTheDocument();
      expect(screen.queryByText("Team cards from your schedule")).not.toBeInTheDocument();
    });
  });
});
