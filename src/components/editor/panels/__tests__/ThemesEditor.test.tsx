/**
 * ThemesEditor tests.
 *
 * No mocks needed — component is pure UI (Cards for preset themes, one reset button).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemesEditor } from "../ThemesEditor";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Helpers ────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    ...overrides,
  } as unknown as Page;
}

function makeStore(updatePage = vi.fn()): EditorStoreApi {
  return {
    getState: () => ({ updatePage }),
  } as unknown as EditorStoreApi;
}

function renderEditor(page: Page = makePage(), updatePage = vi.fn()) {
  const storeApi = makeStore(updatePage);
  render(<ThemesEditor page={page} storeApi={storeApi} />);
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("ThemesEditor", () => {
  describe("headings", () => {
    it("renders Color Presets heading", () => {
      renderEditor();
      expect(screen.getByText("Color Presets")).toBeInTheDocument();
    });

    it("renders the description text", () => {
      renderEditor();
      expect(
        screen.getByText(/Choose a preset to instantly apply/i),
      ).toBeInTheDocument();
    });
  });

  describe("preset cards", () => {
    it("renders Light Mode preset", () => {
      renderEditor();
      expect(screen.getByText("Light Mode")).toBeInTheDocument();
    });

    it("renders Dark Mode preset", () => {
      renderEditor();
      expect(screen.getByText("Dark Mode")).toBeInTheDocument();
    });

    it("renders Elegant preset", () => {
      renderEditor();
      expect(screen.getByText("Elegant")).toBeInTheDocument();
    });

    it("renders Ocean preset", () => {
      renderEditor();
      expect(screen.getByText("Ocean")).toBeInTheDocument();
    });

    it("renders Midnight preset", () => {
      renderEditor();
      expect(screen.getByText("Midnight")).toBeInTheDocument();
    });
  });

  describe("applying a theme", () => {
    it("calls updatePage with Light Mode colors when Light Mode is clicked", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByText("Light Mode"));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          color_primary: "#3B82F6",
          color_background: "#FFFFFF",
        }),
      );
    });

    it("calls updatePage with Dark Mode colors when Dark Mode is clicked", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByText("Dark Mode"));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          color_primary: "#8B5CF6",
          color_background: "#0F172A",
        }),
      );
    });

    it("calls updatePage with Ocean colors when Ocean is clicked", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByText("Ocean"));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          color_primary: "#0891B2",
        }),
      );
    });
  });

  describe("reset button", () => {
    it("renders the Reset to Default Colors button", () => {
      renderEditor();
      expect(
        screen.getByRole("button", { name: /Reset to Default Colors/i }),
      ).toBeInTheDocument();
    });

    it("calls updatePage with Light Mode colors when Reset is clicked", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByRole("button", { name: /Reset to Default Colors/i }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          color_primary: "#3B82F6",
          color_background: "#FFFFFF",
        }),
      );
    });
  });

  describe("active theme indicator", () => {
    it("does not apply ring class when no theme matches current page colors", () => {
      renderEditor(makePage({ color_primary: "#000000", color_background: "#000000" }));
      // None of the presets match, so no ring-2 should be present (or only a few elements)
      const rings = document.querySelectorAll(".ring-2");
      expect(rings.length).toBe(0);
    });

    it("applies ring class to Light Mode when page colors match Light Mode", () => {
      renderEditor(
        makePage({ color_primary: "#3B82F6", color_background: "#FFFFFF" }),
      );
      const rings = document.querySelectorAll(".ring-2");
      expect(rings.length).toBeGreaterThan(0);
    });
  });
});
