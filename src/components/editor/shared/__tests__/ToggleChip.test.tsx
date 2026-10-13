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

  it("uses ariaLabel as the accessible name (and tooltip) when the visible label is abbreviated", () => {
    render(<ToggleChip label="L" ariaLabel="Monday" checked onChange={vi.fn()} />);
    const chip = screen.getByRole("button", { name: "Monday" });
    expect(chip).toHaveTextContent("L");
    expect(chip).toHaveAttribute("title", "Monday");
  });

  it("falls back to the visible label when no ariaLabel is given", () => {
    render(<ToggleChip label="Logo" checked onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Logo" })).not.toHaveAttribute("title");
  });

  it("fires onChange when clicked", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ToggleChip label="Dates" checked={false} onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "Dates" }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
