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
      expect(screen.getByText("Animation intensity")).toBeInTheDocument();
    });

    it("renders the Animation Speed label", () => {
      renderEditor();
      expect(screen.getByText("Animation speed")).toBeInTheDocument();
    });

    it("renders the Section Entrance label", () => {
      renderEditor();
      expect(screen.getByText("Section entrance")).toBeInTheDocument();
    });

    it("renders the Page Transition label", () => {
      renderEditor();
      expect(screen.getByText("Page transition")).toBeInTheDocument();
    });

    it("does NOT render any CTA effect controls (all moved to Button Effects)", () => {
      renderEditor();
      expect(screen.queryByText("Main CTA Animation")).not.toBeInTheDocument();
      expect(screen.queryByText("Floating CTA Animation")).not.toBeInTheDocument();
      expect(screen.queryByText("Bottom CTA Animation")).not.toBeInTheDocument();
    });

    it("renders the Section Entrance Preview section", () => {
      renderEditor();
      expect(screen.getByText("Section entrance preview")).toBeInTheDocument();
    });

    it("renders the Section preview box (Main moved to Button Effects)", () => {
      renderEditor();
      expect(screen.getByText("Section")).toBeInTheDocument();
      expect(screen.queryByText("Main")).not.toBeInTheDocument();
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

  describe("Page Transition select", () => {
    it("calls updatePage with page_transition when changed to Sharp", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor(makePage({ page_transition: "relaxing" }));
      const comboboxes = screen.getAllByRole("combobox");
      // page_transition is the fourth select
      await user.click(comboboxes[3]!);
      await user.click(await screen.findByRole("option", { name: /Sharp/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ page_transition: "sharp" }),
        );
      });
    });

    it("offers Relaxing, Sharp and None options", async () => {
      const user = userEvent.setup();
      renderEditor();
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[3]!);
      expect(await screen.findByRole("option", { name: /Relaxing/i })).toBeInTheDocument();
      expect(await screen.findByRole("option", { name: /Sharp/i })).toBeInTheDocument();
      expect(await screen.findByRole("option", { name: /None/i })).toBeInTheDocument();
    });
  });

  describe("selects present", () => {
    it("renders exactly four selects (intensity, speed, section entrance, page transition)", () => {
      renderEditor();
      // All CTA/button effect selectors now live in Button Effects.
      expect(screen.getAllByRole("combobox")).toHaveLength(4);
    });
  });
});
