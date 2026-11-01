/**
 * ARCH-SCHED-15: `SectionRenderer` builds a section's schedule once per content
 * identity + plugin switches, not on every render, so the grid's own memos hold.
 */
import { describe, expect, it, vi } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { SectionRenderer } from "@/components/public/sections/SectionRenderer";
import { SECTION_TYPE } from "@/constants/section-types";
import * as model from "@/lib/public/schedule";
import type { EffectiveColors, Section, StyleSettings } from "@/types";

vi.mock("@/lib/public/schedule", async (importOriginal) => {
  const actual = await importOriginal<typeof model>();
  return { ...actual, scheduleFromContent: vi.fn(actual.scheduleFromContent), scheduleFromSections: vi.fn(actual.scheduleFromSections) };
});

const content = {
  days: [{ id: "sat", label: "Saturday" }],
  rooms: [{ id: "r1", name: "Room 1" }],
  sessions: [{ id: "s", dayId: "sat", title: "Styling", start: "16:15", roomId: "r1" }],
};

const sectionOf = (type: string, sectionContent: unknown) =>
  ({ id: `sec-${type}`, type, label: "x", show: true, layout: "default", background_type: "default", navigation_mode: "menu", content: sectionContent }) as unknown as Section;

describe("SectionRenderer schedule memoization", () => {
  it("rebuilds the schedule only when its content or a plugin switch changes", async () => {
    localStorage.setItem("schedule-tutorial-seen", "1");
    const schedule = sectionOf(SECTION_TYPE.SCHEDULE, content);
    const page = { id: "p1", app_mode: true, app_teams: true, sections: [schedule] };
    const props = (colors: object, p: object = page, s: Section = schedule) => ({
      section: s,
      page: p as never,
      effectiveColors: colors as EffectiveColors,
      styleSettings: {} as StyleSettings,
    });
    let view!: ReturnType<typeof render>;
    await act(async () => { view = render(<SectionRenderer {...props({})} />); });
    // The schedule section is a lazy chunk: its first import can outlast waitFor's 1 s default when the suite is busy.
    await waitFor(() => { expect(view.container.querySelector('[data-schedule-session="s"]')).not.toBeNull(); }, { timeout: 10_000 });
    const calls = () => vi.mocked(model.scheduleFromContent).mock.calls.length;
    const built = calls();
    // A parent re-render with new (equal) props: no rebuild.
    await act(async () => { view.rerender(<SectionRenderer {...props({ primary: "#000" })} />); });
    expect(calls()).toBe(built);
    // Teams & scores switched off: rebuilt without teams.
    await act(async () => { view.rerender(<SectionRenderer {...props({}, { ...page, app_teams: false })} />); });
    expect(calls()).toBe(built + 1);
    expect(vi.mocked(model.scheduleFromContent).mock.lastCall?.[1]).toMatchObject({ teams: false });
    // New content: rebuilt.
    const edited = { ...schedule, content: { ...content } } as Section;
    await act(async () => { view.rerender(<SectionRenderer {...props({}, { ...page, app_teams: false }, edited)} />); });
    expect(calls()).toBe(built + 2);
    view.unmount();
    localStorage.clear();
  });

  it("still renders a schedule section that has no content yet (empty state)", async () => {
    const bare = { ...sectionOf(SECTION_TYPE.SCHEDULE, undefined), content: undefined } as unknown as Section;
    const page = { id: "p1", app_mode: true, sections: [bare] };
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<SectionRenderer section={bare} page={page as never} effectiveColors={{} as EffectiveColors} styleSettings={{} as StyleSettings} />);
    });
    await waitFor(() => { expect(view.getByText("No schedule added yet")).toBeInTheDocument(); });
    view.unmount();
  });

  it("builds the page schedule once for a session list across re-renders", async () => {
    const list = sectionOf(SECTION_TYPE.SESSION_LIST, { entries: [{ id: "e", kind: "session", sessionId: "s" }] });
    const page = { id: "p1", app_mode: true, sections: [sectionOf(SECTION_TYPE.SCHEDULE, content), list] };
    vi.mocked(model.scheduleFromSections).mockClear();
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<SectionRenderer section={list} page={page as never} effectiveColors={{} as EffectiveColors} styleSettings={{} as StyleSettings} />);
    });
    await act(async () => {
      view.rerender(<SectionRenderer section={list} page={page as never} effectiveColors={{ primary: "#000" } as unknown as EffectiveColors} styleSettings={{} as StyleSettings} />);
    });
    expect(vi.mocked(model.scheduleFromSections)).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});
