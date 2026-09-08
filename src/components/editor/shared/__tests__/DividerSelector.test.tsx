/**
 * DividerSelector tests.
 *
 * Pure presentational — no mocks needed beyond SectionDivider (which itself
 * relies on CSS vars not available in jsdom but renders fine structurally).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DividerSelector } from "../DividerSelector";

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(
  value = "none",
  overrides: Partial<{
    onChange: (v: string) => void;
    dividerColor: string;
    onColorChange: (c: string | undefined) => void;
    dividerIntensity: "subtle" | "normal" | "strong";
    onIntensityChange: (i: "subtle" | "normal" | "strong") => void;
  }> = {},
) {
  const onChange = overrides.onChange ?? vi.fn();
  const onColorChange = overrides.onColorChange ?? vi.fn();
  const onIntensityChange = overrides.onIntensityChange ?? vi.fn();

  render(
    <DividerSelector
      value={value}
      onChange={onChange}
      dividerColor={overrides.dividerColor}
      onColorChange={onColorChange}
      dividerIntensity={overrides.dividerIntensity}
      onIntensityChange={onIntensityChange}
      sectionId="s1"
    />,
  );

  return { onChange, onColorChange, onIntensityChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("DividerSelector", () => {
  describe("rendering", () => {
    it("renders Bottom Divider label", () => {
      setup();
      expect(screen.getByText("Bottom divider")).toBeInTheDocument();
    });

    it("renders all 7 divider options: None, Wave, Slant, Curve, Tri, Glow, Shadow", () => {
      setup();
      expect(screen.getByText("None")).toBeInTheDocument();
      expect(screen.getByText("Wave")).toBeInTheDocument();
      expect(screen.getByText("Slant")).toBeInTheDocument();
      expect(screen.getByText("Curve")).toBeInTheDocument();
      expect(screen.getByText("Tri")).toBeInTheDocument();
      expect(screen.getByText("Glow")).toBeInTheDocument();
      expect(screen.getByText("Shadow")).toBeInTheDocument();
    });

    it("renders 7 radio inputs (one per divider type)", () => {
      setup();
      expect(screen.getAllByRole("radio")).toHaveLength(7);
    });

    it("shows placeholder text when value is none", () => {
      setup("none");
      expect(screen.getByText("Select a divider to preview")).toBeInTheDocument();
    });

    it("shows live preview with Section Above / Next Section when a divider is active", () => {
      setup("wave");
      expect(screen.getByText("Section Above")).toBeInTheDocument();
      expect(screen.getByText("Next Section")).toBeInTheDocument();
    });
  });

  describe("divider selection", () => {
    it("calls onChange with the clicked divider type", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      setup("none", { onChange });
      // Click the label for Wave (the sr-only radio is labelled by the visible label)
      await user.click(screen.getByText("Wave"));
      // RadioGroup onValueChange signature: (value, event) — check first arg
      expect(onChange).toHaveBeenCalledWith("wave", expect.anything());
    });

    it("calls onChange with shadow when Shadow label is clicked", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      setup("none", { onChange });
      await user.click(screen.getByText("Shadow"));
      expect(onChange).toHaveBeenCalledWith("shadow", expect.anything());
    });
  });

  describe("color picker visibility", () => {
    it("renders Divider Color section when onColorChange is provided", () => {
      setup("wave");
      expect(screen.getByText("Divider color")).toBeInTheDocument();
    });

    it("color picker section is dimmed (opacity-50) when value is none", () => {
      const { container } = render(
        <DividerSelector
          value="none"
          onChange={vi.fn()}
          onColorChange={vi.fn()}
          sectionId="s1"
        />,
      );
      // The wrapper div gets opacity-50 class when showColorPicker is false
      const dimmedEl = container.querySelector(".opacity-50");
      expect(dimmedEl).toBeInTheDocument();
    });

    it("color picker section is dimmed when value is shadow (no color for shadow)", () => {
      const { container } = render(
        <DividerSelector
          value="shadow"
          onChange={vi.fn()}
          onColorChange={vi.fn()}
          sectionId="s1"
        />,
      );
      const dimmedEl = container.querySelector(".opacity-50");
      expect(dimmedEl).toBeInTheDocument();
    });

    it("renders Auto reset button when dividerColor is set and value allows color", () => {
      setup("wave", { dividerColor: "#ff0000" });
      expect(screen.getByRole("button", { name: /auto/i })).toBeInTheDocument();
    });

    it("calls onColorChange with undefined when Auto reset button is clicked", async () => {
      const user = userEvent.setup();
      const onColorChange = vi.fn();
      setup("wave", { dividerColor: "#ff0000", onColorChange });
      await user.click(screen.getByRole("button", { name: /auto/i }));
      expect(onColorChange).toHaveBeenCalledWith(undefined);
    });

    it("does not render Auto button when dividerColor is not set", () => {
      setup("wave");
      expect(screen.queryByRole("button", { name: /auto/i })).not.toBeInTheDocument();
    });
  });

  describe("intensity picker visibility", () => {
    // Intensity is a Select dropdown — options live in a portal, only mounted on open.
    it("shows the intensity dropdown (current value) when value is glow", () => {
      setup("glow");
      // Default intensity is "normal" → the trigger shows it.
      expect(screen.getByRole("combobox")).toBeInTheDocument();
      expect(screen.getByText("Normal")).toBeInTheDocument();
    });

    it("shows the intensity dropdown when value is shadow", () => {
      setup("shadow");
      expect(screen.getByRole("combobox")).toBeInTheDocument();
    });

    it("shows intensity unavailable text when value is wave", () => {
      setup("wave");
      expect(
        screen.getByText(/Available for Glow and Shadow dividers/i),
      ).toBeInTheDocument();
    });

    it("calls onIntensityChange when a glow intensity option is picked", async () => {
      const user = userEvent.setup();
      const onIntensityChange = vi.fn();
      setup("glow", { onIntensityChange });
      await user.click(screen.getByRole("combobox"));
      await user.click(await screen.findByRole("option", { name: "Strong" }));
      // The wrapper strips the event: onIntensityChange(val as DividerIntensity)
      expect(onIntensityChange).toHaveBeenCalledWith("strong");
    });

    it("calls onIntensityChange with subtle when Subtle is picked", async () => {
      const user = userEvent.setup();
      const onIntensityChange = vi.fn();
      setup("shadow", { onIntensityChange });
      await user.click(screen.getByRole("combobox"));
      await user.click(await screen.findByRole("option", { name: "Subtle" }));
      expect(onIntensityChange).toHaveBeenCalledWith("subtle");
    });
  });
});
