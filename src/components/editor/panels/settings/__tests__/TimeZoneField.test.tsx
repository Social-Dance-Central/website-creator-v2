import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TimeZoneField } from "../TimeZoneField";

describe("TimeZoneField", () => {
  it("offers every IANA zone and commits only real zone names (or clearing)", () => {
    const onChange = vi.fn();
    const { container } = render(<TimeZoneField value={undefined} onChange={onChange} />);
    expect(container.querySelectorAll("datalist option").length).toBe(Intl.supportedValuesOf("timeZone").length);
    expect(screen.getByText(/Bookmark reminders need the festival's time zone/)).toBeInTheDocument();

    const input = screen.getByLabelText("Festival time zone");
    fireEvent.change(input, { target: { value: "Europe/Mad" } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/Pick a time zone from the list/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "Europe/Madrid" } });
    expect(onChange).toHaveBeenLastCalledWith("Europe/Madrid");
    fireEvent.change(input, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("shows the browser's zone as the placeholder", () => {
    render(<TimeZoneField value={undefined} onChange={vi.fn()} />);
    expect(screen.getByLabelText("Festival time zone")).toHaveAttribute(
      "placeholder",
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
  });
});
