/**
 * Golden (characterization) test of the app's schedule grid, rendered through the
 * real `SectionRenderer` wiring (content → schedule model → grid): the whole
 * `[data-schedule]` DOM — every `data-schedule-*` attribute, padding, start label,
 * track header, card colour and team styling — for each day of a rich festival
 * fixture, with Teams & scores and My schedule on and off, and with a level filter.
 * Written before the schedule-model refactor (audit ARCH-SCHED-3/4/6) so the
 * refactor can prove it changed nothing; update the snapshot only for an intended
 * visual change.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SectionRenderer } from "@/components/public/sections/SectionRenderer";
import { SECTION_TYPE } from "@/constants/section-types";
import { FESTIVAL_SCHEDULE_CONTENT } from "@/test/fixtures/festival-schedule";
import type { EffectiveColors, Section, StyleSettings } from "@/types";

beforeAll(() => {
  // A fixed "today" outside the festival: the grid opens on the first day.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
});

// Per test: the shared setup clears Web Storage before every test.
beforeEach(() => {
  localStorage.setItem("schedule-tutorial-seen", "1");
});

afterAll(() => {
  vi.useRealTimers();
  localStorage.clear();
});

const section = {
  id: "sched",
  type: SECTION_TYPE.SCHEDULE,
  label: "Schedule",
  show: true,
  layout: "default",
  background_type: "default",
  navigation_mode: "menu",
  content: FESTIVAL_SCHEDULE_CONTENT,
} as unknown as Section;

async function renderGrid(pageExtra: Record<string, unknown>) {
  const page = { id: "p1", app_mode: true, logo: "https://cdn.test/page-logo.png", ...pageExtra, sections: [section] };
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <SectionRenderer
        section={section}
        page={page as never}
        effectiveColors={{} as EffectiveColors}
        styleSettings={{} as StyleSettings}
      />,
    );
  });
  // The schedule section is a lazy chunk: its first import can outlast waitFor's 1 s default when the suite is busy.
  await waitFor(() => {
    expect(result.container.querySelector("[data-schedule]")).not.toBeNull();
  }, { timeout: 10_000 });
  return result;
}

const gridHtml = (container: HTMLElement) => {
  const root = container.querySelector("[data-schedule]");
  if (!root) throw new Error("no schedule rendered");
  return root.outerHTML;
};

const FLAGS = [
  { name: "teams on, my schedule on", page: { app_teams: true } },
  { name: "teams off, my schedule on", page: {} },
  { name: "teams on, my schedule off", page: { app_teams: true, app_my_schedule: false } },
];

describe("schedule grid golden (SectionRenderer → ScheduleSection)", () => {
  for (const flags of FLAGS) {
    it(`renders every day unchanged — ${flags.name}`, async () => {
      const user = userEvent.setup();
      const view = await renderGrid(flags.page);
      const days: Record<string, string> = { Friday: gridHtml(view.container) };
      for (const label of ["Saturday", "Sunday"]) {
        await user.click(view.getByRole("tab", { name: (accessibleName) => accessibleName.startsWith(label) }));
        days[label] = gridHtml(view.container);
      }
      expect(days).toMatchSnapshot();
      view.unmount();
    });
  }

  it("renders a filtered day unchanged", async () => {
    const user = userEvent.setup();
    const view = await renderGrid({ app_teams: true });
    // Opened from the keyboard: a pointer press-and-release can close the popup again in jsdom.
    act(() => { view.getByRole("combobox", { name: /Level/ }).focus(); });
    await user.keyboard("{Enter}");
    await user.click(view.getByRole("option", { name: "Open level" }));
    expect(gridHtml(view.container)).toMatchSnapshot();
    view.unmount();
  });
});
