import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FileText } from "lucide-react";
import { ObjectRow } from "../ObjectRow";

describe("ObjectRow", () => {
  it("reorders with ⌘↑ / ⌘↓ when focused", async () => {
    const user = userEvent.setup();
    const onMoveUp = vi.fn();
    const onMoveDown = vi.fn();
    render(
      <ObjectRow icon={FileText} title="About" meta="Section" onMoveUp={onMoveUp} onMoveDown={onMoveDown} />,
    );
    const row = screen.getByRole("button", { name: /About/ });
    row.focus();
    await user.keyboard("{Meta>}{ArrowUp}{/Meta}");
    expect(onMoveUp).toHaveBeenCalledTimes(1);
    await user.keyboard("{Meta>}{ArrowDown}{/Meta}");
    expect(onMoveDown).toHaveBeenCalledTimes(1);
  });

  it("shows an OFF badge for hidden objects without fading them", () => {
    const { container } = render(
      <ObjectRow icon={FileText} title="Hidden section" meta="Section" off />,
    );
    expect(screen.getByText("OFF")).toBeInTheDocument();
    const row = container.querySelector("[data-slot=object-row]");
    expect(row?.className).not.toContain("opacity-60");
    expect(row?.className).not.toContain("opacity-50");
  });

  it("selection uses the four-cue treatment (surface + line + mark + aria-current), never a fill", () => {
    const { container } = render(
      <ObjectRow icon={FileText} title="Selected" meta="Section" selected />,
    );
    const row = container.querySelector("[data-slot=object-row]");
    expect(row?.getAttribute("aria-current")).toBe("true");
    expect(row?.className).toContain("bg-chrome-surface-2");
    expect(row?.className).toContain("border-chrome-line-strong");
    // 3px brand mark-v left edge is a dedicated absolute strip, not a fill.
    expect(row?.querySelector(".chrome-mark-v")).not.toBeNull();
    expect(row?.className).not.toContain("bg-chrome-accent ");
  });

  it("fires onSelect on click", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<ObjectRow icon={FileText} title="Clickable" onSelect={onSelect} />);
    await user.click(screen.getByRole("button", { name: /Clickable/ }));
    expect(onSelect).toHaveBeenCalled();
  });
});
