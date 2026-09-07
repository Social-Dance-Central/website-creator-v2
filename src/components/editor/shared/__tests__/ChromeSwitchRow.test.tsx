import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ChromeSwitchRow } from "../ChromeSwitchRow";

describe("ChromeSwitchRow", () => {
  it("renders the On/Off state word (colour is never the only cue)", () => {
    const { rerender } = render(<ChromeSwitchRow label="Bottom Shadow" checked={false} onChange={() => {}} />);
    expect(screen.getByText("Off")).toBeInTheDocument();
    rerender(<ChromeSwitchRow label="Bottom Shadow" checked onChange={() => {}} />);
    expect(screen.getByText("On")).toBeInTheDocument();
  });

  it("is role=switch with aria-checked that flips", () => {
    const { rerender } = render(<ChromeSwitchRow label="Bottom Shadow" checked={false} onChange={() => {}} />);
    const sw = screen.getByRole("switch", { name: "Bottom Shadow" });
    expect(sw).toHaveAttribute("aria-checked", "false");
    rerender(<ChromeSwitchRow label="Bottom Shadow" checked onChange={() => {}} />);
    expect(screen.getByRole("switch", { name: "Bottom Shadow" })).toHaveAttribute("aria-checked", "true");
  });

  it("calls onChange when toggled", () => {
    const onChange = vi.fn();
    render(<ChromeSwitchRow label="Bottom Shadow" checked={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole("switch"));
    // base-ui calls onCheckedChange(checked, event) — assert the checked arg.
    expect(onChange).toHaveBeenCalled();
    expect(onChange.mock.calls[0]?.[0]).toBe(true);
  });
});
