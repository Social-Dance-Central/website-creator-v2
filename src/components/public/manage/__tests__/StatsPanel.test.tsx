import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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
});
