import { describe, it, expect, vi } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { TimeZoneField } from "../TimeZoneField";
import { activateEditorLocale } from "@/i18n/i18n";

describe("TimeZoneField", () => {
  it("offers every IANA zone and commits only real zone names (or clearing)", () => {
    const onChange = vi.fn();
    const { container } = render(<TimeZoneField value={undefined} onChange={onChange} />);
    expect(container.querySelectorAll("datalist option").length).toBeGreaterThanOrEqual(Intl.supportedValuesOf("timeZone").length);
    expect(screen.getByText(/bookmark reminders are off/)).toBeInTheDocument();

    const input = screen.getByLabelText("Festival time zone");
    fireEvent.change(input, { target: { value: "Europe/Mad" } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/Pick a time zone from the list/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "Europe/Madrid" } });
    expect(onChange).toHaveBeenLastCalledWith("Europe/Madrid");
    fireEvent.change(input, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("accepts free text the export validates (UTC, any zone isValidTimeZone knows) and still rejects junk (APP-CONSIST-12)", () => {
    const onChange = vi.fn();
    const { container } = render(<TimeZoneField value={undefined} onChange={onChange} />);
    // "UTC" is not in Intl.supportedValuesOf but is a valid zone for the reminder scheduler.
    expect(Array.from(container.querySelectorAll("datalist option")).some((o) => o.getAttribute("value") === "UTC")).toBe(true);
    const input = screen.getByLabelText("Festival time zone");
    fireEvent.change(input, { target: { value: "UTC" } });
    expect(onChange).toHaveBeenLastCalledWith("UTC");
    expect(screen.queryByText(/Pick a time zone from the list/)).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: "America/Argentina/Buenos_Aires" } });
    expect(onChange).toHaveBeenLastCalledWith("America/Argentina/Buenos_Aires");
    onChange.mockClear();
    fireEvent.change(input, { target: { value: "Mars/Olympus_Mons" } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/Pick a time zone from the list/)).toBeInTheDocument();
  });

  it("shows the browser's zone as the placeholder", () => {
    render(<TimeZoneField value={undefined} onChange={vi.fn()} />);
    expect(screen.getByLabelText("Festival time zone")).toHaveAttribute(
      "placeholder",
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
  });

  it("is a labelled combobox described by its help text", () => {
    render(<TimeZoneField value={undefined} onChange={vi.fn()} />);
    const input = screen.getByRole("combobox", { name: "Festival time zone" });
    expect(input).toHaveAccessibleDescription(/bookmark reminders are off/);
  });

  it("re-renders its label and help when the editor language changes", async () => {
    render(<TimeZoneField value={undefined} onChange={vi.fn()} />);
    try {
      await act(async () => { await activateEditorLocale("es"); });
      expect(screen.getByRole("combobox", { name: "Zona horaria del festival" })).toBeInTheDocument();
      expect(screen.queryByText(/bookmark reminders are off/)).not.toBeInTheDocument();
    } finally {
      await act(async () => { await activateEditorLocale("en"); });
    }
  });
});
