import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OrganizerApi, PollTally } from "@/lib/public/organizer-api";
import { StatsPanel } from "../StatsPanel";

function apiWith(tallies: PollTally[]): OrganizerApi {
  return { pollResults: vi.fn().mockResolvedValue(tallies) } as unknown as OrganizerApi;
}

describe("StatsPanel poll results", () => {
  it("groups live tallies by poll and shows readable option labels", async () => {
    const api = apiWith([
      { pollId: "name-the-wise-one", optionId: "owly", votes: 12 },
      { pollId: "name-the-wise-one", optionId: "nightwing", votes: 3 },
      { pollId: "name-the-racoon", optionId: "rooney-raccooney", votes: 9 },
    ]);
    render(<StatsPanel attendees={[]} tickets={new Map()} api={api} />);

    expect(await screen.findByText("Poll results")).toBeInTheDocument();
    expect(screen.getByText("Name The Wise One")).toBeInTheDocument();
    expect(screen.getByText("Owly")).toBeInTheDocument();
    expect(screen.getByText("Rooney Raccooney")).toBeInTheDocument();
    // Highest-voted option is listed first within its poll.
    const wiseOptions = screen.getAllByText(/Owly|Nightwing/).map((n) => n.textContent);
    expect(wiseOptions).toEqual(["Owly", "Nightwing"]);
  });

  it("shows no poll section when there are no votes", () => {
    render(<StatsPanel attendees={[]} tickets={new Map()} api={apiWith([])} />);
    expect(screen.queryByTestId("poll-results")).not.toBeInTheDocument();
  });

  it("renders without an api (older project / no backend)", () => {
    render(<StatsPanel attendees={[]} tickets={new Map()} />);
    expect(screen.getByTestId("stats-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("poll-results")).not.toBeInTheDocument();
  });

  it("lists free-text answers per question, anonymously, and leaves them out of the tallies", async () => {
    const api = {
      pollResults: vi.fn().mockResolvedValue([
        { pollId: "feedback", optionId: "text", votes: 2 },
        { pollId: "quiz", optionId: "y2020", votes: 4 },
      ]),
      pollTextAnswers: vi.fn().mockResolvedValue([{ pollId: "feedback", answers: ["More zouk", "Great DJ"] }]),
    } as unknown as OrganizerApi;
    render(<StatsPanel attendees={[]} tickets={new Map()} api={api} />);
    expect(await screen.findByText("Free-text answers")).toBeInTheDocument();
    expect(screen.getByText("Feedback · 2")).toBeInTheDocument();
    expect(screen.getByText("More zouk")).toBeInTheDocument();
    expect(screen.getByText("Great DJ")).toBeInTheDocument();
    // The free-text question's single "text" bucket is not repeated as a tally.
    expect(screen.queryByText("Text")).not.toBeInTheDocument();
    expect(screen.getByText("Y2020")).toBeInTheDocument();
  });

  it("shows each survey's team points, N/A-free averages and NPS", async () => {
    const definition = {
      steps: [{
        id: "s",
        title: "Overall",
        questions: [
          { id: "overall", type: "rating", label: "Overall experience" },
          { id: "nps", type: "nps", label: "Recommend us?" },
          { id: "aspects", type: "matrix", label: "Aspects", allow_na: true, items: [{ id: "music", label: "Music selection" }] },
        ],
      }],
    };
    const api = {
      pollResults: vi.fn().mockResolvedValue([]),
      pollTextAnswers: vi.fn().mockResolvedValue([]),
      surveyReport: vi.fn().mockResolvedValue([{
        surveyId: "bb26", title: "Bachata Beyond 2026 feedback", points: 1, open: true, definition, submissions: 3, counted: 3,
        teams: [{ team: "Eledancers", submissions: 2, points: 2 }, { team: null, submissions: 1, points: 1 }],
        responses: [
          { overall: 5, nps: 10, aspects: { music: 4 } },
          { overall: 4, nps: 9, aspects: { music: "na" } },
          { overall: 3, nps: 3, aspects: { music: 2 } },
        ],
        responsesTotal: 3, truncated: false,
      }]),
    } as unknown as OrganizerApi;
    render(<StatsPanel attendees={[]} tickets={new Map()} api={api} />);
    expect(await screen.findByText("Bachata Beyond 2026 feedback")).toBeInTheDocument();
    expect(screen.getByText("3 responses")).toBeInTheDocument();
    expect(screen.getByText("Eledancers")).toBeInTheDocument();
    expect(screen.getByText("No team")).toBeInTheDocument();
    expect(screen.getByText("avg 4.0 · 3 answers")).toBeInTheDocument();
    expect(screen.getByText("NPS 33 · 3 answers")).toBeInTheDocument();
    // Music: (4 + 2) / 2 with the N/A left out.
    expect(screen.getByText("3.0")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download CSV" })).toBeEnabled();
  });

  it("says the stats and CSV cover the latest answers when the report is truncated (schema 42)", async () => {
    const api = {
      surveyReport: vi.fn().mockResolvedValue([{
        surveyId: "big", title: "Big survey", points: 1, open: true, definition: { steps: [] }, submissions: 4200, counted: 10,
        teams: [], responses: Array.from({ length: 1000 }, () => ({ overall: 4 })), responsesTotal: 4200, truncated: true,
      }]),
    } as unknown as OrganizerApi;
    render(<StatsPanel attendees={[]} tickets={new Map()} api={api} />);
    expect(await screen.findByText("4200 responses")).toBeInTheDocument();
    expect(screen.getByTestId("survey-truncated-big")).toHaveTextContent("Stats and CSV: latest 1000 of 4200");

    // The downloaded CSV says so in its name too. jsdom has no object URLs: stub them for this
    // click only, and run the delayed revoke before putting them back.
    const own = (key: "createObjectURL" | "revokeObjectURL") => Object.getOwnPropertyDescriptor(URL, key);
    const saved = { createObjectURL: own("createObjectURL"), revokeObjectURL: own("revokeObjectURL") };
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    URL.createObjectURL = vi.fn(() => "blob:survey");
    URL.revokeObjectURL = vi.fn();
    vi.useFakeTimers();
    try {
      screen.getByRole("button", { name: "Download CSV" }).click();
      vi.runAllTimers();
    } finally {
      vi.useRealTimers();
      for (const key of ["createObjectURL", "revokeObjectURL"] as const) {
        const descriptor = saved[key];
        if (descriptor) Object.defineProperty(URL, key, descriptor);
        else Reflect.deleteProperty(URL, key);
      }
      click.mockRestore();
    }
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/^survey-big-latest-1000-\d{4}-\d{2}-\d{2}\.csv$/);
  });
});

describe("StatsPanel polling", () => {
  let visibility: DocumentVisibilityState = "visible";
  // jsdom defines visibilityState on Document.prototype, not on document: restore whatever own
  // property there was (normally none, so the mock is deleted) so later tests read the real getter.
  const ownVisibility = Object.getOwnPropertyDescriptor(document, "visibilityState");
  afterEach(() => {
    vi.useRealTimers();
    visibility = "visible";
    if (ownVisibility) Object.defineProperty(document, "visibilityState", ownVisibility);
    else delete (document as { visibilityState?: DocumentVisibilityState }).visibilityState;
  });

  it("skips the timed reloads while the tab is hidden and reloads when it is shown again", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
    const pollResults = vi.fn().mockResolvedValue([]);
    const pollTextAnswers = vi.fn().mockResolvedValue([]);
    const surveyReport = vi.fn().mockResolvedValue([]);
    const api = { pollResults, pollTextAnswers, surveyReport } as unknown as OrganizerApi;
    render(<StatsPanel attendees={[]} tickets={new Map()} api={api} />);
    expect(pollResults).toHaveBeenCalledTimes(1);
    expect(surveyReport).toHaveBeenCalledTimes(1);

    // Visible: the timers reload (10 s for the tallies, 30 s for the surveys).
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(pollResults).toHaveBeenCalledTimes(4);
    expect(surveyReport).toHaveBeenCalledTimes(2);

    // Hidden: a minute passes without a single read.
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(pollResults).toHaveBeenCalledTimes(4);
    expect(pollTextAnswers).toHaveBeenCalledTimes(4);
    expect(surveyReport).toHaveBeenCalledTimes(2);

    // Shown again: everything reloads at once.
    visibility = "visible";
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(pollResults).toHaveBeenCalledTimes(5);
    expect(pollTextAnswers).toHaveBeenCalledTimes(5);
    expect(surveyReport).toHaveBeenCalledTimes(3);
  });

  it("puts the real visibilityState back after the mocked test", () => {
    expect(Object.getOwnPropertyDescriptor(document, "visibilityState")).toEqual(ownVisibility);
    expect(document.visibilityState).toBe("visible");
  });
});
