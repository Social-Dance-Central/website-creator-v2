/**
 * ColorsEditor coverage gaps test.
 *
 * Targets the uncovered branches at 36% coverage:
 * - All remaining color fields not exercised in ColorsEditor.test.tsx
 *   (Surface, Card, Main Text, Secondary Text, Card Text, Nav Text,
 *    Footer Background, Border, Glow Color, Hero Overlay, Button Text, Link).
 *
 * Reuses the same ColorField mock strategy as ColorsEditor.test.tsx.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ColorsEditor } from "../ColorsEditor";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/ColorField", () => ({
  ColorField: ({
    label,
    onChange,
  }: {
    label?: string;
    onChange: (v: string) => void;
  }) => (
    <button
      data-testid={`color-field-${label ?? "unlabeled"}`}
      onClick={() => { onChange("#abcdef"); }}
    >
      {label}
    </button>
  ),
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function makeStore(updatePage = vi.fn()): EditorStoreApi {
  return {
    getState: () => ({ updatePage }),
  } as unknown as EditorStoreApi;
}

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    ...overrides,
  } as Page;
}

function renderEditor(page: Page = makePage(), updatePage = vi.fn()) {
  const storeApi = makeStore(updatePage);
  render(<ColorsEditor page={page} storeApi={storeApi} />);
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("ColorsEditor — coverage gaps", () => {
  describe("remaining color field presence", () => {
    it("renders a ColorField for Surface color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Surface")).toBeInTheDocument();
    });

    it("renders a ColorField for Card color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Card")).toBeInTheDocument();
    });

    it("renders a ColorField for Main Text color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Main Text")).toBeInTheDocument();
    });

    it("renders a ColorField for Secondary Text color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Secondary Text")).toBeInTheDocument();
    });

    it("renders a ColorField for Card Text color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Card Text")).toBeInTheDocument();
    });

    it("renders a ColorField for Nav Text color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Nav Text")).toBeInTheDocument();
    });

    it("renders a ColorField for Footer Background color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Footer Background")).toBeInTheDocument();
    });

    it("renders a ColorField for Border color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Border")).toBeInTheDocument();
    });

    it("renders a ColorField for Glow Color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Glow Color")).toBeInTheDocument();
    });

    it("renders a ColorField for Hero Overlay color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Hero Overlay")).toBeInTheDocument();
    });

    it("renders a ColorField for Button Text color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Button Text")).toBeInTheDocument();
    });

    it("renders a ColorField for Link color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Link")).toBeInTheDocument();
    });
  });

  describe("store wiring for remaining fields", () => {
    it("calls updatePage with color_surface when Surface field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Surface"));
      expect(updatePage).toHaveBeenCalledWith({ color_surface: "#abcdef" });
    });

    it("calls updatePage with color_card when Card field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Card"));
      expect(updatePage).toHaveBeenCalledWith({ color_card: "#abcdef" });
    });

    it("calls updatePage with color_text when Main Text field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Main Text"));
      expect(updatePage).toHaveBeenCalledWith({ color_text: "#abcdef" });
    });

    it("calls updatePage with color_text_secondary when Secondary Text field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Secondary Text"));
      expect(updatePage).toHaveBeenCalledWith({ color_text_secondary: "#abcdef" });
    });

    it("calls updatePage with color_card_text when Card Text field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Card Text"));
      expect(updatePage).toHaveBeenCalledWith({ color_card_text: "#abcdef" });
    });

    it("calls updatePage with color_nav_text when Nav Text field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Nav Text"));
      expect(updatePage).toHaveBeenCalledWith({ color_nav_text: "#abcdef" });
    });

    it("calls updatePage with color_footer when Footer Background field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Footer Background"));
      expect(updatePage).toHaveBeenCalledWith({ color_footer: "#abcdef" });
    });

    it("calls updatePage with color_border when Border field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Border"));
      expect(updatePage).toHaveBeenCalledWith({ color_border: "#abcdef" });
    });

    it("calls updatePage with color_glow when Glow Color field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Glow Color"));
      expect(updatePage).toHaveBeenCalledWith({ color_glow: "#abcdef" });
    });

    it("calls updatePage with color_hero_overlay when Hero Overlay field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Hero Overlay"));
      expect(updatePage).toHaveBeenCalledWith({ color_hero_overlay: "#abcdef" });
    });

    it("calls updatePage with color_button_text when Button Text field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Button Text"));
      expect(updatePage).toHaveBeenCalledWith({ color_button_text: "#abcdef" });
    });

    it("calls updatePage with color_link when Link field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Link"));
      expect(updatePage).toHaveBeenCalledWith({ color_link: "#abcdef" });
    });
  });
});
