import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ChromeSwitchRow } from "../ChromeSwitchRow";

describe("ChromeSwitchRow", () => {
  it("names the setting (the label carries the meaning; no On/Off word)", () => {
    render(<ChromeSwitchRow label="Bottom Shadow" checked={false} onChange={() => {}} />);
    // The setting name is always present (colour is never the only cue); the
    // restated "On/Off" word was dropped with the box (board 31a).
    expect(screen.getByText("Bottom Shadow")).toBeInTheDocument();
    expect(screen.queryByText("On")).not.toBeInTheDocument();
    expect(screen.queryByText("Off")).not.toBeInTheDocument();
  });

  it("renders a helper line wired to the switch via aria-describedby", () => {
    render(
      <ChromeSwitchRow label="Allow indexing" checked help="Let search engines show this page." onChange={() => {}} />,
    );
    const sw = screen.getByRole("switch", { name: "Allow indexing" });
    const descId = sw.getAttribute("aria-describedby");
    expect(descId).toBeTruthy();
    expect(screen.getByText("Let search engines show this page.")).toHaveAttribute("id", descId);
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
