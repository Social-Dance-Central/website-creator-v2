import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeBuenoFeed } from "@/dev/fixtures/class-schedule-demo";
import ClassScheduleEditor from "../ClassScheduleEditor";

const setup = (content: Record<string, unknown>) => {
  const onContentChange = vi.fn();
  render(<ClassScheduleEditor sectionId="c" content={content} onContentChange={onContentChange} />);
  return onContentChange;
};

afterEach(() => { vi.unstubAllGlobals(); });

describe("ClassScheduleEditor", () => {
  it("adds a class that continues the last one", () => {
    const onContentChange = setup({ classes: [{ id: "a", weekday: 3, start: "19:00", end: "20:00", title: "Salsa 1", venue: "Studio North" }] });
    fireEvent.click(screen.getByRole("button", { name: "Add class" }));
    const { classes } = onContentChange.mock.calls[0]?.[0] as { classes: Record<string, unknown>[] };
    expect(classes[1]).toMatchObject({ weekday: 3, start: "20:00", venue: "Studio North", title: "" });
  });

  it("edits one class without losing the others", () => {
    const onContentChange = setup({ classes: [{ id: "a", title: "One" }, { id: "b", title: "Two" }] });
    fireEvent.change(screen.getByLabelText("Class 2 name"), { target: { value: "Three" } });
    expect(onContentChange).toHaveBeenCalledWith({ classes: [{ id: "a", title: "One" }, { id: "b", title: "Three" }] });
  });

  it("confirms the Bueno school, and hides the typed classes", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(Response.json(fakeBuenoFeed("2026-12-07")))));
    setup({ class_source: "bueno", bueno_school_id: "https://www.bueno.nu/webshop/school/999/schedule" });
    expect(await screen.findByText("Connected to school 999. Classes in these two weeks: 6.", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add class" })).toBeNull();
  });

  it("says when the link is not a school or Bueno does not know it", async () => {
    setup({ class_source: "bueno", bueno_school_id: "https://example.com" });
    expect(screen.getByText("This is not a Bueno school link or number.")).toBeInTheDocument();
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 400 }))));
    setup({ class_source: "bueno", bueno_school_id: "12345" });
    expect(await screen.findByText(/did not answer for school 12345/, {}, { timeout: 3000 })).toBeInTheDocument();
  });
});
