import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import PollEditor from "../PollEditor";

function setup(content: Record<string, unknown>) {
  render(<PollEditor sectionId="s1" content={content} onContentChange={vi.fn()} />);
}

const QUIZ = {
  poll_id: "first-edition",
  question: "When was the first edition?",
  answer_type: "choice",
  options: [
    { id: "y2019", label: "2019", points: 0, team_bonuses: [] },
    { id: "y2020", label: "2020", points: 1, team_bonuses: [{ team: "Eledancers", points: 2 }, { team: "Piroufae", points: 0 }] },
  ],
};

describe("PollEditor team bonuses", () => {
  it("explains under the team rows that a team amount only replaces the points (festival schema 42)", () => {
    setup(QUIZ);
    const note = screen.getByTestId("poll-team-bonus-note-1");
    expect(note).toHaveTextContent("A team's amount replaces the points for that team; 0 or empty = the normal points.");
    expect(note).toHaveTextContent("Only options with points count as correct.");
    // An option without team rows has no note.
    expect(screen.queryByTestId("poll-team-bonus-note-0")).not.toBeInTheDocument();
  });
});
