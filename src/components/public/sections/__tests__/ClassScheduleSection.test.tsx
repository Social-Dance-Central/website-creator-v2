import { act, type ReactElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { prerender } from "react-dom/static";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readBuenoSchedule } from "@shared/bueno-classes";
import { DEMO_SCHOOL_ID, fakeBuenoFeed } from "@/dev/fixtures/class-schedule-demo";
import { clearBuenoWeekCache } from "@/hooks/public/use-bueno-week";
import ClassScheduleSection from "../ClassScheduleSection";

const MONDAY = "2026-12-07";
const snapshot = {
  schoolId: DEMO_SCHOOL_ID, from: MONDAY, to: "2026-12-20", timeZone: "Europe/Amsterdam",
  classes: readBuenoSchedule(fakeBuenoFeed(MONDAY, 2), DEMO_SCHOOL_ID),
};
const bueno = (over: Record<string, unknown> = {}) =>
  <ClassScheduleSection sectionId="c" source="bueno" buenoSchool={DEMO_SCHOOL_ID} {...over} />;
const MANUAL = [
  { id: "a", weekday: 1, start: "19:00", end: "20:00", title: "Salsa 1", style: "Salsa", url: "https://example.com/a", description: "All about it" },
  { id: "b", weekday: 3, start: "19:00", title: "Bachata 1", style: "Bachata" },
];

