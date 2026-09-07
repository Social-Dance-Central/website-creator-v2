import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ChromeSlider } from "../ChromeSlider";

describe("ChromeSlider", () => {
  it("exposes a real slider with aria-valuetext (spoken unit)", () => {
    render(<ChromeSlider label="Overlay Opacity" value={50} onChange={() => {}} min={0} max={100} step={5} unit="%" />);
    const slider = screen.getByRole("slider");
    expect(slider).toHaveAttribute("aria-valuenow", "50");
    expect(slider).toHaveAttribute("aria-valuetext", "50 percent");
  });

  it("renders the visible value aria-hidden (it duplicates aria-valuetext)", () => {
    render(<ChromeSlider label="Overlay Opacity" value={50} onChange={() => {}} min={0} max={100} unit="%" />);
    const value = screen.getByText("50%");
    expect(value).toHaveAttribute("aria-hidden");
  });

  it("changes by step on arrow key", () => {
    const onChange = vi.fn();
    render(<ChromeSlider label="Blur" value={4} onChange={onChange} min={0} max={20} step={2} unit="px" />);
    const slider = screen.getByRole("slider");
    slider.focus();
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith(6);
  });

  it("at value 0 the knob is flush left (aria-valuenow 0, min bound)", () => {
    render(<ChromeSlider label="Background Blur" value={0} onChange={() => {}} min={0} max={20} unit="px" />);
    const slider = screen.getByRole("slider");
    expect(slider).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByText("0px")).toHaveAttribute("aria-hidden");
  });
});
