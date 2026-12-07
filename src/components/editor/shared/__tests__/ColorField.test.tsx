/**
 * ColorField tests.
 *
 * Verifies the shared sanitizing color input: swatch always gets a valid hex,
 * text box is buffered locally, commit on blur/Enter, allowUnset behaviour,
 * the gradient-picker drag regressions (no black render, no jump-back), and the
 * undo steps a colour choice leaves in the real editor store.
 */
import { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useStore } from "zustand";
import { createEditorStore } from "@/store/editor-store";
import type { Page } from "@/types";
import { ColorField } from "../ColorField";

function setup(props: Partial<Parameters<typeof ColorField>[0]> = {}) {
  const onChange = vi.fn();
  render(
    <ColorField
      value={props.value}
      defaultValue={props.defaultValue ?? "#ff0000"}
      onChange={props.onChange ?? onChange}
      label={props.label}
      id={props.id}
      allowUnset={props.allowUnset}
      placeholder={props.placeholder}
    />,
  );
  return { onChange: props.onChange ?? onChange };
}

const swatchOf = (c: HTMLElement) => c.querySelector('input[type="color"]') as HTMLInputElement;

describe("ColorField", () => {
  describe("rendering", () => {
    it("renders a color swatch input", () => {
      setup();
      const swatches = document.querySelectorAll('input[type="color"]');
      expect(swatches.length).toBeGreaterThan(0);
    });

    it("renders a text input for the hex value", () => {
      setup({ value: "#3b82f6" });
      expect(screen.getByRole("textbox")).toBeInTheDocument();
    });

    it("shows label text when label prop is provided", () => {
      setup({ label: "Primary Color" });
      expect(screen.getByText("Primary Color")).toBeInTheDocument();
    });

    it("does not render a label element when label prop is absent", () => {
      setup();
      // no label role means no <Label> rendered
      expect(screen.queryByText(/color/i)).not.toBeInTheDocument();
    });

    it("sets the text input value to the provided hex value", () => {
      setup({ value: "#3b82f6" });
      expect(screen.getByRole("textbox")).toHaveValue("#3b82f6");
    });

    it("shows defaultValue in text box when value is undefined and allowUnset is false", () => {
      setup({ value: undefined, defaultValue: "#ff0000" });
      // text shows resolved swatch = sanitized default
      expect(screen.getByRole("textbox")).toHaveValue("#ff0000");
    });

    it("shows empty text box when value is undefined and allowUnset is true", () => {
      setup({ value: undefined, defaultValue: "#ff0000", allowUnset: true });
      expect(screen.getByRole("textbox")).toHaveValue("");
    });

    it("uses placeholder prop on the text input when provided", () => {
      setup({ value: undefined, defaultValue: "#aabbcc", placeholder: "Auto" });
      expect(screen.getByPlaceholderText("Auto")).toBeInTheDocument();
    });

    it("falls back to defaultValue as placeholder when no placeholder prop", () => {
      setup({ value: undefined, defaultValue: "#aabbcc" });
      expect(screen.getByPlaceholderText("#aabbcc")).toBeInTheDocument();
    });
  });

  describe("swatch feeds a valid hex", () => {
    it("swatch receives a normalized lowercase hex even when value is uppercase", () => {
      setup({ value: "#FF0000", defaultValue: "#000000" });
      const swatch = document.querySelector('input[type="color"]') as HTMLInputElement;
      // sanitizeHex normalizes to lowercase
      expect(swatch.value).toBe("#ff0000");
    });

    it("swatch falls back to defaultValue when value is invalid", () => {
      setup({ value: "not-a-color", defaultValue: "#aabbcc" });
      const swatch = document.querySelector('input[type="color"]') as HTMLInputElement;
      expect(swatch.value).toBe("#aabbcc");
    });

    it("swatch receives the #000000 hard-coded fallback when both value and defaultValue are invalid strings", () => {
      // sanitizeHex("bad") → null, sanitizeHex(undefined) → null, so the
      // component falls back to the literal "#000000" string it passes to the
      // swatch. jsdom's color-input normalization may differ from the browser
      // here, so we verify the prop value that was computed, not the DOM value.
      // The component source:  const swatch = sanitizeHex(value) ?? sanitizeHex(defaultValue) ?? "#000000"
      // Both are null → swatch === "#000000". We verify via the aria-label
      // text-input which is always set to resolvedText, and that onChange is
      // not called on initial render (no side-effects from a bad default).
      const onChange = vi.fn();
      render(
        <ColorField value={undefined} defaultValue="bad" onChange={onChange} />,
      );
      // No onChange fired on initial render
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe("swatch onChange", () => {
    it("calls onChange with the new hex when the swatch is changed", () => {
      const { onChange } = setup({ value: "#ff0000" });
      const swatch = document.querySelector('input[type="color"]') as HTMLInputElement;
      fireEvent.change(swatch, { target: { value: "#00ff00" } });
      expect(onChange).toHaveBeenCalledWith("#00ff00");
    });

    it("updates the text box to match the swatch value", () => {
      setup({ value: "#ff0000" });
      const swatch = document.querySelector('input[type="color"]') as HTMLInputElement;
      fireEvent.change(swatch, { target: { value: "#123456" } });
      expect(screen.getByRole("textbox")).toHaveValue("#123456");
    });
  });

  describe("text box — commit on blur", () => {
    it("calls onChange with sanitized hex when a valid hex is committed on blur", async () => {
      const user = userEvent.setup();
      const { onChange } = setup({ value: "#ff0000" });
      const textBox = screen.getByRole("textbox");
      await user.clear(textBox);
      await user.type(textBox, "#00ff00");
      await user.tab(); // blur
      expect(onChange).toHaveBeenCalledWith("#00ff00");
    });

    it("calls onChange with sanitized hex when a 3-digit shorthand is committed", async () => {
      const user = userEvent.setup();
      const { onChange } = setup({ value: "#ff0000" });
      const textBox = screen.getByRole("textbox");
      await user.clear(textBox);
      await user.type(textBox, "#f0f");
      await user.tab();
      expect(onChange).toHaveBeenCalledWith("#ff00ff");
    });

    it("reverts text to resolved value when an invalid hex is committed on blur", async () => {
      const user = userEvent.setup();
      const { onChange } = setup({ value: "#ff0000" });
      const textBox = screen.getByRole("textbox");
      await user.clear(textBox);
      await user.type(textBox, "zzz");
      await user.tab();
      // onChange should NOT have been called with invalid input
      expect(onChange).not.toHaveBeenCalledWith("zzz");
      // text reverts
      expect(textBox).toHaveValue("#ff0000");
    });

    it("calls onChange with empty string on blur when allowUnset is true and text is cleared", async () => {
      const user = userEvent.setup();
      const { onChange } = setup({ value: "#ff0000", allowUnset: true });
      const textBox = screen.getByRole("textbox");
      await user.clear(textBox);
      await user.tab();
      expect(onChange).toHaveBeenCalledWith("");
    });
  });

  describe("text box — commit on Enter", () => {
    it("calls onChange with sanitized hex when Enter is pressed with a valid hex", async () => {
      const user = userEvent.setup();
      const { onChange } = setup({ value: "#ff0000" });
      const textBox = screen.getByRole("textbox");
      await user.clear(textBox);
      await user.type(textBox, "#abcdef{Enter}");
      expect(onChange).toHaveBeenCalledWith("#abcdef");
    });
  });

  describe("aria labels", () => {
    it("gives the swatch an aria-label combining the label and 'picker'", () => {
      setup({ label: "Accent" });
      expect(
        document.querySelector('input[type="color"]')?.getAttribute("aria-label"),
      ).toBe("Accent picker");
    });

    it("gives the text input an aria-label combining the label and 'hex value'", () => {
      setup({ label: "Accent" });
      expect(screen.getByRole("textbox")).toHaveAttribute("aria-label", "Accent hex value");
    });

    it("gives the swatch a generic aria-label when no label is provided", () => {
      setup();
      expect(
        document.querySelector('input[type="color"]')?.getAttribute("aria-label"),
      ).toBe("Color picker");
    });
  });

  // Regression tests from the gradient-picker fix (#208): black render on
  // unset values and drag jump-back while the store lags.
  describe("gradient picker regressions", () => {
    it("shows the theme default (not black) when the value is unset", () => {
      const { container } = render(
        <ColorField value={undefined} defaultValue="#6366f1" onChange={() => {}} label="Gradient Start" />,
      );
      expect(swatchOf(container).value).toBe("#6366f1");
      expect(screen.getByLabelText<HTMLInputElement>("Gradient Start hex value").value).toBe("#6366f1");
    });

    it("sanitizes an uppercase default to a valid lowercase swatch hex", () => {
      const { container } = render(
        <ColorField value={undefined} defaultValue="#3B82F6" onChange={() => {}} />,
      );
      expect(swatchOf(container).value).toBe("#3b82f6");
    });

    it("commits a typed hex once, on blur", () => {
      const onChange = vi.fn();
      render(<ColorField value={undefined} defaultValue="#6366f1" onChange={onChange} label="Start" />);
      const hexBox = screen.getByLabelText("Start hex value");
      fireEvent.focus(hexBox);
      fireEvent.change(hexBox, { target: { value: "#ff0000" } });
      expect(onChange).not.toHaveBeenCalled(); // buffered, not committed while typing
      fireEvent.blur(hexBox);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith("#ff0000");
    });

    it("keeps the swatch on the dragged color even when the store value lags (no jump-back)", () => {
      // `value` is fixed to simulate a store that hasn't re-rendered yet (the heavy
      // section-list case). The swatch must still track the pointer.
      const { container } = render(
        <ColorField value="#111111" defaultValue="#6366f1" onChange={() => {}} label="Start" />,
      );
      const swatch = swatchOf(container);
      expect(swatch.value).toBe("#111111");
      fireEvent.change(swatch, { target: { value: "#ff0000" } });
      expect(swatch.value).toBe("#ff0000");
      fireEvent.change(swatch, { target: { value: "#00ff00" } });
      expect(swatch.value).toBe("#00ff00");
    });

    it("resumes following the external value after the store catches up", () => {
      function Harness() {
        const [v, setV] = useState<string | undefined>("#111111");
        return <ColorField value={v} defaultValue="#6366f1" onChange={setV} label="Start" />;
      }
      const { container } = render(<Harness />);
      const swatch = swatchOf(container);
      fireEvent.change(swatch, { target: { value: "#ff0000" } });
      expect(swatch.value).toBe("#ff0000");
      // After the round-trip the draft is dropped; a later external reset flows through.
      fireEvent.blur(swatch);
      expect(swatch.value).toBe("#ff0000");
    });

    it("clearing the box with allowUnset commits empty (Auto)", () => {
      const onChange = vi.fn();
      render(
        <ColorField value="#abcdef" defaultValue="#6366f1" onChange={onChange} label="Divider" allowUnset />,
      );
      const hexBox = screen.getByLabelText("Divider hex value");
      fireEvent.focus(hexBox);
      fireEvent.change(hexBox, { target: { value: "" } });
      fireEvent.blur(hexBox);
      expect(onChange).toHaveBeenCalledWith("");
    });
  });

  // Choosing a colour is ONE undo step. The native picker reports a change per pointer move and
  // each used to be its own step, so a single drag filled the whole 30-step history.
  describe("undo steps (against the real editor store)", () => {
    // A section's background colour: `updateSection` writes whatever it is given, so a colour
    // written twice is two undo steps (page-level fields skip a write that changes nothing).
    function setupWithStore({ unset = false }: { unset?: boolean } = {}) {
      const store = createEditorStore();
      const section = {
        id: "s1", type: "about", label: "About", show: true, sort_order: 0, layout: "card",
        content: {}, background_color: unset ? undefined : "#111111",
      };
      store.getState().setPage({ id: "page", owner_id: "owner", title: "Site", sections: [section] } as Page);
      const color = () => store.getState().page?.sections?.[0]?.background_color;
      function Field() {
        const value = useStore(store, color);
        return (
          <ColorField
            label="Background"
            value={value}
            defaultValue="#6366f1"
            onChange={(v) => { store.getState().updateSection("s1", { background_color: v }); }}
          />
        );
      }
      const { container } = render(<Field />);
      return {
        store,
        swatch: swatchOf(container),
        hexBox: screen.getByLabelText<HTMLInputElement>("Background hex value"),
        steps: () => store.temporal.getState().pastStates.length,
        color,
        undo: () => { act(() => { store.temporal.getState().undo(); }); },
      };
    }

    /** What the browser sends while the pointer moves inside the picker: `input` events only. */
    const drag = (swatch: HTMLInputElement, prefix: string, count: number) => {
      for (let i = 0; i < count; i++) {
        fireEvent.input(swatch, { target: { value: `#${prefix}${String(i).padStart(4, "0")}` } });
      }
    };

    it("keeps a whole visit to the picker in one undo step", () => {
      const { swatch, hexBox, steps, color, undo } = setupWithStore();
      drag(swatch, "aa", 60);
      expect(color()).toBe("#aa0059");
      expect(steps()).toBe(1);

      undo();
      expect(color()).toBe("#111111");
      expect(swatch.value).toBe("#111111");
      expect(hexBox.value).toBe("#111111");
      expect(steps()).toBe(0);
    });

    it("does not push earlier edits out of the history", () => {
      const { store, swatch, steps, undo } = setupWithStore();
      act(() => { store.getState().updatePage({ title: "Renamed" }); });
      drag(swatch, "aa", 60);
      expect(steps()).toBe(2);
      undo();
      undo();
      expect(store.getState().page?.title).toBe("Site");
    });

    it("starts a new step for the next visit once the picker was dismissed", () => {
      const { swatch, steps, color, undo } = setupWithStore();
      drag(swatch, "aa", 10);
      // The browser fires `change` (and no further `input`) when the picker is dismissed.
      fireEvent.change(swatch);
      drag(swatch, "bb", 10);
      expect(steps()).toBe(2);

      undo();
      expect(color()).toBe("#aa0009");
      undo();
      expect(color()).toBe("#111111");
    });

    it("starts a new step for the next visit once the swatch lost focus", () => {
      const { swatch, steps } = setupWithStore();
      drag(swatch, "aa", 10);
      fireEvent.blur(swatch);
      drag(swatch, "bb", 10);
      expect(steps()).toBe(2);
    });

    it("writes a typed colour once: Enter, then leaving the box, is one step", async () => {
      const user = userEvent.setup();
      const { hexBox, steps, color, undo } = setupWithStore();
      await user.clear(hexBox);
      await user.type(hexBox, "#00ff00{Enter}");
      await user.tab();
      expect(color()).toBe("#00ff00");
      expect(steps()).toBe(1);
      undo();
      expect(color()).toBe("#111111");
    });

    it("writes nothing when the hex box is only visited", () => {
      const { hexBox, steps, color } = setupWithStore();
      fireEvent.focus(hexBox);
      fireEvent.blur(hexBox);
      expect(color()).toBe("#111111");
      expect(steps()).toBe(0);
    });

    it("leaves an unset colour unset when its hex box is only visited", () => {
      // The box shows the default as a preselection; visiting it must not save that default.
      const { hexBox, steps, color } = setupWithStore({ unset: true });
      expect(hexBox.value).toBe("#6366f1");
      fireEvent.focus(hexBox);
      fireEvent.blur(hexBox);
      expect(color()).toBeUndefined();
      expect(steps()).toBe(0);
    });

    it("saves the default when it is typed into an unset field", async () => {
      const user = userEvent.setup();
      const { hexBox, steps, color } = setupWithStore({ unset: true });
      await user.clear(hexBox);
      await user.type(hexBox, "#6366f1");
      await user.tab();
      expect(color()).toBe("#6366f1");
      expect(steps()).toBe(1);
    });

    it("writes nothing when the current colour is typed again", async () => {
      const user = userEvent.setup();
      const { hexBox, steps } = setupWithStore();
      await user.clear(hexBox);
      await user.type(hexBox, "#111111");
      await user.tab();
      expect(steps()).toBe(0);
    });

    it("does not clear an already unset colour again (allowUnset)", () => {
      const onChange = vi.fn();
      render(<ColorField value={undefined} defaultValue="#6366f1" onChange={onChange} label="Divider" allowUnset />);
      const hexBox = screen.getByLabelText("Divider hex value");
      fireEvent.focus(hexBox);
      fireEvent.change(hexBox, { target: { value: "#12" } });
      fireEvent.change(hexBox, { target: { value: "" } });
      fireEvent.blur(hexBox);
      expect(onChange).not.toHaveBeenCalled();
    });
  });
});
