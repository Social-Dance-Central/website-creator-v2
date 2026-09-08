/**
 * ColorsEditor tests.
 *
 * ColorsEditor is a thin grid of ColorField components. We mock ColorField to
 * a simple stub that captures the label and fires onChange, so we can verify
 * that the editor wires each color field to the correct page field.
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

describe("ColorsEditor", () => {
  describe("section labels", () => {
    it("renders the Brand section label", () => {
      renderEditor();
      expect(screen.getByText("Brand")).toBeInTheDocument();
    });

    it("renders the Background section label", () => {
      renderEditor();
      // "Background" appears as both a section eyebrow and within color field
      // labels like "Nav Background". Use getAllByText and confirm at least one
      // exact match is rendered as the PanelEyebrow (a <div>), not a color field.
      const matches = screen.getAllByText("Background");
      expect(matches.length).toBeGreaterThan(0);
      expect(matches.some((el) => el.tagName === "DIV")).toBe(true);
    });

    it("renders the Text section label", () => {
      renderEditor();
      expect(screen.getByText("Text")).toBeInTheDocument();
    });

    it("renders the Nav & Footer section label", () => {
      renderEditor();
      expect(screen.getByText("Nav & Footer")).toBeInTheDocument();
    });

    it("renders the Effects section label", () => {
      renderEditor();
      expect(screen.getByText("Effects")).toBeInTheDocument();
    });
  });

  describe("color field presence", () => {
    it("renders a ColorField for Primary color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Primary")).toBeInTheDocument();
    });

    it("renders a ColorField for Secondary color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Secondary")).toBeInTheDocument();
    });

    it("renders a ColorField for Accent color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Accent")).toBeInTheDocument();
    });

    it("renders a ColorField for Heading color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Heading")).toBeInTheDocument();
    });

    it("renders a ColorField for Nav Background color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Nav Background")).toBeInTheDocument();
    });

    it("renders a ColorField for Gradient End color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Gradient End")).toBeInTheDocument();
    });

    it("renders a ColorField for Gradient Start color", () => {
      renderEditor();
      expect(screen.getByTestId("color-field-Gradient Start")).toBeInTheDocument();
    });
  });

  describe("store wiring", () => {
    it("calls updatePage with color_primary when Primary field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Primary"));
      expect(updatePage).toHaveBeenCalledWith({ color_primary: "#abcdef" });
    });

    it("calls updatePage with color_secondary when Secondary field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Secondary"));
      expect(updatePage).toHaveBeenCalledWith({ color_secondary: "#abcdef" });
    });

    it("calls updatePage with color_heading when Heading field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Heading"));
      expect(updatePage).toHaveBeenCalledWith({ color_heading: "#abcdef" });
    });

    it("calls updatePage with color_nav when Nav Background field fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Nav Background"));
      expect(updatePage).toHaveBeenCalledWith({ color_nav: "#abcdef" });
    });

    it("calls updatePage with color_gradient_end AND clears the legacy button override", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Gradient End"));
      // The pair drives button gradients too: editing it must clear the legacy
      // per-page button_gradient_* override (present key, undefined value).
      const call = updatePage.mock.calls.at(-1)![0] as Record<string, unknown>;
      expect(call.color_gradient_end).toBe("#abcdef");
      expect(Object.keys(call)).toContain("button_gradient_end");
      expect(call.button_gradient_end).toBeUndefined();
    });

    it("calls updatePage with color_gradient_start AND clears the legacy button override", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("color-field-Gradient Start"));
      const call = updatePage.mock.calls.at(-1)![0] as Record<string, unknown>;
      expect(call.color_gradient_start).toBe("#abcdef");
      expect(Object.keys(call)).toContain("button_gradient_start");
      expect(call.button_gradient_start).toBeUndefined();
    });
  });
});
