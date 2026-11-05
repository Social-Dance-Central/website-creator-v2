import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Palette } from "lucide-react";
import { PanelCallout } from "../PanelCallout";

describe("PanelCallout", () => {
  it("renders a tinted warn box with the default alert icon and ink-coloured body", () => {
    const { container } = render(<PanelCallout>Heads up</PanelCallout>);
    const box = container.firstElementChild;
    expect(box).toHaveClass("border-chrome-warn", "bg-chrome-warn-bg", "text-chrome-ink");
    expect(container.querySelector("svg")).not.toBeNull();
    expect(screen.getByText("Heads up")).toBeInTheDocument();
  });

  it("has no role unless the caller asks for one", () => {
    const { rerender } = render(<PanelCallout>Static</PanelCallout>);
    expect(screen.queryByRole("alert")).toBeNull();
    rerender(<PanelCallout role="alert">Dynamic</PanelCallout>);
    expect(screen.getByRole("alert")).toHaveTextContent("Dynamic");
  });

  it("supports the danger and info tones", () => {
    const { container, rerender } = render(<PanelCallout tone="danger">x</PanelCallout>);
    expect(container.firstElementChild).toHaveClass("border-chrome-danger", "bg-chrome-danger-bg");
    rerender(<PanelCallout tone="info">x</PanelCallout>);
    expect(container.firstElementChild).toHaveClass("border-chrome-accent", "bg-chrome-accent-bg");
  });

  it("omits the icon with icon={false} and takes a custom one", () => {
    const { container, rerender } = render(<PanelCallout icon={false}>x</PanelCallout>);
    expect(container.querySelector("svg")).toBeNull();
    rerender(<PanelCallout icon={Palette}>x</PanelCallout>);
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("puts a lead line above the body", () => {
    render(
      <PanelCallout lead="Copy the key now">
        <span>details</span>
      </PanelCallout>,
    );
    expect(screen.getByText("Copy the key now")).toHaveClass("font-semibold");
    expect(screen.getByText("details")).toBeInTheDocument();
  });
});
