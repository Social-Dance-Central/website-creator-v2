/**
 * The poll and survey editors assign a festival-backend id (`poll_id` / `survey_id`) that no
 * other section of the page uses, and offer a new id when a page already has two sections
 * sharing one (Publish refuses to sync those).
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PollEditor from "../PollEditor";
import SurveyEditor from "../SurveyEditor";

describe("PollEditor backend id", () => {
  it("numbers a new id past the ids the page's other pools use", () => {
    const change = vi.fn();
    render(<PollEditor sectionId="q2" content={{ question: "Mascot?" }} onContentChange={change} backendIdsInUse={["mascot"]} />);
    expect(change).toHaveBeenCalledWith({ poll_id: "mascot-2" });
  });

  it("shows no warning while its id is its own", () => {
    render(<PollEditor sectionId="q1" content={{ poll_id: "mascot" }} onContentChange={vi.fn()} backendIdsInUse={["house"]} />);
    expect(screen.queryByText("Another question on this page uses the same id")).not.toBeInTheDocument();
  });

  it("offers a fresh id when another pool shares its id", async () => {
    const change = vi.fn();
    render(<PollEditor sectionId="q2" content={{ poll_id: "mascot" }} onContentChange={change} backendIdsInUse={["mascot"]} />);
    expect(screen.getByText("Another question on this page uses the same id")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Give this question its own id" }));
    expect(change).toHaveBeenLastCalledWith({ poll_id: expect.stringMatching(/^mascot-[a-z0-9]{6}$/) as unknown });
  });
});

describe("SurveyEditor backend id", () => {
  it("numbers a new id past the ids the page's other surveys use", () => {
    const change = vi.fn();
    render(<SurveyEditor sectionId="s2" content={{ title: "Feedback" }} onContentChange={change} backendIdsInUse={["feedback"]} />);
    expect(change).toHaveBeenCalledWith({ survey_id: "feedback-2" });
  });

  it("offers a fresh id when another survey shares its id", async () => {
    const change = vi.fn();
    render(<SurveyEditor sectionId="s2" content={{ survey_id: "feedback" }} onContentChange={change} backendIdsInUse={["feedback"]} />);
    await userEvent.click(screen.getByRole("button", { name: "Give this survey its own id" }));
    expect(change).toHaveBeenLastCalledWith({ survey_id: expect.stringMatching(/^feedback-[a-z0-9]{6}$/) as unknown });
  });
});
