import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PollSection from "../PollSection";

const answerPoll = vi.fn();
vi.mock("@/lib/public/attendee-api", () => ({
  sharedAttendeeApi: () => ({ answerPoll, listPollAnswers: () => Promise.resolve({}) }),
}));
vi.mock("@/lib/public/attendee-account", () => ({ sharedAccountApi: () => ({}) }));
// A stable account object (the real hook returns the same one between renders).
const ACCOUNT = { userId: "u1" };
vi.mock("@/hooks/public/use-attendee-account", () => ({ useAttendeeAccount: () => ACCOUNT }));
vi.mock("@/components/public/account/AccountSheet", () => ({ AccountSheet: () => null }));

const BACKEND = { url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "sb_publishable_x" };

const OPTIONS = [
  { id: "y2020", label: "2020" },
  { id: "y2019", label: "2019" },
];

describe("PollSection", () => {
  beforeEach(() => { answerPoll.mockReset(); });

  it("renders the question and its options", () => {
    render(
      <PollSection
        pollId="name-the-mascot"
        question="When did Annika and Lisa meet?"
        options={OPTIONS}
        backend={null}
        accountsEnabled={false}
        isPreview
      />,
    );
    expect(screen.getByText("When did Annika and Lisa meet?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2020" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2019" })).toBeInTheDocument();
  });

  it("never shows point values (the quiz must not reveal its answer)", () => {
    const { container } = render(
      <PollSection pollId="p" question="Q" options={OPTIONS} backend={null} accountsEnabled isPreview />,
    );
    expect(container.textContent).not.toMatch(/\+\d|pts|points/i);
  });

  it("renders nothing without options", () => {
    const { container } = render(
      <PollSection pollId="p" question="Q" options={[]} backend={null} accountsEnabled isPreview />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("disables the options in a non-interactive preview", () => {
    render(
      <PollSection pollId="p" question="Q" options={OPTIONS} backend={null} accountsEnabled isPreview />,
    );
    expect(screen.getByRole("button", { name: "2020" })).toBeDisabled();
  });

  it("confirms a correct answer and locks it without saying how many points it earned", async () => {
    answerPoll.mockResolvedValueOnce({ status: "correct", optionId: "y2020", correct: true, points: 2, total: 9 });
    const { container } = render(
      <PollSection pollId="quiz" question="Q" options={OPTIONS} backend={BACKEND} accountsEnabled />,
    );
    await userEvent.click(screen.getByRole("button", { name: "2020" }));
    await waitFor(() => { expect(screen.getByText("Correct! Your answer is locked in.")).toBeInTheDocument(); });
    expect(answerPoll).toHaveBeenCalledWith("quiz", "y2020");
    expect(container.textContent).not.toMatch(/\d+\s*points|\+\d/i);
    expect(screen.getByRole("button", { name: /2020/ })).toHaveAttribute("data-result", "correct");
    // Locked: the other option can no longer be picked.
    expect(screen.getByRole("button", { name: "2019" })).toBeDisabled();
  });

  it("locks a wrong answer at once and paints it red (no second try)", async () => {
    answerPoll.mockResolvedValueOnce({ status: "wrong", optionId: "y2019", correct: false, points: 0, total: 7 });
    render(<PollSection pollId="quiz" question="Q" options={OPTIONS} backend={BACKEND} accountsEnabled />);
    await userEvent.click(screen.getByRole("button", { name: "2019" }));
    await waitFor(() => { expect(screen.getByText("Wrong answer — this question is now closed.")).toBeInTheDocument(); });
    const picked = screen.getByRole("button", { name: /2019/ });
    expect(picked).toHaveAttribute("data-result", "wrong");
    expect(picked).toHaveStyle({ backgroundColor: "#dc2626" });
    expect(screen.getByRole("button", { name: "2020" })).toBeDisabled();
    expect(answerPoll).toHaveBeenCalledTimes(1);
  });
});
