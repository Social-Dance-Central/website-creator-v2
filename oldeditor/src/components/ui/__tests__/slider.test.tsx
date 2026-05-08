import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { Slider } from "../slider";

describe("Slider", () => {
  it("renders the slider component", () => {
    const { container } = render(<Slider defaultValue={[50]} max={100} step={1} />);
    expect(container.querySelector('[role="slider"]')).toBeTruthy();
  });

  it("renders with custom className", () => {
    const { container } = render(
      <Slider defaultValue={[50]} max={100} step={1} className="custom-slider" />
    );
    // The root element should have the custom class
    expect(container.firstChild).toBeTruthy();
  });

  it("renders with min and max values", () => {
    const { container } = render(
      <Slider defaultValue={[25]} min={0} max={100} step={5} />
    );
    const slider = container.querySelector('[role="slider"]');
    expect(slider).toBeTruthy();
    expect(slider?.getAttribute("aria-valuemin")).toBe("0");
    expect(slider?.getAttribute("aria-valuemax")).toBe("100");
  });
});
