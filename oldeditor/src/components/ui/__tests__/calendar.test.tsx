import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { Calendar } from "../calendar";

describe("Calendar", () => {
  it("renders the calendar component", () => {
    const { container } = render(<Calendar />);
    // DayPicker v9 renders with role="grid" or table elements
    expect(container.querySelector("table, [role='grid']")).toBeTruthy();
  });

  it("renders with custom className", () => {
    const { container } = render(<Calendar className="custom-cal" />);
    expect(container.querySelector(".custom-cal")).toBeTruthy();
  });

  it("renders with showOutsideDays=false", () => {
    const { container } = render(<Calendar showOutsideDays={false} />);
    // Should still render the calendar structure
    expect(container.querySelector("table, [role='grid']")).toBeTruthy();
  });

  it("renders custom chevron icons for navigation", () => {
    const { container } = render(<Calendar />);
    // The calendar should render navigation buttons
    const buttons = container.querySelectorAll("button");
    expect(buttons.length).toBeGreaterThan(0);
  });

  it("renders with custom classNames override", () => {
    const { container } = render(
      <Calendar classNames={{ months: "my-custom-months" }} />
    );
    expect(container.querySelector(".my-custom-months")).toBeTruthy();
  });
});
