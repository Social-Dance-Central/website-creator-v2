import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToggleChip } from "../ToggleChip";

describe("ToggleChip", () => {
  it("reflects on/off via aria-pressed (not colour alone)", () => {
    const { rerender } = render(<ToggleChip label="Logo" checked={false} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Logo" })).toHaveAttribute("aria-pressed", "false");
    rerender(<ToggleChip label="Logo" checked onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Logo" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows a check icon only when checked (a non-colour state cue)", () => {
    const { container, rerender } = render(
      <ToggleChip label="Title" checked={false} onChange={vi.fn()} />,
    );
    expect(container.querySelector("svg")).toBeNull();
    rerender(<ToggleChip label="Title" checked onChange={vi.fn()} />);
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("fires onChange when clicked", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ToggleChip label="Dates" checked={false} onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "Dates" }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
