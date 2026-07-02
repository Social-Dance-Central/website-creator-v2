/**
 * CTAEffectsEditor tests.
 *
 * Pure render from page props + storeApi.getState().updatePage calls.
 * ColorField is mocked to avoid native color-input quirks.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CTAEffectsEditor } from "../CTAEffectsEditor";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/ColorField", () => ({
  ColorField: ({
    label,
    onChange,
  }: {
    label?: string;
    value?: string;
    defaultValue?: string;
    onChange: (v: string) => void;
    size?: string;
    className?: string;
  }) => (
    <div data-testid={`color-field-${label ?? "color"}`}>
      <button onClick={() => { onChange("#ff0000"); }}>
        Set {label ?? "color"}
      </button>
    </div>
  ),
}));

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
  render(<CTAEffectsEditor page={page} storeApi={storeApi} />);
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("CTAEffectsEditor", () => {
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

    it("shows Gradient Start and Gradient End color fields when gradient", () => {
      renderEditor(makePage({ button_style: "gradient" }));
      expect(screen.getByTestId("color-field-Gradient Start")).toBeInTheDocument();
      expect(screen.getByTestId("color-field-Gradient End")).toBeInTheDocument();
    });

    it("calls updatePage with button_gradient_start when start color changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor(makePage({ button_style: "gradient" }));
      await user.click(screen.getByRole("button", { name: /Set Gradient Start/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ button_gradient_start: "#ff0000" }),
        );
      });
    });
  });

  describe("button style interaction", () => {
    it("calls updatePage with button_style when style select changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor(makePage({ button_style: "solid" }));
      // Open the select
      await user.click(screen.getByRole("combobox"));
      await user.click(await screen.findByRole("option", { name: /Outline/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ button_style: "outline" }),
        );
      });
    });
  });
});
