/**
 * EffectsEditor tests.
 *
 * Pure render — no external mocks needed beyond the UI primitives already
 * shimmed in the test setup.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EffectsEditor } from "../EffectsEditor";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Helpers ────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test",
    sections: [],
    card_border_radius: "large",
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
  render(<EffectsEditor page={page} storeApi={storeApi} />);
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("EffectsEditor", () => {
  describe("initial render", () => {
    it("renders Card Corner Radius label", () => {
      renderEditor();
      expect(screen.getByText("Card Corner Radius")).toBeInTheDocument();
    });

    it("renders Card Effect Style label", () => {
      renderEditor();
      expect(screen.getByText("Card Effect Style")).toBeInTheDocument();
    });

    it("renders the Effects Preview section", () => {
      renderEditor();
      expect(screen.getByText("Effects Preview")).toBeInTheDocument();
    });

    it("renders the Sample Card preview element", () => {
      renderEditor();
      expect(screen.getByText("Sample Card")).toBeInTheDocument();
    });

    it("shows 'Preview of radius and shadow' for non-glow styles", () => {
      renderEditor(makePage({ card_effect_style: "shadow-medium" }));
      expect(
        screen.getByText("Preview of radius and shadow"),
      ).toBeInTheDocument();
    });

    it("shows 'Hover to see glow effect' for glow styles", () => {
      renderEditor(makePage({ card_effect_style: "glow-medium" }));
      expect(
        screen.getByText("Hover to see glow effect"),
      ).toBeInTheDocument();
    });
  });

  describe("effectStyle resolution", () => {
    it("resolves glow-medium when card_glow_enabled is true and no card_effect_style set", () => {
      renderEditor(
        makePage({ card_glow_enabled: true, card_effect_style: undefined }),
      );
      expect(screen.getByText("Hover to see glow effect")).toBeInTheDocument();
    });

    it("resolves shadow-medium when card_shadow_intensity is medium", () => {
      renderEditor(
        makePage({
          card_shadow_intensity: "medium",
          card_effect_style: undefined,
          card_glow_enabled: false,
        }),
      );
      expect(screen.getByText("Preview of radius and shadow")).toBeInTheDocument();
    });
  });

  describe("interactions", () => {
    it("calls updatePage with card_border_radius when radius select changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor(makePage({ card_border_radius: "large" }));
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[0]!);
      await user.click(await screen.findByRole("option", { name: /Sharp/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ card_border_radius: "none" }),
        );
      });
    });

    it("calls updatePage with card_effect_style when effect select changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor(makePage({ card_effect_style: "none" }));
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[1]!);
      await user.click(
        await screen.findByRole("option", { name: /Shadow — Subtle/i }),
      );
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ card_effect_style: "shadow-subtle" }),
        );
      });
    });
  });
});
