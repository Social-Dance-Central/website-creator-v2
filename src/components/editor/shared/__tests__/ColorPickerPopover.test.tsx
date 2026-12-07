/**
 * ColorPickerPopover tests: the undo steps a colour choice leaves in the real editor store.
 *
 * The native picker and the hex box both write on every change (a change per pointer move, a
 * change per keystroke). One visit to either is one undo step; a preset click is its own step.
 */
import { describe, it, expect } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useStore } from "zustand";
import { createEditorStore } from "@/store/editor-store";
import { SWATCH_PRESET_COLORS } from "@/lib/editor/color-presets";
import type { Page } from "@/types";
import { ColorPickerPopover } from "../ColorPickerPopover";

/** A section title colour, wired the way `title-subtitle-group.tsx` wires it. */
async function setup() {
  const user = userEvent.setup();
  const store = createEditorStore();
  const section = {
    id: "s1", type: "about", label: "About", show: true, sort_order: 0, layout: "card", content: {},
  };
  store.getState().setPage({ id: "page", owner_id: "owner", title: "Site", sections: [section] } as Page);
  const color = () => store.getState().page?.sections?.[0]?.title_color;
  function Picker() {
    const value = useStore(store, color);
    return (
      <ColorPickerPopover
        label="Title color"
        value={value || undefined}
        defaultColor="#111827"
        onChange={(next) => { store.getState().updateSection("s1", { title_color: next }); }}
        onReset={() => { store.getState().updateSection("s1", { title_color: "" }); }}
      />
    );
  }
  render(<Picker />);
  const open = async () => {
    await user.click(screen.getByRole("button", { name: "Title color" }));
    return screen.findByLabelText<HTMLInputElement>("Title color picker");
  };
  return {
    user,
    open,
    color,
    steps: () => store.temporal.getState().pastStates.length,
    undo: () => { act(() => { store.temporal.getState().undo(); }); },
  };
}

/** What the browser sends while the pointer moves inside the picker: `input` events only. */
function drag(picker: HTMLInputElement, prefix: string, count: number) {
  for (let i = 0; i < count; i++) {
    fireEvent.input(picker, { target: { value: `#${prefix}${String(i).padStart(4, "0")}` } });
  }
}

describe("ColorPickerPopover undo steps", () => {
  it("keeps a whole visit to the native picker in one undo step", async () => {
    const { open, color, steps, undo } = await setup();
    const picker = await open();
    drag(picker, "aa", 60);
    expect(color()).toBe("#aa0059");
    expect(steps()).toBe(1);

    undo();
    expect(color()).toBeUndefined();
    expect(steps()).toBe(0);
  });

  it("starts a new step for the next visit once the picker was dismissed", async () => {
    const { open, color, steps, undo } = await setup();
    const picker = await open();
    drag(picker, "aa", 10);
    // The browser fires `change` (and no further `input`) when the picker is dismissed.
    fireEvent.change(picker);
    drag(picker, "bb", 10);
    expect(steps()).toBe(2);

    undo();
    expect(color()).toBe("#aa0009");
  });

  it("starts a new step after the popover was closed and opened again", async () => {
    const { user, open, steps } = await setup();
    drag(await open(), "aa", 10);
    await user.keyboard("{Escape}");
    await waitFor(() => { expect(screen.queryByLabelText("Title color picker")).not.toBeInTheDocument(); });
    drag(await open(), "bb", 10);
    expect(steps()).toBe(2);
  });

  it("keeps a typed hex in one undo step, and the next typing in another", async () => {
    const { user, open, color, steps, undo } = await setup();
    await open();
    const hexBox = screen.getByPlaceholderText<HTMLInputElement>("#000000");
    // Seven keystrokes, seven writes ("#", "#f", ...).
    await user.type(hexBox, "#ff0000", { initialSelectionStart: 0, initialSelectionEnd: hexBox.value.length });
    expect(color()).toBe("#ff0000");
    expect(steps()).toBe(1);

    await user.tab();
    await user.type(hexBox, "#00ff00", { initialSelectionStart: 0, initialSelectionEnd: hexBox.value.length });
    expect(color()).toBe("#00ff00");
    expect(steps()).toBe(2);

    undo();
    expect(color()).toBe("#ff0000");
    undo();
    expect(color()).toBeUndefined();
  });

  it("makes every preset click its own step", async () => {
    const { user, open, color, steps, undo } = await setup();
    await open();
    const [first, second] = SWATCH_PRESET_COLORS;
    await user.click(screen.getByRole("button", { name: `Set color ${String(first)}` }));
    await user.click(screen.getByRole("button", { name: `Set color ${String(second)}` }));
    expect(color()).toBe(second);
    expect(steps()).toBe(2);

    undo();
    expect(color()).toBe(first);
  });

  it("never merges a preset click into the picker visit before it", async () => {
    const { user, open, color, steps, undo } = await setup();
    const picker = await open();
    drag(picker, "aa", 10);
    await user.click(screen.getByRole("button", { name: `Set color ${String(SWATCH_PRESET_COLORS[0])}` }));
    expect(steps()).toBe(2);

    undo();
    expect(color()).toBe("#aa0009");
  });
});
