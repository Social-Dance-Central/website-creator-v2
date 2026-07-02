import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { ColorField } from "@/components/editor/shared/ColorField";

const swatchOf = (c: HTMLElement) => c.querySelector('input[type="color"]') as HTMLInputElement;

describe("ColorField", () => {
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
