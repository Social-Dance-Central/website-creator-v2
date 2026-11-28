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
});
