/**
 * FocalPointPicker interaction: pointer drag maps client coordinates to a clamped 0-1 focal,
 * keyboard nudges (small / large / Home / End) clamp at the edges, and a disabled picker
 * (no image) never reports a change.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { FocalPointPicker } from "../FocalPointPicker";

const IMG = "https://media.example.com/a.jpg";

function mount(props: Partial<React.ComponentProps<typeof FocalPointPicker>> = {}) {
  const onChange = vi.fn();
  render(<FocalPointPicker image={IMG} onChange={onChange} {...props} />);
  const surface = screen.getByRole("application");
  // A 200x100 surface at (10, 20) in the viewport.
  surface.getBoundingClientRect = () => ({ left: 10, top: 20, width: 200, height: 100, right: 210, bottom: 120, x: 10, y: 20, toJSON: () => ({}) });
  Object.assign(surface, {
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
    hasPointerCapture: vi.fn(() => true),
  });
  return { onChange, surface };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("pointer", () => {
  it("sets the focal from the pressed position and captures the pointer", () => {
    const { onChange, surface } = mount();
    fireEvent.pointerDown(surface, { clientX: 110, clientY: 70, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith({ x: 0.5, y: 0.5 });
    expect((surface as unknown as { setPointerCapture: ReturnType<typeof vi.fn> }).setPointerCapture).toHaveBeenCalledWith(1);
  });

  it("follows the pointer while dragging, clamps outside the surface, and stops after release", () => {
    const { onChange, surface } = mount();
    fireEvent.pointerDown(surface, { clientX: 10, clientY: 20, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith({ x: 0, y: 0 });
    fireEvent.pointerMove(surface, { clientX: 60, clientY: 45, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith({ x: 0.25, y: 0.25 });
    fireEvent.pointerMove(surface, { clientX: 999, clientY: -50, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith({ x: 1, y: 0 });

    fireEvent.pointerUp(surface, { pointerId: 1 });
    expect((surface as unknown as { releasePointerCapture: ReturnType<typeof vi.fn> }).releasePointerCapture).toHaveBeenCalledWith(1);
    onChange.mockClear();
    fireEvent.pointerMove(surface, { clientX: 100, clientY: 60, pointerId: 1 });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("ignores moves that never started with a press", () => {
    const { onChange, surface } = mount();
    fireEvent.pointerMove(surface, { clientX: 100, clientY: 60 });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("ignores a zero-size surface", () => {
    const { onChange, surface } = mount();
    surface.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) });
    fireEvent.pointerDown(surface, { clientX: 5, clientY: 5, pointerId: 1 });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("does nothing without an image", () => {
    const onChange = vi.fn();
    render(<FocalPointPicker onChange={onChange} />);
    const surface = screen.getByRole("application");
    fireEvent.pointerDown(surface, { clientX: 5, clientY: 5, pointerId: 1 });
    fireEvent.keyDown(surface, { key: "ArrowLeft" });
    expect(onChange).not.toHaveBeenCalled();
    expect(surface).toHaveAttribute("tabindex", "-1");
  });
});

describe("keyboard", () => {
  it.each([
    ["ArrowLeft", {}, { x: 0.48, y: 0.5 }],
    ["ArrowRight", { shiftKey: true }, { x: 0.6, y: 0.5 }],
    ["ArrowUp", {}, { x: 0.5, y: 0.48 }],
    ["ArrowDown", { shiftKey: true }, { x: 0.5, y: 0.6 }],
    ["Home", {}, { x: 0, y: 0 }],
    ["End", {}, { x: 1, y: 1 }],
  ])("%s %j nudges to %j", (key, modifiers, expected) => {
    const { onChange, surface } = mount({ value: { x: 0.5, y: 0.5 } });
    fireEvent.keyDown(surface, { key, ...modifiers });
    expect(onChange).toHaveBeenCalledTimes(1);
    const got = onChange.mock.calls[0]?.[0] as { x: number; y: number };
    expect(got.x).toBeCloseTo(expected.x, 5);
    expect(got.y).toBeCloseTo(expected.y, 5);
  });

  it("clamps at the edges and ignores unrelated keys", () => {
    const { onChange, surface } = mount({ value: { x: 0, y: 1 } });
    fireEvent.keyDown(surface, { key: "ArrowLeft" });
    expect(onChange).toHaveBeenLastCalledWith({ x: 0, y: 1 });
    fireEvent.keyDown(surface, { key: "ArrowDown" });
    expect(onChange).toHaveBeenLastCalledWith({ x: 0, y: 1 });
    onChange.mockClear();
    fireEvent.keyDown(surface, { key: "a" });
    expect(onChange).not.toHaveBeenCalled();
  });
});