/** Answers with the fake school's week, or with `status` when it is not 200. */
function stubBueno(status = 200, timeZone = "Europe/Amsterdam") {
  const mock = vi.fn((url: string) => {
    if (!url.includes("/schedule?")) return Promise.resolve(Response.json({ school: { timeZone } }));
    const from = (new URL(url).searchParams.get("startDateTime") ?? "").split("-").reverse().join("-");
    return Promise.resolve(status === 200 ? Response.json(fakeBuenoFeed(from)) : new Response("{}", { status }));
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

beforeEach(() => {
  clearBuenoWeekCache();
  // Wednesday 9 December 2026, 20:30 in Amsterdam.
  vi.useFakeTimers({ now: new Date("2026-12-09T19:30:00Z"), toFake: ["Date"] });
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("typed classes", () => {
  it("lists them by weekday without week buttons, dates or network", () => {
    const fetchMock = stubBueno();
    render(<ClassScheduleSection sectionId="c" classes={MANUAL} />);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Monday", "Wednesday"]);
    expect(screen.queryByRole("button", { name: "Next week" })).toBeNull();
    expect(screen.getByRole("link", { name: "Book: Salsa 1, Monday 19:00" })).toHaveAttribute("href", "https://example.com/a");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("opens a class's description", () => {
    render(<ClassScheduleSection sectionId="c" classes={MANUAL} />);
    const button = screen.getByRole("button", { name: "Salsa 1" });
    expect(screen.getByText("All about it")).not.toBeVisible();
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("All about it")).toBeVisible();
  });

  it("says the timetable is coming while there is nothing to show", () => {
    render(<ClassScheduleSection sectionId="c" />);
    expect(screen.getByText("The timetable will appear here.")).toBeInTheDocument();
  });
});

describe("Bueno classes", () => {
  it("shows this week, books on Bueno, and offers no booking for past or cancelled classes", async () => {
    stubBueno();
    render(bueno());
    expect(await screen.findByRole("heading", { name: "Monday 7 December" })).toBeInTheDocument();
    expect(screen.getByText("Week of 7 December")).toBeInTheDocument();
    // The school's time zone arrives with its own request.
    await waitFor(() => { expect(screen.getAllByRole("link", { name: /^Book:/ })).toHaveLength(2); });
    const links = screen.getAllByRole("link", { name: /^Book:/ });
    // Monday, Tuesday and the cancelled Wednesday class have none.
    expect(links.map((l) => l.getAttribute("aria-label"))).toEqual([
      "Book: Bachata Intermediate, Thursday 20:05", "Book: Friday social, Friday 21:00",
    ]);
    expect(links[0]?.getAttribute("href")).toMatch(/^https:\/\/www\.bueno\.nu\/webshop\/school\/999\/schedule-detail\/\d+$/);
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
  });

  it("steps to the next week and back, keeping the week in the address", async () => {
    const fetchMock = stubBueno();
    render(bueno());
    await screen.findByRole("heading", { name: "Monday 7 December" });
    expect(screen.getByRole("button", { name: "Previous week" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(await screen.findByRole("heading", { name: "Monday 14 December" })).toBeInTheDocument();
    expect(window.location.search).toBe("?week=2026-12-14");
    fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
    expect(await screen.findByRole("heading", { name: "Monday 7 December" })).toBeInTheDocument();
    expect(window.location.search).toBe("");
    expect(fetchMock.mock.calls.filter(([url]) => url.includes("/schedule?"))).toHaveLength(2);
  });

  it("opens a shared link's filters and week, and clears the filters", async () => {
    stubBueno();
    window.history.replaceState(null, "", "/?style=Bachata&week=2026-12-14&utm=x");
    render(bueno());
    await screen.findByRole("heading", { name: "Monday 14 December" });
    const day = screen.getByRole("region", { name: "Monday 14 December" });
    expect(within(day).getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(within(day).getAllByRole("listitem")).toHaveLength(2);
    expect(new URLSearchParams(window.location.search).get("utm")).toBe("x");
    expect(new URLSearchParams(window.location.search).get("style")).toBeNull();
  });

  it("opens this week for a link to a past week or one that is not a Monday", async () => {
    stubBueno();
    window.history.replaceState(null, "", "/?week=2026-11-30");
    render(bueno());
    expect(await screen.findByText("Week of 7 December")).toBeInTheDocument();
  });

  it("keeps Book until the school's own clock says a class has started", async () => {
    vi.setSystemTime(new Date("2026-12-08T00:30:00Z")); // 19:30 Monday in New York, 01:30 Tuesday in Amsterdam
    stubBueno(200, "America/New_York");
    const { unmount } = render(bueno());
    await screen.findByRole("heading", { name: "Monday 7 December" });
    await waitFor(() => { expect(screen.queryByRole("link", { name: "Book: Salsa Beginners, Monday 19:00" })).toBeNull(); });
    expect(screen.getByRole("link", { name: "Book: Bachata Improvers, Monday 20:05" })).toBeInTheDocument();
    unmount();
    clearBuenoWeekCache();
    stubBueno(200, "not a zone");
    render(bueno());
    expect(await screen.findByRole("link", { name: "Book: Salsa Beginners, Monday 19:00" })).toBeInTheDocument();
  });

  it("reads and writes only its own names when it is the page's second timetable", async () => {
    stubBueno();
    window.history.replaceState(null, "", "/?style=Salsa&2.style=Bachata&2.week=2026-12-14");
    render(bueno({ paramPrefix: "2." }));
    await screen.findByRole("heading", { name: "Monday 14 December" });
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(window.location.search).toBe("?style=Salsa&2.week=2026-12-14");
  });

  it("never touches the address in the editor preview", async () => {
    stubBueno();
    window.history.replaceState(null, "", "/editor?style=Bachata");
    render(bueno({ isPreview: true }));
    await screen.findByRole("heading", { name: "Monday 7 December" });
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(window.location.search).toBe("?style=Bachata");
  });

  it("keeps the baked week when Bueno is down, and links to Bueno for a week it does not have", async () => {
    const fetchMock = stubBueno(503);
    render(bueno({ snapshot }));
    await waitFor(() => { expect(fetchMock).toHaveBeenCalled(); });
    expect(screen.getByRole("heading", { name: "Monday 7 December" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(await screen.findByRole("heading", { name: "Monday 14 December" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(await screen.findByText("The timetable could not be loaded.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the timetable on Bueno" })).toHaveAttribute("href", "https://www.bueno.nu/webshop/school/999/schedule");
  });
});

describe("prerender", () => {
  const toHtml = async (el: ReactElement) => {
    const { prelude } = await prerender(el);
    return await new Response(prelude as unknown as BodyInit).text();
  };

  it("has the baked classes in the HTML and hydrates cleanly weeks later", async () => {
    stubBueno();
    const html = await toHtml(bueno({ snapshot }));
    expect(html).toContain("Salsa Beginners");
    expect(html).toContain("Monday 7 December");
    vi.setSystemTime(new Date("2027-02-03T12:00:00Z"));
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    const recovered = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    act(() => { root = hydrateRoot(container, bueno({ snapshot }), { onRecoverableError: recovered }); });
    await waitFor(() => { expect(container.textContent).toContain("Monday 1 February"); });
    expect(recovered).not.toHaveBeenCalled();
    act(() => { root?.unmount(); });
    container.remove();
  });
});
