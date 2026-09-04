/**
 * ButtonEffectsEditor tests.
 *
 * Pure render from page props + storeApi.getState().updatePage calls.
 * The panel sets the page-wide default button style + gradient direction;
 * the gradient colors themselves live in Colors → Effects.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ButtonEffectsEditor } from "../ButtonEffectsEditor";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Helpers ────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test",
    sections: [],
    button_style: "solid",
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
  render(<ButtonEffectsEditor page={page} storeApi={storeApi} />);
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("ButtonEffectsEditor", () => {
  describe("initial render", () => {
    it("renders Button Style label", () => {
      renderEditor();
      expect(screen.getByText("Button Style")).toBeInTheDocument();
    });

    it("renders the CTA Preview section", () => {
      renderEditor();
      expect(screen.getByText("CTA Preview")).toBeInTheDocument();
    });

    it("renders the preview button with 'Call to action' text", () => {
      renderEditor();
      expect(screen.getByText("Call to action")).toBeInTheDocument();
    });

    it("does NOT render gradient direction when style is solid", () => {
      renderEditor(makePage({ button_style: "solid" }));
      expect(screen.queryByText("Gradient Direction")).not.toBeInTheDocument();
    });

    it("does NOT render gradient direction when style is outline", () => {
      renderEditor(makePage({ button_style: "outline" }));
      expect(screen.queryByText("Gradient Direction")).not.toBeInTheDocument();
    });
  });

  describe("gradient mode", () => {
    it("shows Gradient Direction select when style is gradient", () => {
      renderEditor(makePage({ button_style: "gradient" }));
      expect(screen.getByText("Gradient Direction")).toBeInTheDocument();
    });

    it("does NOT render gradient color fields (they live in Colors → Effects)", () => {
      renderEditor(makePage({ button_style: "gradient" }));
      expect(screen.queryByText("Gradient Start")).not.toBeInTheDocument();
      expect(screen.queryByText("Gradient End")).not.toBeInTheDocument();
    });

    it("paints the gradient preview with the page gradient pair and direction", () => {
      renderEditor(
        makePage({
          button_style: "gradient",
          gradient_direction: "horizontal",
          color_gradient_start: "#111111",
          color_gradient_end: "#222222",
        }),
      );
      const preview = screen.getByText("Call to action");
      expect(preview.style.background).toContain("90deg");
      expect(preview.style.background).toContain("#111111");
    });

    it("prefers a legacy button_gradient_start override in the preview", () => {
      renderEditor(
        makePage({
          button_style: "gradient",
          button_gradient_start: "#abcdef",
          color_gradient_start: "#111111",
        }),
      );
      const preview = screen.getByText("Call to action");
      expect(preview.style.background).toContain("#abcdef");
    });
  });

  describe("button style interaction", () => {
    it("calls updatePage with button_style when style select changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByRole("combobox"));
      await user.click(await screen.findByRole("option", { name: /Outline/ }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith({ button_style: "outline" });
      });
    });

    it("calls updatePage with gradient_direction when direction changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor(makePage({ button_style: "gradient" }));
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[1]!);
      await user.click(await screen.findByRole("option", { name: /Radial/ }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith({ gradient_direction: "radial" });
      });
    });
  });
});
