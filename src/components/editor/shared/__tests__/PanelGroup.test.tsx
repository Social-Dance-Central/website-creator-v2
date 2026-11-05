import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PanelGroup } from "../PanelGroup";

describe("PanelGroup", () => {
  it("renders its summary in the collapsed header", () => {
    render(
      <PanelGroup id="colours" title="Colours" summary="21 fields · 3 overridden" open={false} onToggle={vi.fn()}>
        <div>body</div>
      </PanelGroup>,
    );
    expect(screen.getByText("21 fields · 3 overridden")).toBeInTheDocument();
  });

  it("omits the body when closed and shows it when open", () => {
    const { rerender } = render(
      <PanelGroup id="colours" title="Colours" summary="21 fields" open={false} onToggle={vi.fn()}>
        <div>the body</div>
      </PanelGroup>,
    );
    expect(screen.queryByText("the body")).not.toBeInTheDocument();
    rerender(
      <PanelGroup id="colours" title="Colours" summary="21 fields" open onToggle={vi.fn()}>
        <div>the body</div>
      </PanelGroup>,
    );
    expect(screen.getByText("the body")).toBeInTheDocument();
  });

  it("flips aria-expanded when toggled", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <PanelGroup id="colours" title="Colours" summary="21 fields" open={open} onToggle={() => { setOpen((o) => !o); }}>
          <div>body</div>
        </PanelGroup>
      );
    }
    render(<Harness />);
    const header = screen.getByRole("button", { name: /Colours/ });
    expect(header).toHaveAttribute("aria-expanded", "false");
    await user.click(header);
    expect(header).toHaveAttribute("aria-expanded", "true");
  });

  it("does NOT toggle open when the header switch is clicked", async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    const onChange = vi.fn();
    render(
      <PanelGroup
        id="colours"
        title="Language Switcher"
        summary="Flags · floating"
        open={false}
        onToggle={onToggle}
        toggle={{ checked: false, onChange, label: "Enable language switcher" }}
      >
        <div>body</div>
      </PanelGroup>,
    );
    await user.click(screen.getByRole("switch", { name: "Enable language switcher" }));
    expect(onChange).toHaveBeenCalled();
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("renders the danger left border for the danger tone", () => {
    const { container } = render(
      <PanelGroup id="colour-maintenance" title="Colour maintenance" summary="Care" tone="danger" open={false} onToggle={vi.fn()}>
        <div>body</div>
      </PanelGroup>,
    );
    const root = container.querySelector("[data-slot=panel-group]");
    expect(root?.className).toContain("border-l-chrome-danger");
  });

  it("disables (but does not hide) the body when a header toggle is off", () => {
    render(
      <PanelGroup
        id="colours"
        title="Language Switcher"
        summary="Off"
        open
        onToggle={vi.fn()}
        toggle={{ checked: false, onChange: vi.fn(), label: "Enable" }}
      >
        <div>switcher options</div>
      </PanelGroup>,
    );
    const body = screen.getByText("switcher options").closest("[data-slot=panel-group-body]");
    expect(body).toBeInTheDocument();
    expect(body).toHaveAttribute("aria-disabled", "true");
  });
});
