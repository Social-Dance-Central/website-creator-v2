import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { FocalPointPicker } from "@/components/editor/shared/FocalPointPicker";

const IMG = "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg";

describe("FocalPointPicker", () => {
  it("previews the image cropped at the current focal (object-position)", () => {
    const { container } = render(
      <FocalPointPicker image={IMG} value={{ x: 0.25, y: 0.1 }} onChange={() => {}} />,
    );
    const img = container.querySelector("img");
    expect(img?.getAttribute("src")).toBe(IMG);
    expect(img?.style.objectPosition).toBe("25% 10%");
  });

  it("defaults the marker to center when no focal is set", () => {
    const { getByLabelText } = render(
      <FocalPointPicker image={IMG} onChange={() => {}} />,
    );
    // The surface's aria-label announces the current position.
    expect(getByLabelText(/50% from left, 50% from top/)).toBeTruthy();
  });

  it("nudges the focal with the arrow keys", () => {
    const onChange = vi.fn();
    const { getByRole } = render(
      <FocalPointPicker image={IMG} value={{ x: 0.5, y: 0.5 }} onChange={onChange} />,
    );
    fireEvent.keyDown(getByRole("application"), { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith({ x: 0.52, y: 0.5 });
  });

  it("is disabled with a hint when no image is set", () => {
    const { getByText, getByRole } = render(<FocalPointPicker onChange={() => {}} />);
    expect(getByText(/Add an image to set its focus point/)).toBeTruthy();
    expect(getByRole("application").getAttribute("aria-disabled")).toBe("true");
  });
});
