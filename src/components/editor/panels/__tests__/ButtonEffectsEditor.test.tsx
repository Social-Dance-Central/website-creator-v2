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

    it("renders a preview button for each of the four effect styles", () => {
      renderEditor();
      expect(screen.getByRole("button", { name: "Button" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Main CTA" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Footer CTA" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Floating CTA" })).toBeInTheDocument();
    });

    it("renders Gradient Direction for solid style (now always shown)", () => {
      renderEditor(makePage({ button_style: "solid" }));
      expect(screen.getByText("Gradient Direction")).toBeInTheDocument();
    });

    it("renders Gradient Direction for outline style too", () => {
      renderEditor(makePage({ button_style: "outline" }));
      expect(screen.getByText("Gradient Direction")).toBeInTheDocument();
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
      const preview = screen.getByRole("button", { name: "Button" });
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
      const preview = screen.getByRole("button", { name: "Button" });
      expect(preview.style.background).toContain("#abcdef");
    });
  });

  describe("effect style selectors", () => {
    it("renders all four independent effect-style labels", () => {
      renderEditor();
      expect(screen.getByText("Button Effect Style")).toBeInTheDocument();
      expect(screen.getByText("Main CTA Effect Style")).toBeInTheDocument();
      expect(screen.getByText("Footer CTA Effect Style")).toBeInTheDocument();
      expect(screen.getByText("Floating CTA Effect Style")).toBeInTheDocument();
    });

    it("Button Effect Style writes button_animation_type", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor(makePage({ button_animation_type: "pulse-glow" }));
      // Order: [0] Button Style, [1] Gradient Direction, [2] Button Effect Style, [3] Main CTA, [4] Footer, [5] Floating
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[2]!);
      await user.click(await screen.findByRole("option", { name: /^Bounce$/ }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith({ button_animation_type: "bounce" });
      });
    });

    it("Main CTA Effect Style writes cta_animation_type", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor(makePage({ cta_animation_type: "pulse-glow" }));
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[3]!);
      await user.click(await screen.findByRole("option", { name: /^Shake$/ }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith({ cta_animation_type: "shake" });
      });
    });

    it("toggles button_animation_default via the switch", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor(makePage({ button_animation_default: "on" }));
      await user.click(screen.getByRole("switch"));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith({ button_animation_default: "off" });
      });
    });
  });

  describe("button style interaction", () => {
    it("calls updatePage with button_style when style select changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      // Button Style is the first select.
      await user.click(screen.getAllByRole("combobox")[0]!);
      await user.click(await screen.findByRole("option", { name: /Outline/ }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith({ button_style: "outline" });
      });
    });

    it("shows Gradient Direction regardless of button style and writes it", async () => {
      const user = userEvent.setup();
      // Gradient Direction now always renders (not gated on gradient style).
      const { updatePage } = renderEditor(makePage({ button_style: "solid" }));
      // Order: [0] Button Style, [1] Gradient Direction, ...
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[1]!);
      await user.click(await screen.findByRole("option", { name: /Radial/ }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith({ gradient_direction: "radial" });
      });
    });
  });
});
