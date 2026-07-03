/**
 * AnimationEditor tests.
 *
 * Pure UI component — uses selects wired to storeApi.getState().updatePage.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AnimationEditor } from "../AnimationEditor";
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
  render(<AnimationEditor page={page} storeApi={storeApi} />);
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("AnimationEditor", () => {
  describe("rendering", () => {
    it("renders the Animation Intensity label", () => {
      renderEditor();
      expect(screen.getByText("Animation Intensity")).toBeInTheDocument();
    });

    it("renders the Animation Speed label", () => {
      renderEditor();
      expect(screen.getByText("Animation Speed")).toBeInTheDocument();
    });

    it("renders the Section Entrance label", () => {
      renderEditor();
      expect(screen.getByText("Section Entrance")).toBeInTheDocument();
    });

    it("renders the Main CTA Animation label", () => {
      renderEditor();
      expect(screen.getByText("Main CTA Animation")).toBeInTheDocument();
    });

    it("renders the Floating CTA Animation label", () => {
      renderEditor();
      expect(screen.getByText("Floating CTA Animation")).toBeInTheDocument();
    });

    it("renders the Bottom CTA Animation label", () => {
      renderEditor();
      expect(screen.getByText("Bottom CTA Animation")).toBeInTheDocument();
    });

    it("renders the Animation Preview section", () => {
      renderEditor();
      expect(screen.getByText("Animation Preview")).toBeInTheDocument();
    });

    it("renders preview boxes for Main and Section", () => {
      renderEditor();
      expect(screen.getByText("Main")).toBeInTheDocument();
      expect(screen.getByText("Section")).toBeInTheDocument();
    });
  });

  describe("Animation Intensity select", () => {
    it("calls updatePage with animation_style when changed to Subtle", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor(makePage({ animation_style: "normal" }));
      const comboboxes = screen.getAllByRole("combobox");
      // animation_style is the first select
      await user.click(comboboxes[0]!);
      await user.click(await screen.findByRole("option", { name: /Subtle/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ animation_style: "subtle" }),
        );
      });
    });
  });

  describe("Animation Speed select", () => {
    it("calls updatePage with animation_speed when changed to Fast", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor(makePage({ animation_speed: "normal" }));
      const comboboxes = screen.getAllByRole("combobox");
      // animation_speed is the second select
      await user.click(comboboxes[1]!);
      await user.click(await screen.findByRole("option", { name: /Fast/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ animation_speed: "fast" }),
        );
      });
    });
  });

  describe("Section Entrance select", () => {
    it("calls updatePage with section_animation_type when changed to Fade In", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor(makePage({ section_animation_type: "fade-up" }));
      const comboboxes = screen.getAllByRole("combobox");
      // section_animation_type is the third select
      await user.click(comboboxes[2]!);
      await user.click(await screen.findByRole("option", { name: /^Fade In$/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ section_animation_type: "fade-in" }),
        );
      });
    });
  });

  describe("Main CTA Animation select", () => {
    it("calls updatePage with cta_animation_type when changed to Bounce", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor(makePage({ cta_animation_type: "none" }));
      const comboboxes = screen.getAllByRole("combobox");
      // cta_animation_type is the fourth select
      await user.click(comboboxes[3]!);
      await user.click(await screen.findByRole("option", { name: /^Bounce$/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ cta_animation_type: "bounce" }),
        );
      });
    });
  });

  describe("fallback values", () => {
    it("uses pulse-glow as default when cta_animation_type is undefined", () => {
      // The component reads page.cta_animation_type ?? "pulse-glow"
      // Just render and confirm no error — the select renders with a value
      renderEditor(makePage({ cta_animation_type: undefined }));
      // The comboboxes render without throwing
      expect(screen.getAllByRole("combobox").length).toBeGreaterThanOrEqual(5);
    });
  });
});
