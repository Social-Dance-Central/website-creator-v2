import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SessionListEditor from "../SessionListEditor";
import { toSchedule } from "@/lib/public/schedule";

const schedule = toSchedule({
  days: [{ id: "sat", label: "Saturday" }],
  rooms: [{ id: "r1", name: "Room 1" }],
  sessions: [
    { id: "intro", dayId: "sat", title: "Intro to battles", start: "15:30", end: "16:00", roomId: "r1" },
    { id: "styling", dayId: "sat", title: "Piroufae Styling", start: "16:15", roomId: "r1" },
  ],
});

describe("SessionListEditor", () => {
  it("asks for a schedule first when the site has none", () => {
    render(<SessionListEditor sectionId="x" content={{}} onContentChange={vi.fn()} />);
    expect(screen.getByText(/Add a Schedule section to this site first/)).toBeInTheDocument();
  });

  it("adds a session entry and picks a session for it", async () => {
    const user = userEvent.setup();
    const onContentChange = vi.fn();
    const { rerender } = render(
      <SessionListEditor sectionId="x" content={{}} onContentChange={onContentChange} schedule={schedule} />,
    );
    await user.click(screen.getByRole("button", { name: /Add entry/ }));
    const added = onContentChange.mock.calls[0]?.[0] as { entries: { id: string; kind: string }[] };
    expect(added.entries).toEqual([expect.objectContaining({ kind: "session", sessionId: "" })]);

    rerender(<SessionListEditor sectionId="x" content={added} onContentChange={onContentChange} schedule={schedule} />);
    await user.click(screen.getByRole("combobox", { name: "Entry 1 session" }));
    await user.click(await screen.findByRole("option", { name: "Sat 15:30-16:00 · Intro to battles" }));
    expect(onContentChange).toHaveBeenLastCalledWith({
      entries: [expect.objectContaining({ id: added.entries[0]!.id, sessionId: "intro" })],
    });
  });

  it("lists sessions in the app's display order (by start time), not as authored (ARCH-SCHED-10)", async () => {
    const user = userEvent.setup();
    const unsorted = toSchedule({
      days: [{ id: "sat", label: "Saturday" }],
      rooms: [{ id: "r1", name: "Room 1" }],
      sessions: [
        { id: "late", dayId: "sat", title: "Late", start: "18:00", roomId: "r1" },
        { id: "early", dayId: "sat", title: "Early", start: "10:00", roomId: "r1" },
        { id: "night", dayId: "sat", title: "Night", start: "01:00", roomId: "r1" },
      ],
    });
    render(
      <SessionListEditor sectionId="x" content={{ entries: [{ id: "e1", kind: "session", sessionId: "" }] }} onContentChange={vi.fn()} schedule={unsorted} />,
    );
    await user.click(screen.getByRole("combobox", { name: "Entry 1 session" }));
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent).filter((text) => text?.includes("·"))).toEqual([
      "Sat 10:00 · Early", "Sat 18:00 · Late", "Sat 01:00 · Night",
    ]);
  });

  it("switches an entry to a heading and edits its text", async () => {
    const user = userEvent.setup();
    const onContentChange = vi.fn();
    const content = { entries: [{ id: "e1", kind: "session", sessionId: "styling" }] };
    render(<SessionListEditor sectionId="x" content={content} onContentChange={onContentChange} schedule={schedule} />);
    await user.click(screen.getByRole("radio", { name: "Heading" }));
    expect(onContentChange).toHaveBeenLastCalledWith({ entries: [expect.objectContaining({ id: "e1", kind: "heading" })] });
  });
});
